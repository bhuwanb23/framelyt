"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  RoadmapItemDto,
  RoadmapItemStatus,
  RoadmapSavedViewDto,
  RoadmapViewType,
} from "@onesource/shared";
import {
  createRoadmapSavedView,
  deleteRoadmapSavedView,
  listRoadmapLinkTargets,
  listRoadmapSavedViews,
  updateRoadmapItem,
} from "@/lib/api/roadmaps";
import { RoadmapsGanttView, RoadmapsGraphView } from "./roadmaps-graph-gantt";
import {
  RoadmapsGoalView,
  RoadmapsQuarterlyView,
  RoadmapsReleaseView,
  RoadmapsTimelineView,
} from "./roadmaps-static-views";

const VIEW_TYPES: RoadmapViewType[] = [
  "NOW_NEXT_LATER",
  "TIMELINE",
  "QUARTERLY",
  "RELEASE",
  "KANBAN",
  "GANTT",
  "DEPENDENCY_GRAPH",
  "GOAL_BASED",
];
const STATUSES: RoadmapItemStatus[] = [
  "PROPOSED",
  "PLANNED",
  "IN_PROGRESS",
  "BLOCKED",
  "COMPLETED",
  "CANCELLED",
];
const NNL = ["NOW", "NEXT", "LATER"] as const;

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 13,
  background: "transparent",
  color: "inherit",
};

const sectionStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

const columnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: 8,
  minWidth: 150,
  flex: 1,
  display: "flex",
  flexDirection: "column",
  gap: 6,
};

function quarterKey(item: RoadmapItemDto): string {
  const raw = item.startDate ?? item.targetDate;
  if (!raw) return "Unscheduled";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Unscheduled";
  return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}

/**
 * Stage 3.9.6 synchronized views. Every view renders the same canonical
 * items array (workspace state); kanban/NNL drag-and-drop writes through
 * the version-checked update API, so all views stay consistent by
 * construction. Gantt is a date-bar rendering only — the scheduling
 * engine (3.9.12) is deferred.
 */
