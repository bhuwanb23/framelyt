"use client";

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import type { GraphNodeDto, GraphProjection } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { expandGraphNeighborhood, getProjectGraph } from "@/lib/api/graph";
import { GRAPH_FOCUS_EVENT } from "./open-in-graph";

type GraphMode = "EXPLORE" | "TRACE" | "ANALYZE";

const MODES: Array<{ id: GraphMode; label: string }> = [
  { id: "EXPLORE", label: "Explore" },
  { id: "TRACE", label: "Trace" },
  { id: "ANALYZE", label: "Analyze" },
];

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

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      setProjection(await getProjectGraph(projectId));
    } catch {
      setError("Could not load the impact graph for this project.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const focusEntity = useCallback(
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
              onClick={() => setMode(m.id)}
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
        {projection?.centerId ? (
          <button
            type="button"
            data-testid="graph-reset-view"
            onClick={() => void load()}
            disabled={loading}
            className="rounded border px-2 py-1 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
          >
            Whole project
          </button>
        ) : null}
      </div>

      {mode === "TRACE" ? (
        <p
          data-testid="graph-trace-placeholder"
          className="text-sm"
          style={{ color: "var(--muted)" }}
        >
          Evidence and implementation-path tracing arrives in Stage 3.12.8.
        </p>
      ) : mode === "ANALYZE" ? (
        <p
          data-testid="graph-analyze-placeholder"
          className="text-sm"
          style={{ color: "var(--muted)" }}
        >
          Dependency analysis arrives in Stage 3.12.9.
        </p>
      ) : loading ? (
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
          <div data-testid="graph-canvas-placeholder" className="min-w-0 flex-1 rounded border p-3">
            <ul className="flex flex-col gap-1">
              {projection.nodes.map((node) => (
                <li key={node.id}>
                  <button
                    type="button"
                    data-testid="graph-node"
                    data-kind={node.kind}
                    data-node-id={node.id}
                    onClick={() => setSelectedId(node.id)}
                    className={`w-full rounded px-2 py-1 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800 ${
                      selectedId === node.id ? "bg-neutral-200 dark:bg-neutral-800" : ""
                    }`}
                  >
                    <span className="font-medium">{node.title}</span>{" "}
                    <span style={{ color: "var(--muted)" }}>
                      · {node.kind} · depth {node.depth}
                      {node.stale ? " · stale" : ""} · evidence {node.evidenceCount}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <ul className="mt-3 flex flex-col gap-1 border-t pt-2">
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
