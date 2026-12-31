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
  GraphScenarioOp,
  GraphScenarioResult,
  GraphCompareResult,
  GraphStateRef,
  GraphChangeProposal,
  GraphChangeProposalCreate,
  GraphHistoryResult,
  GraphEntityTimeline,
  GraphFreshness,
  GraphHealth,
  GraphTraceResult,
  ProductEntityType,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import {
  expandGraphNeighborhood,
  getGraphAnalysis,
  getProjectGraph,
  getTracePath,
  simulateGraphScenario,
  compareGraphStates,
  createGraphChangeProposal,
  listGraphChangeProposals,
  submitGraphChangeProposal,
  approveGraphChangeProposal,
  rejectGraphChangeProposal,
  cancelGraphChangeProposal,
  applyGraphChangeProposal,
  getGraphHistory,
  getGraphEntityTimeline,
  getGraphFreshness,
  getGraphHealth,
  askEntityGraph,
  askProjectGraph,
  acceptGraphSuggestion,
  getGraphSuggestions,
  rejectGraphSuggestion,
  simulateGraphImpact,
} from "@/lib/api/graph";
import { ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  GRAPH_KIND_ACCENTS,
  projectionToFlow,
  type GraphFlowEdge,
  type GraphFlowNode,
} from "./graph-flow";
import {
  buildExportCsv,
  buildExportJson,
  buildExportSvg,
  downloadSvgAsPng,
  downloadTextFile,
  printSvgAsPdf,
  type GraphExportMeta,
} from "./graph-export";
import {
  GRAPH_LENS_ORDER,
  GRAPH_LENSES,
  applyLens,
  graphBookmarksStorageKey,
  graphViewsStorageKey,
  lensKinds,
  parseBookmarks,
  parseSavedViews,
  type GraphBookmark,
  type GraphLensId,
  type GraphSavedView,
} from "./graph-lenses";
import { layoutFlowNodes } from "./graph-layout";
import { GraphCanvas } from "./graph-canvas";
import { GraphTracePanel } from "./graph-panel-trace";
import { GraphHistoryPanel } from "./graph-panel-history";
import { GraphComparePanel } from "./graph-panel-compare";
import { GraphScenarioPanel } from "./graph-panel-scenario";
import { GraphAnalyzePanel } from "./graph-panel-analyze";
import { GraphProposalsPanel } from "./graph-panel-proposals";
import { GraphAssistantPanel } from "./graph-panel-assistant";
import { GraphInspector } from "./graph-inspector";
import { GRAPH_FOCUS_EVENT, takePendingGraphFocus } from "./open-in-graph";

type GraphMode = "EXPLORE" | "TRACE" | "ANALYZE" | "SCENARIO" | "COMPARE" | "PROPOSALS" | "HISTORY";

