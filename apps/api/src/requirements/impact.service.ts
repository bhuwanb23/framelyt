import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  ImpactAffectedItem,
  ImpactAnalysis,
  ImpactPreviewInput,
  RequirementFieldDiff,
  RequirementImpactCategory,
} from "@onesource/shared";
import {
  parsePayload,
  toRequirementDto,
  type RequirementEntityRow,
} from "./requirements.mappers.js";
import { RequirementsService } from "./requirements.service.js";

// Stage 3.8.17: Living Requirements impact analysis. Given a proposed patch,
// produces the field diff plus every linked artifact (relationships both
// directions, parent/children, evidence sources) classified by impact.
// Preview-only by construction: this service writes nothing except an audit
// event — approved documents/diagrams/tasks are never silently rewritten.

const RELATION_CATEGORY: Record<string, RequirementImpactCategory> = {
  SUPERSEDES: "DIRECT_REFERENCE",
  IMPLEMENTS: "DIRECT_REFERENCE",
  REFINES: "DIRECT_REFERENCE",
  DEPENDS_ON: "DEPENDENCY_IMPACT",
  BLOCKS: "DEPENDENCY_IMPACT",
  RELATES_TO: "DEPENDENCY_IMPACT",
  CONFLICTS_WITH: "POSSIBLE_CONTRADICTION",
};

const SUGGESTIONS: Record<RequirementImpactCategory, string> = {
  DIRECT_REFERENCE:
    "Review this artifact against the changed requirement; update or re-approve it if the change affects it.",
  DEPENDENCY_IMPACT: "Check whether this dependency still holds under the changed requirement.",
  POSSIBLE_CONTRADICTION:
    "The changed wording may contradict this item — resolve the conflict explicitly.",
  STALE: "This artifact is archived; remove the link or restore and review it.",
  REVIEW_REQUIRED: "No field-level relationship classifies this link; a human should review it.",
};

@Injectable()
export class ImpactService {
  constructor(@Inject(RequirementsService) private readonly requirements: RequirementsService) {}

  async previewImpact(
    userId: string,
    entityId: string,
    input: ImpactPreviewInput,
  ): Promise<ImpactAnalysis> {
    const req = await this.requirements.getRequirement(userId, entityId);
    const patch = input.patch ?? {};
    const changes: RequirementFieldDiff[] = [];
    const compare = (field: string, before: unknown, after: unknown) => {
      if (after !== undefined && JSON.stringify(before) !== JSON.stringify(after)) {
        changes.push({ field, before, after });
      }
    };
    compare("title", req.title, patch.title);
    compare("statement", req.description, patch.description);
    compare("rationale", req.rationale, patch.rationale);
    compare("scope", req.scope, patch.scope);

    const items: ImpactAffectedItem[] = [];
    const seen = new Set<string>();
    const add = (item: ImpactAffectedItem) => {
      const k = item.entityId ?? `${item.entityType}:${item.title}`;
      if (seen.has(k)) return;
      seen.add(k);
      items.push(item);
    };

    // Counterpart rows for relationship targets/sources.
    const edges = await prisma.relationship.findMany({
      where: { OR: [{ sourceId: entityId }, { targetId: entityId }] },
      select: { sourceId: true, targetId: true, type: true },
      take: 200,
    });
    const otherIds = [
      ...new Set(edges.map((e) => (e.sourceId === entityId ? e.targetId : e.sourceId))),
    ];
    const otherRows = (otherIds.length
      ? await prisma.productEntity.findMany({
          where: { id: { in: otherIds } },
        })
      : []) as unknown as Array<RequirementEntityRow & { type: string }>;
    const otherById = new Map(otherRows.map((r) => [r.id, r]));

    for (const e of edges) {
      const outgoing = e.sourceId === entityId;
      const otherId = outgoing ? e.targetId : e.sourceId;
      const other = otherById.get(otherId);
      if (!other) continue;
      const isReq = other.type === "REQUIREMENT";
      const key = isReq ? toRequirementDto(other).key : null;
      const category: RequirementImpactCategory =
        other.status === "ARCHIVED" ? "STALE" : (RELATION_CATEGORY[e.type] ?? "REVIEW_REQUIRED");
      add({
        category,
        entityId: other.id,
        entityType: other.type,
        title: other.title,
        key,
        relation: `${outgoing ? "outgoing" : "incoming"} ${e.type}`,
        suggestion: SUGGESTIONS[category],
      });
    }

    // Parent + children (containment is a direct reference).
    const allRows = (await prisma.productEntity.findMany({
      where: { projectId: req.projectId, type: "REQUIREMENT" },
      take: 500,
    })) as unknown as RequirementEntityRow[];
    for (const row of allRows) {
      if (row.id === entityId) continue;
      if (parsePayload(row.payloadJson).parentId === entityId) {
        const dto = toRequirementDto(row);
        add({
          category: dto.lifecycle === "ARCHIVED" ? "STALE" : "DIRECT_REFERENCE",
          entityId: row.id,
          entityType: "REQUIREMENT",
          title: row.title,
          key: dto.key,
          relation: "child requirement",
          suggestion:
            dto.lifecycle === "ARCHIVED" ? SUGGESTIONS.STALE : SUGGESTIONS.DIRECT_REFERENCE,
        });
      }
    }
    if (req.parentId) {
      const parent = allRows.find((r) => r.id === req.parentId);
      if (parent) {
        const dto = toRequirementDto(parent);
        add({
          category: "DIRECT_REFERENCE",
          entityId: parent.id,
          entityType: "REQUIREMENT",
          title: parent.title,
          key: dto.key,
          relation: "parent requirement",
          suggestion: SUGGESTIONS.DIRECT_REFERENCE,
        });
      }
    }

    // Evidence sources citing this requirement.
    const refs = await prisma.sourceReference.findMany({
      where: { entityId },
      take: 100,
    });
    const sourceIds = [...new Set(refs.map((r) => r.sourceId).filter((x): x is string => !!x))];
    const sources = sourceIds.length
      ? await prisma.productEntity.findMany({ where: { id: { in: sourceIds } } })
      : [];
    const sourceById = new Map(sources.map((s) => [s.id, s]));
    for (const ref of refs) {
      const src = ref.sourceId ? sourceById.get(ref.sourceId) : undefined;
      if (src) {
        add({
          category: src.status === "ARCHIVED" ? "STALE" : "DIRECT_REFERENCE",
          entityId: src.id,
          entityType: src.type,
          title: src.title,
          key: null,
          relation: "evidence source",
          suggestion:
            src.status === "ARCHIVED"
              ? SUGGESTIONS.STALE
              : "Re-check the cited evidence still supports the changed wording.",
        });
      } else {
        add({
          category: "DIRECT_REFERENCE",
          entityId: null,
          entityType: "SOURCE_REFERENCE",
          title: ref.sourceLocation,
          key: null,
          relation: "evidence (unlinked source)",
          suggestion: "Re-check the cited evidence still supports the changed wording.",
        });
      }
    }

    const summary =
      changes.length === 0
        ? `No field changes in this preview. ${items.length} linked artifact(s) listed for review. Nothing was written.`
        : `${changes.length} field change(s) previewed; ${items.length} potentially affected artifact(s) identified. Nothing was written — apply reviewed updates explicitly.`;

    await prisma.auditEvent.create({
      data: {
        action: "requirement.impact_previewed",
        entity: "requirement",
        entityId,
        workspaceId: req.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({ changes: changes.length, affected: items.length }),
      },
    });

    return { requirementId: entityId, requirementKey: req.key, changes, affected: items, summary };
  }
}
