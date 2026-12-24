"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useRef,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type {
  GraphNodeDto,
  GraphAnalysis,
  GraphAnswer,
  GraphSuggestion,
  GraphFinding,
  GraphImpactChangeType,
  GraphImpactReport,
  GraphProjection,
  GraphTraceResult,
  ProductEntityType,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import {
  expandGraphNeighborhood,
  getGraphAnalysis,
  getProjectGraph,
  getTracePath,
  askEntityGraph,
  askProjectGraph,
  acceptGraphSuggestion,
  getGraphSuggestions,
  rejectGraphSuggestion,
  simulateGraphImpact,
} from "@/lib/api/graph";
import { Controls, MiniMap, ReactFlow, ReactFlowProvider, useReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { projectionToFlow, type GraphFlowEdge, type GraphFlowNode } from "./graph-flow";
import { layoutFlowNodes } from "./graph-layout";
import { GRAPH_NODE_TYPES } from "./graph-node-types";
import { GRAPH_FOCUS_EVENT } from "./open-in-graph";

type GraphMode = "EXPLORE" | "TRACE" | "ANALYZE";

const MODES: Array<{ id: GraphMode; label: string }> = [
  { id: "EXPLORE", label: "Explore" },
  { id: "TRACE", label: "Trace" },
  { id: "ANALYZE", label: "Analyze" },
];
const GRAPH_FILTER_KINDS = [
  "REQUIREMENT",
  "DECISION",
  "TASK",
  "MILESTONE",
  "METRIC",
  "GOAL",
  "FEATURE",
  "INSIGHT",
  "OPPORTUNITY",
  "RISK",
  "ASSUMPTION",
  "ROADMAP",
  "ROADMAP_ITEM",
  "PRODUCT",
  "SOURCE",
] as const;

/**
 * Stage 3.12.4: Graph Explorer.
 * Explore mode renders the authorized projection (plain grouped layout
 * until React Flow lands in 3.12.5) with an entity inspector showing
 * incident relationships. Trace (3.12.8) and Analyze (3.12.9) modes are
 * stubbed here. Deep-links from editors arrive via GRAPH_FOCUS_EVENT and
 * center the neighborhood on the target entity.
 */

function GraphCanvas({
  nodes,
  edges,
  centerId,
  onSelect,
  onFocus,
}: {
  nodes: GraphFlowNode[];
  edges: GraphFlowEdge[];
  centerId: string | null;
  onSelect: (id: string) => void;
  onFocus: (id: string) => void;
}): JSX.Element {
  const rf = useReactFlow();
  const signature = `${centerId ?? "project"}:${nodes.map((n) => n.id).join(",")}`;
  const lastSignature = useRef("");
  useEffect(() => {
    if (signature === lastSignature.current || nodes.length === 0) return;
    lastSignature.current = signature;
    const t = setTimeout(() => rf.fitView({ padding: 0.2 }), 60);
    return () => clearTimeout(t);
  }, [signature, nodes.length, rf]);
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={GRAPH_NODE_TYPES}
      onNodeClick={(_, node) => onSelect(node.id)}
      onNodeDoubleClick={(_, node) => onFocus(node.id)}
      minZoom={0.2}
    >
      <Controls position="bottom-left" />
      <MiniMap position="bottom-right" pannable zoomable />
    </ReactFlow>
  );
}