export function RoadmapsViewsPanel({
  projectId,
  roadmapId,
  items,
  onSelectItem,
  onChanged,
}: {
  projectId: string;
  roadmapId: string | null;
  items: RoadmapItemDto[];
  onSelectItem: (item: RoadmapItemDto) => void;
  onChanged: () => void | Promise<void>;
}) {
  const [viewType, setViewType] = useState<RoadmapViewType>("KANBAN");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [savedViews, setSavedViews] = useState<RoadmapSavedViewDto[]>([]);
  const [selectedSavedViewId, setSelectedSavedViewId] = useState("");
  const [saveName, setSaveName] = useState("");
  const [goalTitles, setGoalTitles] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const loadSavedViews = useCallback(async () => {
    if (!projectId) return;
    try {
      setSavedViews(await listRoadmapSavedViews(projectId));
    } catch {
      setSavedViews([]);
    }
  }, [projectId]);

  useEffect(() => {
    void loadSavedViews();
  }, [loadSavedViews]);

  useEffect(() => {
    if (!projectId) return;
    void listRoadmapLinkTargets(projectId)
      .then((targets) => {
        const map = new Map<string, string>();
        for (const t of targets) if (t.type === "GOAL") map.set(t.id, t.title);
        setGoalTitles(map);
      })
      .catch(() => setGoalTitles(new Map()));
  }, [projectId]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (typeFilter && item.itemType !== typeFilter) return false;
      if (search && !item.title.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [items, search, typeFilter]);

  const mutate = async (
    item: RoadmapItemDto,
    patch: Omit<Parameters<typeof updateRoadmapItem>[1], "expectedVersion">,
  ) => {
    setError(null);
    try {
      await updateRoadmapItem(item.id, { ...patch, expectedVersion: item.version });
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    }
  };

  const handleDrop =
    (status: RoadmapItemStatus | null, nzl: string | null) => (e: React.DragEvent) => {
      e.preventDefault();
      const id = e.dataTransfer.getData("text/plain");
      const item = items.find((i) => i.id === id);
      if (!item) return;
      if (status) void mutate(item, { planningStatus: status });
      if (nzl === "NOW" || nzl === "NEXT" || nzl === "LATER") {
        void mutate(item, { nowNextLater: nzl });
      }
    };

  const card = (item: RoadmapItemDto) => (
    <div
      key={item.id}
      draggable
      role="button"
      tabIndex={0}
      aria-label={`Plan item ${item.title}`}
      className="text-sm"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 6,
        padding: "6px 8px",
        cursor: "grab",
      }}
      onClick={() => onSelectItem(item)}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", item.id);
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      <div style={{ fontWeight: 600 }}>{item.title}</div>
      <div style={{ color: "var(--on-surface-variant)" }}>
        {item.itemType} · {item.planningStatus}
        {item.priority !== null ? ` · P${item.priority}` : ""}
      </div>
    </div>
  );

  const column = (
    label: string,
    columnItems: RoadmapItemDto[],
    drop: ((e: React.DragEvent) => void) | null,
  ) => (
    <div
      key={label}
      aria-label={`View column ${label}`}
      style={columnStyle}
      onDragOver={(e) => {
        if (drop) e.preventDefault();
      }}
      onDrop={drop ?? undefined}
    >
      <h5 className="text-sm font-semibold">{label}</h5>
      {columnItems.map(card)}
      {columnItems.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Empty
        </p>
      ) : null}
    </div>
  );

  const renderKanban = () => (
    <div className="flex gap-2" style={{ overflowX: "auto" }}>
      {STATUSES.map((s) =>
        column(
          s,
          filtered.filter((i) => i.planningStatus === s),
          handleDrop(s, null),
        ),
      )}
    </div>
  );

  const renderNnl = () => (
    <div className="flex gap-2" style={{ overflowX: "auto" }}>
      {NNL.map((n) =>
        column(
          n,
          filtered.filter((i) => i.nowNextLater === n),
          handleDrop(null, n),
        ),
      )}
      {column(
        "Unassigned",
        filtered.filter((i) => i.nowNextLater === null),
        null,
      )}
    </div>
  );

  const renderTimeline = () => (
    <RoadmapsTimelineView items={filtered} onSelectItem={onSelectItem} />
  );
  const renderQuarterly = () => (
    <RoadmapsQuarterlyView items={filtered} onSelectItem={onSelectItem} />
  );
  const renderRelease = () => <RoadmapsReleaseView items={filtered} onSelectItem={onSelectItem} />;

  const renderGantt = () => (
    <RoadmapsGanttView
      items={filtered}
      onReschedule={async (item, startDate, endDate) => {
        await updateRoadmapItem(item.id, { startDate, endDate, expectedVersion: item.version });
        await onChanged();
      }}
    />
  );
  const renderGraph = () => <RoadmapsGraphView items={filtered} />;

  const renderGoal = () => (
    <RoadmapsGoalView items={filtered} onSelectItem={onSelectItem} goalTitles={goalTitles} />
  );

  const renderActive = () => {
    switch (viewType) {
      case "NOW_NEXT_LATER":
        return renderNnl();
      case "TIMELINE":
        return renderTimeline();
      case "QUARTERLY":
        return renderQuarterly();
      case "RELEASE":
        return renderRelease();
      case "GANTT":
        return renderGantt();
      case "DEPENDENCY_GRAPH":
        return renderGraph();
      case "GOAL_BASED":
        return renderGoal();
      default:
        return renderKanban();
    }
  };

  const applySavedView = (id: string) => {
    setSelectedSavedViewId(id);
    const found = savedViews.find((v) => v.id === id);
    if (!found) return;
    setViewType(found.viewType);
    setSearch(found.filters.search ?? "");
    setTypeFilter(found.filters.itemType ?? "");
  };

  return (
    <section aria-label="Roadmap views" style={sectionStyle}>
      <h4 className="text-sm font-semibold">Roadmap views</h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      <div className="flex gap-2" style={{ flexWrap: "wrap", alignItems: "end" }}>
        <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          View
          <select
            aria-label="Roadmap view type"
            style={inputStyle}
            value={viewType}
            onChange={(e) => setViewType(e.target.value as RoadmapViewType)}
          >
            {VIEW_TYPES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Filter search
          <input
            aria-label="View filter search"
            style={inputStyle}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Filter type
          <select
            aria-label="View filter type"
            style={inputStyle}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="">All types</option>
            <option value="INITIATIVE">INITIATIVE</option>
            <option value="FEATURE">FEATURE</option>
            <option value="MILESTONE">MILESTONE</option>
            <option value="RELEASE">RELEASE</option>
            <option value="DELIVERABLE">DELIVERABLE</option>
          </select>
        </label>
        <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Saved view
          <select
            aria-label="Saved view"
            style={inputStyle}
            value={selectedSavedViewId}
            onChange={(e) => applySavedView(e.target.value)}
          >
            <option value="">None</option>
            {savedViews.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.viewType})
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Save view name
          <input
            aria-label="Save view name"
            style={inputStyle}
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="text-sm font-semibold"
          disabled={!saveName.trim()}
          onClick={() => {
            void (async () => {
              try {
                await createRoadmapSavedView(projectId, {
                  roadmapId,
                  name: saveName.trim(),
                  viewType,
                  filters: {
                    ...(search ? { search } : {}),
                    ...(typeFilter ? { itemType: typeFilter } : {}),
                  },
                });
                setSaveName("");
                await loadSavedViews();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Save view failed");
              }
            })();
          }}
        >
          Save current view
        </button>
        <button
          type="button"
          className="text-sm font-semibold"
          disabled={!selectedSavedViewId}
          onClick={() => {
            void (async () => {
              try {
                await deleteRoadmapSavedView(projectId, selectedSavedViewId);
                setSelectedSavedViewId("");
                await loadSavedViews();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Delete view failed");
              }
            })();
          }}
        >
          Delete saved view
        </button>
      </div>
      {roadmapId ? (
        renderActive()
      ) : (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Select a roadmap to see its views.
        </p>
      )}
    </section>
  );
}
