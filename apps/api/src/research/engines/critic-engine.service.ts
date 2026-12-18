import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  marketReportSchema,
  opportunityReportSchema,
  criticReportSchema,
  parseJsonSafe,
  verificationReportSchema,
  type CriticAnalysisDto,
  type CriticChallenge,
  type CriticReport,
} from "@onesource/shared";
import { AiGatewayService } from "../../ai/ai.service.js";
import { AuthorizationService } from "../../common/authorization.service.js";
import { loadEngineSession, writeAudit, type AnalysisRow } from "./engine-shared.js";
import {
  detectCriticChallenges,
  isWeakClaim,
  validateCriticChallenges,
  type CriticDetectorInput,
} from "./critic-detector.js";

/**
 * 3.5.21: critic engine service (challenge pass over evidence), extracted. Detector lives in critic-detector.ts.
 */

function toCriticDto(row: AnalysisRow): CriticAnalysisDto {
  const parsed = criticReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored critic snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "CRITIC",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}
@Injectable()
export class CriticEngineService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  async generateCriticAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CriticAnalysisDto> {
    const { session, project } = await loadEngineSession(this.authz, userId, sessionId, true);
    if (runId) {
      const run = await prisma.researchRun.findUnique({ where: { id: runId } });
      if (!run || run.sessionId !== session.id) {
        throw new BadRequestException("runId does not belong to this session.");
      }
    }
    const [claims, findings, links, marketRows, competitorRows, opportunityRows, verificationRows] =
      await Promise.all([
        prisma.researchClaim.findMany({
          where: { sessionId: session.id },
          orderBy: { createdAt: "asc" },
          take: 250,
          select: { id: true, text: true, status: true },
        }),
        prisma.researchFinding.findMany({
          where: { sessionId: session.id },
          orderBy: { createdAt: "asc" },
          take: 250,
          select: { id: true, statement: true },
        }),
        prisma.researchEvidence.findMany({
          where: { finding: { sessionId: session.id }, claimId: { not: null } },
          select: { findingId: true, claimId: true },
        }),
        prisma.researchAnalysis.findMany({
          where: { sessionId: session.id, kind: "MARKET" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, reportJson: true },
        }),
        prisma.researchAnalysis.findMany({
          where: { sessionId: session.id, kind: "COMPETITOR" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true },
        }),
        prisma.researchAnalysis.findMany({
          where: { sessionId: session.id, kind: "OPPORTUNITY" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, reportJson: true },
        }),
        prisma.researchAnalysis.findMany({
          where: { sessionId: session.id, kind: "VERIFICATION" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, reportJson: true },
        }),
      ]);

    const claimIdsByFinding = new Map<string, string[]>();
    for (const link of links) {
      if (!link.claimId) continue;
      const existing = claimIdsByFinding.get(link.findingId) ?? [];
      existing.push(link.claimId);
      claimIdsByFinding.set(link.findingId, existing);
    }

    const marketParsed = marketRows[0]
      ? marketReportSchema.safeParse(
          parseJsonSafe<Record<string, unknown>>(marketRows[0].reportJson, {}),
        )
      : null;
    const marketFigures =
      marketParsed?.success === true
        ? [marketParsed.data.sizing.tam, marketParsed.data.sizing.sam, marketParsed.data.sizing.som]
            .filter((figure) => figure !== null)
            .map((figure) => ({
              label: figure!.label,
              tier: figure!.tier,
              type: figure!.type,
              claimId: figure!.claimId,
            }))
        : [];

    const opportunityParsed = opportunityRows[0]
      ? opportunityReportSchema.safeParse(
          parseJsonSafe<Record<string, unknown>>(opportunityRows[0].reportJson, {}),
        )
      : null;
    const topOpportunity =
      opportunityParsed?.success === true && opportunityParsed.data.opportunities.length > 0
        ? {
            title: opportunityParsed.data.opportunities[0]!.title,
            evidenceStrengthScore: opportunityParsed.data.opportunities[0]!.evidenceStrength.score,
          }
        : null;

    const verificationParsed = verificationRows[0]
      ? verificationReportSchema.safeParse(
          parseJsonSafe<Record<string, unknown>>(verificationRows[0].reportJson, {}),
        )
      : null;
    const verificationByClaimId = new Map<string, string>();
    const verificationByFindingId = new Map<string, string>();
    if (verificationParsed?.success === true) {
      for (const result of verificationParsed.data.results) {
        if (result.subjectType === "CLAIM")
          verificationByClaimId.set(result.subjectId, result.status);
        else verificationByFindingId.set(result.subjectId, result.status);
      }
    }

