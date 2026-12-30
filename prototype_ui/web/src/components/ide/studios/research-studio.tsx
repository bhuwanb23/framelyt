"use client";

import React, { useState } from "react";
import {
  Compass,
  ExternalLink,
  GitCompare,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { ProjectBundle } from "@/lib/types";

interface Props {
  bundle: ProjectBundle;
  initialSessionId?: number;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
}

export function ResearchStudio({ bundle, initialSessionId, onAction }: Props) {
  const sessions = bundle.researchSessions;
  const [selectedId, setSelectedId] = useState<number>(initialSessionId ?? sessions[0]?.id ?? 0);
  const [compareId, setCompareId] = useState<number | null>(null);
  const [subTab, setSubTab] = useState<"sources" | "findings" | "compare" | "monitors">("sources");

  const [newTitle, setNewTitle] = useState("");
  const [newQuestion, setNewQuestion] = useState("");
  const [newScope, setNewScope] = useState("Global • B2B SaaS • 2026");

  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceTrust, setSourceTrust] = useState<"HIGH" | "MEDIUM" | "LOW">("HIGH");
  const [filterText, setFilterText] = useState("");

  const active = sessions.find((s) => s.id === selectedId) ?? sessions[0];
  const compareSession = sessions.find((s) => s.id === compareId) ?? sessions[1];

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = (await onAction({
      action: "createResearch",
      title: newTitle,
      question: newQuestion || "How does this impact customer retention?",
      boundaries: newScope,
    })) as { researchSession?: { id: number } };
    setNewTitle("");
    setNewQuestion("");
    if (res?.researchSession) setSelectedId(res.researchSession.id);
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !sourceUrl.trim()) return;
    await onAction({
      action: "addResearchSource",
      sessionId: active.id,
      url: sourceUrl,
      title: sourceTitle || sourceUrl,
      trust: sourceTrust,
    });
    setSourceUrl("");
    setSourceTitle("");
  };

  const filteredSources = (active?.sources ?? []).filter(
    (src) =>
      !filterText.trim() ||
      src.title.toLowerCase().includes(filterText.toLowerCase()) ||
      src.publisher.toLowerCase().includes(filterText.toLowerCase()) ||
      src.trust.toLowerCase().includes(filterText.toLowerCase()),
  );

  return (
    <div className="flex h-full min-h-0">
      {/* Left Research Navigator */}
      <aside
        className="w-72 shrink-0 overflow-y-auto border-r p-4"
        style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-sky-500" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Research Navigator
          </h2>
        </div>

        <form
          onSubmit={handleCreateSession}
          className="mt-3 space-y-2 rounded-2xl border p-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Investigation title..."
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <input
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value)}
            placeholder="Core research question..."
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <input
            value={newScope}
            onChange={(e) => setNewScope(e.target.value)}
            placeholder="Geo / Industry / Time scope"
            className="w-full rounded-lg border px-2.5 py-1.5 text-[11px] outline-none"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1 rounded-xl bg-zinc-900 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
          >
            <Plus className="h-3.5 w-3.5" /> Start Investigation
          </button>
        </form>

        <div className="mt-4 space-y-1.5">
          {sessions.map((s) => (
            <button
              key={s.id}
              onClick={() => setSelectedId(s.id)}
              className={`w-full rounded-xl p-2.5 text-left text-xs transition ${
                s.id === active?.id
                  ? "bg-sky-50 font-semibold text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-800/50"
              }`}
            >
              <p className="line-clamp-1">{s.title}</p>
              <p className="mt-0.5 text-[10px] font-normal text-zinc-500">
                {s.sources.length} sources • {s.findings.length} findings
              </p>
            </button>
          ))}
        </div>
      </aside>

      {/* Center Workbench */}
      <div className="flex-1 overflow-y-auto p-6">
        {!active ? (
          <div className="py-20 text-center text-sm text-zinc-500">
            Create or select a research investigation to begin.
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="surface-card rounded-2xl p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="rounded-lg bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                    {active.capability}
                  </span>
                  <h1 className="mt-2 text-xl font-semibold">{active.title}</h1>
                  <p className="mt-1 text-sm text-zinc-500">{active.question}</p>
                </div>
                <div className="text-right text-[11px] text-zinc-400">
                  <p>
                    {active.geoScope} • {active.industryScope}
                  </p>
                  <p>
                    {active.timeScope} • {active.boundaries}
                  </p>
                </div>
              </div>

              <div
                className="mt-4 flex flex-wrap gap-1.5 border-t pt-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                {(
                  [
                    ["sources", "Captured Sources"],
                    ["findings", "Synthesis & Critic"],
                    ["compare", "Compare Investigations"],
                    ["monitors", "Continuous Monitors"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setSubTab(k)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      subTab === k
                        ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                        : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {subTab === "sources" && (
              <>
                <form
                  onSubmit={handleAddSource}
                  className="surface-card flex flex-wrap items-center gap-2 rounded-2xl p-4"
                >
                  <input
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="Capture source URL (https://...)"
                    className="flex-1 min-w-[180px] rounded-xl border px-3 py-1.5 text-xs outline-none"
                    style={{ borderColor: "var(--border-subtle)" }}
                  />
                  <input
                    value={sourceTitle}
                    onChange={(e) => setSourceTitle(e.target.value)}
                    placeholder="Source title..."
                    className="flex-1 min-w-[140px] rounded-xl border px-3 py-1.5 text-xs outline-none"
                    style={{ borderColor: "var(--border-subtle)" }}
                  />
                  <select
                    value={sourceTrust}
                    onChange={(e) => setSourceTrust(e.target.value as "HIGH" | "MEDIUM" | "LOW")}
                    className="rounded-xl border px-2.5 py-1.5 text-xs font-semibold outline-none"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    <option value="HIGH">HIGH Trust</option>
                    <option value="MEDIUM">MEDIUM Trust</option>
                    <option value="LOW">LOW Trust</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded-xl bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
                  >
                    Capture Source
                  </button>
                </form>

                <div
                  className="flex items-center gap-2 rounded-xl border px-3 py-2"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <Search className="h-3.5 w-3.5 text-zinc-400" />
                  <input
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="Filter sources by title, publisher, or trust..."
                    className="w-full bg-transparent text-xs outline-none"
                  />
                </div>

                <div className="space-y-3">
                  {filteredSources.map((src) => (
                    <div key={src.id} className="surface-card rounded-2xl p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              src.trust === "HIGH"
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                            }`}
                          >
                            {src.trust} TRUST
                          </span>
                          <span className="text-[11px] text-zinc-400">
                            {src.publisher} • {src.kind}
                          </span>
                        </div>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <h3 className="mt-2 text-sm font-semibold">{src.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                        “{src.excerpt}”
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {subTab === "findings" && (
              <div className="space-y-3">
                {active.findings.map((f) => (
                  <div key={f.id} className="surface-card rounded-2xl p-4">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                        <ShieldCheck className="h-4 w-4" /> Verified Synthesis
                      </span>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                        {f.confidence}% confidence • {f.evidenceCount} citations
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium">{f.claim}</p>
                  </div>
                ))}
                <div className="surface-card rounded-2xl p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-600">
                    <Sparkles className="h-4 w-4" /> Critic Challenge
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    Counter-hypothesis checked: Mid-market teams (&lt;15 seats) show lower
                    governance friction than enterprise cohorts; scope boundaries remain properly
                    isolated.
                  </p>
                </div>
              </div>
            )}

            {subTab === "compare" && (
              <div className="surface-card rounded-2xl p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <GitCompare className="h-4 w-4 text-indigo-500" />
                    Side-by-Side Comparison
                  </div>
                  <select
                    value={compareSession?.id ?? ""}
                    onChange={(e) => setCompareId(Number(e.target.value))}
                    className="rounded-xl border px-3 py-1.5 text-xs outline-none"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[active, compareSession].filter(Boolean).map((sess) => (
                    <div
                      key={sess!.id}
                      className="rounded-xl border p-4 text-xs"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <h4 className="font-semibold text-sm">{sess!.title}</h4>
                      <p className="mt-1 text-zinc-500">{sess!.question}</p>
                      <p className="mt-3 font-semibold text-zinc-400">
                        {sess!.sources.length} Sources • {sess!.findings.length} Findings
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {subTab === "monitors" && (
              <div className="surface-card rounded-2xl p-5 text-xs">
                <h3 className="text-sm font-semibold">Continuous Signal Monitors</h3>
                <p className="mt-1 text-zinc-500">
                  Watching Gong transcripts, G2 competitor updates, and customer Slack channels for
                  shifts impacting &ldquo;{active.title}&rdquo;.
                </p>
                <div className="mt-3 rounded-xl bg-emerald-50/70 p-3 font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                  Monitor active — Last scan 12 minutes ago (0 contradictions found).
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