export function GraphExplorer(): JSX.Element {
  const ide = useIde();
  const projectId = ide.projectId;
  const [projection, setProjection] = useState<GraphProjection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<GraphMode>("EXPLORE");
  const [filterQ, setFilterQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [filterKind, setFilterKind] = useState("");
  const [filterStale, setFilterStale] = useState(false);
  const [filterEvidence, setFilterEvidence] = useState(false);
  const [focusedMode, setFocusedMode] = useState(false);
  const focusedModeRef = useRef(false);
  const selectedIdRef = useRef<string | null>(null);
  focusedModeRef.current = focusedMode;
  selectedIdRef.current = selectedId;

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(filterQ.trim()), 300);
    return () => clearTimeout(t);
  }, [filterQ]);
  const [traceFromId, setTraceFromId] = useState("");
  const [traceToId, setTraceToId] = useState("");
  const [traceResult, setTraceResult] = useState<GraphTraceResult | null>(null);
  const [traceBusy, setTraceBusy] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<GraphAnalysis | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeEdgeIds, setAnalyzeEdgeIds] = useState<string[]>([]);
  const [simChangeType, setSimChangeType] = useState<GraphImpactChangeType>("REMOVE");
  const [simReport, setSimReport] = useState<GraphImpactReport | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simEdgeIds, setSimEdgeIds] = useState<string[]>([]);
  const [simNodeIds, setSimNodeIds] = useState<string[]>([]);
  const [askOpen, setAskOpen] = useState(false);
  const [askText, setAskText] = useState("");
  const [askBusy, setAskBusy] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [askAnswer, setAskAnswer] = useState<GraphAnswer | null>(null);
  const [suggestions, setSuggestions] = useState<GraphSuggestion[] | null>(null);
  const [suggBusyKey, setSuggBusyKey] = useState<string | null>(null);
  const [suggError, setSuggError] = useState<string | null>(null);
  const [focusStack, setFocusStack] = useState<Array<{ centerId: string | null; label: string }>>(
    [],
  );
  const projectionRef = useRef<GraphProjection | null>(null);
  projectionRef.current = projection;
  const [flowNodes, setFlowNodes] = useState<GraphFlowNode[]>([]);
  const [flowEdges, setFlowEdges] = useState<GraphFlowEdge[]>([]);

  useEffect(() => {
    if (!projection) {
      setFlowNodes([]);
      setFlowEdges([]);
      return;
    }
    const traceEdgeIds = new Set(
      (traceResult?.hops ?? []).map((h) => h.edgeId).filter((id): id is string => !!id),
    );
    const traceNodeIds = new Set((traceResult?.hops ?? []).map((h) => h.entityId));
    for (const id of analyzeEdgeIds) traceEdgeIds.add(id);
    for (const id of simEdgeIds) traceEdgeIds.add(id);
    for (const id of simNodeIds) traceNodeIds.add(id);
    const flaggedNodeIds = new Set((analysis?.findings ?? []).flatMap((f) => f.entityIds));
    const { nodes, edges } = projectionToFlow(projection, {
      edgeIds: traceEdgeIds,
      nodeIds: traceNodeIds,
      flaggedNodeIds,
    });
    setFlowEdges(edges);
    let cancelled = false;
    void layoutFlowNodes(nodes, edges).then((positioned) => {
      if (!cancelled) setFlowNodes(positioned);
    });
    return () => {
      cancelled = true;
    };
  }, [projection, traceResult, analysis, analyzeEdgeIds, simEdgeIds, simNodeIds]);

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const params = {
        q: debouncedQ || undefined,
        kinds: filterKind ? [filterKind as ProductEntityType] : undefined,
        stale: filterStale || undefined,
        hasEvidence: filterEvidence || undefined,
      };
      if (focusedModeRef.current && selectedIdRef.current) {
        setProjection(
          await expandGraphNeighborhood(selectedIdRef.current, { depth: 2, ...params }),
        );
      } else {
        setProjection(await getProjectGraph(projectId, params));
      }
    } catch {
      setError("Could not load the impact graph for this project.");
    } finally {
      setLoading(false);
    }
  }, [projectId, debouncedQ, filterKind, filterStale, filterEvidence]);

  useEffect(() => {
    void load();
  }, [load]);

  const runTrace = useCallback(async () => {
    if (!traceFromId || !traceToId) return;
    setTraceBusy(true);
    setTraceError(null);
    try {
      setTraceResult(await getTracePath(traceFromId, traceToId));
    } catch {
      setTraceError("Could not trace a path between the selected entities.");
      setTraceResult(null);
    } finally {
      setTraceBusy(false);
    }
  }, [traceFromId, traceToId]);

  const loadAnalysis = useCallback(async () => {
    if (!projectId) return;
    setAnalyzeError(null);
    try {
      setAnalysis(await getGraphAnalysis(projectId));
    } catch {
      setAnalyzeError("Could not load dependency analysis for this project.");
    }
  }, [projectId]);

  const loadSuggestions = useCallback(async () => {
    if (!projectId) return;
    setSuggError(null);
    try {
      const out = await getGraphSuggestions(projectId);
      setSuggestions(out.suggestions);
    } catch {
      setSuggError("Could not load relationship suggestions for this project.");
    }
  }, [projectId]);

  useEffect(() => {
    if (mode === "ANALYZE") {
      void loadAnalysis();
      void loadSuggestions();
    }
  }, [mode, loadAnalysis, loadSuggestions]);

  const focusFinding = useCallback((f: GraphFinding) => {
    if (f.entityIds[0]) setSelectedId(f.entityIds[0]);
    setAnalyzeEdgeIds(f.edgeIds);
  }, []);

  const runSimulation = useCallback(async () => {
    if (!selectedIdRef.current) return;
    setSimBusy(true);
    setSimError(null);
    try {
      const report = await simulateGraphImpact(selectedIdRef.current, simChangeType);
      setSimReport(report);
      setSimEdgeIds(report.affectedEdgeIds);
      setSimNodeIds(report.affectedNodes.map((n) => n.entityId));
    } catch {
      setSimError("Could not simulate impact for this entity.");
      setSimReport(null);
    } finally {
      setSimBusy(false);
    }
  }, [simChangeType]);

  const clearSimulation = useCallback(() => {
    setSimReport(null);
    setSimEdgeIds([]);
    setSimNodeIds([]);
    setSimError(null);
  }, []);

  const askQuestion = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed) return;
      setAskBusy(true);
      setAskError(null);
      try {
        const scopeId = selectedIdRef.current;
        setAskAnswer(
          scopeId
            ? await askEntityGraph(scopeId, trimmed)
            : projectId
              ? await askProjectGraph(projectId, trimmed)
              : null,
        );
      } catch {
        setAskError("Could not answer that question about the graph.");
        setAskAnswer(null);
      } finally {
        setAskBusy(false);
      }
    },
    [projectId],
  );

  const decideSuggestion = useCallback(
    async (suggestion: GraphSuggestion, accept: boolean) => {
      if (!projectId) return;
      setSuggBusyKey(suggestion.key);
      setSuggError(null);
      try {
        if (accept) {
          await acceptGraphSuggestion(projectId, suggestion.key);
          setSuggestions((cur) => (cur ?? []).filter((s) => s.key !== suggestion.key));
          await load();
          void loadSuggestions();
        } else {
          await rejectGraphSuggestion(projectId, suggestion.key);
          setSuggestions((cur) => (cur ?? []).filter((s) => s.key !== suggestion.key));
        }
      } catch {
        setSuggError(
          accept
            ? "Could not accept that suggestion (the link may already exist)."
            : "Could not dismiss that suggestion.",
        );
      } finally {
        setSuggBusyKey(null);
      }
    },
    [projectId, load, loadSuggestions],
  );

  const focusedPrevRef = useRef(false);
  useEffect(() => {
    const wasFocused = focusedPrevRef.current;
    focusedPrevRef.current = focusedMode;
    if (focusedMode || wasFocused) void load();
  }, [selectedId, focusedMode, load]);

  const applyExpansion = useCallback(
    async (entityId: string) => {
      setMode("EXPLORE");
      setLoading(true);
      setError(null);
      try {
        const centered = await expandGraphNeighborhood(entityId, { depth: 2 });
        setProjection(centered);
        setSelectedId(entityId);
      } catch {
        // Not a Product Brain entity (e.g. linked domain object): fall back
        // to the whole-project view and select the node if it appears there.
        try {
          if (projectId) setProjection(await getProjectGraph(projectId));
          setSelectedId(entityId);
        } catch {
          setError("Could not load the impact graph for this project.");
        }
      } finally {
        setLoading(false);
      }
    },
    [projectId],
  );

  const focusEntity = useCallback(
    async (entityId: string) => {
      const current = projectionRef.current;
      if (current?.centerId !== entityId) {
        setFocusStack((stack) => [
          ...stack,
          {
            centerId: current?.centerId ?? null,
            label: current?.centerId
              ? (current.nodes.find((n) => n.id === current.centerId)?.title ?? "Centered")
              : "Whole project",
          },
        ]);
      }
      await applyExpansion(entityId);
    },
    [applyExpansion],
  );

  const navigateTo = useCallback(
    async (index: number) => {
      const current = projectionRef.current;
      const crumbs = [
        ...focusStack,
        {
          centerId: current?.centerId ?? null,
          label: current?.centerId
            ? (current.nodes.find((n) => n.id === current.centerId)?.title ?? "Centered")
            : "Whole project",
        },
      ];
      const target = crumbs[index];
      if (!target) return;
      setFocusStack(crumbs.slice(0, index));
      if (target.centerId === null) {
        await load();
      } else {
        await applyExpansion(target.centerId);
      }
    },
    [applyExpansion, focusStack, load],
  );

  const resetToProject = useCallback(() => {
    setFocusStack([]);
    void load();
  }, [load]);

  const onCanvasKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!projection || projection.nodes.length === 0) return;
    const ids = projection.nodes.map((n) => n.id);
    const idx = selectedId ? ids.indexOf(selectedId) : -1;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      const next = ids[(idx + 1) % ids.length];
      if (next) setSelectedId(next);
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      const prev = ids[(idx - 1 + ids.length) % ids.length];
      if (prev) setSelectedId(prev);
    } else if (event.key === "Enter" && selectedId) {
      event.preventDefault();
      void focusEntity(selectedId);
    }
  };

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ entityId?: string }>).detail;
      if (detail?.entityId) void focusEntity(detail.entityId);
    };
    window.addEventListener(GRAPH_FOCUS_EVENT, handler);
    return () => window.removeEventListener(GRAPH_FOCUS_EVENT, handler);
  }, [focusEntity]);

  const nodesById = useMemo(() => {
    const map = new Map<string, GraphNodeDto>();
    for (const node of projection?.nodes ?? []) map.set(node.id, node);
    return map;
  }, [projection]);

  useEffect(() => {
    if (!debouncedQ || !projection) return;
    const needle = debouncedQ.toLowerCase();
    const matches = projection.nodes.filter((n) => n.title.toLowerCase().includes(needle));
    const [only] = matches;
    if (matches.length === 1 && only) setSelectedId(only.id);
  }, [debouncedQ, projection]);

  const selected = selectedId ? (nodesById.get(selectedId) ?? null) : null;
  const outgoing = useMemo(
    () =>
      projection && selected ? projection.edges.filter((e) => e.sourceId === selected.id) : [],
    [projection, selected],
  );
  const incoming = useMemo(
    () =>
      projection && selected ? projection.edges.filter((e) => e.targetId === selected.id) : [],
    [projection, selected],
  );

  if (!projectId) {
    return (
      <div data-testid="graph-no-project" className="p-4 text-sm" style={{ color: "var(--muted)" }}>
        Select a project to explore its impact graph.
      </div>
    );
  }

  return (
    <div
      data-testid="graph-explorer"
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Impact Graph</h2>
        <div role="tablist" aria-label="Graph modes" className="flex gap-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              data-testid={`graph-mode-${m.id.toLowerCase()}`}
              onClick={() => {
                setMode(m.id);
                if (m.id === "TRACE") {
                  if (selectedId) setTraceFromId(selectedId);
                } else {
                  setTraceResult(null);
                  setAnalyzeEdgeIds([]);
                }
              }}
              className={`rounded border px-2 py-1 text-sm ${
                mode === m.id
                  ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                  : "hover:bg-neutral-100 dark:hover:bg-neutral-800"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        {projection ? (
          <span data-testid="graph-counts" className="text-sm" style={{ color: "var(--muted)" }}>
            {projection.nodes.length} nodes · {projection.edges.length} relationships
            {projection.truncated ? " · truncated at cap" : ""}
            {projection.centerId ? " · centered view" : ""}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded border px-2 py-1 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
        >
          Refresh
        </button>
        <button
          type="button"
          data-testid="graph-assistant-toggle"
          aria-expanded={askOpen}
          onClick={() => setAskOpen((v) => !v)}
          className="rounded border px-2 py-1 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          Ask assistant
        </button>
        {focusStack.length > 0 ? (
          <nav
            data-testid="graph-breadcrumb"
            aria-label="Graph focus path"
            className="flex items-center gap-1 text-sm"
          >
            {[
              ...focusStack,
              {
                centerId: projection?.centerId ?? null,
                label: projection?.centerId
                  ? (nodesById.get(projection.centerId)?.title ?? "Centered")
                  : "Whole project",
              },
            ].map((crumb, i, arr) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 ? <span style={{ color: "var(--muted)" }}>/</span> : null}
                {i < arr.length - 1 ? (
                  <button
                    type="button"
                    data-testid="graph-breadcrumb-chip"
                    onClick={() => void navigateTo(i)}
                    className="rounded border px-1.5 py-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    {crumb.label}
                  </button>
                ) : (
                  <span className="font-medium">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        {projection?.centerId ? (
          <button
            type="button"
            data-testid="graph-reset-view"
            onClick={() => resetToProject()}
            disabled={loading}
            className="rounded border px-2 py-1 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
          >
            Whole project
          </button>
        ) : null}
      </div>

      {mode === "EXPLORE" ? (
        <div
          data-testid="graph-filter-toolbar"
          className="flex flex-wrap items-center gap-2 text-sm"
        >
          <input
            data-testid="graph-filter-search"
            type="search"
            value={filterQ}
            onChange={(e) => setFilterQ(e.target.value)}
            placeholder="Search nodes by title..."
            aria-label="Search graph nodes"
            className="rounded border px-2 py-1"
          />
          <select
            data-testid="graph-filter-kind"
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value)}
            aria-label="Filter by kind"
            className="rounded border px-2 py-1"
          >
            <option value="">All kinds</option>
            {GRAPH_FILTER_KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1">
            <input
              data-testid="graph-filter-stale"
              type="checkbox"
              checked={filterStale}
              onChange={(e) => setFilterStale(e.target.checked)}
            />
            Stale only
          </label>
          <label className="flex items-center gap-1">
            <input
              data-testid="graph-filter-evidence"
              type="checkbox"
              checked={filterEvidence}
              onChange={(e) => setFilterEvidence(e.target.checked)}
            />
            Has evidence
          </label>
          <label className="flex items-center gap-1">
            <input
              data-testid="graph-filter-focused"
              type="checkbox"
              checked={focusedMode}
              onChange={(e) => setFocusedMode(e.target.checked)}
            />
            Focused subgraph
          </label>
          <button
            type="button"
            data-testid="graph-filter-clear"
            onClick={() => {
              setFilterQ("");
              setFilterKind("");
              setFilterStale(false);
              setFilterEvidence(false);
              setFocusedMode(false);
            }}
            className="rounded border px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Clear filters
          </button>
        </div>
      ) : null}
      {askOpen ? (
        <div
          data-testid="graph-assistant-panel"
          className="flex flex-col gap-2 rounded border p-3 text-sm"
        >
          <div className="flex flex-wrap items-center gap-1">
            {selected ? (
              <>
                <button
                  type="button"
                  data-testid="graph-assistant-starter-why"
                  onClick={() =>
                    void askQuestion(`Why is ${selected.title} connected in this graph?`)
                  }
                  className="rounded border px-2 py-0.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  Why is this connected?
                </button>
                <button
                  type="button"
                  data-testid="graph-assistant-starter-dependents"
                  onClick={() => void askQuestion(`What depends on ${selected.title}?`)}
                  className="rounded border px-2 py-0.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  What depends on this?
                </button>
              </>
            ) : null}
            <button
              type="button"
              data-testid="graph-assistant-starter-evidence"
              onClick={() => void askQuestion("Which entities are lacking evidence?")}
              className="rounded border px-2 py-0.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Lacking evidence
            </button>
          </div>
          <div className="flex items-center gap-1">
            <input
              data-testid="graph-assistant-input"
              value={askText}
              onChange={(e) => setAskText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void askQuestion(askText);
              }}
              placeholder="Ask about this graph…"
              className="flex-1 rounded border px-2 py-1"
            />
            <button
              type="button"
              data-testid="graph-assistant-run"
              disabled={askBusy || !askText.trim()}
              onClick={() => void askQuestion(askText)}
              className="rounded border px-2 py-1 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
            >
              Ask
            </button>
          </div>
          {askError ? (
            <p data-testid="graph-assistant-error" className="text-red-600 dark:text-red-400">
              {askError}
            </p>
          ) : null}
          {askAnswer ? (
            <div data-testid="graph-assistant-answer">
              <p>{askAnswer.answer}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {askAnswer.nodeIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    data-testid="graph-assistant-citation"
                    data-node-id={id}
                    onClick={() => setSelectedId(id)}
                    className="rounded border px-1.5 py-0.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    {nodesById.get(id)?.title ?? id}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {mode === "TRACE" ? (
        <div data-testid="graph-trace-panel" className="flex flex-col gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1">
              From
              <select
                data-testid="graph-trace-from"
                value={traceFromId}
                onChange={(e) => setTraceFromId(e.target.value)}
                className="rounded border px-1 py-0.5"
              >
                <option value="">Select source</option>
                {(projection?.nodes ?? []).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title} ({n.kind})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1">
              To
              <select
                data-testid="graph-trace-to"
                value={traceToId}
                onChange={(e) => setTraceToId(e.target.value)}
                className="rounded border px-1 py-0.5"
              >
                <option value="">Select target</option>
                {(projection?.nodes ?? []).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title} ({n.kind})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              data-testid="graph-trace-run"
              disabled={!traceFromId || !traceToId || traceBusy}
              onClick={() => void runTrace()}
              className="rounded border px-2 py-1 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
            >
              Find path
            </button>
          </div>
          {traceError ? (
            <p data-testid="graph-trace-error" className="text-red-600 dark:text-red-400">
              {traceError}
            </p>
          ) : null}
          {traceResult && !traceResult.found ? (
            <p data-testid="graph-trace-none" style={{ color: "var(--muted)" }}>
              No recorded path connects the selected entities — traceability is incomplete here.
            </p>
          ) : null}
          {traceResult?.found ? (
            <ol className="flex flex-col gap-1">
              {traceResult.hops.map((hop) => (
                <li key={hop.entityId} data-testid="graph-trace-hop" className="rounded border p-2">
                  <button
                    type="button"
                    className="font-medium hover:underline"
                    onClick={() => setSelectedId(hop.entityId)}
                  >
                    {hop.title} <span style={{ color: "var(--muted)" }}>({hop.kind})</span>
                  </button>
                  {hop.via ? (
                    <span style={{ color: "var(--muted)" }}>
                      {" "}
                      via {hop.via} ({hop.direction === "IN" ? "upstream" : "downstream"})
                    </span>
                  ) : null}
                  {hop.missingEvidence ? (
                    <span
                      data-testid="graph-trace-missing"
                      className="ml-2 text-amber-600 dark:text-amber-400"
                    >
                      no evidence attached
                    </span>
                  ) : (
                    <ul className="ml-4 list-disc">
                      {hop.evidence.map((ev) => (
                        <li key={ev.id} data-testid="graph-trace-evidence">
                          <span>{ev.sourceLocation}</span>
                          {ev.excerpt ? (
                            <span style={{ color: "var(--muted)" }}> — {ev.excerpt}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
      {mode === "ANALYZE" ? (
        <div data-testid="graph-analyze-panel" className="flex flex-col gap-2 text-sm">
          {analyzeError ? (
            <p data-testid="graph-analyze-error" className="text-red-600 dark:text-red-400">
              {analyzeError}
            </p>
          ) : null}
          {analysis && analysis.findings.length === 0 ? (
            <p data-testid="graph-analyze-empty" style={{ color: "var(--muted)" }}>
              No dependency findings — chains, cycles, hubs, orphans, stale links, and coverage gaps
              are clear.
            </p>
          ) : null}
          <ul className="flex flex-col gap-1">
            {(analysis?.findings ?? []).map((f, i) => (
              <li
                key={`${f.kind}-${f.entityIds.join(",")}-${i}`}
                data-testid="graph-analyze-finding"
                data-finding-kind={f.kind}
                className="rounded border p-2"
              >
                <button
                  type="button"
                  className="text-left hover:underline"
                  onClick={() => focusFinding(f)}
                >
                  <span className="font-medium">{f.kind.replaceAll("_", " ")}</span>{" "}
                  <span style={{ color: "var(--muted)" }}>({f.severity})</span> — {f.message}
                </button>
              </li>
            ))}
          </ul>
          <div data-testid="graph-suggestions" className="mt-2 border-t pt-2">
            <div className="flex items-center gap-2">
              <p className="font-medium">Relationship suggestions</p>
              <button
                type="button"
                data-testid="graph-suggestions-refresh"
                onClick={() => void loadSuggestions()}
                className="rounded border px-2 py-0.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Refresh
              </button>
            </div>
            {suggError ? (
              <p
                data-testid="graph-suggestions-error"
                className="mt-1 text-red-600 dark:text-red-400"
              >
                {suggError}
              </p>
            ) : null}
            {suggestions && suggestions.length === 0 ? (
              <p
                data-testid="graph-suggestions-empty"
                className="mt-1"
                style={{ color: "var(--muted)" }}
              >
                No missing links found — traceability coverage looks complete.
              </p>
            ) : null}
            <ul className="mt-1 flex flex-col gap-1">
              {(suggestions ?? []).map((s) => (
                <li
                  key={s.key}
                  data-testid="graph-suggestion"
                  data-suggestion-kind={s.kind}
                  className="rounded border p-2"
                >
                  <p>
                    <span className="font-medium">
                      {s.sourceTitle} {s.type} {s.targetTitle}
                    </span>{" "}
                    <span style={{ color: "var(--muted)" }}>
                      ({s.kind.replaceAll("_", " ")} · {Math.round(s.confidence * 100)}%)
                    </span>
                  </p>
                  <p style={{ color: "var(--muted)" }}>{s.evidence.join(" ")}</p>
                  {s.narration ? <p>{s.narration}</p> : null}
                  <div className="mt-1 flex gap-1">
                    <button
                      type="button"
                      data-testid="graph-suggestion-accept"
                      disabled={suggBusyKey === s.key}
                      onClick={() => void decideSuggestion(s, true)}
                      className="rounded border px-2 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      data-testid="graph-suggestion-reject"
                      disabled={suggBusyKey === s.key}
                      onClick={() => void decideSuggestion(s, false)}
                      className="rounded border px-2 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      {loading ? (
        <p data-testid="graph-loading" className="text-sm" style={{ color: "var(--muted)" }}>
          Loading impact graph…
        </p>
      ) : error ? (
        <div data-testid="graph-error" className="text-sm text-red-600 dark:text-red-400">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 rounded border px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Retry
          </button>
        </div>
      ) : projection && projection.nodes.length === 0 ? (
        <p data-testid="graph-empty" className="text-sm" style={{ color: "var(--muted)" }}>
          No product entities yet — this project has nothing to graph.
        </p>
      ) : projection ? (
        <div className="flex min-h-0 flex-1 gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div
              data-testid="graph-canvas-placeholder"
              tabIndex={0}
              onKeyDown={onCanvasKeyDown}
              className="h-[440px] w-full shrink-0 rounded border"
            >
              <ReactFlowProvider>
                <GraphCanvas
                  nodes={flowNodes}
                  edges={flowEdges}
                  centerId={projection.centerId}
                  onSelect={setSelectedId}
                  onFocus={(id) => void focusEntity(id)}
                />
              </ReactFlowProvider>
            </div>
            <ul className="flex flex-col gap-1">
              {projection.edges.map((edge) => (
                <li
                  key={edge.id}
                  data-testid="graph-edge"
                  data-edge-type={edge.type}
                  className="text-xs"
                  style={{ color: "var(--muted)" }}
                >
                  {nodesById.get(edge.sourceId)?.title ?? edge.sourceId} —{edge.type}→{" "}
                  {nodesById.get(edge.targetId)?.title ?? edge.targetId} ({edge.provenance}
                  {edge.verificationStatus === "STALE" ? ", STALE" : ""})
                </li>
              ))}
            </ul>
          </div>

          <aside data-testid="graph-inspector" className="w-64 shrink-0 rounded border p-3 text-sm">
            {selected ? (
              <div>
                <p data-testid="graph-inspector-title" className="font-semibold">
                  {selected.title}
                </p>
                <p className="mt-1" style={{ color: "var(--muted)" }}>
                  {selected.kind} · {selected.status}
                </p>
                <p className="mt-1" style={{ color: "var(--muted)" }}>
                  Depth {selected.depth} · Evidence {selected.evidenceCount}
                  {selected.stale ? " · Stale" : ""}
                </p>
                <div className="mt-2">
                  <button
                    type="button"
                    data-testid="graph-inspector-expand"
                    onClick={() => void focusEntity(selected.id)}
                    className="rounded border px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    Expand around
                  </button>
                </div>
                <div className="mt-3 border-t pt-2" data-testid="graph-inspector-simulate">
                  <p className="font-medium">Simulate change</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <select
                      data-testid="graph-inspector-simulate-type"
                      value={simChangeType}
                      onChange={(e) => setSimChangeType(e.target.value as GraphImpactChangeType)}
                      className="rounded border px-1 py-0.5 text-xs"
                    >
                      <option value="REMOVE">Remove</option>
                      <option value="UPDATE">Update</option>
                      <option value="ARCHIVE">Archive</option>
                    </select>
                    <button
                      type="button"
                      data-testid="graph-inspector-simulate-run"
                      disabled={simBusy}
                      onClick={() => void runSimulation()}
                      className="rounded border px-2 py-1 text-xs hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
                    >
                      Simulate
                    </button>
                    {simReport ? (
                      <button
                        type="button"
                        data-testid="graph-impact-clear"
                        onClick={clearSimulation}
                        className="rounded border px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        Clear simulation
                      </button>
                    ) : null}
                  </div>
                  {simError ? (
                    <p
                      data-testid="graph-impact-error"
                      className="mt-1 text-red-600 dark:text-red-400"
                    >
                      {simError}
                    </p>
                  ) : null}
                  {simReport && simReport.entityId === selected.id ? (
                    <div data-testid="graph-impact-panel" className="mt-2">
                      <p style={{ color: "var(--muted)" }}>
                        {simReport.summary.total} affected ({simReport.summary.direct} direct,{" "}
                        {simReport.summary.transitive} transitive)
                      </p>
                      {simReport.affectedNodes.length === 0 ? (
                        <p data-testid="graph-impact-empty" style={{ color: "var(--muted)" }}>
                          Nothing else is affected.
                        </p>
                      ) : (
                        <ul className="mt-1 flex flex-col gap-1">
                          {simReport.affectedNodes.map((n) => (
                            <li
                              key={n.entityId}
                              data-testid="graph-impact-node"
                              className="rounded border p-1.5"
                            >
                              <button
                                type="button"
                                className="hover:underline"
                                onClick={() => setSelectedId(n.entityId)}
                              >
                                {n.title}
                              </button>{" "}
                              <span style={{ color: "var(--muted)" }}>
                                ({n.kind} · depth {n.depth} · {n.direct ? "direct" : "transitive"} ·{" "}
                                {n.certainty})
                              </span>
                              <span className="block" style={{ color: "var(--muted)" }}>
                                {n.reason}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </div>
                <p className="mt-2 font-medium">Depends on / leads to ({outgoing.length})</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {outgoing.map((e) => (
                    <li key={e.id} data-testid="graph-inspector-outgoing" className="text-xs">
                      {e.type} → {nodesById.get(e.targetId)?.title ?? e.targetId}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 font-medium">Linked from ({incoming.length})</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {incoming.map((e) => (
                    <li key={e.id} data-testid="graph-inspector-incoming" className="text-xs">
                      {nodesById.get(e.sourceId)?.title ?? e.sourceId} —{e.type}→ {selected.title}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p style={{ color: "var(--muted)" }}>Select a node to inspect it.</p>
            )}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
