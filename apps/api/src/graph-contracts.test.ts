import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GRAPH_DEPTH,
  GRAPH_EVENT_TYPES,
  MAX_GRAPH_DEPTH,
  graphActorContextSchema,
  graphEdgeProvenanceSchema,
  graphEventTypeSchema,
  graphImpactRequestSchema,
  graphImpactResultSchema,
  graphNodeKindSchema,
  graphPathSchema,
  graphProjectionSchema,
  neighborhoodRequestSchema,
  pathQuerySchema,
  productEntityTypeSchema,
  graphDepthQuerySchema,
  graphKindsQuerySchema,
  graphLimitQuerySchema,
  graphTypesQuerySchema,
  graphBoolQuerySchema,
  graphSearchQuerySchema,
  graphTraceResultSchema,
  graphAnalysisSchema,
  graphImpactReportSchema,
  graphAnswerSchema,
  graphAskSchema,
  graphScenarioRequestSchema,
  graphScenarioResultSchema,
  graphCompareResultSchema,
  graphChangeProposalCreateSchema,
  graphChangeProposalSchema,
  graphProposalDecisionSchema,
  graphProposalApplyReportSchema,
  graphHistoryResultSchema,
  graphFreshnessSchema,
} from "@onesource/shared";
import { TestAiProvider } from "@onesource/ai-core";
import { GraphProjectionService } from "./graph/graph-projection.service.js";
import { GraphQueryService } from "./graph/graph-query.service.js";
import { analyzeGraph } from "./graph/graph-analysis.js";
import { computeImpact } from "./graph/graph-impact.js";
import { computeSuggestions } from "./graph/graph-suggestions.js";
import { applyScenarioOps } from "./graph/graph-scenarios.js";
import { reconstructGraphAsOf } from "./graph/graph-history.service.js";
import { diffProjections } from "./graph/graph-diff.js";
import { isSpecializedKind, projectionToFlow } from "../../web/src/components/ide/graph/graph-flow";
import { graphFocusDetail } from "../../web/src/components/ide/graph/open-in-graph";
import {
  buildExportCsv,
  buildExportJson,
  buildExportSvg,
} from "../../web/src/components/ide/graph/graph-export";
import {
  applyLens,
  parseBookmarks,
  parseSavedViews,
} from "../../web/src/components/ide/graph/graph-lenses";
import { GRAPH_NODE_TYPES } from "../../web/src/components/ide/graph/graph-node-types";
import {
  clearGraphLayoutCache,
  layoutFlowNodes,
} from "../../web/src/components/ide/graph/graph-layout";

// Stage 3.12.8: in-memory @onesource/database fake so findTracePath BFS runs
// against a seeded fixture graph (other suites in this file never touch prisma).
const fakeDb = vi.hoisted(() => ({
  entities: [] as Array<Record<string, unknown>>,
  relationships: [] as Array<Record<string, unknown>>,
  sources: [] as Array<Record<string, unknown>>,
}));
vi.mock("@onesource/database", () => {
  const byId = (id: string) => fakeDb.entities.find((e) => e.id === id);
  return {
    prisma: {
      productEntity: {
        findUnique: async ({ where }: { where: { id: string } }) => byId(where.id) ?? null,
        findMany: async ({ where }: { where?: { id?: { in: string[] } } }) => {
          const ids = where?.id?.in;
          return fakeDb.entities.filter((e) => !ids || ids.includes(e.id as string));
        },
      },
      relationship: {
        findMany: async ({
          where,
        }: {
          where: Record<string, { in: string[] } | { in: string[] } | undefined>;
        }) => {
          const typeIn = (where.type as { in: string[] } | undefined)?.in;
          const matchType = (r: Record<string, unknown>) =>
            !typeIn || typeIn.includes(r.type as string);
          if (where.sourceId) {
            const from = (where.sourceId as { in: string[] }).in;
            return fakeDb.relationships
              .filter((r) => from.includes(r.sourceId as string) && matchType(r))
              .map((r) => ({ ...r, target: byId(r.targetId as string) }));
          }
          const to = (where.targetId as { in: string[] }).in;
          return fakeDb.relationships
            .filter((r) => to.includes(r.targetId as string) && matchType(r))
            .map((r) => ({ ...r, source: byId(r.sourceId as string) }));
        },
      },
      sourceReference: {
        findMany: async ({ where }: { where: { entityId: { in: string[] } } }) =>
          fakeDb.sources.filter((s) => where.entityId.in.includes(s.entityId as string)),
      },
    },
  };
});

// Stage 3.12.1: Impact Graph architecture contract invariants.

const actor = { userId: "user-1", projectId: "proj-1" };

describe("graph event catalogue (3.12.1.4)", () => {
  it("contains exactly the six spec events", () => {
    expect([...GRAPH_EVENT_TYPES]).toEqual([
      "graph.view.created",
      "graph.view.updated",
      "graph.analysis.started",
      "graph.analysis.completed",
      "graph.analysis.failed",
      "graph.projection.invalidated",
    ]);
    expect(graphEventTypeSchema.safeParse("graph.analysis.completed").success).toBe(true);
    expect(graphEventTypeSchema.safeParse("graph.unknown").success).toBe(false);
  });
});

describe("graph traversal budgets", () => {
  it("mirrors the relationships MAX_DEPTH of 10 with default depth 2", () => {
    expect(MAX_GRAPH_DEPTH).toBe(10);
    expect(DEFAULT_GRAPH_DEPTH).toBe(2);
  });
});

describe("graph node kinds reuse Product Brain kinds", () => {
  it("graphNodeKindSchema options equal productEntityTypeSchema options", () => {
    expect([...graphNodeKindSchema.options]).toEqual([...productEntityTypeSchema.options]);
    // 17 since Stage 3.13.2 added PRESENTATION + SLIDE entity types.
    expect(graphNodeKindSchema.options).toHaveLength(17);
  });
});

describe("edge provenance (confirmed vs inferred)", () => {
  it("accepts CONFIRMED and INFERRED only", () => {
    expect(graphEdgeProvenanceSchema.safeParse("CONFIRMED").success).toBe(true);
    expect(graphEdgeProvenanceSchema.safeParse("INFERRED").success).toBe(true);
    expect(graphEdgeProvenanceSchema.safeParse("RECORDED").success).toBe(false);
  });
});

describe("actor context is mandatory (3.12.1.3)", () => {
  it("requires both userId and projectId", () => {
    expect(graphActorContextSchema.safeParse(actor).success).toBe(true);
    expect(graphActorContextSchema.safeParse({ userId: "u" }).success).toBe(false);
    expect(graphActorContextSchema.safeParse({ projectId: "p" }).success).toBe(false);
    expect(graphActorContextSchema.safeParse({ userId: "", projectId: "p" }).success).toBe(false);
  });
});

describe("neighborhood request", () => {
  it("applies depth/direction defaults", () => {
    const parsed = neighborhoodRequestSchema.parse({ actor, entityId: "ent-1" });
    expect(parsed.depth).toBe(DEFAULT_GRAPH_DEPTH);
    expect(parsed.direction).toBe("BOTH");
  });

  it("rejects depth beyond MAX_GRAPH_DEPTH and missing entity", () => {
    expect(
      neighborhoodRequestSchema.safeParse({ actor, entityId: "e", depth: MAX_GRAPH_DEPTH + 1 })
        .success,
    ).toBe(false);
    expect(neighborhoodRequestSchema.safeParse({ actor, entityId: "" }).success).toBe(false);
  });
});

describe("path query", () => {
  it("defaults maxDepth to MAX_GRAPH_DEPTH and rejects 0", () => {
    const parsed = pathQuerySchema.parse({ actor, fromId: "a", toId: "b" });
    expect(parsed.maxDepth).toBe(MAX_GRAPH_DEPTH);
    expect(pathQuerySchema.safeParse({ actor, fromId: "a", toId: "b", maxDepth: 0 }).success).toBe(
      false,
    );
  });

  it("graphPath round-trips hops with nullable origin via", () => {
    const path = graphPathSchema.parse({
      hops: [
        { entityId: "a", via: null },
        { entityId: "b", via: "DEPENDS_ON" },
      ],
    });
    expect(path.hops).toHaveLength(2);
    expect(path.hops[0]?.via).toBeNull();
  });
});

describe("projection DTOs", () => {
  it("parses a minimal projection and rejects unknown node kinds", () => {
    const projection = graphProjectionSchema.parse({
      centerId: "ent-1",
      nodes: [
        {
          id: "ent-1",
          kind: "REQUIREMENT",
          title: "Req",
          status: "ACTIVE",
          depth: 0,
          stale: false,
          evidenceCount: 1,
        },
      ],
      edges: [
        {
          id: "rel-1",
          sourceId: "ent-1",
          targetId: "ent-2",
          type: "BLOCKS",
          provenance: "CONFIRMED",
          verificationStatus: "UNVERIFIED",
        },
      ],
      truncated: false,
    });
    expect(projection.nodes).toHaveLength(1);
    expect(
      graphProjectionSchema.safeParse({
        centerId: null,
        nodes: [
          {
            id: "x",
            kind: "WIDGET",
            title: "t",
            status: "ACTIVE",
            depth: 0,
            stale: false,
            evidenceCount: 1,
          },
        ],
        edges: [],
        truncated: false,
      }).success,
    ).toBe(false);
  });
});

describe("graph-scoped impact contracts avoid changes.ts collisions", () => {
  it("validates change types and result shape", () => {
    expect(
      graphImpactRequestSchema.safeParse({ actor, entityId: "e1", changeType: "REMOVE" }).success,
    ).toBe(true);
    expect(
      graphImpactRequestSchema.safeParse({ actor, entityId: "e1", changeType: "DELETE" }).success,
    ).toBe(false);
    const result = graphImpactResultSchema.parse({
      centerId: "e1",
      changeType: "UPDATE",
      affectedNodeIds: ["e2"],
      affectedEdgeIds: ["rel-9"],
    });
    expect(result.affectedNodeIds).toEqual(["e2"]);
  });
});

