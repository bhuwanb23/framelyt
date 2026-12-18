import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  researchClaimExtractionSchema,
  type CreateResearchClaimInput,
  type ExtractResearchClaimsResult,
  type ResearchClaim,
  type ResearchClaimHistoryEntry,
  type ResearchConflict,
  type ResearchEvidenceRepository,
  type ResearchFindingDetail,
  type ResearchSourceComparison,
  type ReviewResearchClaimInput,
  type UpdateResearchClaimInput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  toClaimDto,
  toClaimHistoryDto,
  toFindingDto,
  toSourceDto,
  type ClaimHistoryRow,
  type ClaimRow,
  type FindingRow,
  type SourceRow,
} from "./research.mappers.js";
import { containsQuote, normalizeClaimText } from "./source-text.js";

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity,
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function sourceTextOf(source: { snapshot: string | null; excerpt: string | null }): string {
  return source.snapshot ?? source.excerpt ?? "";
}

/**
 * Stage 3.5.7: evidence repository. Raw source material (3.5.6) stays in
 * ResearchSource; claims are separate rows linked to a source; findings link
 * to evidence rows that point at sources and optional claims. AI extraction
 * never stores a quote that is not present in the captured source text.
 */
@Injectable()
export class ResearchEvidenceService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  private async loadSession(userId: string, sessionId: string, write: boolean) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    if (write) this.authz.assertRole(role, "member", "modify research evidence");
    return { session, project };
  }

  private async loadClaim(sessionId: string, claimId: string, includeSource = false) {
    const claim = await prisma.researchClaim.findUnique({
      where: { id: claimId },
      include: includeSource ? { source: true } : undefined,
    });
    if (!claim || claim.sessionId !== sessionId) {
      throw new NotFoundException("Claim not found");
    }
    return claim;
  }

  private async addHistory(
    claimId: string,
    actorId: string,
    action: string,
    fromStatus: string | null,
    toStatus: string | null,
    note: string | null = null,
  ): Promise<void> {
    await prisma.researchClaimHistory.create({
      data: { claimId, actorId, action, fromStatus, toStatus, note },
    });
  }

  async listClaims(userId: string, sessionId: string): Promise<ResearchClaim[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const rows = await prisma.researchClaim.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    return rows.map((row) => toClaimDto(row as ClaimRow));
  }

  async addClaim(
    userId: string,
    sessionId: string,
    input: CreateResearchClaimInput,
  ): Promise<ResearchClaim> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const source = await prisma.researchSource.findUnique({ where: { id: input.sourceId } });
    if (!source || source.sessionId !== session.id) {
      throw new BadRequestException("The claim source must belong to this session.");
    }
    if (input.quote) {
      if (!containsQuote(sourceTextOf(source), input.quote)) {
        throw new BadRequestException(
          "The quote must appear in the captured source text. Quotes are never invented.",
        );
      }
    }
    const normalizedText = normalizeClaimText(input.text);
    if (!normalizedText) {
      throw new BadRequestException("The claim needs at least one word.");
    }
    const status = input.status ?? "UNVERIFIED";
    const created = await prisma.researchClaim.create({
      data: {
        sessionId: session.id,
        sourceId: source.id,
        text: input.text,
        quote: input.quote ?? null,
        status,
        origin: "USER",
        normalizedText,
        createdBy: userId,
      },
    });
    await this.addHistory(created.id, userId, "CREATED", null, status, null);
    await writeAudit(
      userId,
      "research.claim.created",
      "research_claim",
      created.id,
      project.workspaceId,
      {
        sessionId: session.id,
        sourceId: source.id,
        status,
      },
    );
    return toClaimDto(created as ClaimRow);
  }

  async updateClaim(
    userId: string,
    sessionId: string,
    claimId: string,
    input: UpdateResearchClaimInput,
  ): Promise<ResearchClaim> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const claim = await prisma.researchClaim.findUnique({
      where: { id: claimId },
      include: { source: true },
    });
    if (!claim || claim.sessionId !== session.id) {
      throw new NotFoundException("Claim not found");
    }
    const data: Record<string, unknown> = {};
    if (input.text !== undefined && input.text !== claim.text) {
      data.text = input.text;
      data.normalizedText = normalizeClaimText(input.text);
    }
    if (input.quote !== undefined && input.quote !== claim.quote) {
      if (input.quote) {
        if (!containsQuote(sourceTextOf(claim.source), input.quote)) {
          throw new BadRequestException(
            "The quote must appear in the captured source text. Quotes are never invented.",
          );
        }
      }
      data.quote = input.quote ?? null;
    }
    const statusChanged = input.status !== undefined && input.status !== claim.status;
    if (input.status !== undefined) data.status = input.status;
    if (Object.keys(data).length === 0) {
      return toClaimDto(claim as ClaimRow);
    }
    const updated = await prisma.researchClaim.update({ where: { id: claim.id }, data });
    if (input.text !== undefined || input.quote !== undefined) {
      await this.addHistory(claim.id, userId, "UPDATED", null, null, "Claim text or quote edited");
    }
    if (statusChanged) {
      await this.addHistory(
        claim.id,
        userId,
        "STATUS_CHANGED",
        claim.status,
        input.status ?? null,
        null,
      );
    }
    await writeAudit(
      userId,
      "research.claim.updated",
      "research_claim",
      claim.id,
      project.workspaceId,
      {
        sessionId: session.id,
        fields: Object.keys(data),
      },
    );
    return toClaimDto(updated as ClaimRow);
  }

  async reviewClaim(
    userId: string,
    sessionId: string,
    claimId: string,
    input: ReviewResearchClaimInput,
  ): Promise<ResearchClaim> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const claim = await this.loadClaim(session.id, claimId);
    const nextStatus = input.status ?? claim.status;
    const updated =
      nextStatus !== claim.status
        ? await prisma.researchClaim.update({
            where: { id: claim.id },
            data: { status: nextStatus },
          })
        : claim;
    await this.addHistory(claim.id, userId, "REVIEWED", claim.status, nextStatus, input.note);
    await writeAudit(
      userId,
      "research.claim.reviewed",
      "research_claim",
      claim.id,
      project.workspaceId,
      {
        sessionId: session.id,
        fromStatus: claim.status,
        toStatus: nextStatus,
      },
    );
    return toClaimDto(updated as ClaimRow);
  }

  async claimHistory(
    userId: string,
    sessionId: string,
    claimId: string,
  ): Promise<ResearchClaimHistoryEntry[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const claim = await this.loadClaim(session.id, claimId);
    const rows = await prisma.researchClaimHistory.findMany({
      where: { claimId: claim.id },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return rows.map((row) => toClaimHistoryDto(row as ClaimHistoryRow));
  }

  /**
   * Extract claims from a captured source through the AI gateway. Every
   * returned quote must exist in the source text, and duplicate claims are
   * skipped. Invalid model output is refused; nothing is invented.
   */
  async extractClaims(
    userId: string,
    sessionId: string,
    sourceId: string,
  ): Promise<ExtractResearchClaimsResult> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const source = await prisma.researchSource.findUnique({ where: { id: sourceId } });
    if (!source || source.sessionId !== session.id) {
      throw new NotFoundException("Source not found in this session.");
    }
    const sourceText = sourceTextOf(source);
    if (sourceText.trim().length < 20) {
      throw new BadRequestException(
        "This source has no captured text to extract claims from. Capture the source first.",
      );
    }
    const result = await this.ai.generateStructured({
      messages: [
        {
          role: "system",
          content:
            "You extract candidate claims from captured source text. Return ONLY JSON: " +
            '{"claims":[{"text":"short claim","quote":"exact supporting sentence from the source"}]}. ' +
            "Quotes must copy the source text exactly. Never invent facts. Maximum 5 claims.",
        },
        {
          role: "user",
          content: [
            "RESEARCH_CLAIM_EXTRACTION_JSON_REQUEST",
            `SOURCE TITLE: ${source.title}`,
            "SOURCE TEXT:",
            sourceText.slice(0, 8000),
          ].join("\n"),
        },
      ],
    });
    const parsed = researchClaimExtractionSchema.safeParse(result.data);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "CLAIM_EXTRACTION_INVALID",
        message: "Claim extraction returned invalid output. No claims were saved.",
      });
    }
    const existing = await prisma.researchClaim.findMany({
      where: { sessionId: session.id },
      select: { normalizedText: true },
    });
    const seen = new Set(existing.map((row) => row.normalizedText));
    const created: ResearchClaim[] = [];
    let skipped = 0;
    for (const candidate of parsed.data.claims) {
      const quote = candidate.quote.trim();
      if (!containsQuote(sourceText, quote)) {
        skipped += 1; // ungrounded quote: never store fabricated evidence
        continue;
      }
      const normalizedText = normalizeClaimText(candidate.text);
      if (!normalizedText || seen.has(normalizedText)) {
        skipped += 1;
        continue;
      }
      seen.add(normalizedText);
      const row = await prisma.researchClaim.create({
        data: {
          sessionId: session.id,
          sourceId: source.id,
          text: candidate.text,
          quote: quote.slice(0, 2000),
          status: "UNVERIFIED",
          origin: "AI_EXTRACTED",
          normalizedText,
          createdBy: userId,
        },
      });
      await this.addHistory(
        row.id,
        userId,
        "CREATED",
        null,
        "UNVERIFIED",
        "Extracted from captured source",
      );
      created.push(toClaimDto(row as ClaimRow));
    }
    await writeAudit(
      userId,
      "research.claims.extracted",
      "research_source",
      source.id,
      project.workspaceId,
      {
        sessionId: session.id,
        created: created.length,
        skipped,
      },
    );
    return { claims: created, skipped };
  }

  /** Duplicate claim groups and marked contradictions for a session. */
  async analysis(sessionId: string): Promise<{
    duplicates: ResearchEvidenceRepository["duplicates"];
    conflicts: ResearchConflict[];
  }> {
    const claims = await prisma.researchClaim.findMany({
      where: { sessionId },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    const byText = new Map<string, { claimIds: string[]; sourceIds: Set<string> }>();
    for (const claim of claims) {
      const entry = byText.get(claim.normalizedText) ?? {
        claimIds: [],
        sourceIds: new Set<string>(),
      };
      entry.claimIds.push(claim.id);
      entry.sourceIds.add(claim.sourceId);
      byText.set(claim.normalizedText, entry);
    }
    const duplicates = [...byText.entries()]
      .filter(([, entry]) => entry.claimIds.length > 1)
      .map(([normalizedText, entry]) => ({
        normalizedText,
        claimIds: entry.claimIds,
        sourceIds: [...entry.sourceIds],
      }));
    const conflicts: ResearchConflict[] = [];
    for (const claim of claims) {
      if (claim.status === "CONTRADICTED") {
        conflicts.push({
          claimId: claim.id,
          findingId: null,
          sourceIds: [claim.sourceId],
          summary: `Claim marked contradicted: ${claim.text}`,
        });
      }
    }
    const contradictedFindings = await prisma.researchFinding.findMany({
      where: { sessionId, status: "CONTRADICTED" },
      include: { evidence: { select: { sourceId: true } } },
      take: 200,
    });
    for (const finding of contradictedFindings) {
      conflicts.push({
        claimId: null,
        findingId: finding.id,
        sourceIds: [...new Set(finding.evidence.map((e) => e.sourceId))],
        summary: `Finding marked contradicted: ${finding.statement}`,
      });
    }
    return { duplicates, conflicts };
  }

  /** Full evidence repository view: sources, claims, findings and their evidence. */
  async repository(userId: string, sessionId: string): Promise<ResearchEvidenceRepository> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const [sources, claims, findings, analysis] = await Promise.all([
      prisma.researchSource.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      prisma.researchClaim.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      prisma.researchFinding.findMany({
        where: { sessionId: session.id },
        include: { evidence: { select: { sourceId: true, claimId: true, excerpt: true } } },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      this.analysis(session.id),
    ]);
    const findingDetails: ResearchFindingDetail[] = findings.map((finding) => ({
      ...toFindingDto(finding as FindingRow),
      evidence: (finding.evidence ?? []).map((e) => ({
        sourceId: e.sourceId,
        claimId: e.claimId ?? null,
        excerpt: e.excerpt ?? null,
      })),
    }));
    return {
      sessionId: session.id,
      sources: sources.map((row) => toSourceDto(row as unknown as SourceRow)),
      claims: claims.map((row) => toClaimDto(row as ClaimRow)),
      findings: findingDetails,
      duplicates: analysis.duplicates,
      conflicts: analysis.conflicts,
    };
  }

  /** Side-by-side comparison of 2-5 captured sources and their claims. */
  async compareSources(
    userId: string,
    sessionId: string,
    sourceIds: string[],
  ): Promise<ResearchSourceComparison> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const unique = [...new Set(sourceIds.filter((id) => id.trim().length > 0))];
    if (unique.length < 2 || unique.length > 5) {
      throw new BadRequestException("Choose between 2 and 5 sources to compare.");
    }
    const rows = await prisma.researchSource.findMany({
      where: { id: { in: unique }, sessionId: session.id },
    });
    if (rows.length !== unique.length) {
      throw new BadRequestException("Every compared source must belong to this session.");
    }
    const claims = await prisma.researchClaim.findMany({
      where: { sessionId: session.id, sourceId: { in: unique } },
      orderBy: { createdAt: "asc" },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      sources: unique.map((id) => ({
        source: toSourceDto(byId.get(id) as unknown as SourceRow),
        claims: claims
          .filter((claim) => claim.sourceId === id)
          .map((claim) => toClaimDto(claim as ClaimRow)),
      })),
    };
  }
}
