"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Brain,
  Check,
  FileText,
  FolderKanban,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ApprovalRecord,
  ArtifactRecord,
  EntityRecord,
  ProjectRecord,
  WorkspaceRecord,
} from "@/lib/types";

export default function WorkspaceHomePage() {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId;

  const [workspace, setWorkspace] = useState<WorkspaceRecord | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [entities, setEntities] = useState<EntityRecord[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactRecord[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [selectedProjId, setSelectedProjId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const [projName, setProjName] = useState("");
  const [entityKind, setEntityKind] = useState("REQUIREMENT");
  const [entityTitle, setEntityTitle] = useState("");
  const [entityBody, setEntityBody] = useState("");
  const [artifactTitle, setArtifactTitle] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [agentPrompt, setAgentPrompt] = useState("");
  const [agentOutput, setAgentOutput] = useState("");

  const load = async () => {
    setLoading(true);
    const res = await fetch(`/api/workspaces/${workspaceId}`);
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      setProjects(data.projects ?? []);
      setEntities(data.entities ?? []);
      setArtifacts(data.artifacts ?? []);
      setApprovals(data.approvals ?? []);
      if (!selectedProjId && data.projects?.length > 0) {
        setSelectedProjId(data.projects[0].id);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [workspaceId]);

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    const res = await fetch(`/api/workspaces/${workspaceId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "createProject", name: projName }),
    });
    const d = await res.json();
    setProjName("");
    if (d.project) setSelectedProjId(d.project.id);
    load();
  };

  const createEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjId || !entityTitle.trim()) return;
    await fetch(`/api/projects/${selectedProjId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "createEntity",
        kind: entityKind,
        title: entityTitle,
        body: entityBody,
      }),
    });
    setEntityTitle("");
    setEntityBody("");
    load();
  };

  const createArtifact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjId || !artifactTitle.trim()) return;
    await fetch(`/api/projects/${selectedProjId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "createArtifact",
        type: "DOCUMENT",
        section: "Documents",
        title: artifactTitle,
      }),
    });
    setArtifactTitle("");
    load();
  };

  const actApproval = async (id: number, status: string) => {
    if (!selectedProjId) return;
    await fetch(`/api/projects/${selectedProjId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "actApproval", id, status }),
    });
    load();
  };

  const runAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjId || !agentPrompt.trim()) return;
    const res = await fetch(`/api/projects/${selectedProjId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "sendChatMessage",
        content: agentPrompt,
        model: "Claude 5.1",
      }),
    });
    const d = await res.json();
    const reply = d.messages?.[1]?.content ?? "Agent completed analysis.";
    setAgentOutput(reply);
    setAgentPrompt("");
    load();
  };

  const activeProject = projects.find((p) => p.id === selectedProjId) ?? projects[0];
  const filteredEntities = entities.filter(
    (e) =>
      (!selectedProjId || e.projectId === selectedProjId) &&
      (!searchQuery.trim() ||
        e.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        e.body.toLowerCase().includes(searchQuery.toLowerCase())),
  );
  const filteredArtifacts = artifacts.filter(
    (a) =>
      (!selectedProjId || a.projectId === selectedProjId) &&
      (!searchQuery.trim() || a.title.toLowerCase().includes(searchQuery.toLowerCase())),
  );

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="surface-card h-64 animate-pulse rounded-3xl" />
      </main>
    );
  }

  if (!workspace) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16 text-center">
        <h1 className="text-2xl font-semibold">Workspace not found</h1>
        <Link href="/workspace" className="mt-4 inline-block text-sm text-indigo-600 underline">
          Back to Workspaces
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/workspace"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Workspaces
          </Link>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{workspace.name}</h1>
          <p className="mt-1 text-sm text-zinc-500">{workspace.description}</p>
        </div>

        {activeProject && (
          <Link
            href={`/workspace/${workspaceId}/projects/${activeProject.id}`}
            className="inline-flex items-center gap-2 rounded-2xl bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
          >
            <Sparkles className="h-4 w-4" />
            Open {activeProject.name} IDE
            <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>

      {/* Overview Stack */}
      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Column 1: Projects & Knowledge Search */}
        <div className="space-y-5">
          <section className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderKanban className="h-4 w-4 text-indigo-500" />
                <h2 className="text-sm font-semibold">Projects</h2>
              </div>
              <span className="text-xs text-zinc-400">{projects.length} total</span>
            </div>

            <div className="mt-3 space-y-2">
              {projects.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setSelectedProjId(p.id)}
                  className={`cursor-pointer rounded-xl border p-3 transition ${
                    p.id === selectedProjId
                      ? "border-indigo-400 bg-indigo-50/40 dark:bg-indigo-950/30"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  }`}
                  style={{
                    borderColor: p.id === selectedProjId ? undefined : "var(--border-subtle)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{p.name}</span>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {p.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500 line-clamp-2">{p.description}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="font-mono text-[11px] text-zinc-400">{p.key}</span>
                    <Link
                      href={`/workspace/${workspaceId}/projects/${p.id}`}
                      className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Launch IDE →
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={createProject} className="mt-3 flex gap-2">
              <input
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                placeholder="New project name..."
                className="flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none"
                style={{ borderColor: "var(--border-subtle)" }}
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>
          </section>

          <section className="surface-card rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-sky-500" />
              <h2 className="text-sm font-semibold">Knowledge Search</h2>
            </div>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter entities & artifacts..."
              className="mt-3 w-full rounded-xl border px-3 py-2 text-xs outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <p className="mt-2 text-[11px] text-zinc-400">
              Showing {filteredEntities.length} entities and {filteredArtifacts.length} artifacts
              for {activeProject?.name ?? "workspace"}.
            </p>
          </section>
        </div>

        {/* Column 2: Product Brain & Artifacts */}
        <div className="space-y-5">
          <section className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Brain className="h-4 w-4 text-purple-500" />
                <h2 className="text-sm font-semibold">Product Brain</h2>
              </div>
              <span className="text-xs text-zinc-400">{filteredEntities.length} entities</span>
            </div>

            <form onSubmit={createEntity} className="mt-3 space-y-2">
              <div className="flex gap-2">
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
                </select>
                <input
                  value={entityTitle}
                  onChange={(e) => setEntityTitle(e.target.value)}
                  placeholder="Entity title..."
                  className="flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none"
                  style={{ borderColor: "var(--border-subtle)" }}
                />
              </div>
              <div className="flex gap-2">
                <input
                  value={entityBody}
                  onChange={(e) => setEntityBody(e.target.value)}
                  placeholder="Context or rationale..."
                  className="flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none"
                  style={{ borderColor: "var(--border-subtle)" }}
                />
                <button
                  type="submit"
                  className="rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
                >
                  Save
                </button>
              </div>
            </form>

            <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
              {filteredEntities.map((ent) => (
                <div
                  key={ent.id}
                  className="rounded-xl border p-2.5 text-xs"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                      {ent.kind}
                    </span>
                    <span className="text-[10px] text-zinc-400">{ent.priority}</span>
                  </div>
                  <p className="mt-1 font-semibold">{ent.title}</p>
                  <p className="mt-0.5 text-zinc-500 line-clamp-2">{ent.body}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="surface-card rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold">Artifacts</h2>
            </div>
            <form onSubmit={createArtifact} className="mt-3 flex gap-2">
              <input
                value={artifactTitle}
                onChange={(e) => setArtifactTitle(e.target.value)}
                placeholder="New document artifact title..."
                className="flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none"
                style={{ borderColor: "var(--border-subtle)" }}
              />
              <button
                type="submit"
                className="rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                Create
              </button>
            </form>
            <div className="mt-3 space-y-2">
              {filteredArtifacts.map((art) => (
                <Link
                  key={art.id}
                  href={`/workspace/${workspaceId}/projects/${art.projectId}?tab=artifact:${art.id}`}
                  className="flex items-center justify-between rounded-xl border p-2.5 text-xs transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div>
                    <p className="font-semibold">{art.title}</p>
                    <p className="text-[10px] text-zinc-400">
                      {art.type} • {art.authorName}
                    </p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                </Link>
              ))}
            </div>
          </section>
        </div>

        {/* Column 3: Agent Run & Approvals */}
        <div className="space-y-5">
          <section className="surface-card rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-rose-500" />
              <h2 className="text-sm font-semibold">Agent Run & AI Context</h2>
            </div>
            <form onSubmit={runAgent} className="mt-3 space-y-2">
              <textarea
                value={agentPrompt}
                onChange={(e) => setAgentPrompt(e.target.value)}
                rows={3}
                placeholder="Ask the workspace agent to build a context pack or audit roadmap..."
                className="w-full rounded-xl border p-2.5 text-xs outline-none"
                style={{ borderColor: "var(--border-subtle)" }}
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-zinc-900 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                Ask Agent
              </button>
            </form>
            {agentOutput && (
              <div className="mt-3 rounded-xl bg-rose-50/70 p-3 text-xs leading-relaxed text-zinc-700 dark:bg-rose-950/30 dark:text-zinc-300">
                {agentOutput}
              </div>
            )}
          </section>

          <section className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Approvals Queue</h2>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                {approvals.filter((a) => a.status === "PENDING").length} pending
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {approvals.map((app) => (
                <div
                  key={app.id}
                  className="rounded-xl border p-3 text-xs"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{app.title}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-500">{app.note}</p>
                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase text-zinc-400">
                      {app.status}
                    </span>
                    {app.status === "PENDING" && (
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => actApproval(app.id, "APPROVED")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          <Check className="h-3 w-3" /> Approve
                        </button>
                        <button
                          onClick={() => actApproval(app.id, "REJECTED")}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold text-rose-600"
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
          </section>
        </div>
      </div>
    </main>
  );
}