describe("GraphProjectionService.assemble (3.12.2 pure projection)", () => {
  const svc = new GraphProjectionService(undefined as never);
  const row = (id: string, type: string, status: string, evidence = 0) => ({
    id,
    workspaceId: "ws-1",
    type,
    title: `Entity ${id}`,
    status,
    _count: { sourceReferences: evidence },
  });

  it("maps kinds/depths/evidence; STALE-edge and DRAFT nodes are stale; edges CONFIRMED", () => {
    const nodes = new Map([
      ["a", row("a", "REQUIREMENT", "ACTIVE", 2)],
      ["b", row("b", "DECISION", "ACTIVE")],
      ["c", row("c", "TASK", "DRAFT")],
    ]);
    const depths = new Map([
      ["a", 0],
      ["b", 1],
      ["c", 2],
    ]);
    const edges = [
      {
        id: "e1",
        sourceId: "a",
        targetId: "b",
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
      },
      { id: "e2", sourceId: "b", targetId: "c", type: "BLOCKS", verificationStatus: "STALE" },
    ];
    const out = svc.assemble("a", depths, nodes as never, edges as never, false, null);
    expect(out.centerId).toBe("a");
    expect(out.truncated).toBe(false);
    const byId = Object.fromEntries(out.nodes.map((n) => [n.id, n]));
    expect(byId["a"]).toMatchObject({
      kind: "REQUIREMENT",
      depth: 0,
      stale: false,
      evidenceCount: 2,
    });
    expect(byId["b"]?.stale).toBe(true);
    expect(byId["c"]).toMatchObject({ kind: "TASK", depth: 2, stale: true });
    expect(out.edges).toHaveLength(2);
    expect(out.edges[0]).toMatchObject({
      provenance: "CONFIRMED",
      verificationStatus: "SUPPORTED",
    });
    expect(out.edges[1]).toMatchObject({ provenance: "CONFIRMED", verificationStatus: "STALE" });
  });

  it("kind filter drops non-matching nodes and their edges but always keeps the center", () => {
    const nodes = new Map([
      ["a", row("a", "REQUIREMENT", "ACTIVE")],
      ["b", row("b", "DECISION", "ACTIVE")],
      ["c", row("c", "TASK", "ACTIVE")],
    ]);
    const depths = new Map([
      ["a", 0],
      ["b", 1],
      ["c", 2],
    ]);
    const edges = [
      {
        id: "e1",
        sourceId: "a",
        targetId: "b",
        type: "SUPPORTED_BY",
        verificationStatus: "UNVERIFIED",
      },
      { id: "e2", sourceId: "b", targetId: "c", type: "BLOCKS", verificationStatus: "UNVERIFIED" },
    ];
    const out = svc.assemble(
      "a",
      depths,
      nodes as never,
      edges as never,
      false,
      new Set(["DECISION"]),
    );
    expect(out.nodes.map((n) => n.id).sort()).toEqual(["a", "b"]);
    expect(out.edges.map((e) => e.id)).toEqual(["e1"]);
  });

  it("drops edges pointing at missing nodes", () => {
    const nodes = new Map([["a", row("a", "REQUIREMENT", "ACTIVE")]]);
    const depths = new Map([["a", 0]]);
    const edges = [
      {
        id: "e9",
        sourceId: "a",
        targetId: "ghost",
        type: "REFERENCES",
        verificationStatus: "UNVERIFIED",
      },
    ];
    const out = svc.assemble("a", depths, nodes as never, edges as never, false, null);
    expect(out.edges).toEqual([]);
    expect(out.nodes).toHaveLength(1);
  });
});

describe("graph HTTP query schemas (3.12.3)", () => {
  it("csv kinds/types parse, tolerate absence, reject bogus values", () => {
    expect(graphKindsQuerySchema.parse("REQUIREMENT,DECISION")).toEqual([
      "REQUIREMENT",
      "DECISION",
    ]);
    expect(graphKindsQuerySchema.parse(undefined)).toBeUndefined();
    expect(() => graphKindsQuerySchema.parse("REQUIREMENT,WIDGET")).toThrow();
    expect(graphTypesQuerySchema.parse("BLOCKS,DEPENDS_ON")).toEqual(["BLOCKS", "DEPENDS_ON"]);
    expect(() => graphTypesQuerySchema.parse("LIKES")).toThrow();
  });

  it("limit/offset/depth bounds enforce caps", () => {
    expect(graphLimitQuerySchema.parse("2")).toBe(2);
    expect(() => graphLimitQuerySchema.parse("0")).toThrow();
    expect(() => graphLimitQuerySchema.parse("501")).toThrow();
    expect(graphDepthQuerySchema.parse("10")).toBe(10);
    expect(() => graphDepthQuerySchema.parse("11")).toThrow();
  });
});

