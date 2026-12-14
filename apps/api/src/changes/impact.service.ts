import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { ImpactItem, ImpactReport } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Phase 2.10.3/2.10.4 impact analysis (read-only, on demand).
 * Walks the 2.9 graph in both directions. Skips ARCHIVED nodes.
 * Every result is inferred: certain is always false.
 * Artifacts appear only when their current text matches the entity id or title.
 */

const DEPENDENCY_TYPES = new Set([
  "DEPENDS_ON",
  "BLOCKS",
  "IMPLEMENTS",
  "SUPERSEDES",
  "DERIVED_FROM",
  "SUPPORTED_BY",
]);

@Injectable()
export class ImpactService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async analyse(
    userId: string,
    entityId: string,
    input: { maxDepth?: number; changedFields?: string[] },
  ): Promise<ImpactReport> {
    const entity = await prisma.productEntity.findUnique({ where: { id: entityId } });
    if (!entity) throw new NotFoundException("Entity not found");
    await this.authz.assertEntityAccess(userId, entity);
    const maxDepth = input.maxDepth ?? 3;

    const items: ImpactItem[] = [];
    const seen = new Set<string>([entityId]);
    let frontier: { id: string; depth: number; via: string | null }[] = [
      { id: entityId, depth: 0, via: null },
    ];

    while (frontier.length > 0) {
      const next: typeof frontier = [];
      for (const node of frontier) {
        if (node.depth >= maxDepth) continue;
        const edges = await prisma.relationship.findMany({
          where: { OR: [{ sourceId: node.id }, { targetId: node.id }] },
          include: {
            source: { select: { id: true, type: true, title: true, status: true } },
            target: { select: { id: true, type: true, title: true, status: true } },
          },
        });
        for (const edge of edges) {
          const other = edge.sourceId === node.id ? edge.target : edge.source;
          if (other.status === "ARCHIVED") continue;
          if (seen.has(other.id)) continue;
          seen.add(other.id);
          const depth = node.depth + 1;
          const isDependencyEdge = DEPENDENCY_TYPES.has(edge.type);
          const isReferenceEdge = edge.type === "REFERENCES" || edge.type === "RELATES_TO";
          let category: ImpactItem["category"];
          let reason: string;
          if (edge.verificationStatus === "CONTRADICTED") {
            category = "POTENTIAL_CONFLICT";
            reason = `Linked by ${edge.type}, and that link is marked CONTRADICTED.`;
          } else if (isDependencyEdge && depth === 1) {
            category = "DIRECT_DEPENDENCY";
            reason = `Directly linked by ${edge.type}. This inferred link may be affected.`;
          } else if (isDependencyEdge) {
            category = "INDIRECT_DEPENDENCY";
            reason = `Linked at depth ${depth} by ${edge.type}. Check for effects.`;
          } else if (isReferenceEdge) {
            category = "REFERENCED_CONTENT";
            reason = `Only referenced by ${edge.type}. Content may mention this entity.`;
          } else {
            category = "REQUIRES_REVIEW";
            reason = `Connected by ${edge.type} at depth ${depth}. Review for effects.`;
          }
          items.push({
            kind: "ENTITY",
            id: other.id,
            type: other.type,
            title: other.title,
            category,
            depth,
            via: edge.type,
            reason,
            certain: false,
          });
          next.push({ id: other.id, depth, via: edge.type });
        }
      }
      frontier = next;
    }

    // Artifacts: text match on entity id or title (case-insensitive).
    const revisions = await prisma.artifactRevision.findMany({
      where: { artifact: { projectId: entity.projectId } },
      include: {
        artifact: { select: { id: true, type: true, title: true, currentVersion: true } },
      },
    });
    const titleNeedle = entity.title.trim().toLowerCase();
    const seenArtifacts = new Set<string>();
    for (const revision of revisions) {
      if (revision.version !== revision.artifact.currentVersion) continue;
      if (seenArtifacts.has(revision.artifact.id)) continue;
      const text = revision.content.toLowerCase();
      const hitById = text.includes(entity.id.toLowerCase());
      const hitByTitle = titleNeedle.length > 0 && text.includes(titleNeedle);
      if (!hitById && !hitByTitle) continue;
      seenArtifacts.add(revision.artifact.id);
      items.push({
        kind: "ARTIFACT",
        id: revision.artifact.id,
        type: revision.artifact.type,
        title: revision.artifact.title,
        category: "REQUIRES_REVIEW",
        depth: 1,
        via: null,
        reason: hitById
          ? "Artifact text contains this entity id. Review for stale content."
          : "Artifact text contains this entity title. Review for stale content.",
        certain: false,
      });
    }

    items.sort((a, b) => a.depth - b.depth || a.title.localeCompare(b.title));
    return {
      entityId,
      maxDepth,
      changedFields: input.changedFields ?? [],
      items,
      note: "Potential impacts are inferred from links and text mentions. They are not guaranteed facts.",
    };
  }
}
