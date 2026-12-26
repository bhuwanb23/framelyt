"use client";

import React, { useState } from "react";
import {
  ArrowUpRight,
  GitBranch,
  LineChart,
  Network,
  Plus,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import type { EntityRecord, FeatureSection, ProjectBundle } from "@/lib/types";

interface StudioProps {
  bundle: ProjectBundle;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
  onOpenTab: (tab: {
    id: string;
    kind: "section" | "artifact" | "entity";
    title: string;
    section?: FeatureSection;
    resourceId?: number;
  }) => void;
}

export function StrategyStudio({ bundle, onAction, onOpenTab }: StudioProps) {
  const strategies = bundle.entities.filter((e) => e.kind === "STRATEGY");
  const strategyDocs = bundle.artifacts.filter((a) => a.section === "Strategy");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const addStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onAction({
      action: "createEntity",
      kind: "STRATEGY",
      title,
      body,
      priority: "P0",
    });
    setTitle("");
    setBody("");
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="surface-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-rose-500" />
            <h1 className="text-xl font-semibold">Strategy Studio</h1>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Define product pillars, strategic bets, and executive memos linked directly to
            requirements.
          </p>

          <form onSubmit={addStrategy} className="mt-4 flex flex-wrap gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Strategic pillar (e.g., STR-02: Enterprise Self-Serve)..."
              className="flex-1 min-w-[200px] rounded-xl border px-3 py-2 text-xs outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Strategic thesis..."
              className="flex-1 min-w-[200px] rounded-xl border px-3 py-2 text-xs outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
            >
              <Plus className="h-3.5 w-3.5" /> Add Pillar
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {strategies.map((st) => (
            <div key={st.id} className="surface-card rounded-2xl p-5">
              <span className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                {st.priority} • {st.status}
              </span>
              <h3 className="mt-2 text-sm font-semibold">{st.title}</h3>
              <p className="mt-1 text-xs text-zinc-500">{st.body}</p>
            </div>
          ))}
          {strategyDocs.map((doc) => (
            <button
              key={doc.id}
              onClick={() =>
                onOpenTab({
                  id: `artifact:${doc.id}`,
                  kind: "artifact",
                  title: doc.title,
                  resourceId: doc.id,
                })
              }
              className="surface-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:shadow-md"
            >
              <div>
                <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  STRATEGY MEMO
                </span>
                <h3 className="mt-2 text-sm font-semibold">{doc.title}</h3>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600">
                Open Document <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DecisionsStudio({ bundle, onAction }: StudioProps) {
  const decisions = bundle.entities.filter((e) => e.kind === "DECISION");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const addDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onAction({
      action: "createEntity",
      kind: "DECISION",
      title,
      body,
      status: "ACCEPTED",
      priority: "P0",
    });
    setTitle("");
    setBody("");
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="surface-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-fuchsia-500" />
            <h1 className="text-xl font-semibold">Decisions Log (ADRs)</h1>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Immutable product & architecture decision records synced with your collaboration review
            inbox.
          </p>

          <form onSubmit={addDecision} className="mt-4 flex flex-wrap gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="DEC-23: Decision title..."
              className="flex-1 min-w-[200px] rounded-xl border px-3 py-2 text-xs outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Rationale & trade-offs..."
              className="flex-1 min-w-[200px] rounded-xl border px-3 py-2 text-xs outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
            >
              <Plus className="h-3.5 w-3.5" /> Record Decision
            </button>
          </form>
        </div>

        <div className="space-y-3">
          {decisions.map((d) => (
            <div key={d.id} className="surface-card rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {d.status}
                </span>
                <span className="text-xs text-zinc-400">Owner: {d.owner}</span>
              </div>
              <h3 className="mt-2 text-sm font-semibold">{d.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                {d.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AnalyticsStudio({ bundle, onAction, onOpenTab }: StudioProps) {
  const metrics = bundle.entities.filter((e) => e.kind === "METRIC");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const addMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onAction({
      action: "createEntity",
      kind: "METRIC",
      title,
      body,
      status: "ON_TRACK",
      priority: "P0",
    });
    setTitle("");
    setBody("");
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="surface-card rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LineChart className="h-5 w-5 text-cyan-500" />
              <h1 className="text-xl font-semibold">Analytics & Telemetry</h1>
            </div>
            <button
              onClick={() =>
                onOpenTab({
                  id: "section:Graph",
                  kind: "section",
                  title: "Graph",
                  section: "Graph",
                })
              }
              className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <Network className="h-3.5 w-3.5 text-violet-500" /> Open Graph Analyze
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border p-4" style={{ borderColor: "var(--border-subtle)" }}>
              <p className="text-xs text-zinc-400">Spec-to-Sprint Time</p>
              <p className="mt-1 text-2xl font-semibold">18 min</p>
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                <TrendingUp className="h-3 w-3" /> 62% faster vs v3
              </p>
            </div>
            <div className="rounded-xl border p-4" style={{ borderColor: "var(--border-subtle)" }}>
              <p className="text-xs text-zinc-400">AI Approval Acceptance</p>
              <p className="mt-1 text-2xl font-semibold">88.4%</p>
              <p className="mt-1 text-[11px] text-zinc-500">Human-in-the-loop gated</p>
            </div>
            <div className="rounded-xl border p-4" style={{ borderColor: "var(--border-subtle)" }}>
              <p className="text-xs text-zinc-400">Active Product Trios</p>
              <p className="mt-1 text-2xl font-semibold">82.6%</p>
              <p className="mt-1 text-[11px] text-zinc-500">Target: 85% Q2</p>
            </div>
          </div>

          <form onSubmit={addMetric} className="mt-4 flex flex-wrap gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="MTR-03: Metric name..."
              className="flex-1 min-w-[200px] rounded-xl border px-3 py-2 text-xs outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Target & current baseline..."
              className="flex-1 min-w-[200px] rounded-xl border px-3 py-2 text-xs outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
            >
              <Plus className="h-3.5 w-3.5" /> Track Metric
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {metrics.map((m) => (
            <div key={m.id} className="surface-card rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="rounded bg-cyan-50 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                  {m.status}
                </span>
                <span className="text-[11px] text-zinc-400">{m.priority}</span>
              </div>
              <h3 className="mt-2 text-sm font-semibold">{m.title}</h3>
              <p className="mt-1 text-xs text-zinc-500">{m.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function EntityPreview({
  entity,
  onOpenTab,
}: {
  entity: EntityRecord;
  onOpenTab: StudioProps["onOpenTab"];
}) {
  const studioMap: Record<string, FeatureSection> = {
    REQUIREMENT: "Requirements",
    DECISION: "Decisions",
    METRIC: "Analytics",
    STRATEGY: "Strategy",
    INSIGHT: "Research",
    FEATURE: "Graph",
  };
  const targetStudio = studioMap[entity.kind] || "Overview";

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl">
        <div className="surface-card rounded-3xl p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-purple-50 px-2.5 py-1 text-xs font-bold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                {entity.kind}
              </span>
              <span className="rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-semibold dark:bg-zinc-800">
                {entity.status} • {entity.priority}
              </span>
              <span className="text-xs text-zinc-400">Read-only Entity Preview</span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() =>
                  onOpenTab({
                    id: `section:${targetStudio}`,
                    kind: "section",
                    title: targetStudio,
                    section: targetStudio,
                  })
                }
                className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                Edit in {targetStudio} Studio <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() =>
                  onOpenTab({
                    id: "section:Graph",
                    kind: "section",
                    title: "Graph",
                    section: "Graph",
                  })
                }
                className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <Network className="h-3.5 w-3.5" /> Open in Graph
              </button>
            </div>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight">{entity.title}</h1>
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">{entity.body}</p>
          <div
            className="border-t pt-4 text-xs text-zinc-400"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            Owner: {entity.owner} • Collaboration Panel (right/left dock) synced for comments,
            reviews, and share links.
          </div>
        </div>
      </div>
    </div>
  );
}
