"use client";

import React, { useState } from "react";
import {
  Bot,
  Brain,
  Check,
  FileText,
  Layers,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  X,
  ArrowUpRight,
  Compass,
} from "lucide-react";
import type { FeatureSection, ProjectBundle } from "@/lib/types";

interface Props {
  bundle: ProjectBundle;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
  onOpenTab: (tab: {
    id: string;
    kind: "section" | "artifact" | "entity";
    title: string;
    section?: FeatureSection;
    resourceId?: number;
  }) => void;
  onRunPrompt: (prompt: string) => void;
}

export function OverviewStudio({ bundle, onAction, onOpenTab, onRunPrompt }: Props) {
  const [prompt, setPrompt] = useState("");
  const [entityKind, setEntityKind] = useState("REQUIREMENT");
  const [entityTitle, setEntityTitle] = useState("");
  const [entityBody, setEntityBody] = useState("");
  const [artifactTitle, setArtifactTitle] = useState("");
  const [artifactType, setArtifactType] = useState("DOCUMENT");

  const submitPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    onRunPrompt(prompt.trim());
    setPrompt("");
  };

  const handleCreateEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entityTitle.trim()) return;
    await onAction({
      action: "createEntity",
      kind: entityKind,
      title: entityTitle,
      body: entityBody,
    });
    setEntityTitle("");
    setEntityBody("");
  };

  const handleCreateArtifact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artifactTitle.trim()) return;
    const res = (await onAction({
      action: "createArtifact",
      type: artifactType,
      section: artifactType === "CANVAS" ? "Canvas" : "Documents",
      title: artifactTitle,
    })) as { artifact?: { id: number; title: string } };
    setArtifactTitle("");
    if (res?.artifact) {
      onOpenTab({
        id: `artifact:${res.artifact.id}`,
        kind: "artifact",
        title: res.artifact.title,
        resourceId: res.artifact.id,
      });
    }
  };

  const pendingApprovals = bundle.approvals.filter((a) => a.status === "PENDING");

  return (
    <div className="relative min-h-full overflow-y-auto p-6">
      {/* Subtle NeuraSphere horizon glow */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-cover bg-bottom opacity-35 dark:opacity-15"
        style={{ backgroundImage: "url('/images/clouds-horizon.jpg')" }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-72"
        style={{
          background: "linear-gradient(180deg, transparent 0%, var(--bg-canvas) 100%)",
        }}
      />

      <div className="relative z-10 mx-auto max-w-5xl space-y-6">
        {/* Teton + NeuraSphere Hero */}
        <div className="flex flex-col items-center pt-2 text-center">
          <div className="mb-2 h-20 w-20 overflow-hidden rounded-full border-2 border-white shadow-md dark:border-zinc-700">
            <img
              src="/images/agent-orb.png"
              alt="Teton Copilot"
              className="h-full w-full object-cover"
            />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">
            <span className="teton-gradient-text">Welcome, Allison!</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            How can I help with{" "}
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              {bundle.project.name}
            </span>{" "}
            today?
          </p>

          <form
            onSubmit={submitPrompt}
            className="float-card mt-5 w-full max-w-2xl rounded-3xl p-3.5 text-left"
          >
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={2}
              placeholder="Ask anything or create anything ... (sends directly to your AI Copilot)"
              className="w-full resize-none bg-transparent px-2 text-sm outline-none placeholder:text-zinc-400"
            />
            <div
              className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-zinc-400 mr-1">Quick Studio:</span>
                {(
                  [
                    ["Research", "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"],
                    [
                      "Canvas",
                      "bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
                    ],
                    [
                      "Documents",
                      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
                    ],
                    [
                      "Roadmaps",
                      "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
                    ],
                  ] as Array<[FeatureSection, string]>
                ).map(([sec, cls]) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() =>
                      onOpenTab({
                        id: `section:${sec}`,
                        kind: "section",
                        title: sec,
                        section: sec,
                      })
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-80 ${cls}`}
                  >
                    {sec}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenTab({
                      id: "section:Graph",
                      kind: "section",
                      title: "Graph",
                      section: "Graph",
                    })
                  }
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  title="Attach Graph Context"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                </button>
                <button
                  type="submit"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-white shadow-sm transition hover:scale-105 dark:bg-white dark:text-zinc-900"
                  title="Run in AI Assistant"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </form>

          {/* 3 Teton quick suggestion cards */}
          <div className="mt-5 grid w-full max-w-3xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
            <button
              onClick={() =>
                onRunPrompt("Synthesize latest customer insights into 3 high-priority requirements")
              }
              className="surface-card rounded-2xl p-3.5 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <Compass className="h-4 w-4 text-indigo-500" />
              <p className="mt-2 text-xs font-semibold">Synthesize discovery</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Turn research sources into traceable Product Brain requirements.
              </p>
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
              className="surface-card rounded-2xl p-3.5 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <Layers className="h-4 w-4 text-emerald-500" />
              <p className="mt-2 text-xs font-semibold">Simulate impact lens</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Trace upstream insights to downstream north-star metrics.
              </p>
            </button>
            <button
              onClick={() => onRunPrompt("Suggest improvements to our Sprint 14 execution backlog")}
              className="surface-card rounded-2xl p-3.5 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <Sparkles className="h-4 w-4 text-rose-500" />
              <p className="mt-2 text-xs font-semibold">Suggest improvements</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Get AI-powered conflict scans and sprint readiness recommendations.
              </p>
            </button>
          </div>
        </div>

        {/* Workspace Overview Panels */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Product Brain */}
          <div className="surface-card rounded-2xl p-5 lg:col-span-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Brain className="h-4 w-4 text-purple-500" />
                <h2 className="text-sm font-semibold">Product Brain</h2>
              </div>
              <span className="text-xs text-zinc-400">{bundle.entities.length} live entities</span>
            </div>

            <form onSubmit={handleCreateEntity} className="mt-3 flex flex-wrap gap-2">
              <select
                value={entityKind}
                onChange={(e) => setEntityKind(e.target.value)}
                className="rounded-xl border px-2.5 py-1.5 text-xs font-medium outline-none"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <option value="INSIGHT">Insight</option>
                <option value="REQUIREMENT">Requirement</option>
                <option value="DECISION">Decision</option>
                <option value="METRIC">Metric</option>
                <option value="FEATURE">Feature</option>
                <option value="STRATEGY">Strategy</option>
              </select>
              <input
                value={entityTitle}
                onChange={(e) => setEntityTitle(e.target.value)}
                placeholder="Title (e.g., REQ-104: Multi-region sync)"
                className="flex-1 min-w-[160px] rounded-xl border px-3 py-1.5 text-xs outline-none"
                style={{ borderColor: "var(--border-subtle)" }}
              />
              <input
                value={entityBody}
                onChange={(e) => setEntityBody(e.target.value)}
                placeholder="Rationale..."
                className="flex-1 min-w-[140px] rounded-xl border px-3 py-1.5 text-xs outline-none"
                style={{ borderColor: "var(--border-subtle)" }}
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {bundle.entities.slice(0, 6).map((ent) => (
                <button
                  key={ent.id}
                  onClick={() =>
                    onOpenTab({
                      id: `entity:${ent.id}`,
                      kind: "entity",
                      title: ent.title,
                      resourceId: ent.id,
                    })
                  }
                  className="rounded-xl border p-3 text-left transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                      {ent.kind}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
                  </div>
                  <p className="mt-1.5 text-xs font-semibold line-clamp-1">{ent.title}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500 line-clamp-2">{ent.body}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Approvals & Artifacts */}
          <div className="space-y-5">
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-rose-500" />
                  <h2 className="text-sm font-semibold">Approvals</h2>
                </div>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  {pendingApprovals.length} pending
                </span>
              </div>
              <div className="mt-3 space-y-2.5">
                {bundle.approvals.slice(0, 3).map((app) => (
                  <div
                    key={app.id}
                    className="rounded-xl border p-2.5 text-xs"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <p className="font-semibold">{app.title}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">{app.note}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-zinc-400">{app.status}</span>
                      {app.status === "PENDING" && (
                        <div className="flex gap-1">
                          <button
                            onClick={() =>
                              onAction({
                                action: "actApproval",
                                id: app.id,
                                status: "APPROVED",
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white"
                          >
                            <Check className="h-3 w-3" /> Approve
                          </button>
                          <button
                            onClick={() =>
                              onAction({
                                action: "actApproval",
                                id: app.id,
                                status: "REJECTED",
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold text-rose-600"
                            style={{ borderColor: "var(--border-subtle)" }}
                          >
                            <X className="h-3 w-3" /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-emerald-500" />
                <h2 className="text-sm font-semibold">Quick Create Artifact</h2>
              </div>
              <form onSubmit={handleCreateArtifact} className="mt-3 space-y-2">
                <select
                  value={artifactType}
                  onChange={(e) => setArtifactType(e.target.value)}
                  className="w-full rounded-xl border px-2.5 py-1.5 text-xs font-medium outline-none"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <option value="DOCUMENT">Document (PRD / Spec)</option>
                  <option value="CANVAS">Canvas (Visual Board)</option>
                  <option value="PRESENTATION">Presentation</option>
                  <option value="REPORT">Analytics Report</option>
                </select>
                <div className="flex gap-2">
                  <input
                    value={artifactTitle}
                    onChange={(e) => setArtifactTitle(e.target.value)}
                    placeholder="Artifact title..."
                    className="flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none"
                    style={{ borderColor: "var(--border-subtle)" }}
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
                  >
                    Open
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
