import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  verificationReportSchema,
  type VerificationAnalysisDto,
} from "@onesource/shared";

import { AuthorizationService } from "../../common/authorization.service.js";
import { loadEngineSession, writeAudit, type AnalysisRow } from "./engine-shared.js";
import { verifySessionEvidence } from "./verification-checker.js";

/**
 * 3.5.21: verification engine service (3.5.14), extracted from
 * research-engines.service.ts. Pure checks live in verification-checker.ts.
 */

function toVerificationDto(row: AnalysisRow): VerificationAnalysisDto {
  const parsed = verificationReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored verification snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "VERIFICATION",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}
@Injectable()
export class VerificationEngineService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async runVerification(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<VerificationAnalysisDto> {
    const { session, project } = await loadEngineSession(this.authz, userId, sessionId, true);
    if (runId) {
      const run = await prisma.researchRun.findUnique({ where: { id: runId } });
      if (!run || run.sessionId !== session.id) {
        throw new BadRequestException("runId does not belong to this session.");
      }
    }
    const [claims, sources, findings, links] = await Promise.all([
      prisma.researchClaim.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 250,
        select: { id: true, text: true, quote: true, sourceId: true, status: true },
      }),
      prisma.researchSource.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 250,
        select: { id: true, snapshot: true, excerpt: true, publishedAt: true, retrievedAt: true },
      }),
      prisma.researchFinding.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 250,
        select: { id: true },
      }),
      prisma.researchEvidence.findMany({
        where: { finding: { sessionId: session.id }, claimId: { not: null } },
        select: { findingId: true, claimId: true },
      }),
    ]);
    const claimIdsByFinding = new Map<string, string[]>();
    for (const link of links) {
      if (!link.claimId) continue;
      const existing = claimIdsByFinding.get(link.findingId) ?? [];
      existing.push(link.claimId);
      claimIdsByFinding.set(link.findingId, existing);
    }
    const report = verifySessionEvidence(
      claims,
      sources,
      findings.map((finding) => ({
        id: finding.id,
        claimIds: claimIdsByFinding.get(finding.id) ?? [],
      })),
    );
    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "VERIFICATION",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.verification.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId, claimsChecked: report.scope.claimsChecked },
    );
    return toVerificationDto(row as AnalysisRow);
  }

  async listVerifications(userId: string, sessionId: string): Promise<VerificationAnalysisDto[]> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "VERIFICATION" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toVerificationDto(row as AnalysisRow));
  }

  async getVerification(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<VerificationAnalysisDto> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "VERIFICATION") {
      throw new NotFoundException("Verification snapshot not found in this session.");
    }
    return toVerificationDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.15: critic & challenge agent — deterministic detectors first, then a
  // validated gateway pass. Mutates nothing in the evidence repository.
  // -------------------------------------------------------------------------
}
