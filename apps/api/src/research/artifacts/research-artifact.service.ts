import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  competitorReportSchema,
  opportunityReportSchema,
  parseJsonSafe,
  type CreateResearchArtifactsRequestInput,
  type CreateResearchArtifactsResponse,
  type ResearchArtifactOutput,
} from "@onesource/shared";
import { ArtifactsService } from "../../artifacts/artifacts.service.js";
import { AuthorizationService } from "../../common/authorization.service.js";
import { DocumentsService } from "../../documents/documents.service.js";
import { ProductBrainService } from "../../product-brain/product-brain.service.js";
import { summarizeAnalysis } from "../synthesis/report.service.js";
import {
  competitorMatrix,
  executiveOutline,
  marketDocument,
  opportunityMap,
  productBrief,
  rankOpportunities,
  roadmapCandidatesText,
  technicalProposal,
  type WorkflowDocument,
  type WorkflowFinding,
  type WorkflowOpportunity,
} from "./workflow-templates.js";

/**
 * 3.5.18 research-to-artifact workflows.
 *
 * Turns validated research outputs into staged drafts: Document Studio
 * documents (market, matrix, map, briefs, proposal, outline), a ROADMAP
 * artifact, or DRAFT Brain requirement entities. Every output is recorded in
 * `research_artifact_links` with its finding lineage and stays editable.
 */