describe("GraphQueryService filter/pagination semantics (3.12.3)", () => {
  const node = (id: string, kind: string) => ({
    id,
    kind,
    title: `Entity ${id}`,
    status: "ACTIVE",
    depth: 0,
    stale: false,
    evidenceCount: 0,
  });
  const fixture = {
    centerId: null,
    nodes: [
      node("a", "REQUIREMENT"),
      node("b", "DECISION"),
      node("c", "TASK"),
      node("d", "METRIC"),
    ],
    edges: [
      {
        id: "e1",
        sourceId: "a",
        targetId: "b",
        type: "SUPPORTED_BY",
        provenance: "CONFIRMED",
        verificationStatus: "SUPPORTED",
      },
      {
        id: "e2",
        sourceId: "b",
        targetId: "c",
        type: "BLOCKS",
        provenance: "CONFIRMED",
        verificationStatus: "UNVERIFIED",
      },
      {
        id: "e3",
        sourceId: "c",
        targetId: "d",
        type: "MEASURES",
        provenance: "CONFIRMED",
        verificationStatus: "UNVERIFIED",
      },
    ],
    truncated: false,
  };
  const svc = new GraphQueryService({
    projectProjectGraph: async () => fixture,
    projectNeighborhood: async () => fixture,
  } as never);

  it("kind filter restricts nodes and incident edges", async () => {
    const out = await svc.getProjectGraph("u", "p", {
      kinds: ["REQUIREMENT", "DECISION"] as never,
    });
    expect(out.nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect(out.edges.map((e) => e.id)).toEqual(["e1"]);
    expect(out.truncated).toBe(false);
  });

  it("type filter restricts edges only", async () => {
    const out = await svc.getProjectGraph("u", "p", { types: ["BLOCKS"] as never });
    expect(out.nodes).toHaveLength(4);
    expect(out.edges.map((e) => e.id)).toEqual(["e2"]);
  });

  it("pagination windows nodes, restricts edges, flags truncated", async () => {
    const out = await svc.getProjectGraph("u", "p", { limit: 2, offset: 1 });
    expect(out.nodes.map((n) => n.id)).toEqual(["b", "c"]);
    expect(out.edges.map((e) => e.id)).toEqual(["e2"]);
    expect(out.truncated).toBe(true);
  });

  it("unfiltered passthrough keeps the full projection", async () => {
    const out = await svc.getProjectGraph("u", "p", {});
    expect(out.nodes).toHaveLength(4);
    expect(out.edges).toHaveLength(3);
    expect(out.truncated).toBe(false);
  });
});

describe("graph flow mapping + layout (3.12.5)", () => {
  const projection = {
    centerId: null,
    nodes: [
      {
        id: "a",
        kind: "REQUIREMENT",
        title: "Req A",
        status: "ACTIVE",
        depth: 0,
        stale: false,
        evidenceCount: 2,
      },
      {
        id: "b",
        kind: "DECISION",
        title: "Dec B",
        status: "ACTIVE",
        depth: 1,
        stale: true,
        evidenceCount: 0,
      },
      {
        id: "c",
        kind: "GOAL",
        title: "Goal C",
        status: "DRAFT",
        depth: 1,
        stale: true,
        evidenceCount: 0,
      },
    ],
    edges: [
      {
        id: "e1",
        sourceId: "a",
        targetId: "b",
        type: "SUPPORTED_BY",
        provenance: "CONFIRMED",
        verificationStatus: "SUPPORTED",
      },
      {
        id: "e2",
        sourceId: "b",
        targetId: "c",
        type: "DERIVED_FROM",
        provenance: "INFERRED",
        verificationStatus: "STALE",
      },
    ],
    truncated: false,
  } as never;

  it("projectionToFlow maps kinds/data and distinguishes confirmed vs inferred + stale edges", () => {
    const { nodes, edges } = projectionToFlow(projection);
    expect(nodes).toHaveLength(3);
    expect(nodes[0]).toMatchObject({
      id: "a",
      type: "product",
      data: { kind: "REQUIREMENT", evidenceCount: 2 },
    });
    expect(nodes[1]?.data.stale).toBe(true);
    const e1 = edges.find((e) => e.id === "e1");
    const e2 = edges.find((e) => e.id === "e2");
    expect(e1?.className).toContain("graph-edge-confirmed");
    expect(e1?.style?.strokeDasharray).toBeUndefined();
    expect(e2?.className).toContain("graph-edge-inferred");
    expect(e2?.className).toContain("graph-edge-stale");
    expect(e2?.style?.strokeDasharray).toBe("6 4");
    expect(e2?.label).toBe("DERIVED_FROM");
  });

  it("specialized kinds are requirement/decision/task/milestone/metric; registry exposes product node", () => {
    for (const kind of ["REQUIREMENT", "DECISION", "TASK", "MILESTONE", "METRIC"] as const) {
      expect(isSpecializedKind(kind)).toBe(true);
    }
    expect(isSpecializedKind("GOAL")).toBe(false);
    expect(isSpecializedKind("INSIGHT")).toBe(false);
    expect(Object.keys(GRAPH_NODE_TYPES)).toEqual(["product"]);
  });

  it("layoutFlowNodes assigns numeric positions (ELK or grid fallback)", async () => {
    clearGraphLayoutCache();
    const { nodes, edges } = projectionToFlow(projection);
    const positioned = await layoutFlowNodes(nodes, edges);
    expect(positioned).toHaveLength(3);
    for (const n of positioned) {
      expect(typeof n.position.x).toBe("number");
      expect(typeof n.position.y).toBe("number");
    }
    const keys = new Set(positioned.map((n) => `${n.position.x},${n.position.y}`));
    expect(keys.size).toBe(3);
  });
});

describe("graph search/stale/evidence filters (3.12.7)", () => {
  const node = (
    id: string,
    kind: string,
    title: string,
    stale: boolean,
    evidenceCount: number,
  ) => ({
    id,
    kind,
    title,
    status: "ACTIVE",
    depth: 0,
    stale,
    evidenceCount,
  });
  const fixture = {
    centerId: null,
    nodes: [
      node("a", "REQUIREMENT", "WhatsApp integration", false, 2),
      node("b", "DECISION", "Use messaging API", true, 0),
      node("c", "TASK", "Draft wiring", true, 0),
    ],
    edges: [
      {
        id: "e1",
        sourceId: "a",
        targetId: "b",
        type: "SUPPORTED_BY",
        provenance: "CONFIRMED",
        verificationStatus: "SUPPORTED",
      },
      {
        id: "e2",
        sourceId: "b",
        targetId: "c",
        type: "BLOCKS",
        provenance: "CONFIRMED",
        verificationStatus: "STALE",
      },
    ],
    truncated: false,
  };
  const svc = new GraphQueryService({
    projectProjectGraph: async () => fixture,
    projectNeighborhood: async () => ({ ...fixture, centerId: "a" }),
  } as never);

  it("bool/search query schemas validate strictly", () => {
    expect(graphBoolQuerySchema.parse("true")).toBe("true");
    expect(graphBoolQuerySchema.parse(undefined)).toBeUndefined();
    expect(() => graphBoolQuerySchema.parse("yes")).toThrow();
    expect(graphSearchQuerySchema.parse("  whatsapp ")).toBe("whatsapp");
    expect(() => graphSearchQuerySchema.parse("   ")).toThrow();
  });

  it("q filters titles case-insensitively and restricts edges", async () => {
    const out = await svc.getProjectGraph("u", "p", { q: "whats" });
    expect(out.nodes.map((n) => n.id)).toEqual(["a"]);
    expect(out.edges).toEqual([]);
    const none = await svc.getProjectGraph("u", "p", { q: "nomatch" });
    expect(none.nodes).toEqual([]);
    expect(none.edges).toEqual([]);
  });

  it("stale and hasEvidence filters select node subsets", async () => {
    const stale = await svc.getProjectGraph("u", "p", { stale: true });
    expect(stale.nodes.map((n) => n.id)).toEqual(["b", "c"]);
    expect(stale.edges.map((e) => e.id)).toEqual(["e2"]);
    const fresh = await svc.getProjectGraph("u", "p", { stale: false });
    expect(fresh.nodes.map((n) => n.id)).toEqual(["a"]);
    const evidenced = await svc.getProjectGraph("u", "p", { hasEvidence: true });
    expect(evidenced.nodes.map((n) => n.id)).toEqual(["a"]);
    const unevidenced = await svc.getProjectGraph("u", "p", { hasEvidence: false });
    expect(unevidenced.nodes.map((n) => n.id)).toEqual(["b", "c"]);
  });

  it("expand filters keep the center even when it does not match q", async () => {
    const out = await svc.expandNeighborhood("u", "a", { depth: 1, q: "draft" });
    expect(out.nodes.map((n) => n.id)).toEqual(["a", "c"]);
    expect(out.edges).toEqual([]);
    expect(out.truncated).toBe(true);
  });
});

describe("graph traceability path-finding (3.12.8)", () => {
  const svc = new GraphProjectionService({
    assertEntityAccess: async () => undefined,
  } as never);

  function seedTraceFixture() {
    const ent = (id: string, type: string, title: string, projectId = "p1") => ({
      id,
      workspaceId: "w1",
      projectId,
      type,
      title,
      status: "ACTIVE",
      _count: { sourceReferences: 0 },
    });
    fakeDb.entities = [
      ent("a", "TASK", "Implement wiring"),
      ent("b", "REQUIREMENT", "WhatsApp integration"),
      ent("c", "DECISION", "Use messaging API"),
      ent("d", "GOAL", "Grow activation"),
      ent("e", "INSIGHT", "Lonely insight"),
      ent("x", "TASK", "Other project task", "p2"),
    ];
    const rel = (id: string, sourceId: string, targetId: string, type: string) => ({
      id,
      sourceId,
      targetId,
      type,
      verificationStatus: "UNVERIFIED",
    });
    fakeDb.relationships = [
      rel("r1", "a", "b", "IMPLEMENTS"),
      rel("r2", "b", "c", "SUPPORTED_BY"),
      rel("r3", "c", "d", "DERIVED_FROM"),
      rel("r4", "c", "a", "BLOCKS"),
      rel("r5", "a", "d", "RELATES_TO"),
    ];
    fakeDb.sources = [
      {
        id: "s1",
        entityId: "b",
        sourceLocation: "prd/whatsapp.md",
        excerpt: "must integrate",
        verificationStatus: "SUPPORTED",
      },
    ];
  }

  it("finds shortest path, prefers direct edge, carries hop evidence", async () => {
    seedTraceFixture();
    const direct = await svc.findTracePath("u", "a", "d", {});
    expect(direct.found).toBe(true);
    expect(direct.hops.map((h) => h.entityId)).toEqual(["a", "d"]);
    expect(direct.hops[1]?.via).toBe("RELATES_TO");
    expect(direct.hops[1]?.direction).toBe("OUT");
    const chained = await svc.findTracePath("u", "d", "b", {});
    expect(chained.hops.map((h) => h.entityId)).toEqual(["d", "a", "b"]);
    expect(chained.hops.map((h) => h.direction)).toEqual([null, "IN", "OUT"]);
    const bHop = chained.hops[2];
    expect(bHop?.evidence.map((e) => e.sourceLocation)).toEqual(["prd/whatsapp.md"]);
    expect(bHop?.missingEvidence).toBe(false);
    expect(chained.hops[1]?.missingEvidence).toBe(true);
    expect(graphTraceResultSchema.parse(chained).found).toBe(true);
  });

  it("is cycle-safe, terminates on no-path and self-path, honors filters", async () => {
    seedTraceFixture();
    const self = await svc.findTracePath("u", "a", "a", {});
    expect(self.found).toBe(true);
    expect(self.hops).toHaveLength(1);
    expect(self.hops[0]?.via).toBeNull();
    const none = await svc.findTracePath("u", "a", "e", {});
    expect(none.found).toBe(false);
    expect(none.hops).toEqual([]);
    const filtered = await svc.findTracePath("u", "a", "b", { types: ["MEASURES"] });
    expect(filtered.found).toBe(false);
    const shallow = await svc.findTracePath("u", "c", "a", { maxDepth: 1 });
    expect(shallow.found).toBe(true);
    const tooShallow = await svc.findTracePath("u", "b", "d", { maxDepth: 1 });
    expect(tooShallow.found).toBe(false);
  });

  it("rejects cross-project paths", async () => {
    seedTraceFixture();
    await expect(svc.findTracePath("u", "a", "x", {})).rejects.toThrow(/different projects/);
  });

  it("trace result schema validates hops strictly", () => {
    expect(() =>
      graphTraceResultSchema.parse({
        fromId: "a",
        toId: "b",
        found: true,
        hops: [{ entityId: "a" }],
      }),
    ).toThrow();
  });

  it("projectionToFlow marks highlighted trace edges and nodes", () => {
    const projection = {
      centerId: null,
      nodes: [
        {
          id: "a",
          kind: "TASK",
          title: "A",
          status: "ACTIVE",
          depth: 0,
          stale: false,
          evidenceCount: 0,
        },
        {
          id: "b",
          kind: "REQUIREMENT",
          title: "B",
          status: "ACTIVE",
          depth: 1,
          stale: false,
          evidenceCount: 1,
        },
      ],
      edges: [
        {
          id: "r1",
          sourceId: "a",
          targetId: "b",
          type: "IMPLEMENTS",
          provenance: "CONFIRMED",
          verificationStatus: "UNVERIFIED",
        },
      ],
      truncated: false,
    } as never;
    const { nodes, edges } = projectionToFlow(projection, {
      edgeIds: new Set(["r1"]),
      nodeIds: new Set(["a", "b"]),
    });
    expect(edges[0]?.className).toContain("graph-edge-trace");
    expect(edges[0]?.style?.stroke).toBe("#7c3aed");
    expect(nodes.map((n) => n.className)).toEqual(["graph-node-trace", "graph-node-trace"]);
    const plain = projectionToFlow(projection);
    expect(plain.edges[0]?.className).not.toContain("graph-edge-trace");
  });
});

describe("graph dependency analysis (3.12.9)", () => {
  const node = (id: string, kind: string, title: string, evidenceCount = 0) => ({
    id,
    kind,
    title,
    status: "ACTIVE",
    depth: 0,
    stale: false,
    evidenceCount,
  });
  const edge = (
    id: string,
    sourceId: string,
    targetId: string,
    type: string,
    verificationStatus = "UNVERIFIED",
  ) => ({ id, sourceId, targetId, type, provenance: "CONFIRMED", verificationStatus });
  const projection = (nodes: ReturnType<typeof node>[], edges: ReturnType<typeof edge>[]) => ({
    centerId: null,
    nodes,
    edges,
    truncated: false,
  });
  const byKind = (out: ReturnType<typeof analyzeGraph>, kind: string) =>
    out.findings.filter((f) => f.kind === kind);

  it("reports seeded blocker chain and critical-path candidate (chain length only)", () => {
    const out = analyzeGraph(
      projection(
        [
          node("a", "TASK", "Task A"),
          node("b", "TASK", "Task B"),
          node("c", "TASK", "Task C"),
          node("d", "TASK", "Task D"),
        ],
        [
          edge("e1", "a", "b", "BLOCKS"),
          edge("e2", "b", "c", "BLOCKS"),
          edge("e3", "a", "d", "DEPENDS_ON"),
          edge("e4", "d", "c", "DEPENDS_ON"),
        ],
      ) as never,
    );
    const chains = byKind(out, "BLOCKER_CHAIN");
    expect(chains).toHaveLength(1);
    expect(chains[0]?.entityIds).toEqual(["a", "b", "c"]);
    expect(chains[0]?.metrics?.chainLength).toBe(2);
    const critical = byKind(out, "CRITICAL_PATH_CANDIDATE");
    expect(critical).toHaveLength(1);
    expect(critical[0]?.entityIds).toEqual(["a", "d", "c"]);
    expect(critical[0]?.message).toContain("no scheduling data");
    expect(graphAnalysisSchema.parse(out).findings.length).toBe(out.findings.length);
  });

  it("detects dependency cycles without inventing a critical path through them", () => {
    const out = analyzeGraph(
      projection(
        [node("x", "TASK", "Task X"), node("y", "TASK", "Task Y")],
        [edge("e1", "x", "y", "DEPENDS_ON"), edge("e2", "y", "x", "DEPENDS_ON")],
      ) as never,
    );
    const cycles = byKind(out, "DEPENDENCY_CYCLE");
    expect(cycles).toHaveLength(1);
    expect([...(cycles[0]?.entityIds ?? [])].sort()).toEqual(["x", "y"]);
    expect(byKind(out, "CRITICAL_PATH_CANDIDATE")).toEqual([]);
  });

  it("flags orphans, hubs, stale links, and evidence coverage gaps", () => {
    const out = analyzeGraph(
      projection(
        [
          node("orphan", "INSIGHT", "Lonely insight"),
          node("hub", "METRIC", "Hub metric"),
          node("n1", "TASK", "N1"),
          node("n2", "TASK", "N2"),
          node("n3", "TASK", "N3"),
          node("n4", "TASK", "N4"),
          node("n5", "TASK", "N5"),
          node("req", "REQUIREMENT", "WhatsApp integration", 0),
          node("dec", "DECISION", "Use messaging API", 1),
          node("goal", "GOAL", "Grow activation", 0),
        ],
        [
          edge("h1", "hub", "n1", "REFERENCES"),
          edge("h2", "hub", "n2", "REFERENCES"),
          edge("h3", "hub", "n3", "REFERENCES"),
          edge("h4", "hub", "n4", "REFERENCES"),
          edge("h5", "hub", "n5", "REFERENCES"),
          edge("s1", "dec", "goal", "DERIVED_FROM", "STALE"),
          edge("s2", "req", "dec", "SUPPORTED_BY"),
        ],
      ) as never,
    );
    expect(byKind(out, "ORPHAN").map((f) => f.entityIds)).toEqual([["orphan"]]);
    const hubs = byKind(out, "HIGHLY_CONNECTED");
    expect(hubs.map((f) => f.entityIds)).toEqual([["hub"]]);
    expect(hubs[0]?.metrics?.degree).toBe(5);
    const stale = byKind(out, "STALE_LINK");
    expect(stale).toHaveLength(1);
    expect(stale[0]?.edgeIds).toEqual(["s1"]);
    const gaps = byKind(out, "COVERAGE_GAP");
    expect(gaps.map((f) => f.entityIds)).toEqual([["req"]]);
  });

  it("sub-threshold healthy graph yields no findings", () => {
    const out = analyzeGraph(
      projection(
        [
          node("req", "REQUIREMENT", "WhatsApp integration", 1),
          node("dec", "DECISION", "Use messaging API", 2),
        ],
        [edge("e1", "req", "dec", "SUPPORTED_BY", "SUPPORTED")],
      ) as never,
    );
    expect(out.findings).toEqual([]);
    expect(out.nodeCount).toBe(2);
  });

  it("extended mode fires each 3.12.19 quality finding exactly", () => {
    const inferred = {
      ...edge("inf1", "req", "goal", "REFERENCES", "UNVERIFIED"),
      provenance: "INFERRED",
    };
    const reviewed = {
      ...edge("inf2", "dec-ok", "goal", "DERIVED_FROM", "SUPPORTED"),
      provenance: "INFERRED",
    };
    const proj = projection(
      [
        node("req", "REQUIREMENT", "WhatsApp integration", 1),
        node("dec-ok", "DECISION", "Use messaging API"),
        node("dec-bad", "DECISION", "Pick SMS"),
        node("task-linked", "TASK", "Linked task"),
        node("task-alone", "TASK", "Lonely task"),
        node("core", "METRIC", "Core metric"),
        node("t1", "TASK", "T1"),
        node("t2", "TASK", "T2"),
        node("t3", "TASK", "T3"),
        node("t4", "TASK", "T4"),
        node("t5", "TASK", "T5"),
        node("item-alone", "ROADMAP_ITEM", "Orphan roadmap item"),
        node("item-linked", "ROADMAP_ITEM", "Goal-backed item"),
        node("goal", "GOAL", "Grow activation"),
      ],
      [
        edge("e1", "req", "dec-ok", "SUPPORTED_BY", "SUPPORTED"),
        edge("e2", "req", "task-linked", "SUPPORTED_BY"),
        edge("e3", "task-alone", "dec-ok", "REFERENCES"),
        edge("e4", "item-alone", "dec-ok", "REFERENCES"),
        edge("e5", "item-linked", "goal", "DERIVED_FROM"),
        edge("b1", "t1", "core", "DEPENDS_ON"),
        edge("b2", "t2", "core", "DEPENDS_ON"),
        edge("b3", "t3", "core", "DEPENDS_ON"),
        edge("b4", "t4", "core", "DEPENDS_ON"),
        edge("b5", "t5", "core", "DEPENDS_ON"),
        inferred,
        reviewed,
      ],
    );
    const out = analyzeGraph(proj as never, {
      extended: true,
      payloads: new Map([
        ["dec-ok", { rationale: "Compliance and reliability" }],
        ["dec-bad", {}],
      ]),
      brokenReferences: [
        {
          edgeId: "bx",
          sourceId: "dec-bad",
          targetId: "goal",
          type: "DERIVED_FROM",
          missingEndpoint: "target",
        },
      ],
    });
    expect(
      byKind(out, "TASK_WITHOUT_REQUIREMENT")
        .map((f) => f.entityIds[0])
        .sort(),
    ).toEqual(["t1", "t2", "t3", "t4", "t5", "task-alone"].sort());
    expect(byKind(out, "DECISION_WITHOUT_RATIONALE").map((f) => f.entityIds)).toEqual([
      ["dec-bad"],
    ]);
    expect(byKind(out, "ROADMAP_ITEM_WITHOUT_GOAL").map((f) => f.entityIds)).toEqual([
      ["item-alone"],
    ]);
    const bottlenecks = byKind(out, "BOTTLENECK");
    expect(bottlenecks.map((f) => f.entityIds)).toEqual([["core"]]);
    expect(bottlenecks[0]?.metrics?.dependents).toBe(5);
    expect(bottlenecks[0]?.severity).toBe("MEDIUM");
    expect(byKind(out, "UNREVIEWED_INFERRED").map((f) => f.edgeIds)).toEqual([["inf1"]]);
    const broken = byKind(out, "BROKEN_REFERENCE");
    expect(broken.map((f) => f.edgeIds)).toEqual([["bx"]]);
    expect(broken[0]?.severity).toBe("HIGH");
    expect(broken[0]?.message).toContain("target endpoint");
  });

  it("default (non-extended) mode never emits 3.12.19 kinds", () => {
    const out = analyzeGraph(
      projection(
        [
          node("dec", "DECISION", "Use messaging API"),
          node("task", "TASK", "Solo task"),
          node("item", "ROADMAP_ITEM", "Solo item"),
        ],
        [edge("e1", "task", "dec", "REFERENCES")],
      ) as never,
    );
    const extendedKinds = [
      "TASK_WITHOUT_REQUIREMENT",
      "DECISION_WITHOUT_RATIONALE",
      "ROADMAP_ITEM_WITHOUT_GOAL",
      "BROKEN_REFERENCE",
      "BOTTLENECK",
      "UNREVIEWED_INFERRED",
    ];
    expect(out.findings.filter((f) => extendedKinds.includes(f.kind))).toEqual([]);
    expect(graphAnalysisSchema.parse(out)).toBeTruthy();
  });
});

describe("graph simulated impact (3.12.10)", () => {
  const node = (id: string, kind: string, title: string) => ({
    id,
    kind,
    title,
    status: "ACTIVE",
    depth: 0,
    stale: false,
    evidenceCount: 0,
  });
  const edge = (
    id: string,
    sourceId: string,
    targetId: string,
    type: string,
    verificationStatus = "UNVERIFIED",
  ) => ({ id, sourceId, targetId, type, provenance: "CONFIRMED", verificationStatus });
  const fixture = {
    centerId: "req",
    nodes: [
      node("req", "REQUIREMENT", "WhatsApp integration"),
      node("dec", "DECISION", "Use messaging API"),
      node("goal", "GOAL", "Grow activation"),
      node("task", "TASK", "Implement wiring"),
      node("metric", "METRIC", "Activation rate"),
      node("iso", "INSIGHT", "Lonely insight"),
    ],
    edges: [
      edge("e1", "req", "dec", "SUPPORTED_BY", "SUPPORTED"),
      edge("e2", "dec", "goal", "DERIVED_FROM"),
      edge("e3", "task", "req", "IMPLEMENTS"),
      edge("e4", "goal", "metric", "MEASURES", "STALE"),
    ],
    truncated: false,
  };

  it("computes transitive affected set with direct/confirmed vs inferred marking", () => {
    const report = computeImpact(fixture as never, "req", "REMOVE");
    expect(graphImpactReportSchema.parse(report).summary.total).toBe(4);
    expect(report.summary).toEqual({ direct: 2, transitive: 2, total: 4 });
    const byId = new Map(report.affectedNodes.map((n) => [n.entityId, n]));
    expect(byId.get("dec")).toMatchObject({
      depth: 1,
      direct: true,
      certainty: "CONFIRMED",
      viaTypes: ["SUPPORTED_BY"],
    });
    expect(byId.get("task")).toMatchObject({
      depth: 1,
      direct: true,
      certainty: "INFERRED",
      viaTypes: ["IMPLEMENTS"],
    });
    expect(byId.get("goal")).toMatchObject({
      depth: 2,
      direct: false,
      certainty: "INFERRED",
      viaTypes: ["SUPPORTED_BY", "DERIVED_FROM"],
    });
    expect(byId.get("metric")).toMatchObject({
      depth: 3,
      direct: false,
      certainty: "INFERRED",
    });
    expect(report.affectedNodes.filter((n) => n.certainty === "CONFIRMED")).toHaveLength(1);
    expect(report.staleEdgeIds).toEqual(["e4"]);
    expect(report.affectedEdgeIds).toEqual(["e1", "e2", "e3", "e4"]);
    expect(report.affectedNodes.map((n) => n.entityId)).toEqual(["task", "dec", "goal", "metric"]);
  });

  it("isolated entity affects nothing; UPDATE echoes the same shape", () => {
    const none = computeImpact(fixture as never, "iso", "UPDATE");
    expect(none.summary).toEqual({ direct: 0, transitive: 0, total: 0 });
    expect(none.affectedNodes).toEqual([]);
    const upd = computeImpact(fixture as never, "req", "UPDATE");
    expect(upd.changeType).toBe("UPDATE");
    expect(upd.summary.total).toBe(4);
  });
});

describe("graph assistant grounding (3.12.11)", () => {
  const node = (id: string, kind: string, title: string, evidenceCount = 0) => ({
    id,
    kind,
    title,
    status: "ACTIVE",
    depth: 0,
    stale: false,
    evidenceCount,
  });
  const edge = (id: string, sourceId: string, targetId: string, type: string) => ({
    id,
    sourceId,
    targetId,
    type,
    provenance: "CONFIRMED",
    verificationStatus: "UNVERIFIED",
  });
  const fixture = {
    centerId: "req",
    nodes: [
      node("req", "REQUIREMENT", "WhatsApp integration", 1),
      node("dec", "DECISION", "Use messaging API", 0),
      node("goal", "GOAL", "Grow activation", 0),
      node("task", "TASK", "Implement wiring", 0),
    ],
    edges: [
      edge("e1", "req", "dec", "SUPPORTED_BY"),
      edge("e2", "dec", "goal", "DERIVED_FROM"),
      edge("e3", "task", "req", "IMPLEMENTS"),
    ],
    truncated: false,
  };
  const fakeProvider = new TestAiProvider();
  const svc = new GraphQueryService(
    {
      projectNeighborhood: async () => fixture,
      projectProjectGraph: async () => ({ ...fixture, centerId: null }),
    } as never,
    {
      generateStructured: async (input: never) => fakeProvider.generateStructured(input),
    } as never,
  );

  it("answers why-connected with the traced path and grounded citations", async () => {
    const out = await svc.askGraph(
      "u",
      { entityId: "req" },
      {
        question: "How is WhatsApp integration connected to Grow activation?",
      },
    );
    expect(out.answer).toContain("Path:");
    expect(out.nodeIds).toEqual(["req", "dec", "goal"]);
    expect(out.edgeIds).toEqual(["e1", "e2"]);
  });

  it("answers dependents and lacking-evidence intents from the subgraph only", async () => {
    const deps = await svc.askGraph(
      "u",
      { entityId: "req" },
      {
        question: "What depends on WhatsApp integration?",
      },
    );
    expect(deps.answer).toContain("Implement wiring");
    expect(deps.nodeIds).toEqual(["req", "task"]);
    const gaps = await svc.askGraph(
      "u",
      { projectId: "p" },
      {
        question: "Which entities are lacking evidence?",
      },
    );
    expect(gaps.nodeIds).toEqual(["dec", "goal", "task"]);
    expect(gaps.answer).toContain("Use messaging API");
  });

  it("filters hallucinated citation ids produced by the provider", async () => {
    const rogue = new GraphQueryService(
      { projectNeighborhood: async () => fixture } as never,
      {
        generateStructured: async () => ({
          data: { answer: "x", nodeIds: ["req", "bogus"], edgeIds: ["nope", "e1"] },
        }),
      } as never,
    );
    const out = await rogue.askGraph("u", { entityId: "req" }, { question: "anything" });
    expect(out.nodeIds).toEqual(["req"]);
    expect(out.edgeIds).toEqual(["e1"]);
  });

  it("ask/answer schemas validate", () => {
    expect(graphAskSchema.parse({ question: "  hi  " }).question).toBe("hi");
    expect(() => graphAskSchema.parse({ question: "   " })).toThrow();
    expect(() => graphAnswerSchema.parse({ answer: "a", nodeIds: [1], edgeIds: [] })).toThrow();
  });
});

describe("graph relationship suggestions (3.12.12)", () => {
  const node = (id: string, kind: string, title: string, evidenceCount = 0) => ({
    id,
    kind,
    title,
    status: "ACTIVE",
    depth: 0,
    stale: false,
    evidenceCount,
  });
  const edge = (
    id: string,
    sourceId: string,
    targetId: string,
    type: string,
    verificationStatus = "UNVERIFIED",
  ) => ({ id, sourceId, targetId, type, provenance: "CONFIRMED", verificationStatus });
  const fixture = {
    centerId: null,
    nodes: [
      node("req", "REQUIREMENT", "WhatsApp integration", 0),
      node("dec", "DECISION", "Use messaging API", 0),
      node("goal", "GOAL", "Grow activation", 0),
      node("insight", "INSIGHT", "Customer wants WhatsApp chats", 0),
      node("taskA", "TASK", "Implement WhatsApp integration API", 0),
      node("taskB", "TASK", "Fix login bug", 0),
      node("taskC", "TASK", "Ship WhatsApp integration", 0),
      node("milestone", "MILESTONE", "Beta launch", 0),
    ],
    edges: [
      edge("e1", "taskC", "req", "IMPLEMENTS"),
      edge("e2", "dec", "goal", "DERIVED_FROM", "STALE"),
    ],
    truncated: false,
  };

  it("each rule fires exactly once on seeded gaps, no duplicates", () => {
    const out = computeSuggestions(fixture as never);
    expect(new Set(out.map((s) => s.key)).size).toBe(out.length);
    const byKind = (k: string) => out.filter((s) => s.kind === k);
    expect(
      byKind("UNLINKED_TASK_REQUIREMENT")
        .map((s) => s.sourceId)
        .sort(),
    ).toEqual(["taskA", "taskB"]);
    const taskA = out.find((s) => s.sourceId === "taskA") as never;
    expect(taskA.targetId).toBe("req");
    expect(taskA.type).toBe("IMPLEMENTS");
    expect(taskA.confidence).toBeCloseTo(0.85);
    expect(byKind("MILESTONE_WITHOUT_TASKS")).toHaveLength(1);
    expect(byKind("MILESTONE_WITHOUT_TASKS")[0]?.targetId).toBe("milestone");
    const evidenceSuggestion = byKind("REQUIREMENT_WITHOUT_EVIDENCE");
    expect(evidenceSuggestion).toHaveLength(1);
    expect(evidenceSuggestion[0]).toMatchObject({
      sourceId: "req",
      targetId: "insight",
      type: "SUPPORTED_BY",
    });
    const stale = byKind("STALE_LINK");
    expect(stale).toHaveLength(1);
    expect(stale[0]?.key).toBe("STALE_LINK:e2");
    expect(out).toHaveLength(5);
    for (const s of out) {
      expect(s.confidence).toBeGreaterThan(0);
      expect(s.confidence).toBeLessThanOrEqual(1);
      expect(s.evidence.length).toBeGreaterThan(0);
    }
  });

  it("healthy graph yields no suggestions", () => {
    const healthy = {
      centerId: null,
      nodes: [
        node("req", "REQUIREMENT", "WhatsApp integration", 1),
        node("taskC", "TASK", "Ship WhatsApp integration", 0),
        node("milestone", "MILESTONE", "Beta launch", 0),
      ],
      edges: [
        edge("e1", "taskC", "req", "IMPLEMENTS"),
        edge("e2", "taskC", "milestone", "RELATES_TO"),
      ],
      truncated: false,
    };
    expect(computeSuggestions(healthy as never)).toEqual([]);
  });

  it("narration merges by key; accept writes once via relationships; stale accept writes nothing", async () => {
    const calls: Array<{ userId: string; sourceId: string; input: unknown }> = [];
    const fakeProvider = new TestAiProvider();
    const svc = new GraphQueryService(
      { projectProjectGraph: async () => fixture } as never,
      {
        generateStructured: async (input: never) => fakeProvider.generateStructured(input),
      } as never,
      {
        createRelationship: async (userId: string, sourceId: string, input: unknown) => {
          calls.push({ userId, sourceId, input });
          return { id: "rel-1" };
        },
      } as never,
    );
    const { suggestions } = await svc.getSuggestions("u", "p");
    const taskASuggestion = suggestions.find(
      (s) => s.kind === "UNLINKED_TASK_REQUIREMENT" && s.sourceId === "taskA",
    );
    expect(taskASuggestion?.narration).toContain("Suggested IMPLEMENTS");

    const accepted = await svc.acceptSuggestion("u", "p", { key: taskASuggestion!.key });
    expect(accepted.status).toBe("CREATED");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.sourceId).toBe("taskA");
    expect(calls[0]?.input).toMatchObject({ targetId: "req", type: "IMPLEMENTS" });

    const staleKey = suggestions.find((s) => s.kind === "STALE_LINK")!.key;
    const acked = await svc.acceptSuggestion("u", "p", { key: staleKey });
    expect(acked.status).toBe("ACKNOWLEDGED");
    expect(acked.relationship).toBeNull();
    expect(calls).toHaveLength(1);

    await expect(svc.rejectSuggestion("u", "p", { key: "nope" })).rejects.toThrow(/not found/);
    const dismissed = await svc.rejectSuggestion("u", "p", { key: taskASuggestion!.key });
    expect(dismissed.status).toBe("DISMISSED");
    expect(calls).toHaveLength(1);
  });
});

