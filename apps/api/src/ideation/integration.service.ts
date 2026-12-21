import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  IDEATION_EVENT,
  tplConn,
  tplDoc,
  tplNode,
  type AttachEvidenceInput,
  type Concept,
  type ConceptEvidenceRef,
  type EvidenceHealthItem,
  type LaunchResearchInput,
  type RemoveEvidenceInput,
  type VisualizeConceptInput,
} from "@onesource/shared";
import { CanvasService } from "../canvas/canvas.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { ResearchService } from "../research/research.service.js";
import { toConceptDto } from "./ideation.mappers.js";

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: { action, entity, entityId, workspaceId, actorId, metadata: JSON.stringify(metadata) },
  });
}

function asEvidence(value: unknown): ConceptEvidenceRef[] {
  if (Array.isArray(value)) return value as ConceptEvidenceRef[];
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as ConceptEvidenceRef[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function trunc(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

interface ResolvedTarget {
  label: string;
  updatedAt: Date | null;
}

/**
 * Stage 3.7.14–3.7.15: canvas + Product Brain/Research integration.
 * Evidence links are deterministic references validated at attach time;
 * staleness is computed at read time (no background scan). Visualization
 * builds a real canvas through the 3.6 create path.
 */
@Injectable()
export class IntegrationService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(CanvasService) private readonly canvases: CanvasService,
    @Inject(ResearchService) private readonly research: ResearchService,
  ) {}

  private async loadConcept(userId: string, conceptId: string, write: boolean) {
    const row = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!row) throw new NotFoundException("Concept not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify concepts");
    return { row, project, concept: toConceptDto(row as never) };
  }

  private async loadIdea(userId: string, ideaId: string, write: boolean) {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, idea.projectId);
    if (write) this.authz.assertRole(role, "member", "modify concepts");
    return { idea, project };
  }

  /** Resolve an evidence target inside the project; null when missing/foreign. */
  private async resolveTarget(
    projectId: string,
    ref: Pick<ConceptEvidenceRef, "kind" | "refId">,
  ): Promise<ResolvedTarget | null> {
    switch (ref.kind) {
      case "ENTITY": {
        const entity = await prisma.productEntity.findUnique({ where: { id: ref.refId } });
        if (!entity || entity.projectId !== projectId) return null;
        return { label: entity.title, updatedAt: entity.updatedAt };
      }
      case "FINDING": {
        const finding = await prisma.researchFinding.findUnique({
          where: { id: ref.refId },
          include: { session: true },
        });
        if (!finding || finding.session.projectId !== projectId) return null;
        return { label: trunc(finding.statement, 80), updatedAt: finding.updatedAt };
      }
      case "SOURCE": {
        const source = await prisma.researchSource.findUnique({
          where: { id: ref.refId },
          include: { session: true },
        });
        if (!source || source.session.projectId !== projectId) return null;
        return { label: source.title, updatedAt: source.retrievedAt };
      }
      case "ARTIFACT":
      case "CANVAS": {
        const artifact = await prisma.artifact.findUnique({ where: { id: ref.refId } });
        if (!artifact || artifact.projectId !== projectId) return null;
        if (ref.kind === "CANVAS" && artifact.type !== "CANVAS" && artifact.type !== "DIAGRAM") {
          return null;
        }
        return { label: artifact.title, updatedAt: artifact.updatedAt };
      }
    }
  }

  async attachEvidence(
    userId: string,
    conceptId: string,
    input: AttachEvidenceInput,
  ): Promise<Concept> {
    const { row, concept } = await this.loadConcept(userId, conceptId, true);
    const target = await this.resolveTarget(concept.projectId, input);
    if (!target) throw new BadRequestException("Evidence target not found in this project");
    const evidence = asEvidence(row.evidence);
    if (evidence.some((e) => e.kind === input.kind && e.refId === input.refId)) {
      throw new BadRequestException("Evidence is already attached to this concept");
    }
    const ref: ConceptEvidenceRef = {
      kind: input.kind,
      refId: input.refId,
      label: input.label?.trim() || trunc(target.label, 240),
      ...(input.note ? { note: input.note } : {}),
      attachedAt: new Date().toISOString(),
    };
    const updated = await prisma.concept.update({
      where: { id: row.id },
      data: { evidence: JSON.stringify([...evidence, ref]), version: { increment: 1 } },
    });
    return toConceptDto(updated as never);
  }

  async removeEvidence(
    userId: string,
    conceptId: string,
    input: RemoveEvidenceInput,
  ): Promise<Concept> {
    const { row } = await this.loadConcept(userId, conceptId, true);
    const evidence = asEvidence(row.evidence).filter(
      (e) => !(e.kind === input.kind && e.refId === input.refId),
    );
    const updated = await prisma.concept.update({
      where: { id: row.id },
      data: { evidence: JSON.stringify(evidence), version: { increment: 1 } },
    });
    return toConceptDto(updated as never);
  }

  /** Deterministic evidence health: FRESH | STALE (target changed since attach) | BROKEN (gone). */
  async evidenceHealth(userId: string, conceptId: string): Promise<EvidenceHealthItem[]> {
    const { row, concept } = await this.loadConcept(userId, conceptId, false);
    const items: EvidenceHealthItem[] = [];
    for (const ref of asEvidence(row.evidence)) {
      const target = await this.resolveTarget(concept.projectId, ref);
      if (!target) {
        items.push({
          ref,
          status: "BROKEN",
          detail: "Evidence target no longer exists in this project.",
        });
        continue;
      }
      const attachedAt = ref.attachedAt ? new Date(ref.attachedAt).getTime() : null;
      if (attachedAt !== null && target.updatedAt && target.updatedAt.getTime() > attachedAt) {
        items.push({
          ref,
          status: "STALE",
          detail: `Target changed on ${target.updatedAt.toISOString()} after this link was attached.`,
        });
      } else {
        items.push({ ref, status: "FRESH", detail: "Target unchanged since attach." });
      }
    }
    return items;
  }

  /** 3.7.14: visualize a concept as a mind map / opportunity tree canvas. */
  async visualizeConcept(
    userId: string,
    conceptId: string,
    input: VisualizeConceptInput,
  ): Promise<{ artifactId: string; canvasId: string; concept: Concept }> {
    const { row, concept, project } = await this.loadConcept(userId, conceptId, true);
    const center = tplNode("idea-center", trunc(concept.title, 80), "CUSTOM");
    const facets: Array<[string, string]> = [
      ["idea-problem", `Problem: ${trunc(concept.problem, 64)}`],
      ["idea-users", `Users: ${trunc(concept.targetUsers || "—", 64)}`],
      ["idea-value", `Value: ${trunc(concept.valueProposition || "—", 64)}`],
      ["idea-caps", `Capabilities (${concept.capabilities.length})`],
      ["idea-risks", `Risks: ${trunc(concept.risks.slice(0, 2).join("; ") || "—", 64)}`],
      [
        "idea-questions",
        `Questions: ${trunc(concept.openQuestions.slice(0, 2).join("; ") || "—", 64)}`,
      ],
    ];
    const elements = [
      center,
      ...facets.map(([id, label]) => tplNode(id, label)),
      ...concept.capabilities.slice(0, 6).map((cap, i) => tplNode(`idea-cap-${i}`, trunc(cap, 60))),
    ];
    const connections = [
      ...facets.map(([id], i) => tplConn(`idea-e${i + 1}`, "idea-center", id)),
      ...concept.capabilities
        .slice(0, 6)
        .map((_, i) => tplConn(`idea-ce${i + 1}`, "idea-caps", `idea-cap-${i}`)),
    ];
    const document = tplDoc(elements, connections, "RADIAL");
    const created = await this.canvases.createCanvas(userId, concept.projectId, {
      title: `${concept.title} — ${input.canvasType === "MIND_MAP" ? "Mind map" : "Opportunity tree"}`,
      canvasType: input.canvasType,
      document,
    });
    const updated = await prisma.concept.update({
      where: { id: row.id },
      data: {
        canvasArtifactId: created.artifactId,
        evidence: JSON.stringify([
          ...asEvidence(row.evidence),
          {
            kind: "CANVAS",
            refId: created.artifactId,
            label: trunc(concept.title, 240),
            attachedAt: new Date().toISOString(),
          } satisfies ConceptEvidenceRef,
        ]),
        version: { increment: 1 },
      },
    });
    await writeAudit(
      userId,
      IDEATION_EVENT.conceptGenerated,
      "concept",
      row.id,
      project.workspaceId,
      {
        source: "visualize",
        canvasArtifactId: created.artifactId,
      },
    );
    return {
      artifactId: created.artifactId,
      canvasId: created.id,
      concept: toConceptDto(updated as never),
    };
  }

  /** 3.7.15: launch a research session from an idea (existing Research Studio session). */
  async launchResearchSession(
    userId: string,
    ideaId: string,
    input: LaunchResearchInput,
  ): Promise<{ sessionId: string; title: string }> {
    const { idea, project } = await this.loadIdea(userId, ideaId, true);
    const question =
      input.question?.trim() ||
      `What evidence supports or challenges this idea: ${idea.title}? ${trunc(idea.rawDescription, 400)}`;
    const detail = await this.research.createSession(userId, idea.projectId, {
      title: `Research for: ${trunc(idea.title, 80)}`,
      question,
      capability: "PRODUCT_DISCOVERY",
    });
    await writeAudit(userId, "research.launched_from_idea", "idea", idea.id, project.workspaceId, {
      sessionId: detail.id,
    });
    return { sessionId: detail.id, title: detail.title };
  }
}
