"use client";

import React, { useState } from "react";
import { Network, Plus, Search, Sparkles } from "lucide-react";
import type { ProjectBundle } from "@/lib/types";

interface Props {
  bundle: ProjectBundle;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
}

const MODES = [
  "Explore",
  "Trace",
  "Analyze",
  "Scenario",
  "Compare",
  "Proposals",
  "History",
] as const;

const KIND_STYLES: Record<string, string> = {
  INSIGHT: "border-amber-300 bg-amber-50 text-amber-900",
  STRATEGY: "border-rose-300 bg-rose-50 text-rose-900",
  REQUIREMENT: "border-blue-300 bg-blue-50 text-blue-900",
  FEATURE: "border-purple-300 bg-purple-50 text-purple-900",
  METRIC: "border-emerald-300 bg-emerald-50 text-emerald-900",
};

export function GraphStudio({ bundle, onAction }: Props) {
  const [mode, setMode] = useState<(typeof MODES)[number]>("Explore");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState("ALL");
  const [impactLens, setImpactLens] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string>(bundle.graphNodes[0]?.nodeKey ?? "");
  const [newLabel, setNewLabel] = useState("");
  const [newKind, setNewKind] = useState("FEATURE");
  const [scenarioDelay, setScenarioDelay] = useState(2);

  const nodes = bundle.graphNodes.filter(
    (n) =>
      (kindFilter === "ALL" || n.kind === kindFilter) &&
      (!search.trim() ||
        n.label.toLowerCase().includes(search.toLowerCase()) ||
        n.nodeKey.toLowerCase().includes(search.toLowerCase())),
  );

  const selectedNode =
    bundle.graphNodes.find((n) => n.nodeKey === selectedKey) ?? bundle.graphNodes[0];

  const connectedKeys = new Set<string>();
  if (selectedNode) {
    connectedKeys.add(selectedNode.nodeKey);
    bundle.graphEdges.forEach((e) => {
      if (e.sourceKey === selectedNode.nodeKey) connectedKeys.add(e.targetKey);
      if (e.targetKey === selectedNode.nodeKey) connectedKeys.add(e.sourceKey);
    });
  }

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    const res = (await onAction({
      action: "addGraphNode",
      label: newLabel,
      kind: newKind,
      connectFromKey: selectedNode?.nodeKey,
      x: 180 + ((bundle.graphNodes.length * 90) % 520),
      y: 280,
    })) as { graphNode?: { nodeKey: string } };
    setNewLabel("");
    if (res?.graphNode) setSelectedKey(res.graphNode.nodeKey);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header + 7 Mode Tabs */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2">
          <Network className="h-4 w-4 text-violet-500" />
          <span className="text-sm font-semibold">Impact Graph</span>
          <div className="ml-2 flex flex-wrap gap-1">
            {MODES.map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  mode === m
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                    : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={() => setImpactLens((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold ${
            impactLens ? "bg-violet-600 text-white" : "border text-zinc-600 dark:text-zinc-300"
          }`}
          style={{ borderColor: impactLens ? undefined : "var(--border-subtle)" }}
        >
          <Sparkles className="h-3.5 w-3.5" /> Impact Lens {impactLens ? "ON" : "OFF"}
        </button>
      </div>

      {/* Main Content */}
      <div className="flex flex-1 min-h-0">
        {/* Canvas */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Controls bar */}
          <div
            className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-xs"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div
              className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
            >
              <Search className="h-3.5 w-3.5 text-zinc-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search nodes..."
                className="w-36 bg-transparent outline-none"
              />
            </div>

            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              className="rounded-lg border px-2.5 py-1"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
            >
              <option value="ALL">All Kinds</option>
              <option value="INSIGHT">INSIGHT</option>
              <option value="STRATEGY">STRATEGY</option>
              <option value="REQUIREMENT">REQUIREMENT</option>
              <option value="FEATURE">FEATURE</option>
              <option value="METRIC">METRIC</option>
            </select>

            <form onSubmit={handleAddNode} className="ml-auto flex items-center gap-1.5">
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value)}
                className="rounded-lg border px-2 py-1"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <option value="FEATURE">FEATURE</option>
                <option value="REQUIREMENT">REQUIREMENT</option>
                <option value="METRIC">METRIC</option>
                <option value="INSIGHT">INSIGHT</option>
              </select>
              <input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="New node label..."
                className="w-36 rounded-lg border px-2.5 py-1 outline-none"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-surface)",
                }}
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1 font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </form>
          </div>

          {mode === "Scenario" && (
            <div
              className="border-b bg-violet-50/70 px-4 py-2.5 text-xs dark:bg-violet-950/30"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-violet-900 dark:text-violet-200">
                  Scenario Simulator: If {selectedNode?.nodeKey || "REQ-101"} slips by{" "}
                  {scenarioDelay} week(s) → MTR-01 confidence shifts -{scenarioDelay * 6}%
                </span>
                <input
                  type="range"
                  min={1}
                  max={6}
                  value={scenarioDelay}
                  onChange={(e) => setScenarioDelay(Number(e.target.value))}
                  className="accent-violet-600"
                />
              </div>
            </div>
          )}

          {mode === "Analyze" && (
            <div
              className="border-b bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              Graph Telemetry: {bundle.graphNodes.length} active nodes • {bundle.graphEdges.length}{" "}
              dependency edges • Avg Impact Score 92.8
            </div>
          )}

          <div
            className="relative flex-1 overflow-auto"
            style={{
              backgroundImage:
                "radial-gradient(circle, rgba(130,130,145,0.2) 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          >
            <div className="relative min-h-[460px] min-w-[960px]">
              <svg className="pointer-events-none absolute inset-0 h-full w-full">
                {bundle.graphEdges.map((edge) => {
                  const s = nodes.find((n) => n.nodeKey === edge.sourceKey);
                  const t = nodes.find((n) => n.nodeKey === edge.targetKey);
                  if (!s || !t) return null;
                  const activeEdge = connectedKeys.has(s.nodeKey) && connectedKeys.has(t.nodeKey);
                  return (
                    <g key={edge.id}>
                      <line
                        x1={s.x + 90}
                        y1={s.y + 34}
                        x2={t.x + 90}
                        y2={t.y + 34}
                        stroke={activeEdge ? "#6366f1" : "#cbd5e1"}
                        strokeWidth={activeEdge ? 2.5 : 1.5}
                      />
                      <circle
                        cx={t.x + 90}
                        cy={t.y + 34}
                        r={4}
                        fill={activeEdge ? "#6366f1" : "#94a3b8"}
                      />
                    </g>
                  );
                })}
              </svg>

              {nodes.map((node) => {
                const isConnected = connectedKeys.has(node.nodeKey);
                const cls = KIND_STYLES[node.kind] || "border-zinc-300 bg-white text-zinc-900";
                return (
                  <button
                    key={node.id}
                    onClick={() => setSelectedKey(node.nodeKey)}
                    style={{ left: node.x, top: node.y }}
                    className={`absolute w-48 rounded-2xl border p-3 text-left shadow-sm transition ${cls} ${
                      selectedNode?.nodeKey === node.nodeKey
                        ? "ring-2 ring-violet-600 shadow-md"
                        : impactLens && !isConnected
                          ? "opacity-45"
                          : ""
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase">
                      <span>{node.kind}</span>
                      <span>Impact {node.impactScore}</span>
                    </div>
                    <p className="mt-1 text-xs font-semibold line-clamp-1">{node.label}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Inspector */}
        <aside
          className="hidden w-64 shrink-0 border-l p-4 lg:block"
          style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Node Inspector ({mode})
          </p>
          {selectedNode ? (
            <div className="mt-3 space-y-3 text-xs">
              <span className="inline-block rounded bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                {selectedNode.nodeKey} • {selectedNode.kind}
              </span>
              <h3 className="text-sm font-semibold">{selectedNode.label}</h3>
              <p className="text-zinc-500">{selectedNode.summary}</p>
              <div
                className="rounded-xl border p-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <p className="text-[11px] font-semibold text-zinc-400">Traceability Connections</p>
                <div className="mt-2 space-y-1">
                  {bundle.graphEdges
                    .filter(
                      (e) =>
                        e.sourceKey === selectedNode.nodeKey ||
                        e.targetKey === selectedNode.nodeKey,
                    )
                    .map((e) => (
                      <div key={e.id} className="text-[11px]">
                        <span className="font-mono">{e.sourceKey}</span> →{" "}
                        <span className="font-semibold text-violet-600">{e.relation}</span> →{" "}
                        <span className="font-mono">{e.targetKey}</span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-zinc-400">Select a node to inspect.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