describe("graph scenario simulation (3.12.13)", () => {
  const node = (id: string, kind: string, title: string) => ({
    id,
    kind,
    title,
    status: "ACTIVE",
    depth: 0,
    stale: false,
    evidenceCount: 0,
  });
  const edge = (
    id: string,
    sourceId: string,
    targetId: string,
    type: string,
    verificationStatus = "SUPPORTED",
  ) => ({ id, sourceId, targetId, type, provenance: "CONFIRMED", verificationStatus });
  const base = {
    centerId: null,
    nodes: [
      node("req", "REQUIREMENT", "WhatsApp integration"),
      node("dec", "DECISION", "Use messaging API"),
      node("goal", "GOAL", "Grow activation"),
      node("ms", "MILESTONE", "Beta launch"),
    ],
    edges: [edge("e1", "req", "dec", "SUPPORTED_BY"), edge("e2", "dec", "goal", "DERIVED_FROM")],
    truncated: false,
  };

  it("REMOVE_ENTITY drops node + incident edges and reports direct impact", () => {
    const out = applyScenarioOps(
      base as never,
      [{ type: "REMOVE_ENTITY", entityId: "req" }] as never,
    );
    expect(out.projection.nodes.map((n) => n.id)).not.toContain("req");
    expect(out.projection.edges.every((e) => e.sourceId !== "req" && e.targetId !== "req")).toBe(
      true,
    );
    expect(out.appliedOps).toHaveLength(1);
    expect(out.impacts).toHaveLength(1);
    expect(out.impacts[0]).toMatchObject({
      entityId: "req",
      summary: { direct: 1, total: 2 },
    });
  });

  it("REVERSE_DECISION removes decision and incident edges", () => {
    const out = applyScenarioOps(
      base as never,
      [{ type: "REVERSE_DECISION", entityId: "dec" }] as never,
    );
    expect(out.projection.nodes.map((n) => n.id)).not.toContain("dec");
    expect(out.projection.edges).toHaveLength(0);
  });

  it("ADD_ENTITY + ADD_RELATIONSHIP mark hypothetical and dedupe edges", () => {
    const out = applyScenarioOps(
      base as never,
      [
        { type: "ADD_ENTITY", node: node("req2", "REQUIREMENT", "SMS fallback") },
        {
          type: "ADD_RELATIONSHIP",
          sourceId: "req2",
          targetId: "dec",
          relationshipType: "SUPPORTED_BY",
        },
        {
          type: "ADD_RELATIONSHIP",
          sourceId: "req2",
          targetId: "dec",
          relationshipType: "SUPPORTED_BY",
        },
      ] as never,
    );
    const added = out.projection.nodes.find((n) => n.id === "req2");
    expect(added?.hypothetical).toBe(true);
    const addedEdges = out.projection.edges.filter((e) => e.sourceId === "req2");
    expect(addedEdges).toHaveLength(1);
    expect(addedEdges[0]?.hypothetical).toBe(true);
  });

  it("REMOVE_RELATIONSHIP, DELAY_MILESTONE, REPLACE_APPROACH, MODIFY_SCOPE patch the clone", () => {
    const out = applyScenarioOps(
      base as never,
      [
        { type: "REMOVE_RELATIONSHIP", edgeId: "e2" },
        { type: "DELAY_MILESTONE", entityId: "ms", deltaDays: 30 },
        { type: "REPLACE_APPROACH", entityId: "dec", title: "Use in-app chat instead" },
        { type: "MODIFY_SCOPE", entityId: "req", status: "DRAFT" },
      ] as never,
    );
    expect(out.projection.edges.map((e) => e.id)).toEqual(["e1"]);
    const byId = new Map(out.projection.nodes.map((n) => [n.id, n]));
    expect(byId.get("ms")?.hypothetical).toBe(true);
    expect(byId.get("dec")?.title).toBe("Use in-app chat instead");
    expect(byId.get("req")?.status).toBe("DRAFT");
    expect(out.appliedOps).toHaveLength(4);
  });

  it("canonical base projection is never mutated", () => {
    const before = JSON.stringify(base);
    applyScenarioOps(
      base as never,
      [
        { type: "REMOVE_ENTITY", entityId: "req" },
        { type: "ADD_ENTITY", node: node("x", "TASK", "Temp") },
      ] as never,
    );
    expect(JSON.stringify(base)).toBe(before);
  });

  it("request/result schemas validate", () => {
    expect(
      graphScenarioRequestSchema.parse({
        operations: [{ type: "REMOVE_ENTITY", entityId: "req" }],
      }),
    ).toBeTruthy();
    expect(() => graphScenarioRequestSchema.parse({ operations: [] })).toThrow();
    const out = applyScenarioOps(
      base as never,
      [{ type: "REMOVE_ENTITY", entityId: "goal" }] as never,
    );
    expect(graphScenarioResultSchema.parse(out)).toBeTruthy();
  });
});

