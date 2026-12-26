"use client";

import React, { useMemo, useState } from "react";
import { Check, Download, FileText, GitBranch, Save, Search, Sparkles, X } from "lucide-react";
import type { ArtifactRecord, FeatureSection } from "@/lib/types";

interface Props {
  artifact: ArtifactRecord;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
  onDirtyChange?: (dirty: boolean) => void;
  onOpenTab?: (tab: {
    id: string;
    kind: "section" | "artifact" | "entity";
    title: string;
    section?: FeatureSection;
    resourceId?: number;
  }) => void;
}

export function DocumentEditor({ artifact, onAction, onDirtyChange, onOpenTab }: Props) {
  const [title, setTitle] = useState(artifact.title);
  const [content, setContent] = useState(artifact.content);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<"Saved" | "Unsaved">("Saved");

  const [showFind, setShowFind] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");

  const [aiInstruction, setAiInstruction] = useState("");
  const [aiSuggestion, setAiSuggestion] = useState<string | null>(null);

  const headings = useMemo(() => {
    return content
      .split("\n")
      .filter((line) => line.startsWith("#"))
      .map((line, i) => ({
        id: i,
        level: line.startsWith("##") ? 2 : 1,
        text: line.replace(/^#+\s*/, ""),
      }));
  }, [content]);

  const handleSave = async () => {
    setSaving(true);
    await onAction({
      action: "updateArtifact",
      id: artifact.id,
      title,
      content,
    });
    setSaving(false);
    setSaveState("Saved");
    onDirtyChange?.(false);
  };

  const handleFindReplace = () => {
    if (!findText) return;
    const next = content.split(findText).join(replaceText);
    setContent(next);
    setSaveState("Unsaved");
    onDirtyChange?.(true);
  };

  const generateAiSuggestion = (e: React.FormEvent) => {
    e.preventDefault();
    const inst = aiInstruction.trim() || "Tighten acceptance criteria and add telemetry section";
    const addition = `\n\n## AI Suggested Addition (${inst})\n- **Telemetry & Guardrails**: Emit \`spec.sync.completed\` event with latency < 250ms and OCC version validation.\n- **Acceptance Criteria**: All linked requirements show green traceability badges in Impact Graph.`;
    setAiSuggestion(content + addition);
    setAiInstruction("");
  };

  const acceptAiSuggestion = () => {
    if (!aiSuggestion) return;
    setContent(aiSuggestion);
    setAiSuggestion(null);
    setSaveState("Unsaved");
    onDirtyChange?.(true);
  };

  const convertToDiagram = async () => {
    const res = (await onAction({
      action: "createArtifact",
      type: "CANVAS",
      section: "Canvas",
      title: `${title} — Diagram`,
      canvasData: {
        nodes: [
          {
            id: "d1",
            type: "card",
            label: title,
            subtitle: "Source PRD",
            x: 90,
            y: 120,
            color: "#EDE9FE",
          },
          {
            id: "d2",
            type: "card",
            label: headings[0]?.text || "Core Scope",
            subtitle: "Section 1",
            x: 340,
            y: 80,
            color: "#E0F2FE",
          },
          {
            id: "d3",
            type: "card",
            label: headings[1]?.text || "Success Metrics",
            subtitle: "Section 2",
            x: 340,
            y: 220,
            color: "#DCFCE7",
          },
        ],
        edges: [
          { id: "de1", from: "d1", to: "d2", label: "Defines" },
          { id: "de2", from: "d1", to: "d3", label: "Measures" },
        ],
      },
    })) as { artifact?: { id: number; title: string } };
    if (res?.artifact && onOpenTab) {
      onOpenTab({
        id: `artifact:${res.artifact.id}`,
        kind: "artifact",
        title: res.artifact.title,
        resourceId: res.artifact.id,
      });
    }
  };

  const exportMarkdown = () => {
    const blob = new Blob([content], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/\s+/g, "-")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Editor Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2"
        style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-emerald-500" />
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaveState("Unsaved");
              onDirtyChange?.(true);
            }}
            className="w-64 bg-transparent text-xs font-semibold outline-none sm:w-80"
          />
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              saveState === "Saved"
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
            }`}
          >
            {saving ? "Saving..." : saveState}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setShowFind((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <Search className="h-3.5 w-3.5" /> Find/Replace
          </button>
          <button
            onClick={convertToDiagram}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <GitBranch className="h-3.5 w-3.5" /> Convert to Diagram
          </button>
          <button
            onClick={exportMarkdown}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <Download className="h-3.5 w-3.5" /> Export .md
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
        </div>
      </div>

      {/* Find & Replace Bar */}
      {showFind && (
        <div
          className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-xs"
          style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-subtle)" }}
        >
          <input
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder="Find text..."
            className="rounded-lg border px-2.5 py-1 outline-none"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
          />
          <input
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace with..."
            className="rounded-lg border px-2.5 py-1 outline-none"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
          />
          <button
            onClick={handleFindReplace}
            className="rounded-lg bg-zinc-900 px-3 py-1 font-semibold text-white dark:bg-white dark:text-zinc-900"
          >
            Replace All
          </button>
        </div>
      )}

      {/* Body + Outline */}
      <div className="flex flex-1 min-h-0">
        {/* Outline Panel */}
        <aside
          className="hidden w-56 shrink-0 overflow-y-auto border-r p-4 md:block"
          style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Document Outline
          </p>
          <div className="mt-3 space-y-1.5 text-xs">
            {headings.length === 0 ? (
              <p className="text-zinc-400">Add # headings to build outline</p>
            ) : (
              headings.map((h) => (
                <div
                  key={h.id}
                  className={`truncate text-zinc-600 dark:text-zinc-300 ${
                    h.level === 2 ? "pl-3 text-[11px] text-zinc-500" : "font-semibold"
                  }`}
                >
                  {h.text}
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Main Editor & AI Diff */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-3xl space-y-4">
            {/* AI Edit Instruction Bar */}
            <form
              onSubmit={generateAiSuggestion}
              className="surface-card flex items-center gap-2 rounded-2xl p-2.5"
            >
              <Sparkles className="ml-1.5 h-4 w-4 text-indigo-500" />
              <input
                value={aiInstruction}
                onChange={(e) => setAiInstruction(e.target.value)}
                placeholder="AI Action: e.g., Add telemetry & rollout acceptance criteria..."
                className="flex-1 bg-transparent text-xs outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Suggest Edit
              </button>
            </form>

            {aiSuggestion ? (
              <div className="surface-card rounded-2xl p-5">
                <div
                  className="flex items-center justify-between border-b pb-3"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span className="text-xs font-semibold text-indigo-600">
                    Side-by-Side AI Suggestion Comparison
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={acceptAiSuggestion}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" /> Accept Suggestion
                    </button>
                    <button
                      onClick={() => setAiSuggestion(null)}
                      className="inline-flex items-center gap-1 rounded-lg border px-3 py-1 text-xs font-semibold"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <X className="h-3.5 w-3.5" /> Discard
                    </button>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div
                    className="rounded-xl border p-3 text-xs whitespace-pre-wrap text-zinc-500"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <p className="mb-1 font-semibold text-zinc-400">Current</p>
                    {content}
                  </div>
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50/40 p-3 text-xs whitespace-pre-wrap dark:bg-emerald-950/20">
                    <p className="mb-1 font-semibold text-emerald-700 dark:text-emerald-300">
                      Proposed
                    </p>
                    {aiSuggestion}
                  </div>
                </div>
              </div>
            ) : (
              <div className="surface-card rounded-2xl p-6">
                <textarea
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value);
                    setSaveState("Unsaved");
                    onDirtyChange?.(true);
                  }}
                  rows={20}
                  className="w-full resize-none bg-transparent font-mono text-[13px] leading-relaxed outline-none"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
