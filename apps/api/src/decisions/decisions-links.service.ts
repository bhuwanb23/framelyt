import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CreateDecisionLinkInput,
  DecisionLinksView,
  DecisionLite,
  MissingLinks,
  RelatedDecision,
  SupersessionChain,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RelationshipsService } from "../relationships/relationships.service.js";
import { DecisionsService } from "./decisions.service.js";

/**
 * Stage 3.11.10 decision relationship intelligence: link CRUD over
 * the Relationship engine (its pair validation + audit stay
 * authoritative), supersession traversal, related-decision
 * discovery, and missing-link detection.
 */

@Injectable()
export class DecisionsLinksService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DecisionsService) private readonly decisions: DecisionsService,
    @Inject(RelationshipsService) private readonly graph: RelationshipsService,
  ) {}

  private lite(
    id: string,
    byId: Map<string, { decisionKey: string | null; title: string; status: string }>,
  ): DecisionLite {
    const d = byId.get(id);
    return {
      id,
      decisionKey: d?.decisionKey ?? null,
      title: d?.title ?? id,
      status: d?.status ?? "UNKNOWN",
    };
  }

  private async decisionIndex(projectId: string) {
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "DECISION" },
      select: { id: true, title: true, payloadJson: true },
      take: 1000,
    });
    const byId = new Map<string, { decisionKey: string | null; title: string; status: string }>();
    for (const r of rows) {
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(r.payloadJson) as Record<string, unknown>;
      } catch {
        payload = {};
      }
      const legacy = payload.decisionStatus === "ACCEPTED" ? "APPROVED" : payload.decisionStatus;
      byId.set(r.id, {
        decisionKey: typeof payload.decisionKey === "string" ? payload.decisionKey : null,
        title: r.title,
        status:
          typeof payload.lifecycleStatus === "string"
            ? payload.lifecycleStatus
            : typeof legacy === "string"
              ? legacy
              : "DRAFT",
      });
    }
    return byId;
  }

  async createLink(userId: string, decisionId: string, input: CreateDecisionLinkInput) {
    // getDecision enforces outsider-404 before the graph mutates.
    await this.decisions.getDecision(userId, decisionId);
    return this.graph.createRelationship(userId, decisionId, {
      targetId: input.targetId,
      type: input.type,
      verificationStatus: "UNVERIFIED",
      explanation: input.explanation,
    });
  }

  async listLinks(userId: string, decisionId: string): Promise<DecisionLinksView> {
    await this.decisions.getDecision(userId, decisionId);
    const [outgoing, incoming] = await Promise.all([
      this.graph.listOutgoing(userId, decisionId),
      this.graph.listIncoming(userId, decisionId),
    ]);
    return { decisionId, outgoing, incoming };
  }

  async supersessionChain(userId: string, decisionId: string): Promise<SupersessionChain> {
    const dto = await this.decisions.getDecision(userId, decisionId);
    const projectId = (
      await prisma.productEntity.findUnique({
        where: { id: decisionId },
        select: { projectId: true },
      })
    )?.projectId;
    if (!projectId) return { decisionId, ancestors: [], successors: [] };
    const byId = await this.decisionIndex(projectId);

    const edges = await prisma.relationship.findMany({
      where: { type: "SUPERSEDES", sourceId: { in: [...byId.keys()] } },
      select: { sourceId: true, targetId: true },
      take: 2000,
    });
    const walk = (start: string, dir: "out" | "in"): string[] => {
      const seen = new Set<string>([start]);
      const order: string[] = [];
      let frontier = [start];
      for (let depth = 0; depth < 10 && frontier.length > 0; depth++) {
        const next: string[] = [];
        for (const edge of edges) {
          const from = dir === "out" ? edge.sourceId : edge.targetId;
          const to = dir === "out" ? edge.targetId : edge.sourceId;
          if (frontier.includes(from) && !seen.has(to)) {
            seen.add(to);
            next.push(to);
            order.push(to);
          }
        }
        frontier = next;
      }
      return order;
    };

    return {
      decisionId: dto.id,
      ancestors: walk(decisionId, "out").map((id) => this.lite(id, byId)),
      successors: walk(decisionId, "in").map((id) => this.lite(id, byId)),
    };
  }

  async related(userId: string, decisionId: string): Promise<RelatedDecision[]> {
    await this.decisions.getDecision(userId, decisionId);
    const projectId = (
      await prisma.productEntity.findUnique({
        where: { id: decisionId },
        select: { projectId: true },
      })
    )?.projectId;
    if (!projectId) return [];
    const byId = await this.decisionIndex(projectId);
    const decisionIds = [...byId.keys()];

    const incident = await prisma.relationship.findMany({
      where: { OR: [{ sourceId: decisionId }, { targetId: decisionId }] },
      select: { sourceId: true, targetId: true, type: true },
      take: 500,
    });
    // Entities (non-decision or decision) that D is linked to.
    const dNeighbors = new Set(
      incident.flatMap((e) => [e.sourceId, e.targetId]).filter((id) => id !== decisionId),
    );
    const supersessionNeighbors = new Set(
      incident
        .filter((e) => e.type === "SUPERSEDES")
        .flatMap((e) => [e.sourceId, e.targetId])
        .filter((id) => id !== decisionId),
    );

    // All edges touching D's neighbors: candidate C shares neighbor E
    // when C—E edge exists.
    const scores = new Map<string, { shared: Set<string>; viaSupersession: boolean }>();
    const ensure = (id: string) => {
      let entry = scores.get(id);
      if (!entry) {
        entry = { shared: new Set(), viaSupersession: supersessionNeighbors.has(id) };
        scores.set(id, entry);
      }
      return entry;
    };
    for (const id of supersessionNeighbors) ensure(id);

    if (dNeighbors.size > 0) {
      const neighborIds = [...dNeighbors];
      const edges = await prisma.relationship.findMany({
        where: {
          OR: [{ sourceId: { in: neighborIds } }, { targetId: { in: neighborIds } }],
        },
        select: { sourceId: true, targetId: true },
        take: 2000,
      });
      for (const edge of edges) {
        for (const [maybeCandidate, maybeNeighbor] of [
          [edge.sourceId, edge.targetId],
          [edge.targetId, edge.sourceId],
        ] as const) {
          if (maybeCandidate === decisionId) continue;
          if (!byId.has(maybeCandidate)) continue;
          if (!dNeighbors.has(maybeNeighbor)) continue;
          ensure(maybeCandidate).shared.add(maybeNeighbor);
        }
      }
    }

    return [...scores.entries()]
      .filter(([, v]) => v.shared.size > 0 || v.viaSupersession)
      .sort((a, b) => b[1].shared.size - a[1].shared.size || a[0].localeCompare(b[0]))
      .slice(0, 20)
      .map(([id, v]) => ({
        decision: this.lite(id, byId),
        sharedEntityIds: [...v.shared].sort(),
        viaSupersession: v.viaSupersession,
      }));
  }

  async missingLinks(userId: string, projectId: string): Promise<MissingLinks> {
    await this.authz.assertProjectAccess(userId, projectId);
    const byId = await this.decisionIndex(projectId);
    const ids = [...byId.keys()];

    const linked = new Set<string>();
    if (ids.length > 0) {
      const edges = await prisma.relationship.findMany({
        where: { OR: [{ sourceId: { in: ids } }, { targetId: { in: ids } }] },
        select: { sourceId: true, targetId: true },
        take: 2000,
      });
      for (const e of edges) {
        linked.add(e.sourceId);
        linked.add(e.targetId);
      }
    }

    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "DECISION", id: { in: ids } },
      select: { id: true, payloadJson: true },
      take: 1000,
    });
    const unlinkedApproved: DecisionLite[] = [];
    const decisionsWithoutSelectedAlternative: DecisionLite[] = [];
    for (const r of rows) {
      const info = byId.get(r.id);
      if (!info || info.status !== "APPROVED") continue;
      if (!linked.has(r.id)) unlinkedApproved.push(this.lite(r.id, byId));
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(r.payloadJson) as Record<string, unknown>;
      } catch {
        payload = {};
      }
      const alts = Array.isArray(payload.alternatives) ? payload.alternatives : [];
      if (alts.length > 0 && !payload.selectedAlternativeId) {
        decisionsWithoutSelectedAlternative.push(this.lite(r.id, byId));
      }
    }
    const byKey = (a: DecisionLite, b: DecisionLite) => a.id.localeCompare(b.id);
    return {
      projectId,
      unlinkedApproved: unlinkedApproved.sort(byKey),
      decisionsWithoutSelectedAlternative: decisionsWithoutSelectedAlternative.sort(byKey),
    };
  }
}