describe("graph state comparison (3.12.14)", () => {
  const node = (id: string, kind: string, title: string, status = "ACTIVE") => ({
    id,
    kind,
    title,
    status,
    depth: 0,
    stale: false,
    evidenceCount: 0,
  });
  const edge = (
    id: string,
    sourceId: string,
    targetId: string,
    type: string,
    verificationStatus = "SUPPORTED",
  ) => ({ id, sourceId, targetId, type, provenance: "CONFIRMED", verificationStatus });
  const a = {
    centerId: null,
    nodes: [
      node("req", "REQUIREMENT", "WhatsApp integration"),
      node("dec", "DECISION", "Use messaging API"),
      node("goal", "GOAL", "Grow activation"),
    ],
    edges: [edge("e1", "req", "dec", "SUPPORTED_BY"), edge("e2", "dec", "goal", "DERIVED_FROM")],
    truncated: false,
  };
  const b = {
    centerId: null,
    nodes: [
      node("dec", "DECISION", "Use SMS API"),
      node("goal", "GOAL", "Grow activation", "DRAFT"),
      node("task", "TASK", "Implement SMS fallback"),
    ],
    edges: [
      edge("e2", "dec", "goal", "DERIVED_FROM", "STALE"),
      edge("e3", "task", "dec", "SUPPORTED_BY"),
    ],
    truncated: false,
  };

  it("each diff category fires exactly", () => {
    const diff = diffProjections(a as never, b as never);
    expect(diff.addedNodes.map((n) => n.id)).toEqual(["task"]);
    expect(diff.removedNodes.map((n) => n.id)).toEqual(["req"]);
    expect(diff.modifiedNodes.map((m) => m.id).sort()).toEqual(["dec", "goal"]);
    expect(diff.modifiedNodes.find((m) => m.id === "dec")?.changedFields).toContain("title");
    expect(diff.modifiedNodes.find((m) => m.id === "goal")?.changedFields).toContain("status");
    expect(diff.addedEdges.map((e) => e.id)).toEqual(["e3"]);
    expect(diff.removedEdges.map((e) => e.id)).toEqual(["e1"]);
    expect(diff.modifiedEdges.map((m) => m.id)).toEqual(["e2"]);
    expect(diff.modifiedEdges[0]?.changedFields).toContain("verificationStatus");
    expect(diff.statusChanges).toEqual([{ entityId: "goal", from: "ACTIVE", to: "DRAFT" }]);
    expect(diff.summary).toEqual({
      addedNodes: 1,
      removedNodes: 1,
      modifiedNodes: 2,
      addedEdges: 1,
      removedEdges: 1,
      modifiedEdges: 1,
      statusChanges: 1,
    });
    expect(
      graphCompareResultSchema.parse({ aLabel: "Current", bLabel: "Scenario", diff }),
    ).toBeTruthy();
  });

  it("identical states produce an empty diff", () => {
    const diff = diffProjections(a as never, a as never);
    expect(diff.summary).toEqual({
      addedNodes: 0,
      removedNodes: 0,
      modifiedNodes: 0,
      addedEdges: 0,
      removedEdges: 0,
      modifiedEdges: 0,
      statusChanges: 0,
    });
    expect(diff.addedNodes).toEqual([]);
    expect(diff.modifiedEdges).toEqual([]);
  });
});

