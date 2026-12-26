"use client";

import React, { useState } from "react";
import {
  Download,
  Maximize2,
  Minimize2,
  Plus,
  Sparkles,
  Square,
  ZoomIn,
  ZoomOut,
  Save,
} from "lucide-react";
import type { ArtifactRecord, CanvasEdgeItem, CanvasNodeItem } from "@/lib/types";

interface Props {
  artifact: ArtifactRecord;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
  onDirtyChange?: (dirty: boolean) => void;
}

const COLORS = [
  { label: "Violet", hex: "#EDE9FE" },
  { label: "Sky", hex: "#E0F2FE" },
  { label: "Blush", hex: "#FCE7F3" },
  { label: "Mint", hex: "#DCFCE7" },
  { label: "Amber", hex: "#FEF3C7" },
];

export function CanvasStudio({ artifact, onAction, onDirtyChange }: Props) {
  const initialNodes: CanvasNodeItem[] = artifact.canvasData?.nodes ?? [
    {
      id: "n1",
      type: "card",
      label: artifact.title,
      subtitle: "Core Concept",
      x: 120,
      y: 120,
      color: "#EDE9FE",
    },
  ];
  const initialEdges: CanvasEdgeItem[] = artifact.canvasData?.edges ?? [];

  const [nodes, setNodes] = useState<CanvasNodeItem[]>(initialNodes);
  const [edges, setEdges] = useState<CanvasEdgeItem[]>(initialEdges);
  const [selectedId, setSelectedId] = useState<string | null>(initialNodes[0]?.id ?? null);
  const [zoom, setZoom] = useState(1);
  const [presentation, setPresentation] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragInfo, setDragInfo] = useState<{ id: string; ox: number; oy: number } | null>(null);

  const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;

  const markDirty = () => onDirtyChange?.(true);

  const saveCanvas = async () => {
    setSaving(true);
    await onAction({
      action: "updateArtifact",
      id: artifact.id,
      canvasData: { nodes, edges },
    });
    setSaving(false);
    onDirtyChange?.(false);
  };

  const addNode = (label: string, color: string) => {
    const id = `n-${Date.now()}`;
    const newNode: CanvasNodeItem = {
      id,
      type: "card",
      label,
      subtitle: "Product Node",
      x: 100 + ((nodes.length * 60) % 420),
      y: 80 + ((nodes.length * 45) % 240),
      color,
    };
    const nextNodes = [...nodes, newNode];
    let nextEdges = edges;
    if (selectedId) {
      nextEdges = [...edges, { id: `e-${Date.now()}`, from: selectedId, to: id, label: "Next" }];
    }
    setNodes(nextNodes);
    setEdges(nextEdges);
    setSelectedId(id);
    markDirty();
  };

  const aiGenerateFlow = () => {
    const base = nodes.length;
    const nA: CanvasNodeItem = {
      id: `ai-${Date.now()}-1`,
      type: "card",
      label: "AI Discovery Trigger",
      subtitle: "Automated Signal",
      x: 80,
      y: 280,
      color: "#FCE7F3",
    };
    const nB: CanvasNodeItem = {
      id: `ai-${Date.now()}-2`,
      type: "card",
      label: "Spec Diff Approval",
      subtitle: "Human Gate",
      x: 340,
      y: 280,
      color: "#DCFCE7",
    };
    setNodes([...nodes, nA, nB]);
    setEdges([...edges, { id: `ae-${base}`, from: nA.id, to: nB.id, label: "Proposes" }]);
    setSelectedId(nB.id);
    markDirty();
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ title: artifact.title, nodes, edges }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${artifact.title.toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={`flex h-full min-h-0 flex-col ${presentation ? "fixed inset-0 z-50" : ""}`}
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2"
        style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">{artifact.title}</span>
          <span className="rounded bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
            Canvas Studio
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={aiGenerateFlow}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
          >
            <Sparkles className="h-3.5 w-3.5" /> AI Generate Flow
          </button>
          <button
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))}
            className="rounded-lg border p-1.5"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="px-1 text-[11px] font-mono text-zinc-500">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(1))))}
            className="rounded-lg border p-1.5"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={exportJson}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
          <button
            onClick={() => setPresentation((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {presentation ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" /> Exit presentation
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" /> Present
              </>
            )}
          </button>
          <button
            onClick={saveCanvas}
            disabled={saving}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      {/* Main Canvas Workspace */}
      <div className="flex flex-1 min-h-0">
        {/* Elements Palette */}
        {!presentation && (
          <aside
            className="w-48 shrink-0 border-r p-3 space-y-2"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Elements Palette
            </p>
            {[
              ["User Signal Card", "#EDE9FE"],
              ["Requirement Block", "#E0F2FE"],
              ["Decision Gate", "#FCE7F3"],
              ["Metric Target", "#DCFCE7"],
              ["Agent Action", "#FEF3C7"],
            ].map(([lbl, col]) => (
              <button
                key={lbl}
                onClick={() => addNode(lbl, col)}
                className="flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition hover:bg-zinc-50 dark:hover:bg-zinc-800"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <Square className="h-3.5 w-3.5 text-zinc-500" />
                <span className="truncate">{lbl}</span>
              </button>
            ))}
          </aside>
        )}

        {/* Freeform Surface */}
        <div
          className="relative flex-1 overflow-auto"
          style={{
            backgroundImage: "radial-gradient(circle, rgba(130,130,145,0.22) 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
          onMouseMove={(e) => {
            if (!dragInfo) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const nx = Math.max(20, Math.round((e.clientX - rect.left) / zoom - dragInfo.ox));
            const ny = Math.max(20, Math.round((e.clientY - rect.top) / zoom - dragInfo.oy));
            setNodes((prev) =>
              prev.map((n) => (n.id === dragInfo.id ? { ...n, x: nx, y: ny } : n)),
            );
            markDirty();
          }}
          onMouseUp={() => setDragInfo(null)}
        >
          <div
            className="relative min-h-[600px] min-w-[900px] origin-top-left"
            style={{ transform: `scale(${zoom})` }}
          >
            {/* SVG Edges */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full">
              {edges.map((ed) => {
                const from = nodes.find((n) => n.id === ed.from);
                const to = nodes.find((n) => n.id === ed.to);
                if (!from || !to) return null;
                const x1 = from.x + 95;
                const y1 = from.y + 38;
                const x2 = to.x + 95;
                const y2 = to.y + 38;
                return (
                  <g key={ed.id}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#94a3b8"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                    />
                    <circle cx={x2} cy={y2} r="4" fill="#6366f1" />
                  </g>
                );
              })}
            </svg>

            {/* Draggable Nodes */}
            {nodes.map((node) => (
              <div
                key={node.id}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setSelectedId(node.id);
                  const rect = e.currentTarget.getBoundingClientRect();
                  setDragInfo({
                    id: node.id,
                    ox: (e.clientX - rect.left) / zoom,
                    oy: (e.clientY - rect.top) / zoom,
                  });
                }}
                style={{
                  left: node.x,
                  top: node.y,
                  backgroundColor: node.color || "#EDE9FE",
                }}
                className={`absolute w-48 cursor-grab select-none rounded-2xl border p-3 text-zinc-900 shadow-sm transition-shadow active:cursor-grabbing ${
                  selectedId === node.id
                    ? "ring-2 ring-indigo-500 border-indigo-400 shadow-md"
                    : "border-zinc-300/70"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    {node.type}
                  </span>
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                </div>
                <p className="mt-1 text-xs font-semibold">{node.label}</p>
                {node.subtitle && (
                  <p className="mt-0.5 text-[11px] text-zinc-600">{node.subtitle}</p>
                )}
              </div>
            ))}
          </div>

          {/* Minimap indicator */}
          <div className="surface-card pointer-events-none fixed bottom-16 right-80 hidden rounded-xl px-2.5 py-1.5 text-[10px] font-medium text-zinc-500 xl:block">
            Minimap: {nodes.length} nodes • {edges.length} links
          </div>
        </div>

        {/* Right Inspector */}
        {!presentation && (
          <aside
            className="w-60 shrink-0 border-l p-4"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Inspector
            </p>
            {selectedNode ? (
              <div className="mt-3 space-y-3 text-xs">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-500">
                    Label
                  </label>
                  <input
                    value={selectedNode.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNodes((prev) =>
                        prev.map((n) => (n.id === selectedNode.id ? { ...n, label: val } : n)),
                      );
                      markDirty();
                    }}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                    style={{ borderColor: "var(--border-subtle)" }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-500">
                    Subtitle
                  </label>
                  <input
                    value={selectedNode.subtitle ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNodes((prev) =>
                        prev.map((n) => (n.id === selectedNode.id ? { ...n, subtitle: val } : n)),
                      );
                      markDirty();
                    }}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                    style={{ borderColor: "var(--border-subtle)" }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-500">
                    Surface Tone
                  </label>
                  <div className="flex gap-1.5">
                    {COLORS.map((c) => (
                      <button
                        key={c.hex}
                        onClick={() => {
                          setNodes((prev) =>
                            prev.map((n) =>
                              n.id === selectedNode.id ? { ...n, color: c.hex } : n,
                            ),
                          );
                          markDirty();
                        }}
                        className="h-6 w-6 rounded-full border border-zinc-300"
                        style={{ backgroundColor: c.hex }}
                        title={c.label}
                      />
                    ))}
                  </div>
                </div>
                <button
                  onClick={() => addNode("Linked Outcome", "#DCFCE7")}
                  className="flex w-full items-center justify-center gap-1 rounded-xl border py-1.5 text-xs font-semibold"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <Plus className="h-3.5 w-3.5" /> Branch Child Node
                </button>
              </div>
            ) : (
              <p className="mt-4 text-xs text-zinc-400">
                Click any canvas card to inspect and edit properties.
              </p>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
