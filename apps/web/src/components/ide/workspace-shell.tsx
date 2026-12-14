"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import { useRouter } from "next/navigation";
import type { ProductEntityType } from "@onesource/shared";
import { Button } from "@/components/ui/button";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { useApprovals } from "@/features/ide/hooks/use-ide-approvals";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { useKnowledge } from "@/features/ide/hooks/use-ide-knowledge";
import { useProjects } from "@/features/ide/hooks/use-ide-projects";
import { useIde } from "@/features/ide/state/ide-context";
import { signOut } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

// 3.1.1: IDE shell. Panels now read data through features/ide hooks.
// Layout stays the same until 3.1.2. AI execution stays honest (test provider).

const SECTIONS = [
  "Overview",
  "Research",
  "Ideation",
  "Canvas",
  "Documents",
  "Strategy",
  "Requirements",
  "Roadmap",
  "Tasks",
  "Decisions",
  "Analytics",
] as const;

type Section = (typeof SECTIONS)[number];
type ChatMode = "Ask" | "Plan" | "Agent";

interface ChatMessage {
  role: "user" | "note";
  text: string;
}

export function WorkspaceShell({
  workspaceId,
  projectId: routeProjectId,
}: {
  workspaceId: string;
  /** 3.1.1: active project from the route. Empty string on the old workspace route. */
  projectId?: string;
}): JSX.Element {
  const ide = useIde();
  const activeProjectId = routeProjectId ?? ide.projectId;
  const router = useRouter();
  const [openTabs, setOpenTabs] = useState<Section[]>(["Overview"]);
  const [activeTab, setActiveTab] = useState<Section>("Overview");
  const [dirtyTabs, setDirtyTabs] = useState<ReadonlySet<Section>>(new Set());
  const aiPanelOpen = ide.session.aiPanelOpen;
  const [chatMode, setChatMode] = useState<ChatMode>("Ask");
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // 3.1.1: data now comes from hooks. Panels do no direct fetch work.
  const {
    projects,
    error: projectError,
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
    if (await createArtifactHook(artifactTitle, artifactContent)) {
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

  const openSection = (section: Section): void => {
    setOpenTabs((prev) => (prev.includes(section) ? prev : [...prev, section]));
    setActiveTab(section);
  };

  const closeTab = (section: Section): void => {
    setOpenTabs((prev) => {
      const next = prev.filter((tab) => tab !== section);
      if (activeTab === section) {
        setActiveTab(next[next.length - 1] ?? "Overview");
      }
      return next.length > 0 ? next : ["Overview"];
    });
  };

  const sendMessage = (): void => {
    const text = draft.trim();
    if (!text) return;
    setMessages((prev) => [
      ...prev,
      { role: "user", text },
      { role: "note", text: "AI execution arrives in Phase 1.9. Nothing was run or changed." },
    ]);
    setDraft("");
  };

  return (
    <div className="flex min-h-[70vh] flex-col border" style={{ borderColor: "var(--border)" }}>
      {/* Top command bar (1.8.1) */}
      <div
        className="flex items-center justify-between gap-3 border-b px-4 py-2"
        style={{ borderColor: "var(--border)" }}
      >
        <span className="text-sm font-semibold">Framelyt workspace</span>
        <span className="hidden text-xs sm:block" style={{ color: "var(--muted)" }}>
          Workspace {workspaceId} · Project {activeProjectId || "none"}
        </span>
        <Button
          onClick={() => {
            void signOut().finally(() => {
              router.push("/login");
              router.refresh();
            });
          }}
        >
          Sign out
        </Button>
        <Button onClick={() => ide.toggleAiPanel()} aria-pressed={aiPanelOpen}>
          {aiPanelOpen ? "Hide AI panel" : "Show AI panel"}
        </Button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Left sidebar + project explorer (1.8.1, 1.8.2). Collapses to top row on small screens (1.8.5). */}
        <aside
          className="w-full shrink-0 border-b sm:w-56 sm:border-b-0 sm:border-r"
          style={{ borderColor: "var(--border)" }}
        >
          <p
            className="px-4 pt-3 text-xs font-semibold tracking-wide"
            style={{ color: "var(--muted)" }}
          >
            DEMO SECTIONS
          </p>
          <nav aria-label="Workspace sections" className="flex flex-wrap gap-1 p-2 sm:block">
            {SECTIONS.map((section) => (
              <button
                key={section}
                type="button"
                onClick={() => openSection(section)}
                aria-current={activeTab === section ? "page" : undefined}
                className={cn(
                  "rounded px-2 py-1 text-left text-sm sm:block sm:w-full",
                  activeTab === section
                    ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                    : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
                )}
              >
                {section}
              </button>
            ))}
          </nav>
        </aside>

        {/* Central working area with tabs (1.8.3) */}
        <section className="flex min-w-0 flex-1 flex-col">
          <div
            role="tablist"
            aria-label="Open sections"
            className="flex flex-wrap items-center gap-1 border-b px-2 py-1"
            style={{ borderColor: "var(--border)" }}
          >
            {openTabs.map((tab) => (
              <span
                key={tab}
                role="tab"
                aria-selected={activeTab === tab}
                className={cn(
                  "inline-flex items-center gap-2 rounded px-2 py-1 text-sm",
                  activeTab === tab ? "bg-neutral-200 font-medium dark:bg-neutral-800" : "",
                )}
              >
                <button type="button" onClick={() => setActiveTab(tab)}>
                  {tab}
                  {dirtyTabs.has(tab) ? (
                    <span aria-label="Unsaved changes" title="Unsaved changes">
                      {" "}
                      *
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tab}`}
                  onClick={() => closeTab(tab)}
                  className="px-1"
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              className="ml-auto text-xs underline"
              onClick={() =>
                setDirtyTabs((prev) => {
                  const next = new Set(prev);
                  if (next.has(activeTab)) next.delete(activeTab);
                  else next.add(activeTab);
                  return next;
                })
              }
            >
              Toggle unsaved marker (demo)
            </button>
          </div>

          <div className="flex-1 p-6">
            <h2 className="text-xl font-semibold">{activeTab}</h2>
            {activeTab === "Overview" ? (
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
                <ul className="mt-3 space-y-2">
                  {projects.map((project) => (
                    <li key={project.id} className="rounded border p-3">
                      <span className="font-medium">{project.name}</span>{" "}
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        {project.status}
                      </span>
                      {project.description ? (
                        <p className="mt-1 text-sm">{project.description}</p>
                      ) : null}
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
                            <Button onClick={() => void setProjectStatus(project, "PAUSED")}>
                              Pause
                            </Button>
                            <Button onClick={() => void archiveProject(project)}>Archive</Button>
                          </>
                        ) : (
                          <Button onClick={() => void restoreProject(project)}>Restore</Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                {projects.length === 0 && !projectError ? (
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
                        <span className="font-medium">{entity.title}</span> · {entity.type} ·{" "}
                        {entity.status} · v{entity.version}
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
                          <span className="font-medium">{hit.sourceTitle}</span> · {hit.sourceKind}{" "}
                          · v{hit.sourceVersion} · score {hit.score}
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
                              {source.kind} · {source.title} · v{source.version} · {source.tokens}{" "}
                              tokens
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
                        State {agentRun.state} · Mode {agentRun.mode} · {agentRun.toolCallCount}{" "}
                        tool calls
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-8 border-t pt-4">
                    <h3 className="font-semibold">Approvals</h3>
                    <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
                      Review proposed changes for the project picked in the Product Brain panel.
                      Only workspace owners and admins can approve or reject.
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
                            {item.targetTitle || "Artifact"} · {item.state} · base v
                            {item.baseVersion}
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
                              <Button
                                type="button"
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
                                onClick={() => void approvalAction(item.id, "approve")}
                              >
                                Approve
                              </Button>
                            ) : null}
                            {item.state === "APPROVED" ? (
                              <Button
                                type="button"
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
                                onClick={() => void approvalAction(item.id, "reject")}
                              >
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
                              <Button
                                type="button"
                                onClick={() => void approvalAction(item.id, "cancel")}
                              >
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
            ) : (
              <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
                This section arrives with its own feature phase. The shell proves layout, tabs, and
                navigation.
              </p>
            )}
          </div>
        </section>

        {/* Right AI assistant panel shell (1.8.4). No fake AI responses. */}
        {aiPanelOpen ? (
          <aside
            aria-label="AI assistant panel"
            className="hidden w-80 shrink-0 flex-col border-l lg:flex"
            style={{ borderColor: "var(--border)" }}
          >
            <div
              className="flex items-center gap-1 border-b p-2"
              style={{ borderColor: "var(--border)" }}
              role="group"
              aria-label="Chat mode"
            >
              {(["Ask", "Plan", "Agent"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setChatMode(mode)}
                  aria-pressed={chatMode === mode}
                  className={cn(
                    "rounded px-3 py-1 text-sm",
                    chatMode === mode
                      ? "bg-neutral-900 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
                      : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
                  )}
                >
                  {mode}
                </button>
              ))}
              <select
                aria-label="Model selector (placeholder)"
                disabled
                className="ml-auto rounded border px-2 py-1 text-xs"
              >
                <option>Model — Phase 1.9</option>
              </select>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {messages.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--muted)" }}>
                  No messages yet. AI arrives in Phase 1.9.
                </p>
              ) : (
                messages.map((message, index) => (
                  <p key={index} className="text-sm">
                    <span className="font-semibold">
                      {message.role === "user" ? "You" : "Note"}:{" "}
                    </span>
                    {message.text}
                  </p>
                ))
              )}
              <p className="pt-2 text-xs" style={{ color: "var(--muted)" }}>
                Tool activity: none yet.
              </p>
            </div>

            <div className="flex gap-2 border-t p-2" style={{ borderColor: "var(--border)" }}>
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") sendMessage();
                }}
                placeholder={`Message in ${chatMode} mode…`}
                aria-label="Chat input"
                className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
              />
              <Button onClick={sendMessage}>Send</Button>
            </div>
          </aside>
        ) : null}
      </div>

      {/* Bottom status bar (1.8.1) */}
      <div
        className="flex items-center justify-between border-t px-4 py-1 text-xs"
        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      >
        <span>Framelyt shell · Phase 1.8</span>
        <span>API: {process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1"}</span>
      </div>
    </div>
  );
}
