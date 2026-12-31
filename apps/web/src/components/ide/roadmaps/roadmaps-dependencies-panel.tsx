"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RoadmapDependencyAnalysis,
  RoadmapDependencyDirection,
  RoadmapDependencyDto,
  RoadmapItemDto,
} from "@onesource/shared";
import {
  createRoadmapDependency,
  deleteRoadmapDependency,
  getRoadmapDependencyAnalysis,
  listRoadmapDependencies,
} from "@/lib/api/roadmaps";

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 13,
  background: "transparent",
  color: "inherit",
  width: "100%",
};

/**
 * Stage 3.9.9 dependency authoring + analysis readout for the selected
 * item: add/remove DEPENDS_ON/BLOCKS edges (same-roadmap, cycle-checked
 * server-side) and show the roadmap critical path + blockers.
 */
export function RoadmapsDependenciesPanel({
  item,
  items,
  onChanged,
}: {
  item: RoadmapItemDto | null;
  items: RoadmapItemDto[];
  onChanged: () => void | Promise<void>;
}) {
  const [edges, setEdges] = useState<RoadmapDependencyDto[]>([]);
  const [analysis, setAnalysis] = useState<RoadmapDependencyAnalysis | null>(null);
  const [direction, setDirection] = useState<RoadmapDependencyDirection>("DEPENDS_ON");
  const [targetId, setTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async (selected: RoadmapItemDto) => {
    const [list, report] = await Promise.all([
      listRoadmapDependencies(selected.id),
      getRoadmapDependencyAnalysis(selected.roadmapId),
    ]).catch(() => [null, null] as const);
    setEdges(list ?? []);
    setAnalysis(report ?? null);
  }, []);

  useEffect(() => {
    if (item) void reload(item);
    else {
      setEdges([]);
      setAnalysis(null);
    }
  }, [item, reload]);

  const titleOf = (id: string) => items.find((i) => i.id === id)?.title ?? id;
  const candidates = item ? items.filter((i) => i.id !== item.id) : [];

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (item) await reload(item);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dependency action failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Roadmap dependencies"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        minWidth: 240,
      }}
    >
      <h4 className="text-sm font-semibold">Dependencies</h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      {!item ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Select an item to manage its dependencies.
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-1">
            {edges.map((edge) => {
              const mine = edge.sourceId === item.id;
              const label = mine
                ? `Depends on ${edge.targetTitle}`
                : `${edge.sourceTitle} depends on this item`;
              const other = mine ? edge.targetTitle : edge.sourceTitle;
              return (
                <li key={edge.id} className="flex gap-2" style={{ alignItems: "center" }}>
                  <span className="text-sm">{label}</span>
                  <button
                    type="button"
                    className="text-sm font-semibold"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await deleteRoadmapDependency(item.id, edge.id);
                      })
                    }
                  >
                    Remove dependency {other}
                  </button>
                </li>
              );
            })}
          </ul>
          {edges.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              No dependencies yet.
            </p>
          ) : null}
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Dependency direction
            <select
              aria-label="Dependency direction"
              style={inputStyle}
              value={direction}
              onChange={(e) => setDirection(e.target.value as RoadmapDependencyDirection)}
            >
              <option value="DEPENDS_ON">This item depends on target</option>
              <option value="BLOCKS">This item blocks target</option>
            </select>
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Dependency target
            <select
              aria-label="Dependency target"
              style={inputStyle}
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
            >
              <option value="">Select item…</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.itemType})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy || !targetId}
            onClick={() =>
              void run(async () => {
                await createRoadmapDependency(item.id, { targetId, direction });
                setTargetId("");
              })
            }
          >
            Add dependency
          </button>
          {analysis ? (
            <div className="flex flex-col gap-1">
              {analysis.hasCycle ? (
                <p className="text-sm" style={{ color: "var(--error)" }}>
                  Cycle detected in dependencies.
                </p>
              ) : null}
              {analysis.criticalPath.length > 0 ? (
                <p className="text-sm">
                  Critical path: {analysis.criticalPath.map(titleOf).join(" → ")}
                </p>
              ) : null}
              {analysis.blockers.map((b) => (
                <p key={b.itemId} className="text-sm">
                  Blocked: {b.itemTitle} by {b.blockedBy.map((x) => x.itemTitle).join(", ")}
                </p>
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
