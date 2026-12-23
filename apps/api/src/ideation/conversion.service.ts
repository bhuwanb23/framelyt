import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  generatedOutputToProseMirrorDocString,
  IDEATION_EVENT,
  type Concept,
  type ConvertApplyInput,
  type ConvertPreview,
  type ConvertResult,
  type ConvertSection,
  type ConvertTarget,
} from "@onesource/shared";
import { ArtifactsService } from "../artifacts/artifacts.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { DocumentsService } from "../documents/documents.service.js";
import { ProductBrainService } from "../product-brain/product-brain.service.js";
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

function bullets(items: string[]): string[] {
  return items.length > 0 ? items.map((item) => `• ${item}`) : ["(none recorded yet)"];
}

/**
 * Stage 3.7.16: concept → artifact conversion. Assembly is deterministic
 * (concept fields → sections/requirements), so the preview shows exactly
 * what apply persists; provenance is stamped on the concept afterwards.
 * Targets: product-brief Document, REQUIREMENT brain entities, ROADMAP
 * artifact with candidates.
 */
@Injectable()
export class ConversionService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(ProductBrainService) private readonly brain: ProductBrainService,
    @Inject(ArtifactsService) private readonly artifacts: ArtifactsService,
  ) {}

  private async loadConcept(userId: string, conceptId: string, write: boolean) {
    const row = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!row) throw new NotFoundException("Concept not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "convert concepts");
    return { row, project, concept: toConceptDto(row as never) };
  }

  private sectionsFor(concept: Concept): ConvertSection[] {
    return [
      { heading: "Problem", level: 2, paragraphs: [concept.problem] },
      {
        heading: "Target users",
        level: 2,
        paragraphs: [concept.targetUsers || "(not specified yet)"],
      },
      { heading: "Proposed solution", level: 2, paragraphs: [concept.solution] },
      {
        heading: "Value proposition",
        level: 2,
        paragraphs: [concept.valueProposition || "(not specified yet)"],
      },
      { heading: "Key capabilities", level: 2, paragraphs: bullets(concept.capabilities) },
      {
        heading: "Differentiation",
        level: 2,
        paragraphs: [concept.differentiation || "(not specified yet)"],
      },
      { heading: "Risks", level: 2, paragraphs: bullets(concept.risks) },
      { heading: "Open questions", level: 2, paragraphs: bullets(concept.openQuestions) },
      {
        heading: "Evidence",
        level: 2,
        paragraphs:
          concept.evidence.length > 0
            ? concept.evidence.map((e) => `• [${e.kind}] ${e.label}`)
            : ["(no evidence attached yet)"],
      },
    ];
  }

  private requirementsFor(concept: Concept): ConvertPreview["requirements"] {
    // One REQUIREMENT candidate per capability; fall back to the solution itself.
    const statements = concept.capabilities.length > 0 ? concept.capabilities : [concept.solution];
    return statements.slice(0, 24).map((statement) => ({
      title: statement.length > 90 ? `${statement.slice(0, 87)}…` : statement,
      statement: `Users of ${concept.title} shall be able to: ${statement} — toward: ${concept.valueProposition || concept.solution.slice(0, 200)}`,
    }));
  }

  private buildPreview(concept: Concept, target: ConvertTarget): ConvertPreview {
    const title =
      target === "DOCUMENT"
        ? `Product brief: ${concept.title}`
        : target === "REQUIREMENTS"
          ? `Requirements from ${concept.title}`
          : `Roadmap candidates: ${concept.title}`;
    return {
      target,
      title,
      sections: this.sectionsFor(concept),
      requirements: this.requirementsFor(concept),
      summary:
        target === "DOCUMENT"
          ? `A product-brief document assembled from the concept's structured fields.`
          : target === "REQUIREMENTS"
            ? `REQUIREMENT entities (Product Brain, DRAFT) drafted from key capabilities.`
            : `A ROADMAP artifact listing this concept's capability candidates for roadmap planning.`,
    };
  }

  async preview(userId: string, conceptId: string, target: ConvertTarget): Promise<ConvertPreview> {
    const { concept } = await this.loadConcept(userId, conceptId, false);
    return this.buildPreview(concept, target);
  }

  async apply(userId: string, conceptId: string, input: ConvertApplyInput): Promise<ConvertResult> {
    const { row, concept, project } = await this.loadConcept(userId, conceptId, true);
    const preview = this.buildPreview(concept, input.target);
    const title = input.title?.trim() || preview.title;
    let artifactId: string | null = null;
    const entityIds: string[] = [];

    if (input.target === "DOCUMENT") {
      const content = generatedOutputToProseMirrorDocString(preview.sections, randomUUID);
      const doc = await this.documents.createDocument(userId, concept.projectId, {
        title,
        content,
        documentType: "PRODUCT_BRIEF",
      });
      artifactId = doc.artifactId;
    } else if (input.target === "REQUIREMENTS") {
      // 3.8.18: stamp the requirement side too — the concept already records
      // ENTITY evidence refs below; this SourceReference makes the link
      // traceable from the requirement (traceability matrix, exports).
      const excerpt = (concept.valueProposition || concept.solution || "").slice(0, 1000);
      for (const req of preview.requirements) {
        const entity = await this.brain.createEntity(userId, concept.projectId, {
          type: "REQUIREMENT",
          title: req.title,
          payload: { statement: req.statement },
          status: "DRAFT",
        });
        entityIds.push(entity.id);
        await prisma.sourceReference.create({
          data: {
            entityId: entity.id,
            sourceId: null,
            sourceLocation: `Ideation concept: ${concept.title}`,
            excerpt: excerpt || null,
            verificationStatus: excerpt ? "SUPPORTED" : "UNVERIFIED",
            createdBy: userId,
          },
        });
      }
    } else {
      const artifact = await this.artifacts.createArtifact(userId, concept.projectId, {
        type: "ROADMAP",
        title,
        contentFormat: "JSON",
        content: JSON.stringify({
          sourceConceptId: concept.id,
          candidates: preview.requirements.map((r) => ({
            title: r.title,
            statement: r.statement,
          })),
        }),
        status: "DRAFT",
      });
      artifactId = artifact.id;
    }

    const priorEvidence = Array.isArray(row.evidence)
      ? (row.evidence as Concept["evidence"])
      : typeof row.evidence === "string"
        ? (JSON.parse(row.evidence) as Concept["evidence"])
        : [];
    await prisma.concept.update({
      where: { id: row.id },
      data: {
        convertedArtifactId: artifactId ?? concept.convertedArtifactId,
        evidence: JSON.stringify([
          ...priorEvidence,
          ...(artifactId
            ? [
                {
                  kind: "ARTIFACT" as const,
                  refId: artifactId,
                  label: title,
                  attachedAt: new Date().toISOString(),
                },
              ]
            : []),
          ...entityIds.map((id) => ({
            kind: "ENTITY" as const,
            refId: id,
            label: title,
            attachedAt: new Date().toISOString(),
          })),
        ]),
        version: { increment: 1 },
      },
    });
    await writeAudit(userId, IDEATION_EVENT.ideaConverted, "concept", row.id, project.workspaceId, {
      target: input.target,
      artifactId,
      entityIds,
    });
    return {
      target: input.target,
      artifactId,
      entityIds,
      conceptId: concept.id,
      convertedAt: new Date().toISOString(),
    };
  }
}
