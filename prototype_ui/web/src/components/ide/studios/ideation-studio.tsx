"use client";

import React, { useState } from "react";
import { Lightbulb, Plus, Sparkles, ArrowRight, CheckCircle2 } from "lucide-react";
import type { ProjectBundle } from "@/lib/types";

interface Props {
  bundle: ProjectBundle;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
}

export function IdeationStudio({ bundle, onAction }: Props) {
  const ideas = bundle.ideas;
  const [selectedId, setSelectedId] = useState<number>(ideas[0]?.id ?? 0);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [problemArea, setProblemArea] = useState("");
  const [audience, setAudience] = useState("");
  const [clarifyAnswer, setClarifyAnswer] = useState("");
  const [convertedMsg, setConvertedMsg] = useState("");

  const active = ideas.find((i) => i.id === selectedId) ?? ideas[0];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const res = (await onAction({
      action: "createIdea",
      title,
      description: desc,
      problemArea: problemArea || "Workflow Velocity",
      audience: audience || "Enterprise PMs",
    })) as { idea?: { id: number } };
    setTitle("");
    setDesc("");
    setProblemArea("");
    setAudience("");
    if (res?.idea) setSelectedId(res.idea.id);
  };

  const handleClarify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !clarifyAnswer.trim()) return;
    await onAction({
      action: "clarifyIdea",
      ideaId: active.id,
      question: "What edge case or guardrail matters most?",
      answer: clarifyAnswer,
    });
    setClarifyAnswer("");
  };

  const convertToRequirement = async () => {
    if (!active) return;
    await onAction({
      action: "createEntity",
      kind: "REQUIREMENT",
      title: `REQ: ${active.title}`,
      body: `${active.description} (Converted from validated ideation concept, score ${active.score}/100)`,
      priority: "P1",
    });
    setConvertedMsg(`Converted "${active.title}" into a Product Brain Requirement.`);
    setTimeout(() => setConvertedMsg(""), 3000);
  };

  return (
    <div className="flex h-full min-h-0">
      <aside
        className="w-72 shrink-0 overflow-y-auto border-r p-4"
        style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-amber-500" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Capture Idea
          </h2>
        </div>

        <form
          onSubmit={handleCreate}
          className="mt-3 space-y-2 rounded-2xl border p-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Idea title..."
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            rows={2}
            placeholder="Raw problem or solution hypothesis..."
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              value={problemArea}
              onChange={(e) => setProblemArea(e.target.value)}
              placeholder="Problem area"
              className="rounded-lg border px-2 py-1 text-[11px] outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <input
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="Audience"
              className="rounded-lg border px-2 py-1 text-[11px] outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </div>
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1 rounded-xl bg-zinc-900 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
          >
            <Plus className="h-3.5 w-3.5" /> Capture Idea
          </button>
        </form>

        <div className="mt-4 space-y-1.5">
          {ideas.map((idea) => (
            <button
              key={idea.id}
              onClick={() => setSelectedId(idea.id)}
              className={`w-full rounded-xl p-2.5 text-left text-xs transition ${
                idea.id === active?.id
                  ? "bg-amber-50 font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-800/50"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="line-clamp-1">{idea.title}</span>
                <span className="ml-2 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-zinc-900">
                  {idea.score}
                </span>
              </div>
              <p className="mt-0.5 text-[10px] font-normal text-zinc-500">
                {idea.problemArea} • {idea.status}
              </p>
            </button>
          ))}
        </div>
      </aside>

      <div className="flex-1 overflow-y-auto p-6">
        {active && (
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="surface-card rounded-2xl p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                      {active.problemArea}
                    </span>
                    <span className="text-xs text-zinc-400">Audience: {active.audience}</span>
                  </div>
                  <h1 className="mt-2 text-xl font-semibold">{active.title}</h1>
                  <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                    {active.description}
                  </p>
                </div>

                <button
                  onClick={convertToRequirement}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
                >
                  Convert to Requirement <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {convertedMsg && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  {convertedMsg}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-1.5">
                {active.constraints.map((c, idx) => (
                  <span
                    key={idx}
                    className="rounded-full border px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    Constraint: {c}
                  </span>
                ))}
              </div>
            </div>

            {/* Clarify with AI */}
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-500" />
                <h2 className="text-sm font-semibold">Clarify with AI</h2>
              </div>
              <div className="mt-3 space-y-2.5">
                {active.clarifications.map((cl, i) => (
                  <div
                    key={i}
                    className="rounded-xl border p-3 text-xs"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <p className="font-semibold text-indigo-600 dark:text-indigo-400">
                      Q: {cl.question}
                    </p>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-300">A: {cl.answer}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleClarify} className="mt-3 flex gap-2">
                <input
                  value={clarifyAnswer}
                  onChange={(e) => setClarifyAnswer(e.target.value)}
                  placeholder="Answer AI clarification prompt (increases idea readiness score)..."
                  className="flex-1 rounded-xl border px-3 py-2 text-xs outline-none"
                  style={{ borderColor: "var(--border-subtle)" }}
                />
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  Save Answer
                </button>
              </form>
            </div>

            {/* Concepts Evaluation */}
            <div className="surface-card rounded-2xl p-5">
              <h2 className="text-sm font-semibold">Concept Branches & Evaluation</h2>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {active.concepts.map((con) => (
                  <div
                    key={con.id}
                    className="rounded-xl border p-4 text-xs"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{con.name}</span>
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        Impact {con.impact} / Effort {con.effort}
                      </span>
                    </div>
                    <p className="mt-1.5 text-zinc-500">{con.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
