import { describe, expect, it } from "vitest";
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
} from "@onesource/shared";
import { GraphProjectionService } from "./graph/graph-projection.service.js";
import { GraphQueryService } from "./graph/graph-query.service.js";
import { isSpecializedKind, projectionToFlow } from "../../web/src/components/ide/graph/graph-flow";
import { GRAPH_NODE_TYPES } from "../../web/src/components/ide/graph/graph-node-types";
import {
  clearGraphLayoutCache,
  layoutFlowNodes,
} from "../../web/src/components/ide/graph/graph-layout";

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
    expect(graphNodeKindSchema.options).toHaveLength(15);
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
