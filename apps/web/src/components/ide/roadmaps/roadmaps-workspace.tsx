"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  RoadmapDto,
  RoadmapItemDto,
  RoadmapItemStatus,
  RoadmapItemType,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import {
  createRoadmap,
  createRoadmapItem,
  listRoadmapItems,
  listRoadmaps,
  updateRoadmapItem,
} from "@/lib/api/roadmaps";
import { RoadmapsAiPanel } from "./roadmaps-ai-panel";
import { RoadmapsCreationPanel } from "./roadmaps-creation-panel";
import { RoadmapsCapacityPanel } from "./roadmaps-capacity-panel";
import { RoadmapsDependenciesPanel } from "./roadmaps-dependencies-panel";
import { RoadmapsItemLinksPanel } from "./roadmaps-item-links-panel";
import { DecisionsLinkedPanel } from "../decisions/decisions-linked-panel";
import { RoadmapsMilestonePanel } from "./roadmaps-milestone-panel";
import { RoadmapsPrioritizationPanel } from "./roadmaps-prioritization-panel";
import { RoadmapsAgentPanel } from "./roadmaps-agent-panel";
import { RoadmapsImpactPanel } from "./roadmaps-impact-panel";
import { RoadmapsCollaborationPanel } from "./roadmaps-collaboration-panel";
import { RoadmapsExportPanel } from "./roadmaps-export-panel";
import { RoadmapsLifecyclePanel } from "./roadmaps-lifecycle-panel";
import { RoadmapsRiskPanel } from "./roadmaps-risk-panel";
import { RoadmapsScenariosPanel } from "./roadmaps-scenarios-panel";
import { RoadmapsSchedulingPanel } from "./roadmaps-scheduling-panel";
import { RoadmapsViewsPanel } from "./roadmaps-views-panel";

const ITEM_TYPES: RoadmapItemType[] = [
  "INITIATIVE",
  "FEATURE",
  "MILESTONE",
  "RELEASE",
  "DELIVERABLE",
];
const ITEM_STATUSES: RoadmapItemStatus[] = [
  "PROPOSED",
  "PLANNED",
  "IN_PROGRESS",
  "BLOCKED",
  "COMPLETED",
  "CANCELLED",
];

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: "6px 8px",
  fontSize: 13,
  background: "var(--surface-container-lowest)",
  color: "inherit",
};

const panelStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 12,
  padding: 16,
  background: "var(--surface-container-lowest)",
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

/**
 * Stage 3.9 Roadmap Studio shell (Wave A): roadmap explorer (left), planning
 * workbench with item list + creation (center), item editor (right).
 * Multi-view visualization lands in Wave C on this canonical model.
 */
