import {
  Inject,
  Injectable,
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { graphAnswerSchema } from "@onesource/shared";
import { z } from "zod";
import { AiGatewayService } from "../ai/ai.service.js";
import { RelationshipsService } from "../relationships/relationships.service.js";
import type {
  GraphAnalysis,
  GraphAnswer,
  GraphSuggestionDecisionInput,
  GraphSuggestionDecisionResult,
  GraphSuggestions,
  GraphAskInput,
  GraphExpandQuery,
  GraphImpactReport,
  GraphSimulateImpactInput,
  GraphPathHttpQuery,
  GraphProjection,
  GraphTraceResult,
  ProjectGraphQuery,
  GraphScenarioRequest,
  GraphScenarioResult,
  GraphCompareRequest,
  GraphCompareResult,
  GraphStateRef,
} from "@onesource/shared";
import { GraphProjectionService } from "./graph-projection.service.js";
import { analyzeGraph } from "./graph-analysis.js";
import { computeImpact } from "./graph-impact.js";
import { applyScenarioOps } from "./graph-scenarios.js";
import { diffProjections } from "./graph-diff.js";
import { computeSuggestions } from "./graph-suggestions.js";
import { GraphHistoryService } from "./graph-history.service.js";
import { prisma } from "@onesource/database";
import type { GraphHealth } from "@onesource/shared";

/**
 * Stage 3.12.3: Graph Query & Retrieval Engine facade.
 * Owns filter/pagination semantics on top of capped projections; all reads
 * stay authorized through the projection engine (assertProjectAccess /
 * assertEntityAccess). Pagination is node-window based: edges are always
 * restricted to the returned node set so the view stays self-consistent.
 */
@Injectable()
export class GraphQueryService {
  constructor(
    @Inject(GraphProjectionService) private readonly projection: GraphProjectionService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(RelationshipsService) private readonly relationships: RelationshipsService,
    @Inject(GraphHistoryService) private readonly history: GraphHistoryService,
  ) {}

  async getProjectGraph(
    userId: string,
    projectId: string,
    query: ProjectGraphQuery,
  ): Promise<GraphProjection> {
    const full = await this.projection.projectProjectGraph(userId, projectId);
    let nodes = full.nodes;
    if (query.kinds?.length) {
      const kinds = new Set(query.kinds);
      nodes = nodes.filter((n) => kinds.has(n.kind));
    }
    nodes = this.applyNodeFilters(nodes, query, null);
    let edges = full.edges;
    if (query.types?.length) {
      const types = new Set(query.types);
      edges = edges.filter((e) => types.has(e.type));
    }
    const offset = query.offset ?? 0;
    const paged =
      query.limit !== undefined ? nodes.slice(offset, offset + query.limit) : nodes.slice(offset);
    const included = new Set(paged.map((n) => n.id));
    const truncated = full.truncated || paged.length !== nodes.length || offset > 0;
    return {
      centerId: full.centerId,
      nodes: paged,
      edges: edges.filter((e) => included.has(e.sourceId) && included.has(e.targetId)),
      truncated,
    };
  }

  async expandNeighborhood(
    userId: string,
    entityId: string,
    query: GraphExpandQuery,
  ): Promise<GraphProjection> {
    const full = await this.projection.projectNeighborhood(userId, entityId, query);
    const nodes = this.applyNodeFilters(full.nodes, query, entityId);
    const included = new Set(nodes.map((n) => n.id));
    return {
      centerId: full.centerId,
      nodes,
      edges: full.edges.filter((e) => included.has(e.sourceId) && included.has(e.targetId)),
      truncated: full.truncated || nodes.length !== full.nodes.length,
    };
  }

  /** Stage 3.12.9: dependency findings over the capped project projection. */
  async getAnalysis(userId: string, projectId: string): Promise<GraphAnalysis> {
    const full = await this.projection.projectProjectGraph(userId, projectId);
    return analyzeGraph(full);
  }

  /**
   * 3.12.19: graph health — extended quality findings (tasks without
   * requirements, decisions without rationale, roadmap items without goals,
   * broken references to archived endpoints, dependency bottlenecks,
   * unreviewed inferred links) + coverage/statistics. Completeness is not
   * product quality: ratios describe structure, not correctness.
   */
  async getGraphHealth(userId: string, projectId: string): Promise<GraphHealth> {
    const full = await this.projection.projectProjectGraph(userId, projectId);
    const nodeIds = full.nodes.map((n) => n.id);
    const [payloadRows, rels] = await Promise.all([
      nodeIds.length > 0
        ? prisma.productEntity.findMany({
            where: { id: { in: nodeIds } },
            select: { id: true, payloadJson: true },
          })
        : Promise.resolve([]),
      prisma.relationship.findMany({
        where: { source: { projectId } },
        select: {
          id: true,
          sourceId: true,
          targetId: true,
          type: true,
          source: { select: { status: true } },
          target: { select: { status: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const payloads = new Map<string, Record<string, unknown>>();
    for (const row of payloadRows) {
      try {
        const parsed = JSON.parse(row.payloadJson) as unknown;
        if (typeof parsed === "object" && parsed !== null) {
          payloads.set(row.id, parsed as Record<string, unknown>);
        }
      } catch {
        // Malformed payload JSON: treated as no payload (rationale check fails safe).
      }
    }
    const brokenReferences = rels
      .filter((r) => r.source?.status === "ARCHIVED" || r.target?.status === "ARCHIVED")
      .map((r) => ({
        edgeId: r.id,
        sourceId: r.sourceId,
        targetId: r.targetId,
        type: r.type,
        missingEndpoint:
          r.source?.status === "ARCHIVED" && r.target?.status === "ARCHIVED"
            ? ("both" as const)
            : r.source?.status === "ARCHIVED"
              ? ("source" as const)
              : ("target" as const),
      }));
    const analysis = analyzeGraph(full, { extended: true, payloads, brokenReferences });

    const kindById = new Map(full.nodes.map((n) => [n.id, n.kind]));
    const nodesByKind: Record<string, number> = {};
    const degree = new Map<string, number>();
    for (const n of full.nodes) {
      nodesByKind[n.kind] = (nodesByKind[n.kind] ?? 0) + 1;
      degree.set(n.id, 0);
    }
    for (const e of full.edges) {
      degree.set(e.sourceId, (degree.get(e.sourceId) ?? 0) + 1);
      if (e.targetId !== e.sourceId) degree.set(e.targetId, (degree.get(e.targetId) ?? 0) + 1);
    }
    const round4 = (x: number) => Math.round(x * 10000) / 10000;
    const reqDec = full.nodes.filter((n) => n.kind === "REQUIREMENT" || n.kind === "DECISION");
    const evidenceCoverageRatio =
      reqDec.length === 0
        ? 1
        : round4(reqDec.filter((n) => n.evidenceCount > 0).length / reqDec.length);
    const linkedRatio =
      full.nodes.length === 0
        ? 1
        : round4(full.nodes.filter((n) => (degree.get(n.id) ?? 0) > 0).length / full.nodes.length);
    const tracedTo = (kind: string) => kind === "DECISION" || kind === "TASK";
    const reqs = full.nodes.filter((n) => n.kind === "REQUIREMENT");
    const traceable = reqs.filter((n) =>
      full.edges.some(
        (e) =>
          (e.sourceId === n.id && tracedTo(kindById.get(e.targetId) ?? "")) ||
          (e.targetId === n.id && tracedTo(kindById.get(e.sourceId) ?? "")),
      ),
    );
    const traceabilityRatio = reqs.length === 0 ? 1 : round4(traceable.length / reqs.length);
    const countKind = (kind: string) => analysis.findings.filter((f) => f.kind === kind).length;

    return {
      findings: analysis.findings,
      coverage: {
        totalNodes: full.nodes.length,
        totalEdges: full.edges.length,
        nodesByKind,
        orphanCount: countKind("ORPHAN"),
        evidenceCoverageRatio,
        linkedRatio,
        traceabilityRatio,
      },
      statistics: {
        staleLinks: countKind("STALE_LINK"),
        brokenReferences: brokenReferences.length,
        inferredUnverified: countKind("UNREVIEWED_INFERRED"),
        hubCount: countKind("HIGHLY_CONNECTED"),
      },
      generatedAt: new Date().toISOString(),
    };
  }

  /** Stage 3.12.10: simulated impact report (read-only; depth parity with ImpactService.analyse default 3). */
  async simulateImpact(
    userId: string,
    entityId: string,
    input: GraphSimulateImpactInput,
  ): Promise<GraphImpactReport> {
    const full = await this.projection.projectNeighborhood(userId, entityId, {
      depth: input.maxDepth ?? 3,
    });
    return computeImpact(full, entityId, input.changeType);
  }

  /** 3.12.13: apply hypothetical ops to a cloned full-project projection. Read-only; outsider 404 via projection service. */
  async simulateScenario(
    userId: string,
    projectId: string,
    input: GraphScenarioRequest,
  ): Promise<GraphScenarioResult> {
    const base = await this.projection.projectProjectGraph(userId, projectId);
    return applyScenarioOps(base, input.operations);
  }

  /** 3.12.14: diff two graph states (current/scenario; history refs resolve from 3.12.17). Read-only. */
  async compareGraphs(
    userId: string,
    projectId: string,
    input: GraphCompareRequest,
  ): Promise<GraphCompareResult> {
    const base = await this.projection.projectProjectGraph(userId, projectId);
    const label = (ref: GraphStateRef): string =>
      ref.kind === "CURRENT"
        ? "Current"
        : ref.kind === "SCENARIO"
          ? "Scenario"
          : `History @ ${ref.at}`;
    const resolve = async (ref: GraphStateRef): Promise<GraphProjection> => {
      switch (ref.kind) {
        case "CURRENT":
          return base;
        case "SCENARIO":
          return applyScenarioOps(base, ref.operations).projection;
        case "HISTORY": {
          const hist = await this.history.getHistoryAt(userId, projectId, ref.at);
          return hist.projection;
        }
      }
    };
    const [a, b] = await Promise.all([resolve(input.a), resolve(input.b)]);
    return {
      aLabel: label(input.a),
      bLabel: label(input.b),
      diff: diffProjections(a, b),
    };
  }

  /**
   * Stage 3.12.11: deterministic graph assistant. The subgraph context rides
   * in a GRAPH_ASSISTANT_REQUEST prompt to the fake provider (ai-core),
   * which derives the answer from that JSON; citations are re-validated
   * against the subgraph id sets before returning. Read-only.
   */
  async askGraph(
    userId: string,
    scope: { entityId: string } | { projectId: string },
    input: GraphAskInput,
  ): Promise<GraphAnswer> {
    const projection =
      "entityId" in scope
        ? await this.projection.projectNeighborhood(userId, scope.entityId, { depth: 5 })
        : await this.projection.projectProjectGraph(userId, scope.projectId);
    const context = {
      centerId: projection.centerId,
      nodes: projection.nodes.map((n) => ({
        id: n.id,
        title: n.title,
        kind: n.kind,
        evidenceCount: n.evidenceCount,
      })),
      edges: projection.edges.map((e) => ({
        id: e.id,
        sourceId: e.sourceId,
        targetId: e.targetId,
        type: e.type,
      })),
    };
    const userPrompt = [
      "GRAPH_ASSISTANT_REQUEST",
      `Question: ${input.question}`,
      `Subgraph JSON: ${JSON.stringify(context)}`,
      "Return JSON only: {answer:string, nodeIds:string[], edgeIds:string[]}. Cite only ids present in the subgraph.",
    ].join("\n");
    const result = await this.ai.generateStructured({
      maxTokens: 1200,
      messages: [
        {
          role: "system",
          content:
            "You answer questions about a product impact graph using ONLY the provided subgraph JSON.",
        },
        { role: "user", content: userPrompt },
      ],
    });
    const parsed = graphAnswerSchema.safeParse(result.data);
    if (!parsed.success) {
      throw new InternalServerErrorException("Graph assistant returned an unusable answer.");
    }
    const nodeIdSet = new Set(projection.nodes.map((n) => n.id));
    const edgeIdSet = new Set(projection.edges.map((e) => e.id));
    return {
      answer: parsed.data.answer,
      nodeIds: parsed.data.nodeIds.filter((id) => nodeIdSet.has(id)),
      edgeIds: parsed.data.edgeIds.filter((id) => edgeIdSet.has(id)),
    };
  }

  /**
   * Stage 3.12.12: deterministic suggestions from the rule engine, phrased
   * by the fake provider (RELATIONSHIP_SUGGESTION_REQUEST). Narration is
   * best-effort: provider failure leaves narration null, suggestions stand.
   */
  async getSuggestions(userId: string, projectId: string): Promise<GraphSuggestions> {
    const full = await this.projection.projectProjectGraph(userId, projectId);
    const base = computeSuggestions(full);
    if (base.length === 0) return { suggestions: [] };
    const narrations = new Map<string, string>();
    try {
      const userPrompt = [
        "RELATIONSHIP_SUGGESTION_REQUEST",
        `Suggestions JSON: ${JSON.stringify({ suggestions: base })}`,
        "Return JSON only: {narrations:{key:string,text:string}[]}.",
      ].join("\n");
      const result = await this.ai.generateStructured({
        maxTokens: 1600,
        messages: [
          {
            role: "system",
            content:
              "You phrase relationship suggestions for a product graph. Never invent new suggestions.",
          },
          { role: "user", content: userPrompt },
        ],
      });
      const parsed = z
        .object({ narrations: z.array(z.object({ key: z.string(), text: z.string() })) })
        .safeParse(result.data);
      if (parsed.success) {
        for (const n of parsed.data.narrations) narrations.set(n.key, n.text);
      }
    } catch {
      // Narration is optional decoration; rule findings remain authoritative.
    }
    return {
      suggestions: base.map((s) => ({ ...s, narration: narrations.get(s.key) ?? null })),
    };
  }

  /** Accept = the ONLY write path: delegates to RelationshipsService rules. */
  async acceptSuggestion(
    userId: string,
    projectId: string,
    input: GraphSuggestionDecisionInput,
  ): Promise<GraphSuggestionDecisionResult> {
    const { suggestions } = await this.getSuggestions(userId, projectId);
    const found = suggestions.find((s) => s.key === input.key);
    if (!found) throw new NotFoundException("Suggestion not found.");
    if (found.kind === "STALE_LINK") {
      return { status: "ACKNOWLEDGED", key: found.key, relationship: null };
    }
    const relationship = await this.relationships.createRelationship(userId, found.sourceId, {
      targetId: found.targetId,
      type: found.type,
      verificationStatus: "UNVERIFIED",
      explanation: `Accepted from graph suggestion ${found.kind}: ${found.evidence[0] ?? ""}`,
      reason: "graph-suggestion-accept",
    });
    return { status: "CREATED", key: found.key, relationship };
  }

  /** Dismissal is stateless (no writes, nothing persisted). */
  async rejectSuggestion(
    userId: string,
    projectId: string,
    input: GraphSuggestionDecisionInput,
  ): Promise<GraphSuggestionDecisionResult> {
    const { suggestions } = await this.getSuggestions(userId, projectId);
    if (!suggestions.some((s) => s.key === input.key)) {
      throw new NotFoundException("Suggestion not found.");
    }
    return { status: "DISMISSED", key: input.key, relationship: null };
  }

  /** Stage 3.12.8: shortest evidence-carrying path between two entities. */
  async getTracePath(
    userId: string,
    fromId: string,
    query: GraphPathHttpQuery,
  ): Promise<GraphTraceResult> {
    return this.projection.findTracePath(userId, fromId, query.toId, query);
  }

  /** Title-search / staleness / evidence filters; the expansion center is always kept. */
  private applyNodeFilters(
    nodes: GraphProjection["nodes"],
    query: { q?: string; stale?: boolean; hasEvidence?: boolean },
    keepId: string | null,
  ): GraphProjection["nodes"] {
    let out = nodes;
    if (query.q) {
      const needle = query.q.toLowerCase();
      out = out.filter((n) => n.id === keepId || n.title.toLowerCase().includes(needle));
    }
    if (query.stale !== undefined) {
      out = out.filter((n) => n.id === keepId || n.stale === query.stale);
    }
    if (query.hasEvidence !== undefined) {
      out = out.filter((n) => n.id === keepId || n.evidenceCount > 0 === query.hasEvidence);
    }
    return out;
  }
}