type SessionRow = { id: string; workspaceId: string; projectId: string; question: string };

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
      entity: "research_artifact",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class ResearchArtifactService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(ArtifactsService) private readonly artifacts: ArtifactsService,
    @Inject(ProductBrainService) private readonly brain: ProductBrainService,
  ) {}

  private async loadSession(userId: string, sessionId: string) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    this.authz.assertRole(role, "member", "generate research artifacts");
    return { session: session as SessionRow, project };
  }

  private async loadFindings(sessionId: string, findingIds?: string[]): Promise<WorkflowFinding[]> {
    const rows = await prisma.researchFinding.findMany({
      where: { sessionId, ...(findingIds?.length ? { id: { in: findingIds } } : {}) },
      orderBy: { createdAt: "asc" },
      take: 100,
      include: { evidence: { include: { source: { select: { title: true } } } } },
    });
    if (findingIds?.length && rows.length !== new Set(findingIds).size) {
      throw new BadRequestException("Every finding id must belong to this session.");
    }
    return rows.map((f) => ({
      id: f.id,
      statement: f.statement,
      status: f.status,
      sourceTitles: [...new Set(f.evidence.map((e) => e.source.title))],
    }));
  }

  private async latestAnalysis(sessionId: string, kind: string) {
    return prisma.researchAnalysis.findFirst({
      where: { sessionId, kind },
      orderBy: { createdAt: "desc" },
    });
  }

  private async loadOpportunities(sessionId: string): Promise<WorkflowOpportunity[]> {
    const row = await this.latestAnalysis(sessionId, "OPPORTUNITY");
    if (!row) return [];
    const parsed = opportunityReportSchema.safeParse(parseJsonSafe(row.reportJson, null));
    if (!parsed.success) return [];
    const claimIds = [...new Set(parsed.data.opportunities.flatMap((o) => o.claimIds))];
    const claims = claimIds.length
      ? await prisma.researchClaim.findMany({
          where: { id: { in: claimIds }, sessionId },
          select: { id: true, text: true },
        })
      : [];
    const claimText = new Map(claims.map((c) => [c.id, c.text]));
    return parsed.data.opportunities.map((o) => ({
      title: o.title,
      problem: o.problem,
      targetSegment: o.targetSegment,
      solutionDirection: o.solutionDirection,
      differentiationHypothesis: o.differentiationHypothesis,
      assumptions: o.assumptions.map((a) => ({ statement: a.statement })),
      risks: o.risks,
      validationExperiments: o.validationExperiments.map((v) => ({
        name: v.name,
        description: `${v.hypothesis} (metric: ${v.metric})`,
      })),
      claimTexts: o.claimIds.map((id) => claimText.get(id) ?? "").filter(Boolean),
      score: o.score,
    }));
  }

  private competitorLines(reportJson: string): string[] {
    const parsed = competitorReportSchema.safeParse(parseJsonSafe(reportJson, null));
    if (!parsed.success) return [];
    const lines: string[] = [];
    for (const p of parsed.data.profiles) {
      const caps = p.capabilities
        .slice(0, 8)
        .map((c) => `${c.name}=${c.status}`)
        .join(", ");
      lines.push(`- ${p.company}${p.product ? ` (${p.product})` : ""}${caps ? ` — ${caps}` : ""}`);
    }
    return lines;
  }

  private async recordLink(
    artifactId: string,
    sessionId: string,
    workflow: string,
    findingIds: string[],
    userId: string,
  ): Promise<void> {
    await prisma.researchArtifactLink.create({
      data: {
        artifactId,
        sessionId,
        workflow,
        findingIdsJson: JSON.stringify(findingIds),
        createdBy: userId,
      },
    });
  }

  private async createDocumentOutput(
    userId: string,
    session: SessionRow,
    workflow: string,
    doc: WorkflowDocument,
    findings: WorkflowFinding[],
  ): Promise<ResearchArtifactOutput> {
    const created = await this.documents.createDocument(userId, session.projectId, {
      documentType: doc.documentType,
      title: doc.title,
      content: doc.content,
    });
    await this.recordLink(
      created.artifactId,
      session.id,
      workflow,
      findings.map((f) => f.id),
      userId,
    );
    return {
      kind: "DOCUMENT",
      id: created.id,
      artifactId: created.artifactId,
      title: created.title,
      entityType: null,
    };
  }

  async createArtifacts(
    userId: string,
    sessionId: string,
    input: CreateResearchArtifactsRequestInput,
  ): Promise<CreateResearchArtifactsResponse> {
    const { session, project } = await this.loadSession(userId, sessionId);
    const findings = await this.loadFindings(session.id, input.findingIds);
    const outputs: ResearchArtifactOutput[] = [];

    switch (input.workflow) {
      case "MARKET_DOCUMENT": {
        outputs.push(
          await this.createDocumentOutput(
            userId,
            session,
            input.workflow,
            marketDocument(session.id, session.question, findings),
            findings,
          ),
        );
        break;
      }
      case "COMPETITOR_MATRIX": {
        const row = await this.latestAnalysis(session.id, "COMPETITOR");
        const lines = row ? this.competitorLines(row.reportJson) : [];
        outputs.push(
          await this.createDocumentOutput(
            userId,
            session,
            input.workflow,
            competitorMatrix(session.id, lines, findings),
            findings,
          ),
        );
        break;
      }
      case "OPPORTUNITY_MAP": {
        const opps = await this.loadOpportunities(session.id);
        outputs.push(
          await this.createDocumentOutput(
            userId,
            session,
            input.workflow,
            opportunityMap(session.id, opps, findings),
            findings,
          ),
        );
        break;
      }
      case "PRODUCT_BRIEFS": {
        const ranked = rankOpportunities(await this.loadOpportunities(session.id)).slice(
          0,
          input.topN ?? 3,
        );
        if (ranked.length === 0) {
          throw new BadRequestException(
            "No opportunities to brief yet; run opportunity analysis first.",
          );
        }
        for (const opp of ranked) {
          outputs.push(
            await this.createDocumentOutput(
              userId,
              session,
              input.workflow,
              productBrief(session.id, opp, findings),
              findings,
            ),
          );
        }
        break;
      }
      case "TECHNICAL_PROPOSAL": {
        const row = await this.latestAnalysis(session.id, "TECHNICAL");
        const lines = row ? summarizeAnalysis("TECHNICAL", row.reportJson) : [];
        outputs.push(
          await this.createDocumentOutput(
            userId,
            session,
            input.workflow,
            technicalProposal(session.id, lines, findings),
            findings,
          ),
        );
        break;
      }
      case "EXECUTIVE_OUTLINE": {
        outputs.push(
          await this.createDocumentOutput(
            userId,
            session,
            input.workflow,
            executiveOutline(session.id, session.question, findings),
            findings,
          ),
        );
        break;
      }
      case "ROADMAP_CANDIDATES": {
        const opps = rankOpportunities(await this.loadOpportunities(session.id));
        const artifact = await this.artifacts.createArtifact(userId, session.projectId, {
          type: "ROADMAP",
          title: "Roadmap candidates (research draft)",
          contentFormat: "TEXT",
          content: roadmapCandidatesText(session.id, opps, findings),
          status: "DRAFT",
        });
        await this.recordLink(
          artifact.id,
          session.id,
          input.workflow,
          findings.map((f) => f.id),
          userId,
        );
        outputs.push({
          kind: "ARTIFACT",
          id: artifact.id,
          artifactId: artifact.id,
          title: artifact.title,
          entityType: "ROADMAP",
        });
        break;
      }
      case "CANDIDATE_REQUIREMENTS": {
        const supported = findings.filter((f) => f.status === "SUPPORTED");
        const basis = supported.length > 0 ? supported : findings;
        if (basis.length === 0) {
          throw new BadRequestException("No findings to turn into candidate requirements yet.");
        }
        for (const f of basis) {
          const entity = await this.brain.createEntity(userId, session.projectId, {
            type: "REQUIREMENT",
            title: f.statement.slice(0, 140),
            status: "DRAFT",
            payload: {
              statement: `Candidate requirement from research finding ${f.id} [${f.status}]: ${f.statement}`,
            },
          });
          outputs.push({
            kind: "ENTITY",
            id: entity.id,
            artifactId: null,
            title: entity.title,
            entityType: "REQUIREMENT",
          });
        }
        break;
      }
    }

    await writeAudit(userId, "research.artifacts.created", session.id, project.workspaceId, {
      sessionId: session.id,
      workflow: input.workflow,
      outputCount: outputs.length,
    });
    return { workflow: input.workflow, outputs };
  }
}