const MODES: Array<{ id: GraphMode; label: string }> = [
  { id: "EXPLORE", label: "Explore" },
  { id: "TRACE", label: "Trace" },
  { id: "ANALYZE", label: "Analyze" },
  { id: "SCENARIO", label: "Scenario" },
  { id: "COMPARE", label: "Compare" },
  { id: "PROPOSALS", label: "Proposals" },
  { id: "HISTORY", label: "History" },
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
  const [health, setHealth] = useState<GraphHealth | null>(null);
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
  // 3.12.20: originating-studio label for cross-studio deep-links ("From Research").
  const [focusFrom, setFocusFrom] = useState<string | null>(null);
  // 3.12.21: client-side export failure note (e.g. PNG rasterization).
  const [exportError, setExportError] = useState<string | null>(null);
  // 3.12.22: Impact Lens + collapsed kinds + node context menu + saved views/bookmarks.
  const [lensId, setLensId] = useState<GraphLensId>("ALL");
  const [hiddenKinds, setHiddenKinds] = useState<ProductEntityType[]>([]);
  const [contextMenu, setContextMenu] = useState<{ nodeId: string; x: number; y: number } | null>(
    null,
  );
  const [savedViews, setSavedViews] = useState<GraphSavedView[]>([]);
  const [bookmarks, setBookmarks] = useState<GraphBookmark[]>([]);
  const [viewName, setViewName] = useState("");
  const projectionRef = useRef<GraphProjection | null>(null);
  projectionRef.current = projection;
  const [flowNodes, setFlowNodes] = useState<GraphFlowNode[]>([]);
  const [flowEdges, setFlowEdges] = useState<GraphFlowEdge[]>([]);
  // 3.12.18 freshness: version the canvas was loaded at vs the server version.
  const [freshnessInfo, setFreshnessInfo] = useState<GraphFreshness | null>(null);
  const [staleVisible, setStaleVisible] = useState(false);
  const loadedVersionRef = useRef<number | null>(null);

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

  // 3.12.22: lens + collapsed-kind visibility (client-side only).
  const hiddenKindsSet = useMemo(() => new Set(hiddenKinds), [hiddenKinds]);
  const visibleFlow = useMemo(
    () => applyLens(flowNodes, flowEdges, lensId, hiddenKindsSet),
    [flowNodes, flowEdges, lensId, hiddenKindsSet],
  );
  const visibleProjection = useMemo<GraphProjection | null>(() => {
    if (!projection) return null;
    const allowed = lensKinds(lensId);
    const nodes = projection.nodes.filter(
      (n) => (!allowed || allowed.has(n.kind)) && !hiddenKindsSet.has(n.kind),
    );
    const ids = new Set(nodes.map((n) => n.id));
    return {
      ...projection,
      nodes,
      edges: projection.edges.filter((e) => ids.has(e.sourceId) && ids.has(e.targetId)),
    };
  }, [projection, lensId, hiddenKindsSet]);

  // 3.12.22: saved views + bookmarks persist per project in localStorage.
  useEffect(() => {
    try {
      setSavedViews(parseSavedViews(localStorage.getItem(graphViewsStorageKey(projectId))));
      setBookmarks(parseBookmarks(localStorage.getItem(graphBookmarksStorageKey(projectId))));
    } catch {
      setSavedViews([]);
      setBookmarks([]);
    }
  }, [projectId]);
  const persistViews = useCallback(
    (views: GraphSavedView[]) => {
      setSavedViews(views);
      try {
        localStorage.setItem(graphViewsStorageKey(projectId), JSON.stringify(views));
      } catch {
        // Storage full/blocked: keep the in-memory list only.
      }
    },
    [projectId],
  );
  const persistBookmarks = useCallback(
    (next: GraphBookmark[]) => {
      setBookmarks(next);
      try {
        localStorage.setItem(graphBookmarksStorageKey(projectId), JSON.stringify(next));
      } catch {
        // Keep the in-memory list only.
      }
    },
    [projectId],
  );
  const addBookmark = useCallback(
    (entityId: string, title: string) => {
      persistBookmarks([
        ...bookmarks.filter((b) => b.entityId !== entityId),
        { entityId, title, savedAt: new Date().toISOString() },
      ]);
    },
    [bookmarks, persistBookmarks],
  );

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
      void getGraphFreshness(projectId)
        .then((f) => {
          loadedVersionRef.current = f.version;
          setFreshnessInfo(f);
          setStaleVisible(false);
        })
        .catch(() => undefined);
    } catch {
      setError("Could not load the impact graph for this project.");
    } finally {
      setLoading(false);
    }
  }, [projectId, debouncedQ, filterKind, filterStale, filterEvidence]);

  useEffect(() => {
    void load();
  }, [load]);

  // 3.12.18: poll freshness (30s + on window focus) and raise the stale banner
  // instead of silently presenting an outdated canvas as current.
  useEffect(() => {
    if (!projectId) return;
    const check = () => {
      void getGraphFreshness(projectId)
        .then((f) => {
          setFreshnessInfo(f);
          if (loadedVersionRef.current !== null && f.version !== loadedVersionRef.current) {
            setStaleVisible(true);
          }
        })
        .catch(() => undefined);
    };
    const timer = setInterval(check, 30_000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [projectId]);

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
    try {
      setHealth(await getGraphHealth(projectId));
    } catch {
      setHealth(null);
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

  // 3.12.13 scenario simulation state (hypothetical ops on a cloned projection)
  const [scenarioOps, setScenarioOps] = useState<GraphScenarioOp[]>([]);
  const [scenarioResult, setScenarioResult] = useState<GraphScenarioResult | null>(null);
  const [scenarioBase, setScenarioBase] = useState<GraphProjection | null>(null);
  const [scenarioBusy, setScenarioBusy] = useState(false);
  const [scenarioError, setScenarioError] = useState<string | null>(null);
  const [scenOpType, setScenOpType] = useState("REMOVE_ENTITY");
  const [scenTitle, setScenTitle] = useState("");
  const [scenDays, setScenDays] = useState("14");

  const describeScenarioOp = (op: GraphScenarioOp): string => {
    switch (op.type) {
      case "ADD_ENTITY":
        return `Add ${op.node.kind} "${op.node.title}"`;
      case "ADD_RELATIONSHIP":
        return `Add ${op.relationshipType} ${op.sourceId} -> ${op.targetId}`;
      case "REMOVE_RELATIONSHIP":
        return `Remove relationship ${op.edgeId}`;
      case "DELAY_MILESTONE":
        return `Delay ${op.entityId} by ${op.deltaDays}d`;
      case "REPLACE_APPROACH":
        return `Replace approach for ${op.entityId}: "${op.title}"`;
      case "MODIFY_SCOPE":
        return `Modify scope of ${op.entityId}`;
      case "REVERSE_DECISION":
        return `Reverse decision ${op.entityId}`;
      default:
        return `Remove ${op.entityId}`;
    }
  };

  const addScenarioOp = useCallback(() => {
    const entityId = selectedIdRef.current;
    const title = scenTitle.trim();
    let op: GraphScenarioOp | null = null;
    switch (scenOpType) {
      case "REVERSE_DECISION":
        op = entityId ? { type: "REVERSE_DECISION", entityId } : null;
        break;
      case "DELAY_MILESTONE":
        op = entityId
          ? { type: "DELAY_MILESTONE", entityId, deltaDays: Math.max(1, Number(scenDays) || 1) }
          : null;
        break;
      case "REPLACE_APPROACH":
        op = entityId
          ? { type: "REPLACE_APPROACH", entityId, title: title || "Replacement approach" }
          : null;
        break;
      case "MODIFY_SCOPE":
        op = entityId ? { type: "MODIFY_SCOPE", entityId, ...(title ? { title } : {}) } : null;
        break;
      case "ADD_ENTITY":
        op = {
          type: "ADD_ENTITY",
          node: {
            id: `scenario:new-${Date.now()}`,
            kind: "REQUIREMENT",
            title: title || "Hypothetical requirement",
            status: "DRAFT",
            depth: 0,
            stale: false,
            evidenceCount: 0,
            hypothetical: true,
          },
        };
        break;
      case "REMOVE_RELATIONSHIP": {
        const edge = projection?.edges.find((e) => e.sourceId === entityId);
        op = edge ? { type: "REMOVE_RELATIONSHIP", edgeId: edge.id } : null;
        break;
      }
      default:
        op = entityId ? { type: "REMOVE_ENTITY", entityId } : null;
    }
    if (op) setScenarioOps((cur) => [...cur, op]);
  }, [scenOpType, scenTitle, scenDays, projection]);

  const runScenario = useCallback(async () => {
    if (!projectId || scenarioOps.length === 0) return;
    setScenarioBusy(true);
    setScenarioError(null);
    try {
      const result = await simulateGraphScenario(projectId, scenarioOps);
      setScenarioBase((cur) => cur ?? projection);
      setScenarioResult(result);
      setProjection(result.projection);
    } catch {
      setScenarioError("Could not run scenario simulation.");
    } finally {
      setScenarioBusy(false);
    }
  }, [projectId, scenarioOps, projection]);

  const discardScenario = useCallback(() => {
    if (scenarioBase) setProjection(scenarioBase);
    setScenarioBase(null);
    setScenarioResult(null);
    setScenarioOps([]);
  }, [scenarioBase]);

  // 3.12.14 state comparison state
  const [cmpA, setCmpA] = useState<"CURRENT" | "SCENARIO" | "HISTORY">("CURRENT");
  const [cmpB, setCmpB] = useState<"CURRENT" | "SCENARIO" | "HISTORY">("SCENARIO");
  const [cmpResult, setCmpResult] = useState<GraphCompareResult | null>(null);
  const [cmpBusy, setCmpBusy] = useState(false);
  const [cmpError, setCmpError] = useState<string | null>(null);
  const [cmpOverlay, setCmpOverlay] = useState(false);

  // 3.12.17 history (time-travel) state; histAtRef also feeds Compare HISTORY refs.
  const [histAtInput, setHistAtInput] = useState("");
  const histAtRef = useRef("");
  const [histResult, setHistResult] = useState<GraphHistoryResult | null>(null);
  const [histBase, setHistBase] = useState<GraphProjection | null>(null);
  const [histBusy, setHistBusy] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<GraphEntityTimeline | null>(null);

  const loadHistory = useCallback(async () => {
    if (!projectId) return;
    const raw = histAtInput.trim();
    const when = raw ? new Date(raw) : null;
    if (!when || Number.isNaN(when.getTime())) {
      setHistError("Pick a valid date/time first.");
      return;
    }
    const iso = when.toISOString();
    histAtRef.current = iso;
    setHistBusy(true);
    setHistError(null);
    try {
      const result = await getGraphHistory(projectId, iso);
      setHistBase((cur) => cur ?? projection);
      setHistResult(result);
      setProjection(result.projection);
    } catch {
      setHistError("Could not load the historical graph.");
    } finally {
      setHistBusy(false);
    }
  }, [projectId, histAtInput, projection]);

  const exitHistory = useCallback(() => {
    if (histBase) setProjection(histBase);
    setHistBase(null);
    setHistResult(null);
  }, [histBase]);

  useEffect(() => {
    if (mode !== "HISTORY" || !projectId || !selectedId) {
      setTimeline(null);
      return;
    }
    let cancelled = false;
    void getGraphEntityTimeline(projectId, selectedId)
      .then((t) => {
        if (!cancelled) setTimeline(t);
      })
      .catch(() => {
        if (!cancelled) setTimeline(null);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, projectId, selectedId]);

  const runCompare = useCallback(async () => {
    if (!projectId) return;
    if ((cmpA === "SCENARIO" || cmpB === "SCENARIO") && scenarioOps.length === 0) {
      setCmpError("Add scenario operations in Scenario mode first.");
      return;
    }
    if ((cmpA === "HISTORY" || cmpB === "HISTORY") && !histAtRef.current) {
      setCmpError("Load a time in History mode first.");
      return;
    }
    const toRef = (kind: "CURRENT" | "SCENARIO" | "HISTORY"): GraphStateRef =>
      kind === "CURRENT"
        ? { kind: "CURRENT" }
        : kind === "HISTORY"
          ? { kind: "HISTORY", at: histAtRef.current }
          : { kind: "SCENARIO", operations: scenarioOps };
    setCmpBusy(true);
    setCmpError(null);
    try {
      const res = await compareGraphStates(projectId, { a: toRef(cmpA), b: toRef(cmpB) });
      setCmpResult(res);
    } catch {
      setCmpError("Could not compare graph states.");
      setCmpResult(null);
    } finally {
      setCmpBusy(false);
    }
  }, [projectId, cmpA, cmpB, scenarioOps]);

  const applyCompareOverlay = useCallback(
    (on: boolean) => {
      setCmpOverlay(on);
      if (!cmpResult) return;
      if (on) {
        const d = cmpResult.diff;
        setSimNodeIds([
          ...d.addedNodes.map((n) => n.id),
          ...d.modifiedNodes.map((n) => n.id),
          ...d.removedNodes.map((n) => n.id),
        ]);
        setSimEdgeIds([
          ...d.addedEdges.map((e) => e.id),
          ...d.modifiedEdges.map((e) => e.id),
          ...d.removedEdges.map((e) => e.id),
        ]);
      } else {
        setSimNodeIds([]);
        setSimEdgeIds([]);
      }
    },
    [cmpResult],
  );

  // 3.12.15 proposal preparation state
  const [prepTitle, setPrepTitle] = useState("");
  const [prepStatus, setPrepStatus] = useState("");
  const [prepArchive, setPrepArchive] = useState(false);
  const [prepProposal, setPrepProposal] = useState<GraphChangeProposal | null>(null);
  const [prepBusy, setPrepBusy] = useState(false);
  const [prepError, setPrepError] = useState<string | null>(null);

  const prepareProposal = useCallback(async () => {
    const entityId = selectedIdRef.current;
    if (!projectId || !entityId) return;
    if (!prepTitle.trim() && !prepStatus && !prepArchive) {
      setPrepError("Choose a title, status, or archive to propose.");
      return;
    }
    setPrepBusy(true);
    setPrepError(null);
    try {
      const body: GraphChangeProposalCreate = {
        entityId,
        ...(prepTitle.trim() ? { title: prepTitle.trim() } : {}),
        ...(prepStatus ? { status: prepStatus as "DRAFT" | "ACTIVE" } : {}),
        ...(prepArchive ? { archive: true } : {}),
      };
      setPrepProposal(await createGraphChangeProposal(projectId, body));
    } catch {
      setPrepError("Could not create graph change proposal.");
    } finally {
      setPrepBusy(false);
    }
  }, [projectId, prepTitle, prepStatus, prepArchive]);

  // 3.12.16 proposal review/approval state
  const [propList, setPropList] = useState<GraphChangeProposal[]>([]);
  const [propSelectedId, setPropSelectedId] = useState<string | null>(null);
  const [propApprovedOps, setPropApprovedOps] = useState<number[]>([]);
  const [propBusy, setPropBusy] = useState(false);
  const [propError, setPropError] = useState<string | null>(null);
  const [propPreview, setPropPreview] = useState<GraphCompareResult | null>(null);

  const propSelected = propList.find((p) => p.id === propSelectedId) ?? null;

  const refreshProposals = useCallback(async () => {
    if (!projectId) return;
    try {
      const list = await listGraphChangeProposals(projectId);
      setPropList(list);
      setPropSelectedId((prev) => prev ?? list[0]?.id ?? null);
    } catch {
      setPropError("Could not load graph change proposals.");
    }
  }, [projectId]);

  useEffect(() => {
    if (mode === "PROPOSALS") void refreshProposals();
  }, [mode, refreshProposals]);

  useEffect(() => {
    const sel = propList.find((p) => p.id === propSelectedId);
    setPropApprovedOps(sel ? sel.ops.map((_, i) => i) : []);
    setPropPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propSelectedId]);

  const previewProposal = useCallback(async () => {
    if (!projectId || !propSelected) return;
    setPropBusy(true);
    setPropError(null);
    try {
      const operations: GraphScenarioOp[] = propSelected.ops.map((op) => {
        switch (op.type) {
          case "UPDATE_ENTITY":
            return {
              type: "MODIFY_SCOPE" as const,
              entityId: op.entityId,
              ...(op.title ? { title: op.title } : {}),
              ...(op.status ? { status: op.status } : {}),
            };
          case "ARCHIVE_ENTITY":
            return { type: "REMOVE_ENTITY" as const, entityId: op.entityId };
          case "ADD_RELATIONSHIP":
            return {
              type: "ADD_RELATIONSHIP" as const,
              sourceId: op.sourceId,
              targetId: op.targetId,
              relationshipType: op.relationshipType,
            };
          case "REMOVE_RELATIONSHIP":
            return { type: "REMOVE_RELATIONSHIP" as const, edgeId: op.edgeId };
        }
      });
      setPropPreview(
        await compareGraphStates(projectId, {
          a: { kind: "CURRENT" },
          b: { kind: "SCENARIO", operations },
        }),
      );
    } catch {
      setPropError("Could not preview the proposal diff.");
    } finally {
      setPropBusy(false);
    }
  }, [projectId, propSelected]);

  const runProposalAction = useCallback(
    async (action: "submit" | "approve" | "reject" | "cancel" | "apply") => {
      if (!projectId || !propSelected) return;
      setPropBusy(true);
      setPropError(null);
      try {
        let updated: GraphChangeProposal;
        if (action === "submit") {
          updated = await submitGraphChangeProposal(projectId, propSelected.id);
        } else if (action === "approve") {
          updated = await approveGraphChangeProposal(projectId, propSelected.id, {
            opIndexes: propApprovedOps,
          });
        } else if (action === "reject") {
          updated = await rejectGraphChangeProposal(projectId, propSelected.id);
        } else if (action === "cancel") {
          updated = await cancelGraphChangeProposal(projectId, propSelected.id);
        } else {
          updated = await applyGraphChangeProposal(projectId, propSelected.id);
        }
        setPropList((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setPrepProposal((prev) => (prev?.id === updated.id ? updated : prev));
        if (action === "apply") await load();
      } catch {
        setPropError(`Could not ${action} this proposal.`);
        await refreshProposals();
      } finally {
        setPropBusy(false);
      }
    },
    [projectId, propSelected, propApprovedOps, load, refreshProposals],
  );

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
      setFocusFrom(null);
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
    setFocusFrom(null);
    setFocusStack([]);
    void load();
  }, [load]);

  // 3.12.21: export the currently visible (authorized) projection client-side.
  const exportMeta = useCallback((): GraphExportMeta => {
    return {
      exportedAt: new Date().toISOString(),
      graphVersion: loadedVersionRef.current ?? freshnessInfo?.version ?? null,
      freshness: freshnessInfo,
    };
  }, [freshnessInfo]);
  const exportProjectionSvg = useCallback((): string | null => {
    if (!projection || visibleFlow.nodes.length === 0) return null;
    return buildExportSvg(visibleFlow.nodes, visibleFlow.edges, {
      ...exportMeta(),
      centerId: projection.centerId ?? null,
    });
  }, [exportMeta, projection, visibleFlow]);

  const onCanvasKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // 3.12.22 shortcuts: Esc closes menus / resets focus, f focuses the
    // selected node, b bookmarks it. Never hijack typing in form fields.
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (event.key === "Escape") {
      setContextMenu(null);
      if (projection?.centerId) resetToProject();
      return;
    }
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
      return;
    }
    if ((event.key === "f" || event.key === "F") && selectedId) {
      void focusEntity(selectedId);
      return;
    }
    if ((event.key === "b" || event.key === "B") && selectedId) {
      const node = nodesById.get(selectedId);
      if (node) addBookmark(selectedId, node.title);
      return;
    }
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
      const detail = (event as CustomEvent<{ entityId?: string; from?: string }>).detail;
      takePendingGraphFocus();
      if (detail?.entityId) {
        setFocusFrom(detail.from?.trim() ? detail.from : null);
        void focusEntity(detail.entityId);
      }
    };
    window.addEventListener(GRAPH_FOCUS_EVENT, handler);
    // 3.12.20: consume a deep-link dispatched while this tab was unmounted.
    const pending = takePendingGraphFocus();
    if (pending?.entityId) {
      setFocusFrom(pending.from?.trim() ? pending.from : null);
      void focusEntity(pending.entityId);
    }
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
      <div
        data-testid="graph-no-project"
        className="p-4 text-sm"
        style={{ color: "var(--on-surface-variant)" }}
      >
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
        <div
          role="tablist"
          aria-label="Graph modes"
          className="flex gap-1 rounded-xl border border-outline-variant bg-surface-container-lowest p-1 shadow-sm"
        >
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
              className={`rounded-lg border border-outline-variant px-2 py-1 text-sm ${
                mode === m.id
                  ? "bg-secondary-container font-medium text-on-secondary-container"
                  : "hover:bg-surface-container"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        {projection ? (
          <span
            data-testid="graph-counts"
            className="text-sm"
            style={{ color: "var(--on-surface-variant)" }}
          >
            {projection.nodes.length} nodes · {projection.edges.length} relationships
            {projection.truncated ? " · truncated at cap" : ""}
            {projection.centerId ? " · centered view" : ""}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container disabled:opacity-50"
        >
          Refresh
        </button>
        <button
          type="button"
          data-testid="graph-assistant-toggle"
          aria-expanded={askOpen}
          onClick={() => setAskOpen((v) => !v)}
          className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container"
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
                {i > 0 ? <span style={{ color: "var(--on-surface-variant)" }}>/</span> : null}
                {i < arr.length - 1 ? (
                  <button
                    type="button"
                    data-testid="graph-breadcrumb-chip"
                    onClick={() => void navigateTo(i)}
                    className="rounded-lg border border-outline-variant px-1.5 py-0.5 hover:bg-surface-container"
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
        <span
          data-testid="graph-export"
          className="flex items-center gap-1"
          aria-label="Export graph"
        >
          <button
            type="button"
            data-testid="graph-export-json"
            disabled={!projection || projection.nodes.length === 0}
            onClick={() => {
              if (!projection) return;
              setExportError(null);
              downloadTextFile(
                "impact-graph.json",
                buildExportJson(visibleProjection ?? projection, exportMeta()),
                "application/json",
              );
            }}
            className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container disabled:opacity-50"
          >
            JSON
          </button>
          <button
            type="button"
            data-testid="graph-export-csv"
            disabled={!projection || projection.nodes.length === 0}
            onClick={() => {
              if (!projection) return;
              setExportError(null);
              downloadTextFile(
                "impact-graph.csv",
                buildExportCsv(visibleProjection ?? projection),
                "text/csv",
              );
            }}
            className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container disabled:opacity-50"
          >
            CSV
          </button>
          <button
            type="button"
            data-testid="graph-export-svg"
            disabled={!projection || projection.nodes.length === 0}
            onClick={() => {
              const svg = exportProjectionSvg();
              if (!svg) return;
              setExportError(null);
              downloadTextFile("impact-graph.svg", svg, "image/svg+xml");
            }}
            className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container disabled:opacity-50"
          >
            SVG
          </button>
          <button
            type="button"
            data-testid="graph-export-png"
            disabled={!projection || projection.nodes.length === 0}
            onClick={() => {
              const svg = exportProjectionSvg();
              if (!svg) return;
              setExportError(null);
              void downloadSvgAsPng(svg, "impact-graph.png").catch((err) =>
                setExportError(err instanceof Error ? err.message : "PNG export failed."),
              );
            }}
            className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container disabled:opacity-50"
          >
            PNG
          </button>
          <button
            type="button"
            data-testid="graph-export-pdf"
            disabled={!projection || projection.nodes.length === 0}
            onClick={() => {
              const svg = exportProjectionSvg();
              if (!svg) return;
              setExportError(null);
              printSvgAsPdf(svg, exportMeta());
            }}
            className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container disabled:opacity-50"
          >
            PDF
          </button>
        </span>
        {exportError ? (
          <span role="alert" className="text-sm text-error">
            {exportError}
          </span>
        ) : null}
        {focusFrom ? (
          <span
            data-testid="graph-focus-from"
            className="flex items-center gap-1 rounded-lg border border-outline-variant px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--outline-variant)", color: "var(--on-surface-variant)" }}
          >
            From {focusFrom}
            <button
              type="button"
              aria-label="Dismiss origin"
              onClick={() => setFocusFrom(null)}
              className="rounded px-1 hover:bg-surface-container"
            >
              ×
            </button>
          </span>
        ) : null}
        {projection?.centerId ? (
          <button
            type="button"
            data-testid="graph-reset-view"
            onClick={() => resetToProject()}
            disabled={loading}
            className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container disabled:opacity-50"
          >
            Whole project
          </button>
        ) : null}
      </div>

      {mode === "EXPLORE" ? (
        <div
          data-testid="graph-filter-toolbar"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm shadow-sm"
        >
          <input
            data-testid="graph-filter-search"
            type="search"
            value={filterQ}
            onChange={(e) => setFilterQ(e.target.value)}
            placeholder="Search nodes by title..."
            aria-label="Search graph nodes"
            className="rounded-lg border border-outline-variant bg-surface-container px-2 py-1.5 text-on-surface placeholder:text-on-surface-variant"
          />
          <select
            data-testid="graph-filter-kind"
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value)}
            aria-label="Filter by kind"
            className="rounded-lg border border-outline-variant bg-surface-container px-2 py-1.5 text-on-surface placeholder:text-on-surface-variant"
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
            className="rounded-lg border border-outline-variant px-2 py-1 hover:bg-surface-container"
          >
            Clear filters
          </button>
        </div>
      ) : null}
      {mode === "EXPLORE" ? (
        <>
          <div
            data-testid="graph-lens-row"
            className="flex flex-wrap items-center gap-1 text-sm"
            aria-label="Impact Lens"
          >
            <span className="text-xs font-semibold">Impact Lens:</span>
            {GRAPH_LENS_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                data-testid={`graph-lens-${id.toLowerCase()}`}
                aria-pressed={lensId === id}
                onClick={() => setLensId(id)}
                className={`rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container ${
                  lensId === id
                    ? "bg-secondary-container font-medium text-on-secondary-container"
                    : ""
                }`}
                style={{ borderColor: "var(--outline-variant)" }}
              >
                {GRAPH_LENSES[id].label}
              </button>
            ))}
            <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              {visibleFlow.nodes.length} of {flowNodes.length} nodes visible
            </span>
          </div>
          <div
            data-testid="graph-legend"
            className="flex flex-wrap items-center gap-1 text-xs"
            aria-label="Graph legend (click a kind to collapse its cluster)"
          >
            <span className="font-semibold">Legend:</span>
            {[...new Set((projection?.nodes ?? []).map((n) => n.kind))].sort().map((kind) => {
              const count = (projection?.nodes ?? []).filter((n) => n.kind === kind).length;
              const hidden = hiddenKindsSet.has(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  data-testid={`graph-legend-kind-${kind}`}
                  aria-pressed={!hidden}
                  title={hidden ? `Show ${kind} cluster` : `Collapse ${kind} cluster`}
                  onClick={() =>
                    setHiddenKinds((prev) =>
                      hidden ? prev.filter((k) => k !== kind) : [...prev, kind],
                    )
                  }
                  className={`flex items-center gap-1 rounded-lg border border-outline-variant px-1.5 py-0.5 hover:bg-surface-container ${
                    hidden ? "opacity-45 line-through" : ""
                  }`}
                  style={{ borderColor: "var(--outline-variant)" }}
                >
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ background: GRAPH_KIND_ACCENTS[kind] ?? "#525252" }}
                  />
                  {kind} ({count})
                </button>
              );
            })}
            <span style={{ color: "var(--on-surface-variant)" }}>— edge</span>
            <span style={{ color: "var(--error)" }}>— STALE</span>
            <span className="border-t border-dashed border-outline-variant">- - INFERRED</span>
          </div>
          <div
            data-testid="graph-views-panel"
            className="flex flex-wrap items-center gap-1 text-sm"
            aria-label="Saved views and bookmarks"
          >
            <input
              data-testid="graph-view-name"
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="View name…"
              aria-label="Saved view name"
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
            />
            <button
              type="button"
              data-testid="graph-view-save"
              disabled={!viewName.trim()}
              onClick={() => {
                const name = viewName.trim();
                if (!name) return;
                persistViews([
                  ...savedViews,
                  {
                    id: `${Date.now()}`,
                    name,
                    lensId,
                    hiddenKinds,
                    centerId: projection?.centerId ?? null,
                    selectedId,
                    savedAt: new Date().toISOString(),
                  },
                ]);
                setViewName("");
              }}
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
            >
              Save view
            </button>
            {savedViews.map((view) => (
              <span key={view.id} className="flex items-center gap-0.5">
                <button
                  type="button"
                  data-testid="graph-view-apply"
                  data-view-id={view.id}
                  onClick={() => {
                    setLensId(view.lensId);
                    setHiddenKinds(view.hiddenKinds);
                    setContextMenu(null);
                    if (view.centerId) void focusEntity(view.centerId);
                    else if (view.selectedId) setSelectedId(view.selectedId);
                  }}
                  className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-xs hover:bg-surface-container"
                  style={{ borderColor: "var(--outline-variant)" }}
                >
                  {view.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete view ${view.name}`}
                  onClick={() => persistViews(savedViews.filter((v) => v.id !== view.id))}
                  className="rounded px-1 text-xs hover:bg-surface-container"
                >
                  ×
                </button>
              </span>
            ))}
            {selectedId ? (
              <button
                type="button"
                data-testid="graph-bookmark-selected"
                onClick={() => {
                  const node = nodesById.get(selectedId);
                  if (node) addBookmark(selectedId, node.title);
                }}
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
              >
                Bookmark selected
              </button>
            ) : null}
            {bookmarks.map((bookmark) => (
              <span key={bookmark.entityId} className="flex items-center gap-0.5">
                <button
                  type="button"
                  data-testid="graph-bookmark-apply"
                  data-node-id={bookmark.entityId}
                  onClick={() => void focusEntity(bookmark.entityId)}
                  className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-xs hover:bg-surface-container"
                  style={{ borderColor: "var(--outline-variant)" }}
                >
                  ★ {bookmark.title}
                </button>
                <button
                  type="button"
                  aria-label={`Remove bookmark ${bookmark.title}`}
                  onClick={() =>
                    persistBookmarks(bookmarks.filter((b) => b.entityId !== bookmark.entityId))
                  }
                  className="rounded px-1 text-xs hover:bg-surface-container"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </>
      ) : null}
      {askOpen ? (
        <GraphAssistantPanel
          selectedTitle={selected?.title ?? null}
          onAskQuestion={askQuestion}
          askText={askText}
          onAskTextChange={setAskText}
          askBusy={askBusy}
          askError={askError}
          askAnswer={askAnswer}
          onSelect={setSelectedId}
          nodesById={nodesById}
        />
      ) : null}
      {mode === "TRACE" ? (
        <GraphTracePanel
          projection={projection}
          traceFromId={traceFromId}
          onTraceFromChange={setTraceFromId}
          traceToId={traceToId}
          onTraceToChange={setTraceToId}
          traceBusy={traceBusy}
          onRunTrace={runTrace}
          traceError={traceError}
          traceResult={traceResult}
          onSelect={setSelectedId}
        />
      ) : null}
      {mode === "COMPARE" ? (
        <GraphComparePanel
          cmpA={cmpA}
          onCmpAChange={setCmpA}
          cmpB={cmpB}
          onCmpBChange={setCmpB}
          onRunCompare={runCompare}
          cmpBusy={cmpBusy}
          cmpError={cmpError}
          cmpResult={cmpResult}
          cmpOverlay={cmpOverlay}
          onApplyOverlay={applyCompareOverlay}
          onClearResult={() => setCmpResult(null)}
        />
      ) : null}
      {mode === "PROPOSALS" ? (
        <GraphProposalsPanel
          propError={propError}
          propList={propList}
          propSelectedId={propSelectedId}
          onSelectProposal={setPropSelectedId}
          propSelected={propSelected}
          propApprovedOps={propApprovedOps}
          onToggleOp={(i, checked) =>
            setPropApprovedOps((prev) =>
              checked ? [...prev, i].sort((a, b) => a - b) : prev.filter((x) => x !== i),
            )
          }
          propBusy={propBusy}
          onPreviewProposal={previewProposal}
          onRunProposalAction={runProposalAction}
          propPreview={propPreview}
        />
      ) : null}
      {mode === "HISTORY" ? (
        <GraphHistoryPanel
          histAtInput={histAtInput}
          onHistAtChange={setHistAtInput}
          onLoadHistory={loadHistory}
          histBusy={histBusy}
          histResult={histResult}
          onExitHistory={exitHistory}
          histError={histError}
          timeline={timeline}
        />
      ) : null}
      {mode === "SCENARIO" ? (
        <GraphScenarioPanel
          scenOpType={scenOpType}
          onScenOpTypeChange={setScenOpType}
          scenTitle={scenTitle}
          onScenTitleChange={setScenTitle}
          scenDays={scenDays}
          onScenDaysChange={setScenDays}
          onAddScenarioOp={addScenarioOp}
          hasSelection={!!selectedId}
          scenarioOps={scenarioOps}
          onRemoveScenarioOp={(i) => setScenarioOps((cur) => cur.filter((_, j) => j !== i))}
          describeOp={describeScenarioOp}
          onRunScenario={runScenario}
          scenarioBusy={scenarioBusy}
          scenarioError={scenarioError}
          scenarioResult={scenarioResult}
          onDiscardScenario={discardScenario}
        />
      ) : null}
      {mode === "ANALYZE" ? (
        <GraphAnalyzePanel
          analyzeError={analyzeError}
          analysis={analysis}
          health={health}
          onFocusFinding={focusFinding}
          onLoadSuggestions={loadSuggestions}
          suggestions={suggestions}
          suggError={suggError}
          suggBusyKey={suggBusyKey}
          onDecideSuggestion={decideSuggestion}
        />
      ) : null}
      {loading ? (
        <p
          data-testid="graph-loading"
          className="text-sm"
          style={{ color: "var(--on-surface-variant)" }}
        >
          Loading impact graph…
        </p>
      ) : error ? (
        <div data-testid="graph-error" className="text-sm text-error">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 rounded-lg border border-outline-variant px-2 py-1 hover:bg-surface-container"
          >
            Retry
          </button>
        </div>
      ) : projection && projection.nodes.length === 0 ? (
        <p
          data-testid="graph-empty"
          className="text-sm"
          style={{ color: "var(--on-surface-variant)" }}
        >
          No product entities yet — this project has nothing to graph.
        </p>
      ) : projection ? (
        <div className="flex min-h-0 flex-1 gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {staleVisible ? (
              <div
                data-testid="graph-stale-banner"
                className="flex items-center gap-2 rounded-lg border border-outline-variant border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
              >
                <span>The graph changed since you loaded it — this view may be out of date.</span>
                <button
                  type="button"
                  data-testid="graph-stale-refresh"
                  onClick={() => void load()}
                  className="rounded-lg border border-outline-variant px-2 py-0.5 hover:bg-amber-100 dark:hover:bg-amber-900"
                >
                  Refresh graph
                </button>
              </div>
            ) : null}
            {freshnessInfo ? (
              <details data-testid="graph-freshness-info" className="text-xs">
                <summary style={{ color: "var(--on-surface-variant)", cursor: "pointer" }}>
                  Sync diagnostics (v{freshnessInfo.version})
                </summary>
                <p style={{ color: "var(--on-surface-variant)" }}>
                  Loaded at v{loadedVersionRef.current ?? "—"} · server v{freshnessInfo.version} ·
                  latest change {freshnessInfo.latestChangeAt ?? "none"} · checked{" "}
                  {freshnessInfo.checkedAt}
                </p>
              </details>
            ) : null}
            <div
              data-testid="graph-canvas-placeholder"
              tabIndex={0}
              onKeyDown={onCanvasKeyDown}
              className="h-[440px] w-full shrink-0 rounded-lg border border-outline-variant"
            >
              <ReactFlowProvider>
                <GraphCanvas
                  nodes={visibleFlow.nodes}
                  edges={visibleFlow.edges}
                  centerId={projection.centerId}
                  onSelect={setSelectedId}
                  onFocus={(id) => void focusEntity(id)}
                  onNodeContextMenu={(event, nodeId) =>
                    setContextMenu({ nodeId, x: event.clientX, y: event.clientY })
                  }
                  onPaneClick={() => setContextMenu(null)}
                />
              </ReactFlowProvider>
              {contextMenu ? (
                <div
                  data-testid="graph-node-context-menu"
                  role="menu"
                  aria-label={`Actions for ${nodesById.get(contextMenu.nodeId)?.title ?? "node"}`}
                  className="fixed z-50 flex w-48 flex-col rounded-lg border border-outline-variant bg-[var(--background)] p-1 shadow-lg"
                  style={{
                    borderColor: "var(--outline-variant)",
                    left: contextMenu.x,
                    top: contextMenu.y,
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="graph-context-focus"
                    className="rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                    onClick={() => {
                      void focusEntity(contextMenu.nodeId);
                      setContextMenu(null);
                    }}
                  >
                    Focus node
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="graph-context-explain"
                    className="rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                    onClick={() => {
                      const node = nodesById.get(contextMenu.nodeId);
                      setSelectedId(contextMenu.nodeId);
                      setAskOpen(true);
                      setContextMenu(null);
                      void askQuestion(
                        `Why is ${node?.title ?? "this entity"} connected in this graph?`,
                      );
                    }}
                  >
                    Explain with AI
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="graph-context-bookmark"
                    className="rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                    onClick={() => {
                      const node = nodesById.get(contextMenu.nodeId);
                      if (node) addBookmark(contextMenu.nodeId, node.title);
                      setContextMenu(null);
                    }}
                  >
                    Bookmark node
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="graph-context-select"
                    className="rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                    onClick={() => {
                      setSelectedId(contextMenu.nodeId);
                      setContextMenu(null);
                    }}
                  >
                    Select
                  </button>
                </div>
              ) : null}
            </div>
            <ul className="flex flex-col gap-1">
              {projection.edges.map((edge) => (
                <li
                  key={edge.id}
                  data-testid="graph-edge"
                  data-edge-type={edge.type}
                  className="text-xs"
                  style={{ color: "var(--on-surface-variant)" }}
                >
                  {nodesById.get(edge.sourceId)?.title ?? edge.sourceId} —{edge.type}→{" "}
                  {nodesById.get(edge.targetId)?.title ?? edge.targetId} ({edge.provenance}
                  {edge.verificationStatus === "STALE" ? ", STALE" : ""})
                </li>
              ))}
            </ul>
          </div>

          <GraphInspector
            selected={selected}
            onFocusEntity={focusEntity}
            simChangeType={simChangeType}
            onSimChangeTypeChange={setSimChangeType}
            onRunSimulation={runSimulation}
            simBusy={simBusy}
            simReport={simReport}
            onClearSimulation={clearSimulation}
            simError={simError}
            prepTitle={prepTitle}
            onPrepTitleChange={setPrepTitle}
            prepStatus={prepStatus}
            onPrepStatusChange={setPrepStatus}
            prepArchive={prepArchive}
            onPrepArchiveChange={setPrepArchive}
            onPrepareProposal={prepareProposal}
            prepBusy={prepBusy}
            prepError={prepError}
            prepProposal={prepProposal}
            onSelect={setSelectedId}
            outgoing={outgoing}
            incoming={incoming}
            nodesById={nodesById}
          />
        </div>
      ) : null}
    </div>
  );
}