    const detectorInput: CriticDetectorInput = {
      capability: session.capability,
      claims,
      findings: findings.map((finding) => ({
        id: finding.id,
        statement: finding.statement,
        claimIds: claimIdsByFinding.get(finding.id) ?? [],
      })),
      hasCompetitorAnalysis: competitorRows.length > 0,
      marketAnalysisId: marketRows[0]?.id ?? null,
      marketFigures,
      topOpportunity,
      verificationByClaimId: verificationRows[0] ? verificationByClaimId : undefined,
      verificationByFindingId: verificationRows[0] ? verificationByFindingId : undefined,
    };
    const deterministic = detectCriticChallenges(detectorInput);

    let gatewayChallenges: CriticChallenge[] = [];
    if (claims.length > 0) {
      const result = await this.ai.generateStructured({
        messages: [
          {
            role: "system",
            content:
              "You are a research critic. Propose challenges to the session's claims and findings. " +
              'Return ONLY JSON: {"coverage":{"claimsExamined":0,"findingsExamined":0,"analysesExamined":0,' +
              '"unsupportedShare":0,"smallSample":false},"challenges":[{"kind":"UNSUPPORTED_ASSUMPTION|' +
              "CONTRADICTORY_EVIDENCE|ALTERNATIVE_EXPLANATION|WEAK_MARKET_GAP|SELECTION_BIAS|" +
              'MISSING_COMPETITOR|RANKING_CHALLENGE|OVERGENERALIZATION","targetType":"FINDING|CLAIM|' +
              'OPPORTUNITY|MARKET_ANALYSIS|COMPETITOR_ANALYSIS|SESSION","targetId":null,' +
              '"statement":"...","evidenceClaimIds":["..."],"severity":"HIGH|MEDIUM|LOW",' +
              '"recommendedExperiment":null}],"summary":"...","generatedAt":"..."}. ' +
              "Every challenge must cite evidenceClaimIds from the catalog and name an existing " +
              "target, or it will be discarded. Be specific; do not approve the research.",
          },
          {
            role: "user",
            content: [
              "RESEARCH_CRITIC_JSON_REQUEST",
              `Research question: ${session.question}`,
              ...claims.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
              ...findings.map((finding) => `FINDING ${finding.id}: ${finding.statement}`),
            ].join("\n"),
          },
        ],
      });
      const parsed = criticReportSchema.safeParse(result.data);
      if (parsed.success) gatewayChallenges = parsed.data.challenges;
    }

    const existingTargetIds = new Set<string>([
      ...claims.map((claim) => claim.id),
      ...findings.map((finding) => finding.id),
      ...(marketRows[0] ? [marketRows[0].id] : []),
      ...(competitorRows[0] ? [competitorRows[0].id] : []),
      ...(topOpportunity ? [topOpportunity.title] : []),
    ]);
    const challenges = validateCriticChallenges(
      [...deterministic, ...gatewayChallenges],
      new Set(claims.map((claim) => claim.id)),
      existingTargetIds,
    );

    const weakCount = claims.filter((claim) =>
      isWeakClaim(claim, verificationRows[0] ? verificationByClaimId : undefined),
    ).length;
    const analysesExamined =
      (marketRows[0] ? 1 : 0) +
      (competitorRows[0] ? 1 : 0) +
      (opportunityRows[0] ? 1 : 0) +
      (verificationRows[0] ? 1 : 0);
    const report: CriticReport = {
      coverage: {
        claimsExamined: claims.length,
        findingsExamined: findings.length,
        analysesExamined,
        unsupportedShare:
          claims.length === 0 ? 0 : Math.round((weakCount / claims.length) * 1000) / 1000,
        smallSample: claims.length < 5,
      },
      challenges,
      summary:
        challenges.length === 0
          ? `No challenges above threshold across ${claims.length} claim(s) and ${findings.length} finding(s). This is not an approval — it only means the detectors found nothing to flag in the current evidence.`
          : `${challenges.length} challenge(s) found against ${claims.length} claim(s) and ${findings.length} finding(s). Review them before relying on this research — this is not an approval of the unchallenged remainder.`,
      generatedAt: new Date().toISOString(),
    };

    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "CRITIC",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.critic.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId, challenges: challenges.length },
    );
    return toCriticDto(row as AnalysisRow);
  }

  async listCriticAnalyses(userId: string, sessionId: string): Promise<CriticAnalysisDto[]> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "CRITIC" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toCriticDto(row as AnalysisRow));
  }

  async getCriticAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<CriticAnalysisDto> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "CRITIC") {
      throw new NotFoundException("Critic analysis not found in this session.");
    }
    return toCriticDto(row as AnalysisRow);
  }
}