describe("graph change proposals (3.12.15)", () => {
  it("create schema requires at least one proposed change", () => {
    expect(() => graphChangeProposalCreateSchema.parse({ entityId: "req" })).toThrow();
    expect(graphChangeProposalCreateSchema.parse({ entityId: "req", title: "v2" })).toBeTruthy();
    expect(graphChangeProposalCreateSchema.parse({ entityId: "req", unlink: true })).toBeTruthy();
    expect(graphChangeProposalCreateSchema.parse({ entityId: "req", archive: true })).toBeTruthy();
    expect(
      graphChangeProposalCreateSchema.parse({ entityId: "req", status: "DRAFT" }),
    ).toBeTruthy();
  });

  it("proposal DTO schema validates a DRAFT with ops/affected/baseVersions", () => {
    const dto = graphChangeProposalSchema.parse({
      id: "prop1",
      projectId: "p1",
      title: "WhatsApp integration v2",
      status: "DRAFT",
      ops: [
        { type: "UPDATE_ENTITY", entityId: "req", title: "WhatsApp integration v2" },
        { type: "REMOVE_RELATIONSHIP", edgeId: "e1" },
      ],
      affected: [
        {
          entityId: "req",
          kind: "REQUIREMENT",
          title: "WhatsApp integration",
          depth: 0,
          direct: true,
        },
        { entityId: "dec", kind: "DECISION", title: "Use messaging API", depth: 1, direct: true },
      ],
      baseVersions: { req: 1 },
      proposedBy: "u1",
      decidedBy: null,
      applyReport: null,
      createdAt: "2026-12-24T00:00:00.000Z",
    });
    expect(dto.status).toBe("DRAFT");
    expect(dto.ops).toHaveLength(2);
  });

  it("decision schema accepts empty and opIndexes bodies only (3.12.16)", () => {
    expect(graphProposalDecisionSchema.parse({})).toEqual({});
    expect(graphProposalDecisionSchema.parse({ opIndexes: [0, 2] })).toEqual({ opIndexes: [0, 2] });
    expect(() => graphProposalDecisionSchema.parse({ opIndexes: [-1] })).toThrow();
    expect(() => graphProposalDecisionSchema.parse({ nope: true })).toThrow();
  });

  it("apply report schema carries per-op ok/skipped/error results (3.12.16)", () => {
    const report = graphProposalApplyReportSchema.parse({
      approvedIndexes: [0, 1],
      results: [
        { index: 0, type: "UPDATE_ENTITY", ok: false, error: "archived" },
        { index: 1, type: "REMOVE_RELATIONSHIP", ok: true },
        { index: 2, type: "ARCHIVE_ENTITY", ok: false, skipped: true },
      ],
    });
    expect(report.results.filter((r) => r.ok)).toHaveLength(1);
    expect(report.results[0]?.error).toBe("archived");
    expect(
      graphProposalApplyReportSchema.parse({ approvedIndexes: null, results: [] }),
    ).toBeTruthy();
  });
});

describe("graph history reconstruction (3.12.17)", () => {
  const t1 = new Date("2026-01-01T00:00:00.000Z");
  const t2 = new Date("2026-02-01T00:00:00.000Z");
  const t3 = new Date("2026-03-01T00:00:00.000Z");
  const ent = (
    id: string,
    type: string,
    title: string,
    extra: Partial<Parameters<typeof reconstructGraphAsOf>[0]["entities"][number]> = {},
  ) => ({
    id,
    type,
    title,
    status: "ACTIVE",
    payloadJson: "{}",
    version: 1,
    createdAt: t1,
    archivedAt: null,
    evidenceCount: 0,
    ...extra,
  });
  const fixture = {
    entities: [
      ent("req", "REQUIREMENT", "WhatsApp integration v2", {
        version: 2,
        payloadJson: JSON.stringify({ statement: "v2" }),
      }),
      ent("dec", "DECISION", "Use messaging API"),
      ent("goal", "GOAL", "Grow activation", {
        status: "ARCHIVED",
        archivedAt: t3,
        version: 2,
      }),
    ],
    relationships: [
      {
        id: "e1",
        sourceId: "req",
        targetId: "dec",
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
        createdAt: t1,
      },
    ],
    records: [
      {
        subject: "ENTITY",
        subjectId: "req",
        createdAt: t2,
        fieldsJson: JSON.stringify([
          { path: "title", before: "WhatsApp integration", after: "WhatsApp integration v2" },
          { path: "payload.statement", before: "v1 statement", after: "v2" },
        ]),
      },
      {
        subject: "ENTITY",
        subjectId: "goal",
        createdAt: t3,
        fieldsJson: JSON.stringify([{ path: "status", before: "ACTIVE", after: "ARCHIVED" }]),
      },
      {
        subject: "RELATIONSHIP",
        subjectId: "e2",
        createdAt: t1,
        fieldsJson: JSON.stringify([
          { path: "sourceId", before: null, after: "dec" },
          { path: "targetId", before: null, after: "goal" },
          { path: "type", before: null, after: "DERIVED_FROM" },
        ]),
      },
      {
        subject: "RELATIONSHIP",
        subjectId: "e2",
        createdAt: t3,
        fieldsJson: JSON.stringify([
          { path: "sourceId", before: "dec", after: null },
          { path: "targetId", before: "goal", after: null },
          { path: "type", before: "DERIVED_FROM", after: null },
        ]),
      },
    ],
  };

  it("as-of between create and modify restores original title/status and the deleted edge", () => {
    const out = reconstructGraphAsOf({ ...fixture, at: new Date("2026-01-15T00:00:00.000Z") });
    const byId = new Map(out.projection.nodes.map((n) => [n.id, n]));
    expect(byId.get("req")?.title).toBe("WhatsApp integration");
    expect(byId.get("req")?.superseded).toBe(true);
    expect(byId.get("goal")?.status).toBe("ACTIVE");
    expect(byId.get("goal")?.superseded).toBe(true);
    expect(byId.get("dec")?.superseded).toBeUndefined();
    expect(out.supersededEntityIds.sort()).toEqual(["goal", "req"]);
    expect(out.projection.edges.map((e) => e.id).sort()).toEqual(["e1", "e2"]);
    const e2 = out.projection.edges.find((e) => e.id === "e2");
    expect(e2).toMatchObject({
      sourceId: "dec",
      targetId: "goal",
      type: "DERIVED_FROM",
      verificationStatus: "UNVERIFIED",
      superseded: true,
    });
    expect(out.completeness.entitiesExact).toBe(false); // payload.* diff replayed
    expect(out.completeness.relationshipsExact).toBe(false); // reconstructed deletion
  });

  it("as-of before creation is empty; as-of after all changes matches current rows", () => {
    const before = reconstructGraphAsOf({ ...fixture, at: new Date("2025-01-01T00:00:00.000Z") });
    expect(before.projection.nodes).toHaveLength(0);
    expect(before.projection.edges).toHaveLength(0);

    const after = reconstructGraphAsOf({ ...fixture, at: new Date("2026-03-02T00:00:00.000Z") });
    const byId = new Map(after.projection.nodes.map((n) => [n.id, n]));
    expect(byId.get("req")?.title).toBe("WhatsApp integration v2");
    expect(byId.get("req")?.superseded).toBeUndefined();
    expect(byId.get("goal")?.status).toBe("ARCHIVED");
    expect(after.projection.edges.map((e) => e.id)).toEqual(["e1"]);
    expect(after.completeness.relationshipsExact).toBe(true);
  });

  it("freshness schema validates version + nullable latestChangeAt (3.12.18)", () => {
    expect(
      graphFreshnessSchema.parse({
        projectId: "p1",
        version: 0,
        latestChangeAt: null,
        checkedAt: "2026-12-24T00:00:00.000Z",
      }),
    ).toBeTruthy();
    expect(
      graphFreshnessSchema.parse({
        projectId: "p1",
        version: 42,
        latestChangeAt: "2026-12-24T00:00:00.000Z",
        checkedAt: "2026-12-24T00:00:00.000Z",
      }).version,
    ).toBe(42);
    expect(() =>
      graphFreshnessSchema.parse({
        projectId: "p1",
        version: -1,
        latestChangeAt: null,
        checkedAt: "x",
      }),
    ).toThrow();
  });

  it("history result schema validates the reconstruction output", () => {
    const out = reconstructGraphAsOf({ ...fixture, at: new Date("2026-01-15T00:00:00.000Z") });
    expect(graphHistoryResultSchema.parse(out)).toBeTruthy();
  });
});

