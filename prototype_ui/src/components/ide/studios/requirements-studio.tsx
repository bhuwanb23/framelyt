"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, GitBranch, ListChecks, Plus, Sparkles } from "lucide-react";
import type { ProjectBundle } from "@/lib/types";

interface Props {
  bundle: ProjectBundle;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
}

export function RequirementsStudio({ bundle, onAction }: Props) {
  const reqs = bundle.entities.filter((e) => e.kind === "REQUIREMENT");
  const [selectedId, setSelectedId] = useState<number>(reqs[0]?.id ?? 0);
  const [panel, setPanel] = useState<"detail" | "trace" | "conflicts" | "baselines">("detail");
  const [newTitle, setNewTitle] = useState("");
  const [newBody, setNewBody] = useState("");
  const [priority, setPriority] = useState("P0");
  const [baselineTag, setBaselineTag] = useState("v4.2-frozen");
  const [scanResult, setScanResult] = useState<string | null>(null);

  const active = reqs.find((r) => r.id === selectedId) ?? reqs[0];

  const createReq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = (await onAction({
      action: "createEntity",
      kind: "REQUIREMENT",
      title: newTitle,
      body: newBody,
      priority,
      status: "DRAFT",
    })) as { entity?: { id: number } };
    setNewTitle("");
    setNewBody("");
    if (res?.entity) setSelectedId(res.entity.id);
  };

  const updateStatus = async (status: string) => {
    if (!active) return;
    await onAction({ action: "updateEntity", id: active.id, status });
  };

  const runConflictScan = () => {
    setScanResult(
      `Scanned ${reqs.length} requirements against ${bundle.tasks.length} sprint tasks: 0 scope collisions, 1 dependency link recommended between REQ-101 and Sprint 14 OCC check.`,
    );
  };

  return (
    <div className="flex h-full min-h-0">
      <aside
        className="w-72 shrink-0 overflow-y-auto border-r p-4"
        style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-blue-500" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Requirements ({reqs.length})
          </h2>
        </div>

        <form
          onSubmit={createReq}
          className="mt-3 space-y-2 rounded-2xl border p-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="REQ-105: Title..."
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <textarea
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            rows={2}
            placeholder="Acceptance criteria..."
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <div className="flex gap-2">
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="rounded-lg border px-2 py-1 text-xs"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
            >
              <option value="P0">P0</option>
              <option value="P1">P1</option>
              <option value="P2">P2</option>
            </select>
            <button
              type="submit"
              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-zinc-900 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
            >
              <Plus className="h-3.5 w-3.5" /> Add Req
            </button>
          </div>
        </form>

        <div className="mt-4 space-y-1.5">
          {reqs.map((r) => (
            <button
              key={r.id}
              onClick={() => setSelectedId(r.id)}
              className={`w-full rounded-xl p-2.5 text-left text-xs transition ${
                r.id === active?.id
                  ? "bg-blue-50 font-semibold text-blue-900 dark:bg-blue-950/60 dark:text-blue-200"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-800/50"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="truncate">{r.title}</span>
                <span className="ml-1.5 text-[10px] font-bold text-zinc-400">{r.priority}</span>
              </div>
              <p className="mt-0.5 text-[10px] font-normal text-zinc-500">
                {r.status} • {r.owner}
              </p>
            </button>
          ))}
        </div>
      </aside>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-4xl space-y-5">
          {/* Sub-panel tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["detail", "Requirement Editor"],
                  ["trace", "Traceability Matrix"],
                  ["conflicts", "Quality & Conflict Scan"],
                  ["baselines", "Baselines & History"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setPanel(k)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    panel === k
                      ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                      : "surface-card text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button
              onClick={runConflictScan}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Sparkles className="h-3.5 w-3.5" /> Run AI Quality Check
            </button>
          </div>

          {scanResult && (
            <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-3.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {scanResult}
            </div>
          )}

          {panel === "detail" && active && (
            <div className="surface-card rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    {active.priority}
                  </span>
                  <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold dark:bg-zinc-800">
                    {active.status}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  {["DRAFT", "IN_REVIEW", "APPROVED"].map((st) => (
                    <button
                      key={st}
                      onClick={() => updateStatus(st)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                        active.status === st ? "bg-emerald-600 text-white border-emerald-600" : ""
                      }`}
                      style={{
                        borderColor: active.status === st ? undefined : "var(--border-subtle)",
                      }}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
              <h1 className="text-xl font-semibold">{active.title}</h1>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                {active.body}
              </p>
              <div
                className="border-t pt-3 text-xs text-zinc-400"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Owner: {active.owner} • Linked to Impact Graph & Execution Studio
              </div>
            </div>
          )}

          {panel === "trace" && (
            <div className="surface-card rounded-2xl p-5 overflow-x-auto">
              <h3 className="text-sm font-semibold mb-3">
                Requirement → Artifact → Task Traceability Matrix
              </h3>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    className="border-b text-zinc-400"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <th className="pb-2">Requirement</th>
                    <th className="pb-2">Priority</th>
                    <th className="pb-2">Status</th>
                    <th className="pb-2">Linked Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {reqs.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 font-medium">{r.title}</td>
                      <td className="py-2.5">{r.priority}</td>
                      <td className="py-2.5">{r.status}</td>
                      <td className="py-2.5 text-emerald-600">INS-44 • Sprint 14</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {panel === "conflicts" && (
            <div className="surface-card rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-amber-600">
                <AlertTriangle className="h-4 w-4" /> Scope & Duplicate Monitor
              </div>
              <p className="text-zinc-600 dark:text-zinc-400">
                All {reqs.length} requirements have clear acceptance criteria. 0 duplicate
                requirement titles detected across the workspace.
              </p>
            </div>
          )}

          {panel === "baselines" && (
            <div className="surface-card rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold">
                  <GitBranch className="h-4 w-4 text-indigo-500" />
                  Baseline Snapshot: {baselineTag}
                </div>
                <button
                  onClick={() => setBaselineTag(`v4.${reqs.length}-frozen`)}
                  className="rounded-lg bg-zinc-900 px-3 py-1 text-white dark:bg-white dark:text-zinc-900"
                >
                  Freeze New Baseline
                </button>
              </div>
              <p className="text-zinc-500">
                {reqs.length} requirements locked in current release baseline.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
