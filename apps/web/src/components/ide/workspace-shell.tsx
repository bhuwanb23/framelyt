"use client";

import { useEffect, useState, type JSX } from "react";
import Link from "next/link";
import type { ProductEntityType, ProjectDto, WorkspaceDto } from "@onesource/shared";
import { Activity, ArrowLeftRight, ArrowRight, FileText, Play, Search } from "lucide-react";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/api-client";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { useApprovals } from "@/features/ide/hooks/use-ide-approvals";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { useKnowledge } from "@/features/ide/hooks/use-ide-knowledge";
import { useProjects } from "@/features/ide/hooks/use-ide-projects";
import { LAST_PROJECT_KEY } from "@/features/ide/state/ide-context";
import { listProjectEvents, type ProjectEventRow } from "@/lib/api/activity";

const panelClass =
  "flex flex-col gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm";
const selectClass =
  "rounded-md border border-outline-variant bg-surface-container-low px-2.5 py-2 font-label text-label-md text-on-surface outline-none transition-colors duration-state-change ease-state-change focus:border-primary focus:bg-surface-container-lowest focus:ring-1 focus:ring-primary";
const textareaClass =
  "w-full resize-none rounded-md border border-outline-variant bg-surface-container-low px-3 py-2 font-body text-body-sm text-on-surface placeholder:text-on-surface-variant outline-none transition-colors duration-state-change ease-state-change focus:border-primary focus:bg-surface-container-lowest focus:ring-1 focus:ring-primary";
const errorClass = "font-body text-body-sm text-error";

function statusBadge(project: ProjectDto): JSX.Element {
  if (project.status === "ACTIVE") return <Badge variant="success">Active</Badge>;
  if (project.status === "PAUSED") return <Badge variant="warning">Paused</Badge>;
  if (project.status === "ARCHIVED") return <Badge variant="neutral">Archived</Badge>;
  return <Badge variant="neutral">Draft</Badge>;
}

/**
 * Workspace overview panels (Wave 2 redesign: prototype_ui/html/
 * workspace_home.html 3-column dashboard). The frame (top bar, sidebar,
 * tabs, bottom panel, status bar) lives in shell/ide-shell.tsx; this
 * component renders inside it on IDE routes and inside the shared
 * AppFrame on /workspace/[workspaceId]. All hooks/handlers, labels, ids
 * and button texts are preserved from the pre-redesign panels.
 */