// Stage 3.12.20: cross-studio deep-link detail (return-context label).
describe("graphFocusDetail (3.12.20)", () => {
  it("carries entityId and the trimmed origin label", () => {
    expect(graphFocusDetail("ent-1", "Research")).toEqual({ entityId: "ent-1", from: "Research" });
    expect(graphFocusDetail("ent-2", "  AI Canvas  ")).toEqual({
      entityId: "ent-2",
      from: "AI Canvas",
    });
  });

  it("omits a blank origin so legacy deep-links keep working", () => {
    expect(graphFocusDetail("ent-3")).toEqual({ entityId: "ent-3" });
    expect(graphFocusDetail("ent-4", "   ")).toEqual({ entityId: "ent-4" });
    expect("from" in graphFocusDetail("ent-5", "")).toBe(false);
  });
});

// Stage 3.12.21: client-side export serializers (exact authorized set out).
describe("graph export serializers (3.12.21)", () => {
  const projection = {
    centerId: "req-1",
    truncated: false,
    nodes: [
      {
        id: "req-1",
        kind: "REQUIREMENT" as const,
        title: "Activated, users <beta>",
        status: "ACTIVE" as const,
        depth: 0,
        stale: false,
        evidenceCount: 2,
      },
      {
        id: "dec-1",
        kind: "DECISION" as const,
        title: "Use API",
        status: "ACTIVE" as const,
        depth: 1,
        stale: false,
        evidenceCount: 0,
      },
      {
        id: "goal-1",
        kind: "GOAL" as const,
        title: "Activation lift",
        status: "ACTIVE" as const,
        depth: 1,
        stale: false,
        evidenceCount: 1,
      },
    ],
    edges: [
      {
        id: "e1",
        sourceId: "req-1",
        targetId: "dec-1",
        type: "SUPPORTED_BY" as const,
        provenance: "CONFIRMED" as const,
        verificationStatus: "UNVERIFIED" as const,
      },
      {
        id: "e2",
        sourceId: "dec-1",
        targetId: "goal-1",
        type: "DERIVED_FROM" as const,
        provenance: "CONFIRMED" as const,
        verificationStatus: "VERIFIED" as const,
      },
    ],
  };
  const meta = {
    exportedAt: "2026-12-24T00:00:00.000Z",
    graphVersion: 7,
    freshness: null,
  };

  it("JSON payload equals exactly the exported projection set + legend + source refs", () => {
    const parsed = JSON.parse(buildExportJson(projection, meta)) as {
      nodes: Array<{ id: string }>;
      edges: Array<{ id: string }>;
      legend: Array<{ kind: string }>;
      sourceReferences: Array<{ entityId: string; evidenceCount: number }>;
      graphVersion: number;
      exportedAt: string;
      centerId: string;
    };
    expect(parsed.nodes.map((n) => n.id)).toEqual(["req-1", "dec-1", "goal-1"]);
    expect(parsed.edges.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(parsed.legend.map((l) => l.kind)).toEqual(["DECISION", "GOAL", "REQUIREMENT"]);
    expect(parsed.sourceReferences).toEqual([
      {
        entityId: "req-1",
        kind: "REQUIREMENT",
        title: "Activated, users <beta>",
        evidenceCount: 2,
      },
      { entityId: "dec-1", kind: "DECISION", title: "Use API", evidenceCount: 0 },
      { entityId: "goal-1", kind: "GOAL", title: "Activation lift", evidenceCount: 1 },
    ]);
    expect(parsed.graphVersion).toBe(7);
    expect(parsed.exportedAt).toBe("2026-12-24T00:00:00.000Z");
    expect(parsed.centerId).toBe("req-1");
  });

  it("CSV relationship report escapes commas/quotes and resolves titles", () => {
    const csv = buildExportCsv(projection);
    const lines = csv.trimEnd().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("source_id");
    expect(lines[1]).toContain('"Activated, users <beta>"');
    expect(lines[1]).toContain("req-1");
    expect(lines[1]).toContain("SUPPORTED_BY");
    expect(lines[1]).toContain("CONFIRMED");
    expect(lines[2]).toContain("dec-1");
    expect(lines[2]).toContain("goal-1");
    expect(lines[2]).toContain("DERIVED_FROM");
  });

  it("SVG carries escaped labels, edge types, legend, and metadata comment", () => {
    const flow = projectionToFlow(projection);
    flow.nodes.forEach((node, i) => {
      node.position = { x: i * 260, y: i * 40 };
    });
    const svg = buildExportSvg(flow.nodes, flow.edges, { ...meta, centerId: "req-1" });
    expect(svg).toContain("<svg");
    expect(svg).toContain("Activated, users &lt;beta&gt;");
    expect(svg).toContain("SUPPORTED_BY");
    expect(svg).toContain("Legend");
    expect(svg).toContain("REQUIREMENT");
    expect(svg).toContain("exportedAt=2026-12-24T00:00:00.000Z");
    expect(svg).toContain("graphVersion=7");
    expect(svg).toContain("nodes=3 edges=2");
  });

  it("empty projection still serializes validly", () => {
    const empty = { centerId: null, truncated: false, nodes: [], edges: [] };
    const parsed = JSON.parse(buildExportJson(empty, meta)) as {
      nodes: unknown[];
      legend: unknown[];
    };
    expect(parsed.nodes).toEqual([]);
    expect(parsed.legend).toEqual([]);
    expect(buildExportCsv(empty).trimEnd().split("\n")).toHaveLength(1);
    expect(buildExportSvg([], [], { ...meta, centerId: null })).toContain("<svg");
  });
});

// Stage 3.12.22: Impact Lens filtering (canonical graph untouched).
describe("graph lenses + saved views (3.12.22)", () => {
  const lensProjection = {
    centerId: null,
    truncated: false,
    nodes: [
      {
        id: "req",
        kind: "REQUIREMENT" as const,
        title: "R",
        status: "ACTIVE" as const,
        depth: 0,
        stale: false,
        evidenceCount: 0,
      },
      {
        id: "task",
        kind: "TASK" as const,
        title: "T",
        status: "ACTIVE" as const,
        depth: 0,
        stale: false,
        evidenceCount: 0,
      },
      {
        id: "dec",
        kind: "DECISION" as const,
        title: "D",
        status: "ACTIVE" as const,
        depth: 0,
        stale: false,
        evidenceCount: 0,
      },
      {
        id: "goal",
        kind: "GOAL" as const,
        title: "G",
        status: "ACTIVE" as const,
        depth: 0,
        stale: false,
        evidenceCount: 0,
      },
      {
        id: "ins",
        kind: "INSIGHT" as const,
        title: "I",
        status: "ACTIVE" as const,
        depth: 0,
        stale: false,
        evidenceCount: 0,
      },
    ],
    edges: [
      {
        id: "e-rt",
        sourceId: "req",
        targetId: "task",
        type: "IMPLEMENTS" as const,
        provenance: "CONFIRMED" as const,
        verificationStatus: "UNVERIFIED" as const,
      },
      {
        id: "e-rd",
        sourceId: "req",
        targetId: "dec",
        type: "SUPPORTED_BY" as const,
        provenance: "CONFIRMED" as const,
        verificationStatus: "UNVERIFIED" as const,
      },
      {
        id: "e-dg",
        sourceId: "dec",
        targetId: "goal",
        type: "DERIVED_FROM" as const,
        provenance: "CONFIRMED" as const,
        verificationStatus: "UNVERIFIED" as const,
      },
      {
        id: "e-ir",
        sourceId: "ins",
        targetId: "req",
        type: "REFERENCES" as const,
        provenance: "CONFIRMED" as const,
        verificationStatus: "UNVERIFIED" as const,
      },
    ],
  };
  const flow = projectionToFlow(lensProjection);

  it("Engineering lens keeps REQUIREMENT+TASK and their mutual edges only", () => {
    const out = applyLens(flow.nodes, flow.edges, "ENGINEERING", new Set());
    expect(out.nodes.map((n) => n.id).sort()).toEqual(["req", "task"]);
    expect(out.edges.map((e) => e.id)).toEqual(["e-rt"]);
  });

  it("Product lens keeps GOAL/DECISION and the dec->goal edge", () => {
    const out = applyLens(flow.nodes, flow.edges, "PRODUCT", new Set());
    expect(out.nodes.map((n) => n.id).sort()).toEqual(["dec", "goal"]);
    expect(out.edges.map((e) => e.id)).toEqual(["e-dg"]);
  });

  it("Evidence lens keeps INSIGHT; collapsing a kind removes its cluster + edges", () => {
    const evidence = applyLens(flow.nodes, flow.edges, "EVIDENCE", new Set());
    expect(evidence.nodes.map((n) => n.id)).toEqual(["ins"]);
    const collapsed = applyLens(flow.nodes, flow.edges, "ALL", new Set(["DECISION"]));
    expect(collapsed.nodes.map((n) => n.id).sort()).toEqual(["goal", "ins", "req", "task"]);
    expect(collapsed.edges.map((e) => e.id).sort()).toEqual(["e-ir", "e-rt"]);
  });

  it("saved-view/bookmark parsing round-trips and tolerates garbage", () => {
    const views = parseSavedViews(
      JSON.stringify([
        {
          id: "1",
          name: "Eng view",
          lensId: "ENGINEERING",
          hiddenKinds: ["GOAL"],
          centerId: "req",
          selectedId: null,
          savedAt: "2026-01-01",
        },
        { bad: true },
        { id: "2", name: "Broken lens", lensId: "NOPE" },
      ]),
    );
    expect(views).toHaveLength(2);
    expect(views[0]).toMatchObject({ name: "Eng view", lensId: "ENGINEERING", centerId: "req" });
    expect(views[1].lensId).toBe("ALL");
    expect(parseSavedViews(null)).toEqual([]);
    expect(parseSavedViews("{not json")).toEqual([]);
    expect(parseBookmarks(JSON.stringify([{ entityId: "x", title: "X", savedAt: "t" }]))).toEqual([
      { entityId: "x", title: "X", savedAt: "t" },
    ]);
    expect(parseBookmarks("nope")).toEqual([]);
  });
});

// Stage 3.12.23: deterministic perf guards on the pure engines (spec
// targets: diff 500 nodes < 1s, local filter < 200ms). Thresholds are the
// spec budgets; these engines run in single-digit ms locally.
describe("graph perf guards (3.12.23)", () => {
  const bigProjection = {
    centerId: null,
    truncated: false,
    nodes: Array.from({ length: 500 }, (_, i) => ({
      id: `n${i}`,
      kind: (["REQUIREMENT", "TASK", "DECISION", "GOAL"] as const)[i % 4],
      title: `Node ${i}`,
      status: "ACTIVE" as const,
      depth: 0,
      stale: false,
      evidenceCount: i % 3,
    })),
    edges: Array.from({ length: 499 }, (_, i) => ({
      id: `e${i}`,
      sourceId: `n${i}`,
      targetId: `n${i + 1}`,
      type: "BLOCKS" as const,
      provenance: "CONFIRMED" as const,
      verificationStatus: "UNVERIFIED" as const,
    })),
  };

  it("diff of a 500-node graph is exact and under the 1s spec budget", () => {
    const modified = {
      centerId: null,
      truncated: false,
      nodes: [
        ...bigProjection.nodes.slice(0, 490).map((n, i) => {
          if (i < 3) return { ...n, title: `${n.title} v2` };
          if (i < 5) return { ...n, status: "DRAFT" as const };
          return n;
        }),
        ...Array.from({ length: 5 }, (_, i) => ({
          id: `new${i}`,
          kind: "GOAL" as const,
          title: `New ${i}`,
          status: "ACTIVE" as const,
          depth: 0,
          stale: false,
          evidenceCount: 0,
        })),
      ],
      edges: [
        ...bigProjection.edges.filter(
          (e) => ![10, 20].includes(Number(e.id.slice(1))) && Number(e.id.slice(1)) < 489,
        ),
        ...Array.from({ length: 5 }, (_, i) => ({
          id: `ne${i}`,
          sourceId: `n${i}`,
          targetId: `new${i}`,
          type: "SUPPORTED_BY" as const,
          provenance: "CONFIRMED" as const,
          verificationStatus: "UNVERIFIED" as const,
        })),
      ],
    };
    const started = Date.now();
    const diff = diffProjections(bigProjection as never, modified as never);
    const elapsed = Date.now() - started;
    expect(diff.addedNodes).toHaveLength(5);
    expect(diff.removedNodes).toHaveLength(10);
    expect(diff.modifiedNodes).toHaveLength(5);
    expect(diff.statusChanges).toHaveLength(2);
    expect(diff.removedEdges).toHaveLength(12);
    expect(diff.addedEdges).toHaveLength(5);
    expect(elapsed).toBeLessThan(1000);
  });

  it("extended analysis over 500 nodes stays under the 1s budget", () => {
    const started = Date.now();
    const out = analyzeGraph(bigProjection as never, { extended: true });
    expect(out.nodeCount).toBe(500);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("lens filtering over 500 nodes stays under the 200ms local-filter budget", () => {
    const flow = projectionToFlow(bigProjection as never);
    const started = Date.now();
    const out = applyLens(flow.nodes, flow.edges, "ENGINEERING", new Set());
    expect(Date.now() - started).toBeLessThan(200);
    // REQUIREMENT+TASK are 2 of the 4 rotating kinds.
    expect(out.nodes).toHaveLength(250);
  });
});

// Stage 3.12.24: deterministic quality dataset (spec section 30) —
// 500 entities (50 decisions / 100 requirements / 150 tasks / 30 roadmap
// items / 20 sources / 20 insights / 130 features), 2,000 relationships,
// 20 intentionally orphaned tasks (missing links), 20 rationale-less
// decisions. Metrics: node identity 100%, duplicate nodes 0, diff exact,
// scenario isolation (base immutable across 20 scenarios), exposure 0 here
// (covered by the 3.12.23 outsider sweep).
describe("quality dataset (3.12.24)", () => {
  const ORPHAN_TASKS = Array.from({ length: 20 }, (_, i) => `e${280 + i}`);
  const kindOf = (i: number) =>
    i < 50
      ? ("DECISION" as const)
      : i < 150
        ? ("REQUIREMENT" as const)
        : i < 300
          ? ("TASK" as const)
          : i < 330
            ? ("ROADMAP_ITEM" as const)
            : i < 350
              ? ("SOURCE" as const)
              : i < 370
                ? ("INSIGHT" as const)
                : ("FEATURE" as const);
  const nodes = Array.from({ length: 500 }, (_, i) => ({
    id: `e${i}`,
    kind: kindOf(i),
    title: `Entity ${i}`,
    status: "ACTIVE" as const,
    depth: 0,
    stale: false,
    evidenceCount: i % 5,
  }));
  const edges: Array<{
    id: string;
    sourceId: string;
    targetId: string;
    type: "SUPPORTED_BY" | "IMPLEMENTS" | "DERIVED_FROM" | "REFERENCES" | "RELATES_TO";
    provenance: "CONFIRMED";
    verificationStatus: "UNVERIFIED";
  }> = [];
  const push = (sourceId: string, targetId: string, type: (typeof edges)[number]["type"]) => {
    edges.push({
      id: `edge-${edges.length}`,
      sourceId,
      targetId,
      type,
      provenance: "CONFIRMED",
      verificationStatus: "UNVERIFIED",
    });
  };
  for (let i = 0; i < 100; i += 1) push(`e${50 + i}`, `e${i}`, "SUPPORTED_BY"); // req->dec (100)
  for (let j = 0; j < 130; j += 1) push(`e${150 + j}`, `e${50 + (j % 100)}`, "IMPLEMENTS"); // task->req (130)
  for (let k = 0; k < 50; k += 1) push(`e${k}`, `e${370 + k}`, "DERIVED_FROM"); // dec->feature (50)
  for (let m = 0; m < 20; m += 1) push(`e${350 + m}`, `e${50 + m}`, "REFERENCES"); // insight->req (20)
  // Filler ring to 2,000 edges; endpoints avoid orphan tasks 280..299 so the
  // orphan finding stays exact. Stride construction with dedupe by triple.
  const fillerTypes = ["SUPPORTED_BY", "RELATES_TO", "DERIVED_FROM", "REFERENCES"] as const;
  const seenTriples = new Set(edges.map((e) => `${e.sourceId}|${e.targetId}|${e.type}`));
  const isOrphan = (i: number) => i >= 280 && i < 300;
  let round = 0;
  while (edges.length < 2000 && round < 200) {
    for (let i = 0; i < 500 && edges.length < 2000; i += 1) {
      const target = (i * 7919 + round * 104729 + 13) % 500;
      if (i === target || isOrphan(i) || isOrphan(target)) continue;
      const type = fillerTypes[(i + round) % fillerTypes.length]!;
      const key = `e${i}|e${target}|${type}`;
      if (seenTriples.has(key)) continue;
      seenTriples.add(key);
      push(`e${i}`, `e${target}`, type);
    }
    round += 1;
  }
  const base = { centerId: null, truncated: false, nodes, edges };
  const payloads = new Map(
    Array.from({ length: 50 }, (_, i) => [`e${i}`, i < 30 ? { rationale: `Because ${i}` } : {}]),
  );

  it("dataset shape is exact: 500 nodes (kind census), 2000 edges, unique ids", () => {
    expect(base.nodes).toHaveLength(500);
    expect(new Set(base.nodes.map((n) => n.id)).size).toBe(500);
    expect(base.edges).toHaveLength(2000);
    const census = (kind: string) => base.nodes.filter((n) => n.kind === kind).length;
    expect(census("DECISION")).toBe(50);
    expect(census("REQUIREMENT")).toBe(100);
    expect(census("TASK")).toBe(150);
    expect(census("ROADMAP_ITEM")).toBe(30);
    expect(census("SOURCE")).toBe(20);
  });

  it("canonical node identity is preserved through flow projection (100%, 0 duplicates)", () => {
    const flow = projectionToFlow(base as never);
    expect(flow.nodes).toHaveLength(500);
    expect(new Set(flow.nodes.map((n) => n.id))).toEqual(new Set(base.nodes.map((n) => n.id)));
    expect(flow.edges).toHaveLength(2000);
  });

  it("extended analysis finds exactly the 20 orphan tasks and 20 rationale-less decisions", () => {
    const out = analyzeGraph(base as never, { extended: true, payloads: payloads as never });
    const orphans = out.findings
      .filter((f) => f.kind === "TASK_WITHOUT_REQUIREMENT")
      .flatMap((f) => f.entityIds)
      .sort();
    expect(orphans).toEqual([...ORPHAN_TASKS].sort());
    const rationaleLess = out.findings
      .filter((f) => f.kind === "DECISION_WITHOUT_RATIONALE")
      .flatMap((f) => f.entityIds)
      .sort();
    expect(rationaleLess).toEqual(Array.from({ length: 20 }, (_, i) => `e${30 + i}`).sort());
  });

  it("scenario isolation: 20 removal scenarios never mutate the base projection", () => {
    const snapshot = JSON.stringify(base);
    for (let s = 0; s < 20; s += 1) {
      const result = applyScenarioOps(
        base as never,
        [{ type: "REMOVE_ENTITY", entityId: `e${50 + s}` }] as never,
      );
      expect(result.projection.nodes.some((n) => n.id === `e${50 + s}`)).toBe(false);
      expect(
        result.projection.edges.some(
          (e) => e.sourceId === `e${50 + s}` || e.targetId === `e${50 + s}`,
        ),
      ).toBe(false);
    }
    expect(JSON.stringify(base)).toBe(snapshot);
  });

  it("diff vs a scenario is exact on nodes (added 1 / removed 1 / modified 1)", () => {
    const scenario = applyScenarioOps(
      base as never,
      [
        { type: "REMOVE_ENTITY", entityId: "e50" },
        {
          type: "ADD_ENTITY",
          node: {
            id: "e-new",
            kind: "REQUIREMENT",
            title: "Scenario requirement",
            status: "ACTIVE",
            depth: 0,
            stale: false,
            evidenceCount: 0,
          },
        },
        { type: "MODIFY_SCOPE", entityId: "e51", title: "Retitled requirement" },
      ] as never,
    );
    const diff = diffProjections(base as never, scenario.projection as never);
    expect(diff.addedNodes.map((n) => n.id)).toEqual(["e-new"]);
    expect(diff.removedNodes.map((n) => n.id)).toEqual(["e50"]);
    expect(diff.modifiedNodes.map((n) => n.id)).toEqual(["e51"]);
    expect(diff.addedEdges).toHaveLength(0);
    expect(diff.removedEdges.length).toBeGreaterThanOrEqual(4);
    expect(diff.removedEdges.every((e) => e.sourceId === "e50" || e.targetId === "e50")).toBe(true);
  });
});
