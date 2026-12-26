"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  FileText,
  FolderOpen,
  GitBranch,
  Layers,
  LayoutGrid,
  Lightbulb,
  LineChart,
  Link2,
  ListChecks,
  Map as MapIcon,
  MessageSquare,
  MoreHorizontal,
  Network,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Users,
} from "lucide-react";
import {
  FEATURE_SECTIONS,
  type FeatureSection,
  type IdeTab,
  type ProjectBundle,
} from "@/lib/types";

const SECTION_ICONS: Record<FeatureSection, React.ElementType> = {
  Overview: LayoutGrid,
  Research: Compass,
  Ideation: Lightbulb,
  Canvas: Layers,
  Documents: FileText,
  Strategy: ShieldCheck,
  Requirements: ListChecks,
  Roadmaps: MapIcon,
  Tasks: Terminal,
  Decisions: GitBranch,
  Analytics: LineChart,
  Graph: Network,
};

interface Props {
  bundle: ProjectBundle;
  activeTab: IdeTab | null;
  onOpenTab: (tab: IdeTab) => void;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
  onWorkspaceAction: (payload: Record<string, unknown>) => Promise<unknown>;
  commentInputRef: React.RefObject<HTMLInputElement | null>;
  collabSubView: "stack" | "inbox";
  setCollabSubView: (v: "stack" | "inbox") => void;
}

