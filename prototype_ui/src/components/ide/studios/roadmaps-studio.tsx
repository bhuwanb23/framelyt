"use client";

import React, { useState } from "react";
import { Calendar, Map as MapIcon, Plus } from "lucide-react";
import type { ProjectBundle } from "@/lib/types";

interface Props {
  bundle: ProjectBundle;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
}

export function RoadmapsStudio({ bundle, onAction }: Props) {
  const items = bundle.roadmapItems;
  const [selectedId, setSelectedId] = useState<number>(items[0]?.id ?? 0);
  const [search, setSearch] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newQuarter, setNewQuarter] = useState("Q3 2026");
  const [viewMode, setViewMode] = useState<"timeline" | "list">("timeline");

  const active = items.find((i) => i.id === selectedId) ?? items[0];
  const filtered = items.filter(
    (i) => !search.trim() || i.title.toLowerCase().includes(search.toLowerCase()),
  );

  const createItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = (await onAction({
      action: "createRoadmapItem",
      title: newTitle,
      quarter: newQuarter,
      itemType: "INITIATIVE",
    })) as { roadmapItem?: { id: number } };
    setNewTitle("");
    if (res?.roadmapItem) setSelectedId(res.roadmapItem.id);
  };

  return (
    <div className="flex h-full min-h-0">
      {/* Column 1: Roadmap Explorer */}
      <aside
        className="w-60 shrink-0 overflow-y-auto border-r p-4"
        style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2">
          <MapIcon className="h-4 w-4 text-teal-500" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Roadmap Explorer
          </h2>
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search initiatives..."
          className="mt-3 w-full rounded-xl border px-2.5 py-1.5 text-xs outline-none"
          style={{ borderColor: "var(--border-subtle)" }}
        />

        <form
          onSubmit={createItem}
          className="mt-3 space-y-1.5 rounded-xl border p-2.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New roadmap item..."
            className="w-full rounded-lg border px-2 py-1 text-xs outline-none"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <div className="flex gap-1.5">
            <select
              value={newQuarter}
              onChange={(e) => setNewQuarter(e.target.value)}
              className="rounded-lg border px-2 py-1 text-[11px]"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
            >
              <option value="Q1 2026">Q1 2026</option>
              <option value="Q2 2026">Q2 2026</option>
              <option value="Q3 2026">Q3 2026</option>
              <option value="Q4 2026">Q4 2026</option>
            </select>
            <button
              type="submit"
              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-zinc-900 py-1 text-[11px] font-semibold text-white dark:bg-white dark:text-zinc-900"
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </div>
        </form>

        <div className="mt-4 space-y-1 text-xs">
          {["Q1 2026", "Q2 2026", "Q3 2026"].map((q) => (
            <div
              key={q}
              className="flex items-center justify-between rounded-lg px-2 py-1.5 text-zinc-600 dark:text-zinc-400"
            >
              <span>{q}</span>
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] dark:bg-zinc-800">
                {items.filter((i) => i.quarter === q).length}
              </span>
            </div>
          ))}
        </div>
      </aside>

      {/* Column 2: Timeline / Items List */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-lg font-semibold">2026 Framelyt Platform Roadmap</h1>
            <p className="text-xs text-zinc-500">
              Capacity allocation: 84% committed • 0 critical path slips
            </p>
          </div>
          <div className="flex gap-1.5">
            {(["timeline", "list"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize ${
                  viewMode === m
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                    : "surface-card text-zinc-500"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              onClick={() => setSelectedId(item.id)}
              className={`surface-card cursor-pointer rounded-2xl p-4 transition ${
                item.id === active?.id ? "ring-2 ring-teal-500" : "hover:shadow-md"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                    {item.itemType}
                  </span>
                  <span className="text-sm font-semibold">{item.title}</span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                  <Calendar className="h-3.5 w-3.5" /> {item.quarter}
                </span>
              </div>

              {viewMode === "timeline" && (
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 mb-1">
                    <span>
                      {item.status} • Priority {item.priority} • {item.owner}
                    </span>
                    <span className="font-semibold">{item.progress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Column 3: Item Editor */}
      <aside
        className="hidden w-72 shrink-0 overflow-y-auto border-l p-4 lg:block"
        style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
      >
        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          Roadmap Item Editor
        </p>
        {active ? (
          <div className="mt-3 space-y-3 text-xs">
            <h3 className="text-sm font-semibold">{active.title}</h3>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-500">Status</label>
              <select
                value={active.status}
                onChange={(e) =>
                  onAction({
                    action: "updateRoadmapItem",
                    id: active.id,
                    status: e.target.value,
                  })
                }
                className="w-full rounded-xl border px-2.5 py-1.5 text-xs"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <option value="PLANNED">PLANNED</option>
                <option value="IN_PROGRESS">IN_PROGRESS</option>
                <option value="COMPLETED">COMPLETED</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-500">Quarter</label>
              <select
                value={active.quarter}
                onChange={(e) =>
                  onAction({
                    action: "updateRoadmapItem",
                    id: active.id,
                    quarter: e.target.value,
                  })
                }
                className="w-full rounded-xl border px-2.5 py-1.5 text-xs"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <option value="Q1 2026">Q1 2026</option>
                <option value="Q2 2026">Q2 2026</option>
                <option value="Q3 2026">Q3 2026</option>
                <option value="Q4 2026">Q4 2026</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-500">
                Progress ({active.progress}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={active.progress}
                onChange={(e) =>
                  onAction({
                    action: "updateRoadmapItem",
                    id: active.id,
                    progress: Number(e.target.value),
                  })
                }
                className="w-full accent-teal-600"
              />
            </div>
          </div>
        ) : (
          <p className="mt-4 text-xs text-zinc-400">Select an item to edit.</p>
        )}
      </aside>
    </div>
  );
}
