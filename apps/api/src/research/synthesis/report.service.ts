import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  researchReportDtoSchema,
  type GenerateResearchReportRequestInput,
  type ResearchReportDto,
} from "@onesource/shared";
import { AuthorizationService } from "../../common/authorization.service.js";
import { DocumentsService } from "../../documents/documents.service.js";
import { validateReportCitations } from "./citation-validator.js";
import { buildReportDocument } from "./doc-builder.js";
import { buildReportSections, reportTitle, type TemplateFinding } from "./report-templates.js";

/**
 * 3.5.16 Research Synthesis Engine.
 *
 * Assembles a structured report from a completed investigation: findings grouped
 * by evidence status, the latest validated engine snapshots folded in as
 * summaries, citations validated against the session, then rendered into an
 * editable Document Studio artifact (RESEARCH_REPORT). The report row keeps the
 * validated payload; the document is the human-editable surface.
 */

type SessionRow = {
  id: string;
  workspaceId: string;
  projectId: string;
  question: string;
  capability: string;
  scope: string | null;
};

type ReportRow = {
  id: string;
  sessionId: string;
  type: string;
  title: string;
  artifactId: string | null;
  reportJson: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "research_report",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

/**
 * Extract a few verbatim summary lines from a validated engine snapshot.
 * Deliberately generic: snapshot shapes differ per engine, and invented
 * paraphrases would break the evidence chain — lines are copied, not written.
 */
export function summarizeAnalysis(kind: string, reportJson: string): string[] {
  const data = parseJsonSafe<unknown>(reportJson, null);
  const lines: string[] = [];
  const seen = new Set<string>();
  const interesting =
    /summary|landscape|opportunity|recommendation|positioning|statement|description|verdict/i;

  const walk = (value: unknown, depth: number): void => {
    if (lines.length >= 5 || depth > 3 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === "string" && interesting.test(key) && v.trim().length >= 25) {
        const line = v.trim();
        if (!seen.has(line)) {
          seen.add(line);
          lines.push(line);
        }
      } else if (v !== null && typeof v === "object") {
        walk(v, depth + 1);
      }
      if (lines.length >= 5) return;
    }
  };
  walk(data, 0);
  return lines.map((l) => `[${kind}] ${l}`);
}

@Injectable()
export class ResearchReportService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  private async loadSession(userId: string, sessionId: string, write: boolean) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    if (write) this.authz.assertRole(role, "member", "generate research reports");
    return { session: session as SessionRow, project };
  }

  private toDto(row: ReportRow, session: SessionRow): ResearchReportDto {
    const parsed = parseJsonSafe<Record<string, unknown>>(row.reportJson, {});
    return researchReportDtoSchema.parse({
      ...parsed,
      id: row.id,
      sessionId: row.sessionId,
      projectId: session.projectId,
      type: row.type,
      title: row.title,
      artifactId: row.artifactId,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    });
  }

  async generateReport(
    userId: string,
    sessionId: string,
    input: GenerateResearchReportRequestInput,
  ): Promise<ResearchReportDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);

    const [findingRows, sources, claimCount, analysisRows] = await Promise.all([
      prisma.researchFinding.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 100,
        include: { evidence: { select: { sourceId: true } } },
      }),
      prisma.researchSource.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 100,
        select: { id: true, title: true, url: true, trust: true },
      }),
      prisma.researchClaim.count({ where: { sessionId: session.id } }),
      prisma.researchAnalysis.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);

    const findings: TemplateFinding[] = findingRows.map((f) => ({
      id: f.id,
      statement: f.statement,
      status: f.status,
      sourceIds: f.evidence.map((e) => e.sourceId),
    }));

    const wanted = input.analysisIds?.length
      ? analysisRows.filter((a) => input.analysisIds!.includes(a.id))
      : latestPerKind(analysisRows);
    const engineSummaries = wanted
      .map((a) => ({ kind: a.kind, lines: summarizeAnalysis(a.kind, a.reportJson) }))
      .filter((e) => e.lines.length > 0);

    const assembled = buildReportSections({
      type: input.type,
      question: session.question,
      scope: session.scope,
      capability: session.capability,
      findings,
      engineSummaries,
      sourceCount: sources.length,
      claimCount,
    });

    const validated = validateReportCitations(
      assembled.sections,
      {
        findingIds: new Set(findings.map((f) => f.id)),
        sourceIds: new Set(sources.map((s) => s.id)),
      },
      assembled.limitations,
    );

    const title = input.title?.trim() || reportTitle(input.type, session.question);
    const brainByFinding = new Map(
      findingRows.filter((f) => f.brainEntityId).map((f) => [f.id, f.brainEntityId as string]),
    );
    const reportSources = sources.map((s) => ({
      id: s.id,
      title: s.title,
      url: s.url,
      trust: s.trust as ResearchReportDto["sources"][number]["trust"],
    }));

    const draft: Omit<ResearchReportDto, "artifactId"> = {
      id: "pending",
      sessionId: session.id,
      projectId: session.projectId,
      type: input.type,
      title,
      objective: session.question,
      scope: session.scope?.trim() || "Bounded by captured sources (see Sources).",
      methodology:
        "Claims extracted only where grounded in captured source text; verified and challenged before synthesis.",
      sections: validated.sections,
      limitations: validated.limitations,
      sources: reportSources,
      createdBy: userId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const content = buildReportDocument(draft, brainByFinding);
    const doc = await this.documents.createDocument(userId, session.projectId, {
      documentType: "RESEARCH_REPORT",
      title,
      content,
    });

    const row = await prisma.researchReport.create({
      data: {
        sessionId: session.id,
        type: input.type,
        title,
        artifactId: doc.artifactId,
        reportJson: JSON.stringify({
          objective: draft.objective,
          scope: draft.scope,
          methodology: draft.methodology,
          sections: draft.sections,
          limitations: draft.limitations,
          sources: draft.sources,
        }),
        createdBy: userId,
      },
    });

    await writeAudit(userId, "research.report.created", row.id, project.workspaceId, {
      sessionId: session.id,
      type: input.type,
      artifactId: doc.artifactId,
      strippedFindingIds: validated.strippedFindingIds.length,
      strippedSourceIds: validated.strippedSourceIds.length,
    });
    return this.toDto(row as ReportRow, session);
  }

  async listReports(userId: string, sessionId: string): Promise<ResearchReportDto[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const rows = await prisma.researchReport.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((r) => this.toDto(r as ReportRow, session));
  }

  async getReport(userId: string, sessionId: string, reportId: string): Promise<ResearchReportDto> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const row = await prisma.researchReport.findUnique({ where: { id: reportId } });
    if (!row || row.sessionId !== session.id) {
      throw new BadRequestException("Research report not found in this session.");
    }
    return this.toDto(row as ReportRow, session);
  }
}

function latestPerKind<T extends { kind: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    if (seen.has(r.kind)) return false;
    seen.add(r.kind);
    return true;
  });
}