export function RoadmapsWorkspace() {
  const ide = useIde();
  const projectId = ide.projectId;

  const [roadmaps, setRoadmaps] = useState<RoadmapDto[]>([]);
  const [search, setSearch] = useState("");
  const [newRoadmapTitle, setNewRoadmapTitle] = useState("");
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string | null>(null);

  const [items, setItems] = useState<RoadmapItemDto[]>([]);
  const [newItemTitle, setNewItemTitle] = useState("");
  const [newItemType, setNewItemType] = useState<RoadmapItemType>("FEATURE");
  const [newItemParentId, setNewItemParentId] = useState("");

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStatus, setEditStatus] = useState<RoadmapItemStatus>("PROPOSED");
  const [editPriority, setEditPriority] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Stage 3.9.20: presentation mode (views-only) + "/" search shortcut.
  const [presentation, setPresentation] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPresentation(false);
        return;
      }
      if (e.key !== "/") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadRoadmaps = useCallback(async () => {
    if (!projectId) return;
    try {
      const rows = await listRoadmaps(projectId, search ? { search } : {});
      setRoadmaps(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load roadmaps");
    }
  }, [projectId, search]);

  const loadItems = useCallback(async (roadmapId: string) => {
    try {
      setItems(await listRoadmapItems(roadmapId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load roadmap items");
    }
  }, []);

  useEffect(() => {
    void loadRoadmaps();
  }, [loadRoadmaps]);

  useEffect(() => {
    if (selectedRoadmapId) void loadItems(selectedRoadmapId);
    else setItems([]);
  }, [selectedRoadmapId, loadItems]);

  const selectedItem = items.find((i) => i.id === selectedItemId) ?? null;

  const chooseItem = (item: RoadmapItemDto) => {
    setSelectedItemId(item.id);
    setEditTitle(item.title);
    setEditStatus(item.planningStatus);
    setEditPriority(item.priority === null ? "" : String(item.priority));
    setMessage(null);
  };

  const handleCreateRoadmap = async () => {
    if (!projectId || !newRoadmapTitle.trim()) return;
    try {
      const created = await createRoadmap(projectId, { title: newRoadmapTitle.trim() });
      setNewRoadmapTitle("");
      setMessage(`Created roadmap ${created.title} (version ${created.version})`);
      await loadRoadmaps();
      setSelectedRoadmapId(created.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create roadmap");
    }
  };

  const handleAddItem = async () => {
    if (!selectedRoadmapId || !newItemTitle.trim()) return;
    try {
      const created = await createRoadmapItem(projectId, {
        roadmapId: selectedRoadmapId,
        title: newItemTitle.trim(),
        itemType: newItemType,
        parentId: newItemParentId || null,
      });
      setNewItemTitle("");
      setNewItemParentId("");
      setMessage(`Added ${created.itemType} "${created.title}" (version ${created.version})`);
      await loadItems(selectedRoadmapId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add item");
    }
  };

  const handleSaveItem = async () => {
    if (!selectedItem) return;
    try {
      const priority = editPriority.trim() === "" ? null : Number(editPriority);
      const updated = await updateRoadmapItem(selectedItem.id, {
        title: editTitle.trim() || undefined,
        planningStatus: editStatus,
        priority,
        expectedVersion: selectedItem.version,
      });
      setMessage(`Saved "${updated.title}" (version ${updated.version})`);
      if (selectedRoadmapId) await loadItems(selectedRoadmapId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save item");
    }
  };

  return (
    <div className="flex flex-col gap-4" style={{ padding: 4 }}>
      <h3 className="text-base font-semibold">Roadmap Studio</h3>
      <button
        type="button"
        className="self-start rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-sm text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
        onClick={() => setPresentation((p) => !p)}
      >
        {presentation ? "Exit presentation" : "Presentation"}
      </button>
      {message ? (
        <p role="status" className="text-sm text-on-surface-variant">
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}

      <div
        className="flex gap-4"
        style={{ alignItems: "flex-start", display: presentation ? "none" : undefined }}
      >
        <section aria-label="Roadmap explorer" style={{ ...panelStyle, minWidth: 240 }}>
          <h4 className="text-sm font-semibold text-on-surface">Roadmaps</h4>
          <label className="text-sm text-on-surface-variant">
            Search roadmaps
            <input
              ref={searchInputRef}
              aria-label="Search roadmaps"
              style={inputStyle}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <ul className="flex flex-col gap-1">
            {roadmaps.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className={`w-full rounded-lg border px-2 py-1.5 text-left text-sm ${
                    r.id === selectedRoadmapId
                      ? "border-primary bg-secondary-container font-semibold text-on-secondary-container"
                      : "border-outline-variant text-on-surface hover:bg-surface-container"
                  }`}
                  onClick={() => setSelectedRoadmapId(r.id)}
                >
                  {r.title}
                </button>
              </li>
            ))}
          </ul>
          {roadmaps.length === 0 ? (
            <p className="text-sm text-on-surface-variant">No roadmaps yet.</p>
          ) : null}
          <label className="text-sm text-on-surface-variant">
            New roadmap title
            <input
              aria-label="New roadmap title"
              style={inputStyle}
              value={newRoadmapTitle}
              onChange={(e) => setNewRoadmapTitle(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90"
            onClick={() => void handleCreateRoadmap()}
          >
            Create roadmap
          </button>
        </section>

        <section aria-label="Roadmap items" style={{ ...panelStyle, flex: 1, minWidth: 280 }}>
          <h4 className="text-sm font-semibold text-on-surface">Planning items</h4>
          {selectedRoadmapId ? (
            <>
              <ul className="flex flex-col gap-1">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`w-full rounded-lg border px-2 py-1.5 text-left text-sm ${
                        item.id === selectedItemId
                          ? "border-primary bg-secondary-container font-semibold text-on-secondary-container"
                          : "border-outline-variant text-on-surface hover:bg-surface-container"
                      }`}
                      onClick={() => chooseItem(item)}
                    >
                      {item.itemType} · {item.title} · {item.planningStatus} · v{item.version}
                    </button>
                  </li>
                ))}
              </ul>
              {items.length === 0 ? (
                <p className="text-sm text-on-surface-variant">
                  No items yet. Add the first initiative or feature below.
                </p>
              ) : null}
              <label className="text-sm text-on-surface-variant">
                New item title
                <input
                  aria-label="New item title"
                  style={inputStyle}
                  value={newItemTitle}
                  onChange={(e) => setNewItemTitle(e.target.value)}
                />
              </label>
              <label className="text-sm text-on-surface-variant">
                New item type
                <select
                  aria-label="New item type"
                  style={inputStyle}
                  value={newItemType}
                  onChange={(e) => setNewItemType(e.target.value as RoadmapItemType)}
                >
                  {ITEM_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-on-surface-variant">
                Parent item
                <select
                  aria-label="New item parent"
                  style={inputStyle}
                  value={newItemParentId}
                  onChange={(e) => setNewItemParentId(e.target.value)}
                >
                  <option value="">None (top level)</option>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90"
                onClick={() => void handleAddItem()}
              >
                Add item
              </button>
            </>
          ) : (
            <p className="text-sm text-on-surface-variant">
              Select or create a roadmap to plan its items.
            </p>
          )}
        </section>

        <section aria-label="Roadmap item editor" style={{ ...panelStyle, minWidth: 240 }}>
          <h4 className="text-sm font-semibold text-on-surface">Item editor</h4>
          {selectedItem ? (
            <>
              <label className="text-sm text-on-surface-variant">
                Item title
                <input
                  aria-label="Item title"
                  style={inputStyle}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </label>
              <label className="text-sm text-on-surface-variant">
                Item status
                <select
                  aria-label="Item status"
                  style={inputStyle}
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as RoadmapItemStatus)}
                >
                  {ITEM_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-on-surface-variant">
                Item priority
                <input
                  aria-label="Item priority"
                  style={inputStyle}
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value)}
                />
              </label>
              <p className="text-sm text-on-surface-variant">
                {selectedItem.itemType} · version {selectedItem.version}
              </p>
              <button
                type="button"
                className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90"
                onClick={() => void handleSaveItem()}
              >
                Save item
              </button>
            </>
          ) : (
            <p className="text-sm text-on-surface-variant">Select an item to edit it.</p>
          )}
        </section>

        <DecisionsLinkedPanel entityId={selectedItem?.id ?? null} entityLabel="this roadmap item" />

        <RoadmapsItemLinksPanel
          projectId={projectId}
          item={selectedItem}
          items={items}
          onChanged={async () => {
            await loadRoadmaps();
            if (selectedRoadmapId) await loadItems(selectedRoadmapId);
          }}
        />

        <RoadmapsDependenciesPanel
          item={selectedItem}
          items={items}
          onChanged={async () => {
            await loadRoadmaps();
            if (selectedRoadmapId) await loadItems(selectedRoadmapId);
          }}
        />

        <RoadmapsMilestonePanel
          item={selectedItem}
          items={items}
          onChanged={async () => {
            await loadRoadmaps();
            if (selectedRoadmapId) await loadItems(selectedRoadmapId);
          }}
        />

        <RoadmapsPrioritizationPanel
          item={selectedItem}
          onChanged={async () => {
            await loadRoadmaps();
            if (selectedRoadmapId) await loadItems(selectedRoadmapId);
          }}
        />

        <RoadmapsCapacityPanel projectId={projectId} items={items} />

        <RoadmapsSchedulingPanel projectId={projectId} roadmapId={selectedRoadmapId} />

        <RoadmapsScenariosPanel roadmapId={selectedRoadmapId} items={items} />

        <RoadmapsRiskPanel roadmapId={selectedRoadmapId} projectId={projectId} items={items} />

        <RoadmapsAgentPanel roadmapId={selectedRoadmapId} />

        <RoadmapsImpactPanel roadmapId={selectedRoadmapId} projectId={projectId} />

        <RoadmapsLifecyclePanel
          roadmapId={selectedRoadmapId}
          roadmap={roadmaps.find((r) => r.id === selectedRoadmapId) ?? null}
          onChanged={async () => {
            await loadRoadmaps();
            if (selectedRoadmapId) await loadItems(selectedRoadmapId);
          }}
        />

        <RoadmapsExportPanel roadmapId={selectedRoadmapId} />

        <RoadmapsCollaborationPanel
          roadmapId={selectedRoadmapId}
          items={items}
          roadmaps={roadmaps}
          onChanged={async () => {
            await loadRoadmaps();
            if (selectedRoadmapId) await loadItems(selectedRoadmapId);
          }}
        />
      </div>

      <RoadmapsViewsPanel
        projectId={projectId}
        roadmapId={selectedRoadmapId}
        items={items}
        onSelectItem={chooseItem}
        onChanged={async () => {
          await loadRoadmaps();
          if (selectedRoadmapId) await loadItems(selectedRoadmapId);
        }}
      />

      <RoadmapsCreationPanel
        projectId={projectId}
        selectedRoadmapId={selectedRoadmapId}
        onChanged={async () => {
          await loadRoadmaps();
          if (selectedRoadmapId) await loadItems(selectedRoadmapId);
        }}
      />
      <RoadmapsAiPanel
        projectId={projectId}
        onChanged={async () => {
          await loadRoadmaps();
          if (selectedRoadmapId) await loadItems(selectedRoadmapId);
        }}
      />
    </div>
  );
}