export function LeftSidebar({
  bundle,
  activeTab,
  onOpenTab,
  onAction,
  onWorkspaceAction,
  commentInputRef,
  collabSubView,
  setCollabSubView,
}: Props) {
  const [sidebarMode, setSidebarMode] = useState<"features" | "explorer" | "teams" | "collab">(
    "features",
  );
  const [explorerSearch, setExplorerSearch] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    Documents: true,
    Canvas: true,
    Requirements: true,
    Decisions: true,
  });
  const [menuArtifactId, setMenuArtifactId] = useState<number | null>(null);
  const [showNewDoc, setShowNewDoc] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newDocType, setNewDocType] = useState("DOCUMENT");
  const [newDocTemplate, setNewDocTemplate] = useState("PRD Template");

  // Team states
  const [newTeamName, setNewTeamName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("Editor");

  // Collab states
  const [focusMode, setFocusMode] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [reviewTitle, setReviewTitle] = useState("");
  const [collabSummary, setCollabSummary] = useState("");

  const activeTarget =
    activeTab?.kind === "artifact" && activeTab.resourceId
      ? { type: "artifact", id: String(activeTab.resourceId), title: activeTab.title }
      : activeTab?.kind === "entity" && activeTab.resourceId
        ? { type: "entity", id: String(activeTab.resourceId), title: activeTab.title }
        : { type: "project", id: String(bundle.project.id), title: bundle.project.name };

  const targetComments = bundle.comments.filter(
    (c) => c.targetType === activeTarget.type && c.targetId === activeTarget.id,
  );
  const targetShares = bundle.shareLinks.filter(
    (s) => s.targetType === activeTarget.type && s.targetId === activeTarget.id,
  );

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocTitle.trim()) return;
    const templateBody =
      newDocTemplate === "PRD Template"
        ? `# ${newDocTitle}\n\n## Problem Statement\n\n## Goals & Metrics\n\n## Functional Requirements`
        : newDocTemplate === "Decision Memo"
          ? `# Decision: ${newDocTitle}\n\n## Context\n\n## Options Considered\n\n## Recommendation`
          : `# ${newDocTitle}\n\nBlank document ready for collaboration.`;

    const res = (await onAction({
      action: "createArtifact",
      type: newDocType,
      section: newDocType === "CANVAS" ? "Canvas" : "Documents",
      title: newDocTitle,
      content: templateBody,
    })) as { artifact?: { id: number; title: string } };

    setNewDocTitle("");
    setShowNewDoc(false);
    if (res?.artifact) {
      onOpenTab({
        id: `artifact:${res.artifact.id}`,
        kind: "artifact",
        title: res.artifact.title,
        resourceId: res.artifact.id,
      });
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    await onAction({
      action: "addComment",
      targetType: activeTarget.type,
      targetId: activeTarget.id,
      body: commentText,
    });
    setCommentText("");
  };

  const explorerGroups = [
    {
      label: "Documents",
      items: bundle.artifacts
        .filter((a) => !a.archived && a.type !== "CANVAS" && a.type !== "DIAGRAM")
        .map((a) => ({
          id: `artifact:${a.id}`,
          kind: "artifact" as const,
          resourceId: a.id,
          title: a.title,
          favorited: a.favorited,
          sub: a.type,
        })),
    },
    {
      label: "Canvas",
      items: bundle.artifacts
        .filter((a) => !a.archived && (a.type === "CANVAS" || a.type === "DIAGRAM"))
        .map((a) => ({
          id: `artifact:${a.id}`,
          kind: "artifact" as const,
          resourceId: a.id,
          title: a.title,
          favorited: a.favorited,
          sub: a.type,
        })),
    },
    {
      label: "Requirements",
      items: bundle.entities
        .filter((e) => e.kind === "REQUIREMENT" && !e.archived)
        .map((e) => ({
          id: `entity:${e.id}`,
          kind: "entity" as const,
          resourceId: e.id,
          title: e.title,
          favorited: false,
          sub: e.priority,
        })),
    },
    {
      label: "Decisions",
      items: bundle.entities
        .filter((e) => e.kind === "DECISION" && !e.archived)
        .map((e) => ({
          id: `entity:${e.id}`,
          kind: "entity" as const,
          resourceId: e.id,
          title: e.title,
          favorited: false,
          sub: e.status,
        })),
    },
    {
      label: "Analytics & Features",
      items: bundle.entities
        .filter(
          (e) =>
            (e.kind === "METRIC" || e.kind === "FEATURE" || e.kind === "INSIGHT") && !e.archived,
        )
        .map((e) => ({
          id: `entity:${e.id}`,
          kind: "entity" as const,
          resourceId: e.id,
          title: e.title,
          favorited: false,
          sub: e.kind,
        })),
    },
  ];

  return (
    <aside
      className="flex h-full w-64 shrink-0 flex-col border-r select-none"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      {/* Mode Switcher */}
      <div
        className="grid grid-cols-4 gap-1 border-b p-2 text-[10px] font-semibold"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {(
          [
            ["features", "Studios"],
            ["explorer", "Explorer"],
            ["teams", "Teams"],
            ["collab", "Collab"],
          ] as const
        ).map(([m, lbl]) => (
          <button
            key={m}
            onClick={() => setSidebarMode(m)}
            className={`rounded-lg py-1.5 transition ${
              sidebarMode === m
                ? "bg-rose-50 text-zinc-900 dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800/50"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {sidebarMode === "features" && (
          <div className="space-y-0.5">
            <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              12 Features Studios
            </p>
            {FEATURE_SECTIONS.map((sec) => {
              const Icon = SECTION_ICONS[sec];
              const isActive = activeTab?.kind === "section" && activeTab.section === sec;
              return (
                <button
                  key={sec}
                  onClick={() => {
                    onOpenTab({
                      id: `section:${sec}`,
                      kind: "section",
                      title: sec,
                      section: sec,
                    });
                    if (sec === "Canvas") {
                      setExpandedGroups((g) => ({ ...g, Canvas: true }));
                    }
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                    isActive
                      ? "bg-rose-50 font-semibold text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:bg-zinc-800/40"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5" />
                    {sec}
                  </span>
                  {sec === "Requirements" && (
                    <span className="rounded-full bg-zinc-200/70 px-1.5 py-0.2 text-[10px] text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
                      {bundle.entities.filter((e) => e.kind === "REQUIREMENT").length}
                    </span>
                  )}
                  {sec === "Tasks" && (
                    <span className="rounded-full bg-zinc-200/70 px-1.5 py-0.2 text-[10px] text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
                      {bundle.tasks.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {sidebarMode === "explorer" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Project Explorer
              </span>
              <button
                onClick={() => setShowNewDoc((s) => !s)}
                className="inline-flex items-center gap-0.5 rounded-lg bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                <Plus className="h-3 w-3" /> New
              </button>
            </div>

            {showNewDoc && (
              <form
                onSubmit={handleCreateDoc}
                className="space-y-1.5 rounded-xl border p-2.5 text-xs"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <input
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Title..."
                  className="w-full rounded-lg border px-2 py-1 text-xs outline-none"
                  style={{ borderColor: "var(--border-subtle)" }}
                />
                <select
                  value={newDocType}
                  onChange={(e) => setNewDocType(e.target.value)}
                  className="w-full rounded-lg border px-2 py-1 text-[11px]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <option value="DOCUMENT">Document (Rich Text)</option>
                  <option value="CANVAS">Canvas (Freeform)</option>
                  <option value="DIAGRAM">Structured Diagram</option>
                  <option value="PRESENTATION">Presentation</option>
                </select>
                <select
                  value={newDocTemplate}
                  onChange={(e) => setNewDocTemplate(e.target.value)}
                  className="w-full rounded-lg border px-2 py-1 text-[11px]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <option value="PRD Template">PRD Template</option>
                  <option value="Decision Memo">Decision Memo</option>
                  <option value="Blank">Blank</option>
                </select>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-zinc-900 py-1 text-[11px] font-semibold text-white dark:bg-white dark:text-zinc-900"
                >
                  Create & Open
                </button>
              </form>
            )}

            <div
              className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <Search className="h-3 w-3 text-zinc-400" />
              <input
                value={explorerSearch}
                onChange={(e) => setExplorerSearch(e.target.value)}
                placeholder="Filter tree (or Ctrl+K)..."
                className="w-full bg-transparent text-xs outline-none"
              />
            </div>

            <div className="space-y-1.5">
              {explorerGroups.map((grp) => {
                const open = expandedGroups[grp.label] ?? false;
                const filtered = grp.items.filter(
                  (it) =>
                    !explorerSearch.trim() ||
                    it.title.toLowerCase().includes(explorerSearch.toLowerCase()),
                );
                return (
                  <div key={grp.label}>
                    <button
                      onClick={() =>
                        setExpandedGroups((prev) => ({
                          ...prev,
                          [grp.label]: !open,
                        }))
                      }
                      className="flex w-full items-center justify-between rounded-lg px-1.5 py-1 text-[11px] font-semibold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800/50"
                    >
                      <span className="flex items-center gap-1">
                        {open ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                        {grp.label}
                      </span>
                      <span className="text-[10px] text-zinc-400">{filtered.length}</span>
                    </button>

                    {open && (
                      <div className="mt-0.5 space-y-0.5 pl-3">
                        {filtered.map((item) => (
                          <div
                            key={item.id}
                            className={`group relative flex items-center justify-between rounded-lg px-2 py-1.5 text-xs ${
                              activeTab?.id === item.id
                                ? "bg-rose-50 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-white"
                                : "text-zinc-600 hover:bg-zinc-100/70 dark:text-zinc-400 dark:hover:bg-zinc-800/40"
                            }`}
                          >
                            <button
                              onClick={() =>
                                onOpenTab({
                                  id: item.id,
                                  kind: item.kind,
                                  title: item.title,
                                  resourceId: item.resourceId,
                                })
                              }
                              className="flex flex-1 items-center gap-1.5 truncate text-left"
                            >
                              {item.favorited && (
                                <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
                              )}
                              <span className="truncate">{item.title}</span>
                            </button>

                            {item.kind === "artifact" && (
                              <button
                                onClick={() =>
                                  setMenuArtifactId(
                                    menuArtifactId === item.resourceId ? null : item.resourceId,
                                  )
                                }
                                className="opacity-0 group-hover:opacity-100 rounded p-0.5 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                              >
                                <MoreHorizontal className="h-3 w-3" />
                              </button>
                            )}

                            {menuArtifactId === item.resourceId && item.kind === "artifact" && (
                              <div
                                className="float-card absolute right-0 top-7 z-30 w-36 rounded-xl p-1 text-[11px]"
                                onMouseLeave={() => setMenuArtifactId(null)}
                              >
                                <button
                                  onClick={() => {
                                    onAction({
                                      action: "updateArtifact",
                                      id: item.resourceId,
                                      favorited: !item.favorited,
                                    });
                                    setMenuArtifactId(null);
                                  }}
                                  className="block w-full rounded-lg px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                >
                                  {item.favorited ? "Unfavorite" : "Favorite"}
                                </button>
                                <button
                                  onClick={() => {
                                    onAction({
                                      action: "duplicateArtifact",
                                      id: item.resourceId,
                                    });
                                    setMenuArtifactId(null);
                                  }}
                                  className="block w-full rounded-lg px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                >
                                  Duplicate
                                </button>
                                <button
                                  onClick={() => {
                                    onAction({
                                      action: "updateArtifact",
                                      id: item.resourceId,
                                      archived: true,
                                    });
                                    setMenuArtifactId(null);
                                  }}
                                  className="block w-full rounded-lg px-2 py-1 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                >
                                  Archive
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {sidebarMode === "teams" && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-1.5 px-1">
              <Users className="h-3.5 w-3.5 text-indigo-500" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Workspace Teams
              </span>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newTeamName.trim()) return;
                await onWorkspaceAction({
                  action: "createTeam",
                  name: newTeamName,
                });
                setNewTeamName("");
              }}
              className="flex gap-1.5"
            >
              <input
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="New team..."
                className="flex-1 rounded-lg border px-2 py-1 outline-none"
                style={{ borderColor: "var(--border-subtle)" }}
              />
              <button
                type="submit"
                className="rounded-lg bg-zinc-900 px-2.5 py-1 font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                Add
              </button>
            </form>

            {bundle.teams.map((team) => (
              <div
                key={team.id}
                className="rounded-xl border p-2.5 space-y-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <p className="font-semibold">{team.name}</p>
                <div className="space-y-1">
                  {team.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            m.status === "ONLINE" || m.status === "READY"
                              ? "bg-emerald-500"
                              : "bg-amber-400"
                          }`}
                        />
                        {m.name}
                      </span>
                      <span className="text-zinc-400">{m.role}</span>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!inviteEmail.trim()) return;
                    await onWorkspaceAction({
                      action: "inviteMember",
                      teamId: team.id,
                      email: inviteEmail,
                      role: inviteRole,
                    });
                    setInviteEmail("");
                  }}
                  className="flex gap-1 pt-1"
                >
                  <input
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="Invite email..."
                    className="w-full rounded border px-1.5 py-1 text-[11px] outline-none"
                    style={{ borderColor: "var(--border-subtle)" }}
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="rounded border px-1 py-1 text-[10px]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    <option value="Editor">Editor</option>
                    <option value="Reviewer">Reviewer</option>
                  </select>
                </form>
              </div>
            ))}
          </div>
        )}

        {sidebarMode === "collab" && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Collaboration Stack
              </span>
              <button
                data-testid="collab-focus-toggle"
                onClick={() => setFocusMode((f) => !f)}
                className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${
                  focusMode ? "bg-indigo-600 text-white" : "border text-zinc-500"
                }`}
                style={{ borderColor: focusMode ? undefined : "var(--border-subtle)" }}
              >
                {focusMode ? "Focus ON" : "Focus Mode"}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1">
              <button
                onClick={() => setCollabSubView("stack")}
                className={`rounded-lg py-1 text-[11px] font-semibold ${
                  collabSubView === "stack"
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                    : "border"
                }`}
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Target Stack
              </button>
              <button
                onClick={() => setCollabSubView("inbox")}
                className={`rounded-lg py-1 text-[11px] font-semibold ${
                  collabSubView === "inbox"
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                    : "border"
                }`}
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Review Inbox ({bundle.reviews.length})
              </button>
            </div>

            {/* Presence Slot */}
            <div
              data-testid="collab-presence-slot"
              className="rounded-xl border p-2.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <p className="text-[10px] font-semibold text-zinc-400">
                LIVE PRESENCE • {activeTarget.title}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <span
                  data-testid="presence-peer"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Marcus Vance
                </span>
                <span
                  data-testid="presence-peer"
                  className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                  Elena Rostova
                </span>
              </div>
            </div>

            {collabSubView === "stack" ? (
              <>
                {/* Comments Slot */}
                <div
                  data-testid="collab-comments-slot"
                  className="rounded-xl border p-2.5 space-y-2"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center gap-1 font-semibold">
                    <MessageSquare className="h-3.5 w-3.5 text-indigo-500" />
                    Comments ({targetComments.length})
                  </div>
                  <form onSubmit={handlePostComment} className="flex gap-1">
                    <input
                      ref={commentInputRef}
                      data-testid="collab-comment-input"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Comment (@Marcus)..."
                      className="flex-1 rounded-lg border px-2 py-1 text-[11px] outline-none"
                      style={{ borderColor: "var(--border-subtle)" }}
                    />
                    <button
                      data-testid="collab-comment-post"
                      type="submit"
                      className="rounded-lg bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-white dark:bg-white dark:text-zinc-900"
                    >
                      Post
                    </button>
                  </form>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {targetComments.map((c) => (
                      <div
                        key={c.id}
                        className={`rounded-lg bg-zinc-50 p-2 text-[11px] dark:bg-zinc-800/60 ${
                          c.resolved ? "opacity-55" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>{c.authorName}</span>
                          {!c.resolved && (
                            <button
                              onClick={() => onAction({ action: "resolveComment", id: c.id })}
                              className="text-[10px] text-emerald-600 hover:underline"
                            >
                              Resolve
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-zinc-600 dark:text-zinc-300">{c.body}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Reviews Slot */}
                <div
                  data-testid="collab-reviews-slot"
                  className="rounded-xl border p-2.5 space-y-2"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <p className="font-semibold">Reviews</p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!reviewTitle.trim()) return;
                      await onAction({
                        action: "createReview",
                        targetType: activeTarget.type,
                        targetId: activeTarget.id,
                        title: reviewTitle,
                      });
                      setReviewTitle("");
                    }}
                    className="flex gap-1"
                  >
                    <input
                      value={reviewTitle}
                      onChange={(e) => setReviewTitle(e.target.value)}
                      placeholder="Request review..."
                      className="flex-1 rounded-lg border px-2 py-1 text-[11px] outline-none"
                      style={{ borderColor: "var(--border-subtle)" }}
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-white dark:bg-white dark:text-zinc-900"
                    >
                      Send
                    </button>
                  </form>
                  {bundle.reviews.slice(0, 3).map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg bg-zinc-50 p-2 text-[11px] dark:bg-zinc-800/60"
                    >
                      <p className="font-semibold">{r.title}</p>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="text-[10px] text-zinc-400">{r.status}</span>
                        <button
                          onClick={() =>
                            onAction({
                              action: "actReview",
                              id: r.id,
                              status: "APPROVED",
                            })
                          }
                          className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600"
                        >
                          <Check className="h-3 w-3" /> Approve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {!focusMode && (
                  <>
                    {/* Share Links Slot */}
                    <div
                      data-testid="collab-share-slot"
                      className="rounded-xl border p-2.5 space-y-2"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 font-semibold">
                          <Link2 className="h-3.5 w-3.5 text-emerald-500" />
                          Share Links
                        </span>
                        <button
                          onClick={() =>
                            onAction({
                              action: "createShareLink",
                              targetType: activeTarget.type,
                              targetId: activeTarget.id,
                              title: activeTarget.title,
                            })
                          }
                          className="rounded-lg bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-white dark:text-zinc-900"
                        >
                          Create Link
                        </button>
                      </div>
                      {targetShares.map((sh) => (
                        <div
                          key={sh.id}
                          className="rounded-lg bg-zinc-50 p-2 text-[10px] dark:bg-zinc-800/60"
                        >
                          <div className="flex items-center justify-between">
                            <Link
                              href={`/share/${sh.token}`}
                              target="_blank"
                              className="truncate font-mono text-indigo-600 underline"
                            >
                              /share/{sh.token}
                            </Link>
                            {!sh.revoked ? (
                              <button
                                onClick={() => onAction({ action: "revokeShareLink", id: sh.id })}
                                className="ml-1 text-rose-600 hover:underline"
                              >
                                Revoke
                              </button>
                            ) : (
                              <span className="text-zinc-400">Revoked</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Deterministic Collaboration Assistant Slot */}
                    <div
                      data-testid="collab-assistant-slot"
                      className="rounded-xl border p-2.5 space-y-1.5"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <span className="flex items-center gap-1 font-semibold">
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        Collab Presets
                      </span>
                      <div className="flex flex-wrap gap-1">
                        <button
                          onClick={() =>
                            setCollabSummary(
                              `Recorded summary: ${targetComments.length} comments, ${bundle.approvals.filter((a) => a.status === "PENDING").length} pending approvals.`,
                            )
                          }
                          className="rounded border px-2 py-0.5 text-[10px]"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          Summarize
                        </button>
                        <button
                          onClick={() =>
                            setCollabSummary(
                              `Handoff ready: ${bundle.tasks.filter((t) => t.status === "DONE").length}/${bundle.tasks.length} sprint tasks done.`,
                            )
                          }
                          className="rounded border px-2 py-0.5 text-[10px]"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          Handoff Brief
                        </button>
                      </div>
                      {collabSummary && (
                        <p className="text-[11px] text-zinc-500">{collabSummary}</p>
                      )}
                    </div>

                    {/* Notifications & Prefs link */}
                    <div
                      data-testid="collab-notifications-slot"
                      className="flex items-center justify-between rounded-xl border p-2.5 text-[11px]"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <span className="flex items-center gap-1.5 font-medium">
                        <Bell className="h-3.5 w-3.5 text-zinc-400" />
                        Quiet hours: {bundle.settings?.quietHours ?? "22:00-07:00"}
                      </span>
                      <Link href="/settings" className="text-indigo-600 underline">
                        Prefs
                      </Link>
                    </div>
                  </>
                )}
              </>
            ) : (
              <div data-testid="collab-review-inbox-slot" className="space-y-2">
                {bundle.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border p-2.5 text-[11px]"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <p className="font-semibold">{rev.title}</p>
                    <p className="text-zinc-400">
                      Reviewer: {rev.reviewerName} • {rev.status}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* TETON-inspired Bottom Profile Card */}
      <div className="p-2.5 border-t" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="flex items-center justify-between rounded-2xl bg-zinc-900 p-2.5 text-white shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-300 to-indigo-300 text-xs font-bold text-zinc-900">
              AL
            </div>
            <div className="truncate">
              <p className="truncate text-xs font-semibold">Allison Lipshutz</p>
              <p className="truncate text-[10px] text-zinc-400">@allison_AI</p>
            </div>
          </div>
          <Link
            href="/workspace"
            title="Switch Workspace"
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <FolderOpen className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </aside>
  );
}
