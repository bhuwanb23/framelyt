"use client";

import { useEffect, useState, type JSX } from "react";
import type { ProductEntityType } from "@onesource/shared";
import { Button } from "@/components/ui/button";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { useApprovals } from "@/features/ide/hooks/use-ide-approvals";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { useKnowledge } from "@/features/ide/hooks/use-ide-knowledge";
import { useProjects } from "@/features/ide/hooks/use-ide-projects";
import { LAST_PROJECT_KEY } from "@/features/ide/state/ide-context";

/**
 * 3.1.2: IDE shell panels.
 * The frame (top bar, sidebar, tabs, bottom panel, status bar) lives in
 * shell/ide-shell.tsx. This component keeps today's Overview panels inside
 * the center editor, unchanged, until later subphases move them.
 */
export function WorkspaceShell({
  workspaceId,
  projectId: routeProjectId,
}: {
  workspaceId: string;
  /** 3.1.1: active project from the route. On the workspace route the panels pick one. */
  projectId?: string;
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

  useEffect(() => {
    if (routeProjectId) setBrainProjectId(routeProjectId);
  }, [routeProjectId]);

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

  return (
    <div className="mt-4">
      <h3 className="font-semibold">Projects</h3>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void createProject();
        }}
      >
        <label className="sr-only" htmlFor="new-project">
          New project name
        </label>
        <input
          id="new-project"
          value={projectName}
          onChange={(event) => setProjectName(event.target.value)}
          placeholder="New project name"
          className="rounded border px-3 py-2"
        />
        <Button type="submit">Create project</Button>
      </form>
      {projectError ? (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {projectError}
        </p>
      ) : null}
      {projectsLoading ? (
        <div className="mt-3 space-y-2" role="status" aria-label="Loading projects">
          <div className="h-16 animate-pulse rounded border" />
          <div className="h-16 animate-pulse rounded border" />
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {projects.map((project) => (
            <li key={project.id} className="rounded border p-3">
              <span className="font-medium">{project.name}</span>{" "}
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                {project.status}
              </span>
              {project.description ? <p className="mt-1 text-sm">{project.description}</p> : null}
              <div className="mt-2 flex flex-wrap gap-2">
                {project.status !== "ARCHIVED" ? (
                  <>
                    <a
                      className="text-sm font-medium underline"
                      href={`/workspace/${workspaceId}/projects/${project.id}`}
                    >
                      Open IDE
                    </a>
                    <Button onClick={() => void setProjectStatus(project, "ACTIVE")}>
                      Activate
                    </Button>
                    <Button onClick={() => void setProjectStatus(project, "PAUSED")}>Pause</Button>
                    <Button onClick={() => void archiveProject(project)}>Archive</Button>
                  </>
                ) : (
                  <Button onClick={() => void restoreProject(project)}>Restore</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!projectsLoading && projects.length === 0 && !projectError ? (
        <p className="mt-3 text-sm">No projects yet. Create your first one above.</p>
      ) : null}

      <div className="mt-8 border-t pt-4">
        <h3 className="font-semibold">Product Brain</h3>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
          Structured product knowledge for one project.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="brain-project">
            Project for Product Brain
          </label>
          <select
            id="brain-project"
            value={brainProjectId}
            onChange={(event) => setBrainProjectId(event.target.value)}
            className="rounded border px-2 py-1 text-sm"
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
            className="rounded border px-2 py-1 text-sm"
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
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void createBrainEntity();
          }}
        >
          <label className="sr-only" htmlFor="brain-title">
            Entity title
          </label>
          <input
            id="brain-title"
            value={brainTitle}
            onChange={(event) => setBrainTitle(event.target.value)}
            placeholder="Entity title"
            className="rounded border px-2 py-1 text-sm"
          />
          <label className="sr-only" htmlFor="brain-body">
            Entity detail
          </label>
          <input
            id="brain-body"
            value={brainBody}
            onChange={(event) => setBrainBody(event.target.value)}
            placeholder="Detail (required field per type)"
            className="rounded border px-2 py-1 text-sm"
          />
          <Button type="submit">Add to Product Brain</Button>
        </form>
        {brainError ? (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {brainError}
          </p>
        ) : null}
        <ul className="mt-3 space-y-1">
          {brainEntities.map((entity) => (
            <li key={entity.id} className="text-sm">
              <span className="font-medium">{entity.title}</span> · {entity.type} · {entity.status}{" "}
              · v{entity.version}
            </li>
          ))}
        </ul>
        {brainProjectId && brainEntities.length === 0 && !brainError ? (
          <p className="mt-2 text-sm">No entities yet in this project.</p>
        ) : null}
      </div>

      <div className="mt-8 border-t pt-4">
        <h3 className="font-semibold">Artifacts</h3>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
          Versioned documents for the chosen project above.
        </p>
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void createArtifact();
          }}
        >
          <label className="sr-only" htmlFor="artifact-title">
            Artifact title
          </label>
          <input
            id="artifact-title"
            value={artifactTitle}
            onChange={(event) => setArtifactTitle(event.target.value)}
            placeholder="Artifact title"
            className="rounded border px-2 py-1 text-sm"
          />
          <label className="sr-only" htmlFor="artifact-content">
            Artifact content
          </label>
          <input
            id="artifact-content"
            value={artifactContent}
            onChange={(event) => setArtifactContent(event.target.value)}
            placeholder="Content"
            className="rounded border px-2 py-1 text-sm"
          />
          <Button type="submit">Create artifact</Button>
        </form>
        {artifactError ? (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {artifactError}
          </p>
        ) : null}
        <ul className="mt-3 space-y-1">
          {artifacts.map((artifact) => (
            <li key={artifact.id} className="text-sm">
              <span className="font-medium">{artifact.title}</span> · {artifact.type} · v
              {artifact.currentVersion}
            </li>
          ))}
        </ul>
        <div className="mt-8 border-t pt-4">
          <h3 className="font-semibold">Knowledge search</h3>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Keyword search over ingested text, artifacts, and entities.
          </p>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void runSearch();
            }}
          >
            <label className="sr-only" htmlFor="knowledge-query">
              Search query
            </label>
            <input
              id="knowledge-query"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search the project"
              className="rounded border px-2 py-1 text-sm"
            />
            <Button type="submit">Search</Button>
          </form>
          {searchError ? (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {searchError}
            </p>
          ) : null}
          <ul className="mt-3 space-y-1">
            {searchHits.map((hit) => (
              <li key={hit.chunkId} className="text-sm">
                <span className="font-medium">{hit.sourceTitle}</span> · {hit.sourceKind} · v
                {hit.sourceVersion} · score {hit.score}
                <span className="block" style={{ color: "var(--muted)" }}>
                  {hit.text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 border-t pt-4">
          <h3 className="font-semibold">AI context</h3>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Assembles authorized project context for the model. No model call here.
          </p>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void buildContext();
            }}
          >
            <label className="sr-only" htmlFor="context-prompt">
              Context prompt
            </label>
            <input
              id="context-prompt"
              value={contextPrompt}
              onChange={(event) => setContextPrompt(event.target.value)}
              placeholder="Ask about the project"
              className="rounded border px-2 py-1 text-sm"
            />
            <Button type="submit">Build context</Button>
          </form>
          {contextError ? (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {contextError}
            </p>
          ) : null}
          {contextResult ? (
            <div className="mt-3 text-sm">
              <p>
                Tokens {contextResult.diagnostics.tokensUsed} /
                {contextResult.diagnostics.tokenBudget} · Uncertainty{" "}
                {contextResult.diagnostics.uncertaintyLevel}
              </p>
              <ul className="mt-2 space-y-1">
                {contextResult.sources.map((source, index) => (
                  <li key={index}>
                    {source.kind} · {source.title} · v{source.version} · {source.tokens} tokens
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="mt-8 border-t pt-4">
          <h3 className="font-semibold">Agent run</h3>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Ask mode reads the project. Agent mode creates drafts only.
          </p>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void runAsk();
            }}
          >
            <label className="sr-only" htmlFor="agent-prompt">
              Agent prompt
            </label>
            <input
              id="agent-prompt"
              value={agentPrompt}
              onChange={(event) => setAgentPrompt(event.target.value)}
              placeholder="Ask the project"
              className="rounded border px-2 py-1 text-sm"
            />
            <Button type="submit">Run Ask</Button>
          </form>
          {agentError ? (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {agentError}
            </p>
          ) : null}
          {agentRun ? (
            <p className="mt-2 text-sm">
              State {agentRun.state} · Mode {agentRun.mode} · {agentRun.toolCallCount} tool calls
            </p>
          ) : null}
        </div>

        <div className="mt-8 border-t pt-4">
          <h3 className="font-semibold">Approvals</h3>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Review proposed changes for the project picked in the Product Brain panel. Only
            workspace owners and admins can approve or reject.
          </p>
          <div className="mt-2 flex gap-2">
            <input
              value={approvalNote}
              onChange={(event) => setApprovalNote(event.target.value)}
              placeholder="Note for reject or revision"
              className="rounded border px-2 py-1 text-sm"
              aria-label="Approval note"
            />
            <Button
              type="button"
              onClick={() => {
                void loadApprovals();
              }}
            >
              Refresh
            </Button>
          </div>
          {approvalError ? (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {approvalError}
            </p>
          ) : null}
          <ul className="mt-3 space-y-3">
            {approvals.map((item) => (
              <li key={item.id} className="rounded border p-2 text-sm">
                <p>
                  {item.targetTitle || "Artifact"} · {item.state} · base v{item.baseVersion}
                </p>
                <p className="mt-1" style={{ color: "var(--muted)" }}>
                  Added {item.textDiff.addedLines.length} lines · Removed{" "}
                  {item.textDiff.removedLines.length} lines
                </p>
                <p className="mt-1 font-medium">Before</p>
                <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded bg-black/5 p-2 text-xs">
                  {item.beforeContent || "(empty)"}
                </pre>
                <p className="mt-2 font-medium">After</p>
                <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded bg-black/5 p-2 text-xs">
                  {item.afterContent || "(empty)"}
                </pre>
                {item.note ? <p className="mt-1">Note: {item.note}</p> : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.state === "DRAFT" ? (
                    <Button type="button" onClick={() => void approvalAction(item.id, "submit")}>
                      Submit
                    </Button>
                  ) : null}
                  {item.state === "SUBMITTED" ||
                  item.state === "UNDER_REVIEW" ||
                  item.state === "APPROVED" ? (
                    <Button type="button" onClick={() => void approvalAction(item.id, "approve")}>
                      Approve
                    </Button>
                  ) : null}
                  {item.state === "APPROVED" ? (
                    <Button type="button" onClick={() => void approvalAction(item.id, "apply")}>
                      Apply
                    </Button>
                  ) : null}
                  {item.state === "SUBMITTED" ||
                  item.state === "UNDER_REVIEW" ||
                  item.state === "APPROVED" ? (
                    <Button type="button" onClick={() => void approvalAction(item.id, "reject")}>
                      Reject
                    </Button>
                  ) : null}
                  {item.state === "SUBMITTED" || item.state === "UNDER_REVIEW" ? (
                    <Button
                      type="button"
                      onClick={() => void approvalAction(item.id, "request-revision")}
                    >
                      Request revision
                    </Button>
                  ) : null}
                  {item.state === "DRAFT" ||
                  item.state === "SUBMITTED" ||
                  item.state === "UNDER_REVIEW" ? (
                    <Button type="button" onClick={() => void approvalAction(item.id, "cancel")}>
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {brainProjectId && approvals.length === 0 ? (
            <p className="mt-2 text-sm">No approval requests in this project yet.</p>
          ) : null}
        </div>

        {brainProjectId && artifacts.length === 0 && !artifactError ? (
          <p className="mt-2 text-sm">No artifacts yet in this project.</p>
        ) : null}
      </div>
    </div>
  );
}
