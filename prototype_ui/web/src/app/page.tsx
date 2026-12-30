"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Compass,
  FileText,
  GitBranch,
  Layers,
  LayoutGrid,
  Lightbulb,
  LineChart,
  ListChecks,
  Map,
  Network,
  Paperclip,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Activity,
  CheckCircle2,
  Mic,
  Wrench,
} from "lucide-react";

const STUDIOS = [
  {
    name: "Overview",
    icon: LayoutGrid,
    desc: "Product Brain, approvals & agent command hub",
    color: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300",
  },
  {
    name: "Research",
    icon: Compass,
    desc: "URL capture, trust scoring & session comparison",
    color: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-300",
  },
  {
    name: "Ideation",
    icon: Lightbulb,
    desc: "AI clarifications, constraints & concept scoring",
    color: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300",
  },
  {
    name: "Canvas",
    icon: Layers,
    desc: "Infinite architecture & product flow board",
    color: "bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-300",
  },
  {
    name: "Documents",
    icon: FileText,
    desc: "Rich-text PRDs with AI diff suggestions",
    color: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300",
  },
  {
    name: "Strategy",
    icon: ShieldCheck,
    desc: "Strategic pillars, OKRs & positioning memos",
    color: "bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300",
  },
  {
    name: "Requirements",
    icon: ListChecks,
    desc: "Hierarchy, conflict scan & traceability matrix",
    color: "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300",
  },
  {
    name: "Roadmaps",
    icon: Map,
    desc: "Quarterly timelines, milestones & capacity",
    color: "bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-300",
  },
  {
    name: "Tasks",
    icon: Terminal,
    desc: "Sprint execution board with OCC version safety",
    color: "bg-orange-50 text-orange-600 dark:bg-orange-950/50 dark:text-orange-300",
  },
  {
    name: "Decisions",
    icon: GitBranch,
    desc: "Immutable ADR log & review inbox governance",
    color: "bg-fuchsia-50 text-fuchsia-600 dark:bg-fuchsia-950/50 dark:text-fuchsia-300",
  },
  {
    name: "Analytics",
    icon: LineChart,
    desc: "North-star metrics & AI adoption telemetry",
    color: "bg-cyan-50 text-cyan-600 dark:bg-cyan-950/50 dark:text-cyan-300",
  },
  {
    name: "Graph",
    icon: Network,
    desc: "Impact lens, trace paths & scenario simulation",
    color: "bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const [health, setHealth] = useState<"checking" | "ok" | "error">("checking");
  const [prompt, setPrompt] = useState("");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setHealth(d.ok ? "ok" : "error"))
      .catch(() => setHealth("error"));
  }, []);

  const launchPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const q = prompt.trim();
    if (q) {
      router.push(`/workspace/1/projects/1?prompt=${encodeURIComponent(q)}`);
    } else {
      router.push("/workspace/1/projects/1");
    }
  };

  return (
    <main className="relative min-h-[calc(100dvh-3.5rem)] overflow-hidden">
      {/* Luminous atmospheric cloud-horizon backdrop inspired by NeuraSphere */}
      <div className="relative flex flex-col items-center px-6 pt-12 pb-24">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-cover bg-bottom opacity-60 dark:opacity-20"
          style={{ backgroundImage: "url('/images/clouds-horizon.jpg')" }}
        />
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px]"
          style={{
            background:
              "linear-gradient(180deg, var(--bg-canvas) 0%, transparent 35%, var(--bg-canvas) 100%)",
          }}
        />

        <div className="relative z-10 flex w-full max-w-4xl flex-col items-center text-center">
          {/* Health probe pill + Teton status badge */}
          <div className="mb-6 flex flex-wrap items-center justify-center gap-3">
            <div className="surface-card inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium">
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
              <span>API Health:</span>
              {health === "checking" && <span className="text-amber-500">Checking...</span>}
              {health === "ok" && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" /> Operational
                </span>
              )}
              {health === "error" && <span className="text-rose-600">Degraded</span>}
            </div>

            <div className="surface-card inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium">
              <span className="text-amber-500">⚡</span>
              <span>Agents Are Ready!</span>
            </div>
          </div>

          {/* 3D AI Orb Companion */}
          <div className="mb-3 h-28 w-28 overflow-hidden rounded-full border-2 border-white/80 shadow-lg dark:border-zinc-700">
            <img
              src="/images/agent-orb.png"
              alt="Framelyt AI Companion"
              className="h-full w-full object-cover"
            />
          </div>

          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            <span className="framelyt-gradient-text">Framelyt</span>{" "}
            <span className="teton-gradient-text">AI Product Workspace</span>
          </h1>
          <p className="mt-3 max-w-2xl text-base text-zinc-600 dark:text-zinc-400">
            Cursor for Product Management. Unify customer discovery, PRDs, multiplayer canvases,
            roadmaps, and execution sprints inside one context-aware IDE.
          </p>

          {/* NeuraSphere + Teton unified floating prompt composer */}
          <form
            onSubmit={launchPrompt}
            className="float-card mt-8 w-full max-w-2xl rounded-3xl p-4 text-left"
          >
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={2}
              placeholder="Ask anything or create anything ... (e.g., Draft a PRD for self-serve SSO and link sprint tasks)"
              className="w-full resize-none bg-transparent px-2 pt-1 text-[15px] outline-none placeholder:text-zinc-400"
            />
            <div
              className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-medium text-zinc-400">AI Agent:</span>
                {[
                  {
                    label: "PRDs",
                    section: "Documents",
                    cls: "bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-300",
                  },
                  {
                    label: "Canvas",
                    section: "Canvas",
                    cls: "bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300",
                  },
                  {
                    label: "Roadmaps",
                    section: "Roadmaps",
                    cls: "bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300",
                  },
                  {
                    label: "Graph",
                    section: "Graph",
                    cls: "bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-950/60 dark:text-rose-300",
                  },
                ].map((chip) => (
                  <Link
                    key={chip.label}
                    href={`/workspace/1/projects/1?tab=section:${chip.section}`}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-85 ${chip.cls}`}
                  >
                    {chip.label}
                  </Link>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => router.push("/workspace/1/projects/1")}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
                  title="Attach evidence"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/workspace/1/projects/1")}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
                  title="Voice command"
                >
                  <Mic className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/settings")}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
                  title="Configure tools"
                >
                  <Wrench className="h-4 w-4" />
                </button>
                <button
                  type="submit"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-white shadow-sm transition hover:scale-105 dark:bg-white dark:text-zinc-900"
                  title="Launch in IDE"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          </form>

          {/* Primary Route CTAs */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/workspace/1/projects/1"
              className="inline-flex items-center gap-2 rounded-2xl bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
            >
              <Sparkles className="h-4 w-4" />
              Enter Framelyt IDE
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/workspace"
              className="surface-card inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-medium transition hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              Browse Workspaces
            </Link>
            <Link
              href="/share/framelyt-demo-prd-v4"
              className="surface-card inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium text-zinc-600 transition hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Public Share Preview
            </Link>
          </div>
        </div>

        {/* 12 Studios Architecture Grid */}
        <section className="relative z-10 mt-16 w-full max-w-6xl">
          <div className="mb-6 flex items-end justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
                12 Integrated Product Studios
              </p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight">
                Every product surface inside one unified shell
              </h2>
            </div>
            <Link
              href="/workspace/1"
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Go to Workspace Home →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {STUDIOS.map((s) => {
              const Icon = s.icon;
              return (
                <Link
                  key={s.name}
                  href={`/workspace/1/projects/1?tab=section:${s.name}`}
                  className="surface-card group rounded-2xl p-4 transition-all hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${s.color}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-zinc-600 dark:group-hover:text-zinc-200" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold">{s.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {s.desc}
                  </p>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