export function WorkspaceShell({
  workspaceId,
  projectId: routeProjectId,
  workspaceData,
  showHeaderStrip = true,
}: {
  workspaceId: string;
  /** 3.1.1: active project from the route. On the workspace route the panels pick one. */
  projectId?: string;
  /**
   * Fix pass: workspace detail owned by WorkspaceHomeFrame (which also
   * gates 401/404). `undefined` (IDE Overview context) = fetch here for
   * the header strip; `null` = loaded-but-failed, fall back to generic copy.
   */
  workspaceData?: WorkspaceDto | null;
  /** False inside the IDE Overview tab, where the strip duplicates context. */
  showHeaderStrip?: boolean;
}): JSX.Element {
  const {
    projects,
    error: projectError,
    loading: projectsLoading,
    createProject: createProjectHook,
    setProjectStatus,
    archiveProject,
    restoreProject,
  } = useProjects(workspaceId);
  const [projectName, setProjectName] = useState("");
  const [brainProjectId, setBrainProjectId] = useState(routeProjectId ?? "");
  const [brainType, setBrainType] = useState<ProductEntityType>("INSIGHT");
  const [brainTitle, setBrainTitle] = useState("");
  const [brainBody, setBrainBody] = useState("");
  const [artifactTitle, setArtifactTitle] = useState("");
  const [artifactContent, setArtifactContent] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [contextPrompt, setContextPrompt] = useState("");
  const [agentPrompt, setAgentPrompt] = useState("");
  const [fetchedWorkspace, setFetchedWorkspace] = useState<WorkspaceDto | null>(null);
  const workspace = workspaceData !== undefined ? workspaceData : fetchedWorkspace;

  useEffect(() => {
    if (routeProjectId) setBrainProjectId(routeProjectId);
  }, [routeProjectId]);

  // Wave 2: header strip shows the real workspace name/role. Skipped when
  // the home frame owns the fetch (workspaceData provided) or the strip is
  // hidden (IDE Overview context).
  useEffect(() => {
    if (workspaceData !== undefined || !showHeaderStrip) return;
    let cancelled = false;
    void apiFetch<WorkspaceDto>(`/workspaces/${workspaceId}`)
      .then((row) => {
        if (!cancelled) setFetchedWorkspace(row);
      })
      .catch(() => {
        // Header falls back to generic copy; panels carry their own errors.
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, workspaceData, showHeaderStrip]);

  // 3.1.9: on the workspace route, pre-select the last opened IDE project.
  // Only fills the empty default; an in-page choice is never overwritten.
  useEffect(() => {
    if (routeProjectId || brainProjectId || projects.length === 0) return;
    try {
      const saved = window.localStorage.getItem(LAST_PROJECT_KEY(workspaceId));
      if (saved && projects.some((project) => project.id === saved)) {
        setBrainProjectId(saved);
      }
    } catch {
      // Storage unavailable: keep the empty default.
    }
  }, [routeProjectId, brainProjectId, projects, workspaceId]);

  const { entities: brainEntities, error: brainError, createEntity } = useBrain(brainProjectId);
  const {
    artifacts,
    error: artifactError,
    createArtifact: createArtifactHook,
  } = useArtifacts(brainProjectId);
  const {
    approvals,
    error: approvalError,
    note: approvalNote,
    setNote: setApprovalNote,
    load: loadApprovals,
    act: approvalAction,
  } = useApprovals(brainProjectId);
  const {
    hits: searchHits,
    searchError,
    search: runSearchHook,
    context: contextResult,
    contextError,
    build: buildContextHook,
    agentRun,
    agentError,
    ask: runAskHook,
  } = useKnowledge(brainProjectId);

  // IDE wave: real project activity feed for the Overview tab
  // (product_overview.html "Recent Activity"), same events the bottom
  // panel Activity history tab reads. Empty project = empty state.
  const [activityEvents, setActivityEvents] = useState<ProjectEventRow[]>([]);
  useEffect(() => {
    let alive = true;
    if (!brainProjectId) {
      setActivityEvents([]);
      return;
    }
    void listProjectEvents(brainProjectId)
      .then((rows) => {
        if (alive) setActivityEvents(rows.slice(0, 8));
      })
      .catch(() => {
        if (alive) setActivityEvents([]);
      });
    return () => {
      alive = false;
    };
  }, [brainProjectId]);

  const createProject = async (): Promise<void> => {
    const name = projectName.trim();
    if (!name) return;
    if (await createProjectHook(name)) setProjectName("");
  };

  const createArtifact = async (): Promise<void> => {
    if (!artifactTitle.trim()) return;
    const createdId = await createArtifactHook(artifactTitle, artifactContent);
    if (createdId) {
      setArtifactTitle("");
      setArtifactContent("");
    }
  };

  const runAsk = async (): Promise<void> => {
    if (!agentPrompt.trim()) return;
    await runAskHook();
  };

  const buildContext = async (): Promise<void> => {
    if (!contextPrompt.trim()) return;
    await buildContextHook(contextPrompt);
  };

  const runSearch = async (): Promise<void> => {
    if (!searchQuery.trim()) return;
    await runSearchHook(searchQuery);
  };

  const createBrainEntity = async (): Promise<void> => {
    const title = brainTitle.trim();
    if (!brainProjectId || !title) return;
    if (await createEntity(brainType, title, brainBody)) {
      setBrainTitle("");
      setBrainBody("");
    }
  };

  const selectedProject = projects.find((project) => project.id === brainProjectId) ?? null;
  const pendingApprovals = approvals.filter(
    (item) => item.state === "SUBMITTED" || item.state === "UNDER_REVIEW",
  ).length;
  const roleLabel = workspace
    ? workspace.role[0].toUpperCase() + workspace.role.slice(1)
    : "Member";

  // Fix pass: selecting a project on the home route persists it (the
  // preselect effect above reads LAST_PROJECT_KEY), so reload keeps context.
  const selectProject = (id: string): void => {
    setBrainProjectId(id);
    if (id) {
      try {
        window.localStorage.setItem(LAST_PROJECT_KEY(workspaceId), id);
      } catch {
        // Storage unavailable: selection still applies for this view.
      }
    }
  };

  const focusProjectSelect = (): void => {
    const target = document.getElementById("brain-project");
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (target instanceof HTMLSelectElement) target.focus({ preventScroll: true });
  };

  return (
    <div>
      {/* Workspace header strip (hidden in IDE Overview context) */}
      {showHeaderStrip ? (
        <section
          aria-labelledby="workspace-title"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest px-6 py-4 shadow-sm"
        >
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 id="workspace-title" className="font-headline text-headline-lg text-on-surface">
                {workspace?.name ?? "Workspace"}
              </h1>
              {workspace?.archivedAt ? (
                <Badge variant="neutral">Archived</Badge>
              ) : (
                <Badge variant="success">Active</Badge>
              )}
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              {roleLabel} · Auto-bound to{" "}
              <span className="font-medium text-on-surface">
                {selectedProject ? selectedProject.name : "no project selected"}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={focusProjectSelect}>
              <ArrowLeftRight size={16} aria-hidden="true" />
              Switch Project
            </Button>
            {selectedProject && selectedProject.status !== "ARCHIVED" ? (
              <Link
                href={`/workspace/${workspaceId}/projects/${selectedProject.id}`}
                className={buttonClassName("primary", "default")}
              >
                Open IDE
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      <div
        className={
          showHeaderStrip
            ? "mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-12"
            : "grid grid-cols-1 items-start gap-4 lg:grid-cols-12"
        }
      >
        {/* LEFT: Projects */}
        <section aria-labelledby="projects-heading" className={`${panelClass} lg:col-span-3`}>
          <div className="flex items-center justify-between">
            <h2 id="projects-heading" className="font-headline text-title-md text-on-surface">
              Projects
            </h2>
            <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
              {projects.length}
            </span>
          </div>

          <form
            className="flex flex-col gap-1.5 rounded-lg border border-outline-variant bg-surface-container-low p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void createProject();
            }}
          >
            <label htmlFor="new-project" className="font-label text-label-sm text-on-surface">
              New project name
            </label>
            <Input
              id="new-project"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="e.g. Billing API"
              className="w-full"
            />
            <Button type="submit" size="sm" className="w-full">
              Create project
            </Button>
          </form>

          {projectError ? (
            <p role="alert" className={errorClass}>
              {projectError}
            </p>
          ) : null}

          {projectsLoading ? (
            <div className="space-y-2" role="status" aria-label="Loading projects">
              <div className="h-16 animate-pulse rounded-lg border border-outline-variant bg-surface-container-low" />
              <div className="h-16 animate-pulse rounded-lg border border-outline-variant bg-surface-container-low" />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {projects.map((project) => {
                const selected = project.id === brainProjectId;
                return (
                  <div
                    key={project.id}
                    className={
                      selected
                        ? "flex flex-col gap-2 rounded-lg border border-outline-variant bg-secondary-container p-3"
                        : "flex flex-col gap-2 rounded-lg border border-outline-variant bg-surface-container-low p-3 transition-colors duration-state-change ease-state-change hover:border-outline"
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => selectProject(project.id)}
                        className={
                          selected
                            ? "text-left font-label text-label-md text-on-secondary-container hover:underline"
                            : "text-left font-label text-label-md text-on-surface hover:underline"
                        }
                      >
                        {project.name}
                      </button>
                      {statusBadge(project)}
                    </div>
                    {project.description ? (
                      <p className="truncate font-body text-body-sm text-on-surface-variant">
                        {project.description}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      {project.status !== "ARCHIVED" ? (
                        <>
                          <Link
                            href={`/workspace/${workspaceId}/projects/${project.id}`}
                            className="inline-flex items-center gap-1 font-label text-label-sm text-on-surface-variant transition-colors duration-state-change ease-state-change hover:text-on-surface hover:underline"
                          >
                            Open IDE
                            <ArrowRight size={14} aria-hidden="true" />
                          </Link>
                          <span className="mx-1 text-outline" aria-hidden="true">
                            ·
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void setProjectStatus(project, "ACTIVE")}
                          >
                            Activate
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void setProjectStatus(project, "PAUSED")}
                          >
                            Pause
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void archiveProject(project)}
                          >
                            Archive
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void restoreProject(project)}
                        >
                          Restore
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {!projectsLoading && projects.length === 0 && !projectError ? (
            <p className="font-body text-body-sm text-on-surface-variant">
              No projects yet. Create your first one above.
            </p>
          ) : null}
        </section>

        {/* CENTER: metrics, approvals, product brain, artifacts */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {!showHeaderStrip ? (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <h2 className="font-headline text-headline-md text-on-surface">
                  {selectedProject
                    ? `${selectedProject.name} — Project Overview`
                    : "Project Overview"}
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Health, approvals and activity for this project.
                </p>
              </div>
              {selectedProject ? statusBadge(selectedProject) : null}
            </div>
          ) : null}
          <section aria-label="Workspace metrics" className="grid grid-cols-3 gap-2">
            <article className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container-lowest p-3.5 shadow-sm">
              <span className="font-label text-label-sm text-on-surface-variant">
                Brain Entities
              </span>
              <span className="font-headline text-headline-lg tabular-nums text-on-surface">
                {brainEntities.length}
              </span>
              <span className="font-mono text-mono-sm text-on-surface-variant">Brain records</span>
            </article>
            <article className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container-lowest p-3.5 shadow-sm">
              <span className="font-label text-label-sm text-on-surface-variant">Artifacts</span>
              <span className="font-headline text-headline-lg tabular-nums text-on-surface">
                {artifacts.length}
              </span>
              <span className="font-mono text-mono-sm text-on-surface-variant">
                In this project
              </span>
            </article>
            <article className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container-lowest p-3.5 shadow-sm">
              <span className="font-label text-label-sm text-on-surface-variant">Approvals</span>
              <span
                className={
                  pendingApprovals > 0
                    ? "font-headline text-headline-lg tabular-nums text-secondary"
                    : "font-headline text-headline-lg tabular-nums text-on-surface"
                }
              >
                {pendingApprovals}
              </span>
              <span className="font-mono text-mono-sm text-on-surface-variant">
                {pendingApprovals > 0 ? "Awaiting review" : "Inbox ready"}
              </span>
            </article>
          </section>

          <section aria-labelledby="approvals-heading" className={panelClass}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 id="approvals-heading" className="font-headline text-title-md text-on-surface">
                  Approvals
                </h2>
                {pendingApprovals > 0 ? (
                  <span className="rounded-full bg-secondary-container px-2 py-0.5 font-label text-label-sm tabular-nums text-on-secondary-container">
                    {pendingApprovals} pending
                  </span>
                ) : null}
              </div>
              <span className="font-body text-body-sm text-on-surface-variant">
                Agent proposals
              </span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Review proposed changes for the project picked in the Product Brain panel. Only
              workspace owners and admins can approve or reject.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={approvalNote}
                onChange={(event) => setApprovalNote(event.target.value)}
                placeholder="Note for reject or revision"
                aria-label="Approval note"
                className="min-w-48 flex-1"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  void loadApprovals();
                }}
              >
                Refresh
              </Button>
            </div>
            {approvalError ? (
              <p role="alert" className={errorClass}>
                {approvalError}
              </p>
            ) : null}
            <div className="flex flex-col gap-2">
              {approvals.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col gap-2 rounded-lg border border-outline-variant bg-surface-container-low p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-body text-title-md text-on-surface">
                      {item.targetTitle || "Artifact"}
                    </span>
                    <span className="shrink-0 rounded-full bg-surface-container-lowest px-2 py-0.5 font-label text-label-sm text-on-surface-variant">
                      {item.state} · base v{item.baseVersion}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Added {item.textDiff.addedLines.length} lines · Removed{" "}
                    {item.textDiff.removedLines.length} lines
                  </p>
                  <p className="font-label text-label-md text-on-surface">Before</p>
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-md border border-outline-variant bg-surface-container-lowest p-2 font-mono text-mono-sm text-on-surface">
                    {item.beforeContent || "(empty)"}
                  </pre>
                  <p className="font-label text-label-md text-on-surface">After</p>
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-md border border-outline-variant bg-surface-container-lowest p-2 font-mono text-mono-sm text-on-surface">
                    {item.afterContent || "(empty)"}
                  </pre>
                  {item.note ? (
                    <p className="font-body text-body-sm text-on-surface">Note: {item.note}</p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    {item.state === "DRAFT" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void approvalAction(item.id, "submit")}
                      >
                        Submit
                      </Button>
                    ) : null}
                    {item.state === "SUBMITTED" ||
                    item.state === "UNDER_REVIEW" ||
                    item.state === "APPROVED" ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void approvalAction(item.id, "approve")}
                      >
                        Approve
                      </Button>
                    ) : null}
                    {item.state === "APPROVED" ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void approvalAction(item.id, "apply")}
                      >
                        Apply
                      </Button>
                    ) : null}
                    {item.state === "SUBMITTED" ||
                    item.state === "UNDER_REVIEW" ||
                    item.state === "APPROVED" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-error hover:bg-error-container hover:text-on-error-container"
                        onClick={() => void approvalAction(item.id, "reject")}
                      >
                        Reject
                      </Button>
                    ) : null}
                    {item.state === "SUBMITTED" || item.state === "UNDER_REVIEW" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void approvalAction(item.id, "request-revision")}
                      >
                        Request revision
                      </Button>
                    ) : null}
                    {item.state === "DRAFT" ||
                    item.state === "SUBMITTED" ||
                    item.state === "UNDER_REVIEW" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void approvalAction(item.id, "cancel")}
                      >
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
            {brainProjectId && approvals.length === 0 ? (
              <div className="rounded-lg border border-dashed border-outline-variant p-4 text-center font-body text-body-sm text-on-surface-variant">
                No approval requests in this project yet.
              </div>
            ) : null}
          </section>

          <section aria-label="Project activity" className={panelClass}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-headline text-title-md text-on-surface">
                <Activity size={17} aria-hidden="true" className="text-on-surface-variant" />
                Recent Activity
              </h2>
              <span className="font-body text-body-sm text-on-surface-variant">Latest first</span>
            </div>
            {activityEvents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-outline-variant p-4 text-center font-body text-body-sm text-on-surface-variant">
                No activity events yet for this project.
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {activityEvents.map((event) => (
                  <li
                    key={event.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2"
                  >
                    <span className="font-body text-body-sm text-on-surface">
                      {event.type}
                      {event.title ? ` · ${event.title}` : ""}
                    </span>
                    <span className="shrink-0 font-mono text-mono-sm text-on-surface-variant">
                      {new Date(event.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="brain-heading" className={panelClass}>
            <div className="flex items-center justify-between gap-2">
              <h2 id="brain-heading" className="font-headline text-title-md text-on-surface">
                Product Brain
              </h2>
              <span className="max-w-44 truncate font-mono text-mono-sm text-on-surface-variant">
                {selectedProject ? selectedProject.name : "No project"}
              </span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Structured product knowledge for one project.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="brain-project">
                Project for Product Brain
              </label>
              <select
                id="brain-project"
                value={brainProjectId}
                onChange={(event) => selectProject(event.target.value)}
                className={selectClass}
              >
                <option value="">Choose a project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor="brain-type">
                Entity type
              </label>
              <select
                id="brain-type"
                value={brainType}
                onChange={(event) => setBrainType(event.target.value as ProductEntityType)}
                className={selectClass}
              >
                {(
                  [
                    "INSIGHT",
                    "GOAL",
                    "REQUIREMENT",
                    "FEATURE",
                    "METRIC",
                    "ASSUMPTION",
                    "RISK",
                    "OPPORTUNITY",
                    "SOURCE",
                    "DECISION",
                    "TASK",
                    "MILESTONE",
                    "PRODUCT",
                  ] as ProductEntityType[]
                ).map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void createBrainEntity();
              }}
            >
              <label className="sr-only" htmlFor="brain-title">
                Entity title
              </label>
              <Input
                id="brain-title"
                value={brainTitle}
                onChange={(event) => setBrainTitle(event.target.value)}
                placeholder="Capture insight or requirement..."
                className="w-full"
              />
              <label className="sr-only" htmlFor="brain-body">
                Entity detail
              </label>
              <Input
                id="brain-body"
                value={brainBody}
                onChange={(event) => setBrainBody(event.target.value)}
                placeholder="Detail (required field per type)"
                className="w-full"
              />
              <div className="flex justify-end">
                <Button type="submit" size="sm">
                  Add to Product Brain
                </Button>
              </div>
            </form>
            {brainError ? (
              <p role="alert" className={errorClass}>
                {brainError}
              </p>
            ) : null}
            <div className="flex flex-col gap-1.5">
              {brainEntities.map((entity) => (
                <div
                  key={entity.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-body text-body-sm text-on-surface">
                      {entity.title}
                    </span>
                    <span className="block font-body text-body-sm text-on-surface-variant">
                      {entity.status} · v{entity.version}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-sm bg-secondary-container px-2 py-0.5 font-label text-label-sm text-on-secondary-container">
                    {entity.type}
                  </span>
                </div>
              ))}
            </div>
            {brainProjectId && brainEntities.length === 0 && !brainError ? (
              <p className="font-body text-body-sm text-on-surface-variant">
                No entities yet in this project.
              </p>
            ) : null}
          </section>

          <section aria-labelledby="artifacts-heading" className={panelClass}>
            <h2 id="artifacts-heading" className="font-headline text-title-md text-on-surface">
              Artifacts
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Versioned documents for the chosen project above.
            </p>
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void createArtifact();
              }}
            >
              <label className="sr-only" htmlFor="artifact-title">
                Artifact title
              </label>
              <Input
                id="artifact-title"
                value={artifactTitle}
                onChange={(event) => setArtifactTitle(event.target.value)}
                placeholder="Artifact title"
                className="w-full"
              />
              <label className="sr-only" htmlFor="artifact-content">
                Artifact content
              </label>
              <Input
                id="artifact-content"
                value={artifactContent}
                onChange={(event) => setArtifactContent(event.target.value)}
                placeholder="Content"
                className="w-full"
              />
              <div className="flex justify-end">
                <Button type="submit" size="sm">
                  Create artifact
                </Button>
              </div>
            </form>
            {artifactError ? (
              <p role="alert" className={errorClass}>
                {artifactError}
              </p>
            ) : null}
            <div className="flex flex-col gap-1.5">
              {artifacts.map((artifact) => (
                <div
                  key={artifact.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText size={16} className="shrink-0 text-secondary" aria-hidden="true" />
                    <span className="truncate font-body text-body-sm font-medium text-on-surface">
                      {artifact.title}
                    </span>
                  </span>
                  <span className="shrink-0 font-body text-body-sm tabular-nums text-on-surface-variant">
                    {artifact.type} · v{artifact.currentVersion}
                  </span>
                </div>
              ))}
            </div>
            {brainProjectId && artifacts.length === 0 && !artifactError ? (
              <p className="font-body text-body-sm text-on-surface-variant">
                No artifacts yet in this project.
              </p>
            ) : null}
          </section>
        </div>

        {/* RIGHT: knowledge search, AI context, agent run */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          <section aria-labelledby="knowledge-heading" className={panelClass}>
            <h2 id="knowledge-heading" className="font-headline text-title-md text-on-surface">
              Knowledge search
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Keyword search over ingested text, artifacts, and entities.
            </p>
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void runSearch();
              }}
            >
              <label className="sr-only" htmlFor="workspace-search-input">
                Search query
              </label>
              <span className="relative flex min-w-0 flex-1 items-center">
                <Search
                  size={18}
                  className="pointer-events-none absolute left-3 text-on-surface-variant"
                  aria-hidden="true"
                />
                <Input
                  id="workspace-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search docs, specs, entities..."
                  className="pl-9"
                />
              </span>
              <Button type="submit" variant="secondary" size="sm" className="shrink-0 self-stretch">
                Search
              </Button>
            </form>
            {searchError ? (
              <p role="alert" className={errorClass}>
                {searchError}
              </p>
            ) : null}
            <div className="flex flex-col gap-1.5">
              {searchHits.map((hit) => (
                <div
                  key={hit.chunkId}
                  className="flex flex-col gap-0.5 rounded-lg border border-outline-variant bg-surface-container-low p-2.5"
                >
                  <span className="font-label text-label-md text-on-surface">
                    {hit.sourceTitle}
                  </span>
                  <span className="font-body text-body-sm tabular-nums text-on-surface-variant">
                    {hit.sourceKind} · v{hit.sourceVersion} · score {hit.score}
                  </span>
                  <span className="line-clamp-2 font-body text-body-sm text-on-surface-variant">
                    {hit.text}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="ai-context-heading" className={panelClass}>
            <div className="flex items-center justify-between gap-2">
              <h2 id="ai-context-heading" className="font-headline text-title-md text-on-surface">
                AI context
              </h2>
              {contextResult ? (
                <span className="font-mono text-mono-sm text-on-surface-variant">
                  {contextResult.sources.length} sources
                </span>
              ) : null}
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Assembles authorized project context for the model. No model call here.
            </p>
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void buildContext();
              }}
            >
              <label className="sr-only" htmlFor="context-prompt">
                Context prompt
              </label>
              <textarea
                id="context-prompt"
                rows={2}
                value={contextPrompt}
                onChange={(event) => setContextPrompt(event.target.value)}
                placeholder="Describe the context pack to assemble..."
                className={textareaClass}
              />
              <Button type="submit" variant="secondary" className="w-full">
                Build context
              </Button>
            </form>
            {contextError ? (
              <p role="alert" className={errorClass}>
                {contextError}
              </p>
            ) : null}
            {contextResult ? (
              <div className="flex flex-col gap-2">
                <p className="font-body text-body-sm tabular-nums text-on-surface">
                  Tokens {contextResult.diagnostics.tokensUsed} /
                  {contextResult.diagnostics.tokenBudget} · Uncertainty{" "}
                  {contextResult.diagnostics.uncertaintyLevel}
                </p>
                <div className="flex flex-col gap-1.5">
                  {contextResult.sources.map((source, index) => (
                    <div
                      key={index}
                      className="rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2 font-body text-body-sm text-on-surface"
                    >
                      {source.kind} · {source.title} · v{source.version} · {source.tokens} tokens
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <section aria-labelledby="agent-heading" className={panelClass}>
            <div className="flex items-center gap-2">
              <div
                aria-hidden="true"
                className="h-8 w-8 shrink-0 rounded-md border border-outline-variant"
                style={{
                  background:
                    "radial-gradient(circle at 35% 30%, #f6b7b4 0%, #82514f 52%, #211a1a 100%)",
                }}
              />
              <h2 id="agent-heading" className="font-headline text-title-md text-on-surface">
                Agent run
              </h2>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Ask mode reads the project. Agent mode creates drafts only.
            </p>
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void runAsk();
              }}
            >
              <label className="sr-only" htmlFor="agent-prompt">
                Agent prompt
              </label>
              <textarea
                id="agent-prompt"
                rows={2}
                value={agentPrompt}
                onChange={(event) => setAgentPrompt(event.target.value)}
                placeholder="Ask the agent to audit specs or draft a proposal..."
                className={textareaClass}
              />
              <Button type="submit" className="w-full">
                <Play size={16} aria-hidden="true" />
                Run Ask
              </Button>
            </form>
            {agentError ? (
              <p role="alert" className={errorClass}>
                {agentError}
              </p>
            ) : null}
            {agentRun ? (
              <div className="flex flex-col gap-1 rounded-lg border border-outline-variant bg-surface-container-low p-3">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Latest result
                </span>
                <p className="font-body text-body-sm text-on-surface">
                  State {agentRun.state} · Mode {agentRun.mode} · {agentRun.toolCallCount} tool
                  calls
                </p>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
