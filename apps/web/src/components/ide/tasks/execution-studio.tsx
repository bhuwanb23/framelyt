"use client";

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import {
  AGENT_MODE_VALUES,
  AGENT_TOOL_VALUES,
  computeRollup,
  DEFAULT_TASK_WORKFLOW,
  ESTIMATE_UNIT_VALUES,
  filterTasks,
  groupTasksByDueDate,
  isValidTransition,
  taskTimelineRange,
  TASK_PRIORITY_VALUES,
  TASK_SOURCE_KIND_VALUES,
  TASK_STATUS_VALUES,
  TASK_TEMPLATES,
  TASK_TYPE_VALUES,
  TASK_VERIFICATION_RESULT_VALUES,
  upstreamBlockers,
  VERIFICATION_METHOD_VALUES,
  type EstimateUnit,
  type MemberDto,
  type TaskActivityDto,
  type AssignmentSuggestion,
  type TaskCommentDto,
  type TaskDependencyDto,
  type TaskDto,
  type TaskSourceKind,
  type TaskStatus,
  type TaskVerificationDto,
  type AgentInvokeResult,
  type ExecutionAgentCallDto,
  type ExecutionAgentMode,
  type ExecutionAgentTool,
  type SprintSummaryDto,
  type TaskVerificationResult,
  type VerificationMethod,
  type ProgressDashboard,
  type SprintBurndown,
  type TaskRiskDto,
  type TaskTrace,
  type TaskChangeImpactDto,
  type NotificationList,
  type NotificationPreferences,
  type NotificationKind,
  type WeeklyReport,
  type TaskAttachmentDto,
  type TaskBrief,
  type SavedTaskFilterDto,
  NOTIFICATION_KIND_VALUES,
  buildThreads,
  canTransitionIntegration,
  INTEGRATION_STATE_VALUES,
  INTEGRATION_PROVIDER_VALUES,
  type IntegrationContractDto,
  type IntegrationState,
  type TaskImportPreview,
  type TaskExportFormat,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { openEntityInGraph } from "@/components/ide/graph/open-in-graph";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { cn } from "@/lib/utils";
import {
  addTaskComment,
  archiveTask,
  createTask,
  createDependency,
  createVerification,
  createTaskFromArtifact,
  decomposeConfirm,
  decomposePreview,
  getAssignmentSuggestions,
  getBacklog,
  getCapacity,
  getDuplicates,
  getTask,
  getTaskHistory,
  linkTaskSource,
  listDependencies,
  listTaskComments,
  listTasks,
  listVerifications,
  cancelSprint,
  invokeAgent,
  listAgentCalls,
  getProgressDashboard as fetchProgressDashboard,
  getSprintBurndown as fetchSprintBurndown,
  getRisks as fetchRisks,
  updateRisk as patchRisk,
  getTaskTrace as fetchTaskTrace,
  listImpacts as fetchImpacts,
  approveImpact as approveImpactApi,
  rejectImpact as rejectImpactApi,
  listNotifications as fetchNotifications,
  markNotificationRead as markNotificationReadApi,
  markAllNotificationsRead as markAllNotificationsReadApi,
  getNotificationPreferences as fetchNotificationPreferences,
  updateNotificationPreferences as updateNotificationPreferencesApi,
  getWeeklyReport as fetchWeeklyReport,
  listAttachments,
  createAttachment as createAttachmentApi,
  deleteAttachment as deleteAttachmentApi,
  bulkEditTasks as bulkEditTasksApi,
  listSavedTaskFilters as fetchSavedTaskFilters,
  createSavedTaskFilter as createSavedTaskFilterApi,
  deleteSavedTaskFilter as deleteSavedTaskFilterApi,
  generateTaskBrief as generateTaskBriefApi,
  downloadTaskExport as downloadTaskExportApi,
  previewTaskImport as previewTaskImportApi,
  confirmTaskImport as confirmTaskImportApi,
  listIntegrations as fetchIntegrations,
  createIntegration as createIntegrationApi,
  updateIntegration as updateIntegrationApi,
  completeSprint,
  createSprint,
  listSprints,
  removeDependency,
  startSprint,
  reorderTasks,
  transitionTask,
  unlinkTaskSource,
  updateTask,
  type BacklogEntry,
  type DecompositionPreview,
} from "@/lib/api/tasks";
import { apiFetch } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";

/**
 * Stage 3.10.3: Execution Studio.
 * Left Execution Explorer groups (Epics, Backlog, Active, Done, Archived),
 * center Workbench with task list + kanban-lite board, inline quick-create.
 * Full editor lands in 3.10.8; status moves here use the lifecycle endpoint.
 */

const BOARD_COLUMNS: TaskStatus[] = ["BACKLOG", "READY", "IN_PROGRESS", "IN_REVIEW", "DONE"];

function groupOf(task: TaskDto): string {
  if (task.archivedAt) return "Archived";
  if (task.kind === "EPIC") return "Epics";
  if (task.status === "BACKLOG") return "Backlog";
  if (task.status === "DONE" || task.status === "CANCELLED") return "Done";
  return "Active";
}

export function ExecutionStudio(): JSX.Element {
  const ide = useIde();
  const projectId = ide.projectId;
  const { entities } = useBrain(projectId);
  const requirements = entities.filter((e) => e.type === "REQUIREMENT");
  const [templateId, setTemplateId] = useState("");
  const [captureReqId, setCaptureReqId] = useState("");
  const [preview, setPreview] = useState<DecompositionPreview | null>(null);
  const [acceptedIdx, setAcceptedIdx] = useState<Set<number>>(new Set());
  const [decomposing, setDecomposing] = useState(false);
  const [tasks, setTasks] = useState<TaskDto[]>([]);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<
    "list" | "board" | "backlog" | "calendar" | "timeline" | "sprintboard" | "mytasks"
  >("list");
  const [boardDragId, setBoardDragId] = useState<string | null>(null);
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  // 3.10.13: optional sprints (null sprintId tasks simply skip sprint flow).
  const [sprints, setSprints] = useState<SprintSummaryDto[]>([]);
  const [sprintName, setSprintName] = useState("");
  const [sprintGoal, setSprintGoal] = useState("");
  const [sprintStart, setSprintStart] = useState("");
  const [sprintEnd, setSprintEnd] = useState("");
  const [sprintCapacity, setSprintCapacity] = useState("");
  const [retrospective, setRetrospective] = useState("");
  // 3.10.15: execution agent (ASK read-only / PLAN proposals / AGENT drafts).
  const [agentMode, setAgentMode] = useState<ExecutionAgentMode>("PLAN");
  const [agentTool, setAgentTool] = useState<ExecutionAgentTool>("task.prepare_sprint");
  const [agentTaskId, setAgentTaskId] = useState("");
  const [agentInput, setAgentInput] = useState("");
  const [agentCapacity, setAgentCapacity] = useState("");
  const [agentApproved, setAgentApproved] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentResult, setAgentResult] = useState<AgentInvokeResult | null>(null);
  const [agentCalls, setAgentCalls] = useState<ExecutionAgentCallDto[]>([]);
  const [progress, setProgress] = useState<ProgressDashboard | null>(null);
  const [risks, setRisks] = useState<TaskRiskDto[]>([]);
  const [impacts, setImpacts] = useState<TaskChangeImpactDto[]>([]);
  const [selectedImpactId, setSelectedImpactId] = useState<string>("");
  const [checkedChanges, setCheckedChanges] = useState<Record<string, boolean>>({});
  const [notifications, setNotifications] = useState<NotificationList | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences | null>(null);
  const [weeklyReport, setWeeklyReport] = useState<WeeklyReport | null>(null);
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [savedFilters, setSavedFilters] = useState<SavedTaskFilterDto[]>([]);
  const [saveFilterName, setSaveFilterName] = useState("");
  const [bulkIdsText, setBulkIdsText] = useState("");
  const [bulkPriority, setBulkPriority] = useState<string>("");
  const [bulkStatus, setBulkStatus] = useState<string>("");
  const [bulkResult, setBulkResult] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [importFormat, setImportFormat] = useState<TaskExportFormat>("csv");
  const [importContent, setImportContent] = useState("");
  const [importPreview, setImportPreview] = useState<TaskImportPreview | null>(null);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationContractDto[]>([]);
  const [integrationProvider, setIntegrationProvider] =
    useState<IntegrationContractDto["provider"]>("JIRA");
  const [integrationKey, setIntegrationKey] = useState("");
  const [burndown, setBurndown] = useState<SprintBurndown | null>(null);
  const [burndownSprintId, setBurndownSprintId] = useState<string>("");
  const [backlogItems, setBacklogItems] = useState<BacklogEntry[]>([]);
  const [backlogSearch, setBacklogSearch] = useState("");
  const [duplicateClusters, setDuplicateClusters] = useState<
    { normalizedTitle: string; tasks: { id: string; key: string; title: string }[] }[]
  >([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  useEffect(() => {
    if (view !== "backlog" || !projectId) return;
    let alive = true;
    void getBacklog(projectId)
      .then((b) => alive && setBacklogItems(b))
      .catch(() => undefined);
    void getDuplicates(projectId)
      .then((d) => alive && setDuplicateClusters(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [view, projectId, tasks]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [capacityRows, setCapacityRows] = useState<
    {
      userId: string;
      name: string;
      capacityHoursPerWeek: number | null;
      workloadHours: number;
      overAllocated: boolean;
      skills: string[];
    }[]
  >([]);

  const reload = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [active, archived] = await Promise.all([
        listTasks(projectId, { archived: "false" }),
        listTasks(projectId, { archived: "true" }),
      ]);
      setTasks([...active, ...archived]);
      void getCapacity(projectId)
        .then(setCapacityRows)
        .catch(() => undefined);
      void listSprints(projectId)
        .then(setSprints)
        .catch(() => undefined);
      void listAgentCalls(projectId)
        .then(setAgentCalls)
        .catch(() => undefined);
      void fetchProgressDashboard(projectId)
        .then(setProgress)
        .catch(() => undefined);
      void fetchRisks(projectId)
        .then(setRisks)
        .catch(() => undefined);
      void fetchImpacts(projectId)
        .then(setImpacts)
        .catch(() => undefined);
      void fetchNotifications(projectId)
        .then(setNotifications)
        .catch(() => undefined);
      void fetchNotificationPreferences(projectId)
        .then(setNotifPrefs)
        .catch(() => undefined);
      void fetchSavedTaskFilters(projectId)
        .then(setSavedFilters)
        .catch(() => undefined);
      void fetchIntegrations(projectId)
        .then(setIntegrations)
        .catch(() => undefined);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tasks");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!projectId || !burndownSprintId) return;
    void fetchSprintBurndown(projectId, burndownSprintId)
      .then(setBurndown)
      .catch(() => setBurndown(null));
  }, [projectId, burndownSprintId]);

  const handleRiskUpdate = async (
    riskKey: string,
    patch: { status?: "OPEN" | "ACKNOWLEDGED" | "RESOLVED"; ownerId?: string | null },
  ) => {
    if (!projectId) return;
    try {
      await patchRisk(projectId, riskKey, patch);
      void fetchRisks(projectId)
        .then(setRisks)
        .catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update risk");
    }
  };

  const refreshImpacts = () => {
    if (!projectId) return;
    void fetchImpacts(projectId)
      .then(setImpacts)
      .catch(() => undefined);
  };

  const handleSelectImpact = (impact: TaskChangeImpactDto) => {
    setSelectedImpactId(impact.id);
    const initial: Record<string, boolean> = {};
    for (const c of impact.report.proposedChanges) initial[c.changeId] = true;
    setCheckedChanges(initial);
  };

  const handleApproveImpact = async (impact: TaskChangeImpactDto) => {
    if (!projectId) return;
    const changeIds = impact.report.proposedChanges
      .filter((c) => checkedChanges[c.changeId])
      .map((c) => c.changeId);
    try {
      await approveImpactApi(projectId, impact.id, changeIds);
      setSelectedImpactId("");
      refreshImpacts();
      void reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve impact");
    }
  };

  const refreshNotifications = () => {
    if (!projectId) return;
    void fetchNotifications(projectId)
      .then(setNotifications)
      .catch(() => undefined);
  };

  const handleMarkNotificationRead = async (
    notificationId: string,
    entityKind: string,
    entityId: string,
  ) => {
    if (!projectId) return;
    try {
      await markNotificationReadApi(projectId, notificationId);
      refreshNotifications();
      if (entityKind === "task") setSelectedId(entityId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark notification read");
    }
  };

  const handleToggleNotifPref = async (kind: NotificationKind, enabled: boolean) => {
    if (!projectId) return;
    try {
      const updated = await updateNotificationPreferencesApi(projectId, {
        prefs: { [kind]: enabled },
      });
      setNotifPrefs(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update preferences");
    }
  };

  const handleLoadWeeklyReport = async () => {
    if (!projectId) return;
    try {
      setWeeklyReport(await fetchWeeklyReport(projectId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load weekly report");
    }
  };

  const handleBulkApply = async () => {
    if (!projectId) return;
    const tokens = bulkIdsText
      .split(/[,\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const taskIds = tokens
      .map(
        (tok) =>
          tasks.find((t) => t.id === tok || t.key.toLowerCase() === tok.toLowerCase())?.id ?? tok,
      )
      .filter(Boolean);
    if (taskIds.length === 0) {
      setBulkResult("Enter at least one task key or id.");
      return;
    }
    const patch: Record<string, unknown> = {};
    if (bulkPriority) patch.priority = bulkPriority;
    if (bulkStatus) patch.status = bulkStatus;
    if (Object.keys(patch).length === 0) {
      setBulkResult("Choose a priority or status to apply.");
      return;
    }
    try {
      const res = await bulkEditTasksApi(projectId, { taskIds, patch: patch as never });
      setBulkResult(`Updated ${res.updated} task(s).`);
      void reload();
    } catch (err) {
      setBulkResult(err instanceof Error ? err.message : "Bulk edit failed");
    }
  };

  const handleSaveCurrentFilter = async () => {
    if (!projectId || !saveFilterName.trim()) return;
    try {
      await createSavedTaskFilterApi(projectId, {
        name: saveFilterName.trim(),
        filter: { view, search: searchText, status: statusFilter },
      });
      setSaveFilterName("");
      void fetchSavedTaskFilters(projectId)
        .then(setSavedFilters)
        .catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save filter");
    }
  };

  const handleApplySavedFilter = (f: SavedTaskFilterDto) => {
    const viewVal = typeof f.filter.view === "string" ? f.filter.view : "";
    if (viewVal) setView(viewVal as typeof view);
    setSearchText(typeof f.filter.search === "string" ? f.filter.search : "");
    setStatusFilter(typeof f.filter.status === "string" ? f.filter.status : "");
  };

  const handleDeleteSavedFilter = async (filterId: string) => {
    if (!projectId) return;
    try {
      await deleteSavedTaskFilterApi(projectId, filterId);
      void fetchSavedTaskFilters(projectId)
        .then(setSavedFilters)
        .catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete filter");
    }
  };

  const handleExport = async (format: TaskExportFormat | "pdf") => {
    if (!projectId) return;
    try {
      const { blob, filename } = await downloadTaskExportApi(projectId, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename ?? `tasks.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setImportContent(text);
    if (file.name.toLowerCase().endsWith(".json")) setImportFormat("json");
    else if (file.name.toLowerCase().endsWith(".md")) setImportFormat("md");
    else setImportFormat("csv");
    setImportPreview(null);
    setImportResult(null);
  };

  const handleImportPreview = async () => {
    if (!projectId || !importContent.trim()) return;
    try {
      const preview = await previewTaskImportApi(projectId, {
        format: importFormat,
        content: importContent,
      });
      setImportPreview(preview);
      setImportResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import preview failed");
    }
  };

  const handleImportConfirm = async () => {
    if (!projectId || !importContent.trim()) return;
    try {
      const res = await confirmTaskImportApi(projectId, {
        format: importFormat,
        content: importContent,
      });
      setImportResult(`Created ${res.created} tasks`);
      void reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    }
  };

  const refreshIntegrations = () => {
    if (!projectId) return;
    void fetchIntegrations(projectId)
      .then(setIntegrations)
      .catch(() => undefined);
  };

  const handleCreateIntegration = async () => {
    if (!projectId || !integrationKey.trim()) return;
    try {
      await createIntegrationApi(projectId, {
        provider: integrationProvider,
        externalProjectKey: integrationKey.trim(),
      });
      setIntegrationKey("");
      refreshIntegrations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create integration");
    }
  };

  const handleTransitionIntegration = async (id: string, state: IntegrationState) => {
    if (!projectId) return;
    try {
      await updateIntegrationApi(projectId, id, { state });
      refreshIntegrations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update integration");
    }
  };

  const handleRejectImpact = async (impact: TaskChangeImpactDto) => {
    if (!projectId) return;
    try {
      await rejectImpactApi(projectId, impact.id);
      setSelectedImpactId("");
      refreshImpacts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject impact");
    }
  };

  const groups = useMemo(() => {
    const map = new Map<string, TaskDto[]>();
    for (const g of ["Epics", "Backlog", "Active", "Done", "Archived", "Sprints"]) map.set(g, []);
    for (const t of tasks) {
      map.get(groupOf(t))?.push(t);
      if (t.sprintId && !t.archivedAt) map.get("Sprints")?.push(t);
    }
    return map;
  }, [tasks]);

  const selected = tasks.find((t) => t.id === selectedId) ?? null;

  // 3.10.14: one canonical task list projected through shared filters into
  // every view. Sprint Board narrows to the ACTIVE sprint; My Tasks to me.
  const { data: session } = useSession();
  const meId = session?.user?.id ?? null;
  const activeSprint = sprints.find((s) => s.sprint.status === "ACTIVE") ?? null;
  const viewTasks = useMemo(
    () =>
      filterTasks(
        tasks.filter((t) => !t.archivedAt),
        {
          sprintId:
            view === "sprintboard"
              ? (activeSprint?.sprint.id ?? "__no-active-sprint__")
              : undefined,
          assigneeId: view === "mytasks" ? (meId ?? "__none__") : undefined,
          search: searchText.trim() ? searchText : undefined,
          statuses: statusFilter ? [statusFilter as TaskStatus] : undefined,
        },
      ),
    [tasks, view, activeSprint, meId, searchText, statusFilter],
  );
  const calGrouped = useMemo(() => groupTasksByDueDate(viewTasks), [viewTasks]);
  const calYear = calMonth.getFullYear();
  const calMon = calMonth.getMonth();
  const calFirstWeekday = new Date(calYear, calMon, 1).getDay();
  const calDaysInMonth = new Date(calYear, calMon + 1, 0).getDate();
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const timeline = useMemo(() => {
    const rows = viewTasks
      .map((t) => ({ task: t, range: taskTimelineRange(t) }))
      .filter((r) => r.range.kind !== "none");
    if (rows.length === 0) return null;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const r of rows) {
      const s = r.range.start ? Date.parse(r.range.start) : Number.POSITIVE_INFINITY;
      const e = r.range.end ? Date.parse(r.range.end) : Number.NEGATIVE_INFINITY;
      if (s < min) min = s;
      if (e > max) max = e;
    }
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
    return { rows, min, max };
  }, [viewTasks]);

  // 3.10.6: hierarchy depth (parent chain) + leaf rollups for the explorer.
  const depthById = useMemo(() => {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const depth = (t: TaskDto): number => {
      let d = 0;
      let cur: TaskDto | undefined = t;
      const seen = new Set<string>();
      while (cur?.parentId && !seen.has(cur.id)) {
        seen.add(cur.id);
        d += 1;
        cur = byId.get(cur.parentId);
      }
      return d;
    };
    return new Map(tasks.map((t) => [t.id, depth(t)]));
  }, [tasks]);

  const rollupFor = useCallback((taskId: string) => computeRollup(tasks, taskId), [tasks]);

  async function handleCreate(): Promise<void> {
    const text = title.trim();
    if (!text || !projectId || creating) return;
    setCreating(true);
    try {
      const created = await createTask(projectId, {
        title: text,
        kind: "TASK",
        type: "FEATURE_IMPLEMENTATION",
        priority: "MEDIUM",
        template: templateId || undefined,
      });
      setTasks((prev) => [...prev, created]);
      setTitle("");
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create task");
    } finally {
      setCreating(false);
    }
  }

  // 3.10.13: sprint lifecycle handlers. Responses are summaries; task
  // membership changes (assign/carryover) refresh via reload().
  async function handleCreateSprint(): Promise<void> {
    if (!projectId || !sprintName.trim() || !sprintStart || !sprintEnd) return;
    try {
      const created = await createSprint(projectId, {
        name: sprintName.trim(),
        goal: sprintGoal.trim() || undefined,
        startDate: new Date(`${sprintStart}T00:00:00.000Z`).toISOString(),
        endDate: new Date(`${sprintEnd}T00:00:00.000Z`).toISOString(),
        capacityHours: sprintCapacity.trim() ? Number(sprintCapacity) : undefined,
      });
      setSprints((prev) => [created, ...prev.filter((s) => s.sprint.id !== created.sprint.id)]);
      setSprintName("");
      setSprintGoal("");
      setSprintCapacity("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create sprint");
    }
  }

  async function handleSprintAction(
    sprintId: string,
    action: "start" | "complete" | "cancel",
  ): Promise<void> {
    if (!projectId) return;
    try {
      const updated =
        action === "start"
          ? await startSprint(projectId, sprintId)
          : action === "complete"
            ? await completeSprint(projectId, sprintId, {
                retrospective: retrospective.trim() || undefined,
              })
            : await cancelSprint(projectId, sprintId);
      setSprints((prev) => prev.map((s) => (s.sprint.id === updated.sprint.id ? updated : s)));
      if (action !== "start") setRetrospective("");
      setError(null);
      void reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sprint action failed");
    }
  }

  // 3.10.14: kanban drag-and-drop reuses the lifecycle transition endpoint,
  // so gates (3.10.7) apply identically in every view.
  async function handleRunAgent(): Promise<void> {
    if (!projectId || agentBusy) return;
    setAgentBusy(true);
    try {
      const input: Record<string, unknown> = {};
      if (agentTaskId) input.taskId = agentTaskId;
      const text = agentInput.trim();
      if (text) {
        input.title = text;
        input.requirementText = text;
        input.name = text;
      }
      if (agentCapacity.trim()) {
        const cap = Number(agentCapacity);
        if (!Number.isNaN(cap)) input.capacityHours = cap;
      }
      if (agentApproved) input.approved = true;
      if (agentTool === "task.propose_update") {
        input.patch = text ? { title: text } : { priority: "HIGH" };
      }
      const result = await invokeAgent(projectId, {
        tool: agentTool,
        mode: agentMode,
        input,
      });
      setAgentResult(result);
      setError(null);
      void listAgentCalls(projectId)
        .then(setAgentCalls)
        .catch(() => undefined);
      if (result.applied) void reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Agent run failed");
      void listAgentCalls(projectId)
        .then(setAgentCalls)
        .catch(() => undefined);
    } finally {
      setAgentBusy(false);
    }
  }

  async function handleBoardDrop(target: TaskStatus): Promise<void> {
    const id = boardDragId;
    setBoardDragId(null);
    if (!id) return;
    const task = tasks.find((t) => t.id === id);
    if (!task || task.status === target) return;
    try {
      const updated = await transitionTask(id, { toStatus: target, version: task.version });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move task");
      void reload();
    }
  }

  function renderCard(task: TaskDto): JSX.Element {
    return (
      <button
        key={task.id}
        type="button"
        draggable
        onDragStart={() => setBoardDragId(task.id)}
        data-testid={`task-card-${task.key}`}
        onClick={() => setSelectedId(task.id)}
        className={cn(
          "block w-full rounded border px-2 py-1.5 text-left text-sm",
          task.id === selectedId
            ? "border-neutral-500 bg-neutral-100 dark:bg-neutral-800"
            : "border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900",
        )}
      >
        <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
          {task.key}
        </span>{" "}
        {task.title}
        {task.verified ? (
          <span className="ml-2 rounded bg-emerald-100 px-1 text-xs text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
            verified
          </span>
        ) : null}
      </button>
    );
  }

  return (
    <div data-testid="execution-studio" className="flex min-h-0 flex-1 text-sm">
      {/* Execution Explorer */}
      <div className="w-56 shrink-0 overflow-y-auto border-r p-3" aria-label="Execution Explorer">
        <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
          EXECUTION EXPLORER
        </p>
        {["Epics", "Backlog", "Active", "Done", "Archived", "Sprints"].map((name) => (
          <div key={name} className="mt-3" data-testid={`explorer-group-${name.toLowerCase()}`}>
            <p className="font-medium">
              {name}{" "}
              <span style={{ color: "var(--muted)" }}>({groups.get(name)?.length ?? 0})</span>
            </p>
            <div className="mt-1 flex flex-col gap-1">
              {(groups.get(name) ?? []).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className="truncate rounded px-1 py-0.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                    {t.key}
                  </span>{" "}
                  {t.title}
                  {t.kind === "EPIC" && rollupFor(t.id).total > 0 ? (
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      {" "}
                      ({rollupFor(t.id).percent}%)
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Workbench */}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">Execution Studio</h2>
          <div className="ml-auto flex gap-1">
            <button
              type="button"
              data-testid="view-list"
              onClick={() => setView("list")}
              className={cn("rounded border px-2 py-1", view === "list" && "font-semibold")}
            >
              List
            </button>
            <button
              type="button"
              data-testid="view-board"
              onClick={() => setView("board")}
              className={cn("rounded border px-2 py-1", view === "board" && "font-semibold")}
            >
              Board
            </button>
            <button
              type="button"
              data-testid="view-backlog"
              onClick={() => setView("backlog")}
              className={cn("rounded border px-2 py-1", view === "backlog" && "font-semibold")}
            >
              Backlog
            </button>
            <button
              type="button"
              data-testid="view-calendar"
              onClick={() => setView("calendar")}
              className={cn("rounded border px-2 py-1", view === "calendar" && "font-semibold")}
            >
              Calendar
            </button>
            <button
              type="button"
              data-testid="view-timeline"
              onClick={() => setView("timeline")}
              className={cn("rounded border px-2 py-1", view === "timeline" && "font-semibold")}
            >
              Timeline
            </button>
            <button
              type="button"
              data-testid="view-sprint-board"
              onClick={() => setView("sprintboard")}
              className={cn("rounded border px-2 py-1", view === "sprintboard" && "font-semibold")}
            >
              Sprint Board
            </button>
            <button
              type="button"
              data-testid="view-my-tasks"
              onClick={() => setView("mytasks")}
              className={cn("rounded border px-2 py-1", view === "mytasks" && "font-semibold")}
            >
              My Tasks
            </button>
            <button
              type="button"
              data-testid="focus-mode-toggle"
              onClick={() => setFocusMode((v) => !v)}
              className={cn("rounded border px-2 py-1", focusMode && "font-semibold")}
            >
              Focus
            </button>
          </div>
        </div>

        {/* 3.10.16: deterministic progress & delivery intelligence. */}
        <div
          data-testid="progress-panel"
          className="mt-3 rounded border p-3"
          style={focusMode ? { display: "none" } : undefined}
        >
          <p className="font-medium">Progress</p>
          {progress ? (
            <div className="mt-2 space-y-2 text-sm">
              <div className="grid grid-cols-3 gap-2" data-testid="progress-kpis">
                <div className="rounded border p-2">
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Completion
                  </p>
                  <p data-testid="progress-completion">
                    {Math.round(progress.completionRate * 100)}% ({progress.doneTasks}/
                    {progress.totalTasks - progress.cancelledTasks})
                  </p>
                </div>
                <div className="rounded border p-2">
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Weighted
                  </p>
                  <p data-testid="progress-weighted">
                    {progress.weightedCompletionRate === null
                      ? "n/a"
                      : `${Math.round(progress.weightedCompletionRate * 100)}%`}
                  </p>
                </div>
                <div className="rounded border p-2">
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Remaining / WIP / Blocked
                  </p>
                  <p data-testid="progress-remaining">
                    {progress.remainingTasks} / {progress.wipTasks} / {progress.blockedTasks}
                  </p>
                </div>
                <div className="rounded border p-2">
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Cycle / Lead (avg h)
                  </p>
                  <p data-testid="progress-cycle">
                    {progress.avgCycleHours === null ? "n/a" : Math.round(progress.avgCycleHours)} /{" "}
                    {progress.avgLeadHours === null ? "n/a" : Math.round(progress.avgLeadHours)}
                  </p>
                </div>
                <div className="rounded border p-2">
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Est vs actual cycle
                  </p>
                  <p data-testid="progress-est-actual">
                    {Math.round(progress.estimatedHours)}h / {Math.round(progress.actualCycleHours)}
                    h
                  </p>
                </div>
                <div className="rounded border p-2">
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Throughput / week
                  </p>
                  <p data-testid="progress-throughput">
                    {progress.throughputPerWeek === null
                      ? "n/a"
                      : progress.throughputPerWeek.toFixed(1)}
                  </p>
                </div>
              </div>
              {progress.throughputByWeek.length > 0 ? (
                <div data-testid="progress-throughput-bars">
                  {progress.throughputByWeek.map((w) => (
                    <div key={w.weekStart} className="flex items-center gap-2">
                      <span className="w-24 shrink-0 text-xs">{w.weekStart}</span>
                      <span
                        className="inline-block h-3 bg-sky-500"
                        style={{ width: `${Math.max(2, w.count * 8)}px` }}
                      />
                      <span className="text-xs">{w.count}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              {progress.sprintProgress.length > 0 ? (
                <ul data-testid="progress-sprints" className="list-none space-y-0.5">
                  {progress.sprintProgress.map((s) => (
                    <li key={s.sprintId}>
                      Sprint {s.sprintId.slice(0, 8)}: {s.doneTasks}/{s.totalTasks} done (
                      {Math.round(s.progress * 100)}%)
                    </li>
                  ))}
                </ul>
              ) : null}
              {progress.epicProgress.length > 0 ? (
                <ul data-testid="progress-epics" className="list-none space-y-0.5">
                  {progress.epicProgress.map((e) => (
                    <li key={e.epicId}>
                      Epic {e.epicId.slice(0, 8)}: {e.done}/{e.total} ({e.percent}%)
                    </li>
                  ))}
                </ul>
              ) : null}
              <div>
                <label className="block">
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    Sprint burndown
                  </span>
                  <select
                    data-testid="progress-burndown-sprint"
                    value={burndownSprintId}
                    onChange={(e) => setBurndownSprintId(e.target.value)}
                    className="mt-0.5 rounded border px-2 py-1.5"
                  >
                    <option value="">Select sprint</option>
                    {sprints.map((s) => (
                      <option key={s.sprint.id} value={s.sprint.id}>
                        {s.sprint.name}
                      </option>
                    ))}
                  </select>
                </label>
                {burndown ? (
                  <div data-testid="progress-burndown" className="mt-1">
                    {burndown.series.map((pt) => (
                      <div key={pt.date} className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-xs">{pt.date}</span>
                        <span
                          className="inline-block h-3 bg-emerald-500"
                          style={{ width: `${Math.max(2, pt.remaining * 8)}px` }}
                        />
                        <span className="text-xs">
                          {pt.remaining} left ({Math.round(pt.remainingHours)}h)
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
              {progress.limitations.length > 0 ? (
                <p
                  data-testid="progress-limitations"
                  className="text-xs"
                  style={{ color: "var(--muted)" }}
                >
                  {progress.limitations.join(" ")}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
              No progress data yet.
            </p>
          )}
        </div>

        {/* 3.10.17: deterministic blocker & risk intelligence with ownership/review state. */}
        <div
          data-testid="risks-panel"
          className="mt-3 rounded border p-3"
          style={focusMode ? { display: "none" } : undefined}
        >
          <p className="font-medium">Risks</p>
          {risks.length === 0 ? (
            <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
              No risks detected.
            </p>
          ) : (
            <ul className="mt-2 list-none space-y-2">
              {risks.map((risk) => (
                <li
                  key={risk.riskKey}
                  data-testid="risk-row"
                  data-risk-key={risk.riskKey}
                  className="rounded border p-2 text-sm"
                >
                  <p>
                    <span
                      className="mr-1 inline-block rounded px-1 text-xs font-semibold"
                      style={{
                        background:
                          risk.severity === "CRITICAL"
                            ? "#dc2626"
                            : risk.severity === "HIGH"
                              ? "#ea580c"
                              : risk.severity === "MEDIUM"
                                ? "#ca8a04"
                                : "#65a30d",
                        color: "#fff",
                      }}
                    >
                      {risk.severity}
                    </span>
                    <span className="font-medium">{risk.title}</span>
                    <span className="ml-1 text-xs" style={{ color: "var(--muted)" }}>
                      ({risk.status}
                      {risk.ownerId ? " · owned" : ""})
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs">{risk.explanation}</p>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Mitigation: {risk.mitigation}
                  </p>
                  {risk.impactedTaskIds.length > 0 ? (
                    <p className="mt-0.5 text-xs">
                      Impacted:{" "}
                      {risk.impactedTaskIds.map((taskId) => {
                        const t = tasks.find((x) => x.id === taskId);
                        return (
                          <button
                            key={taskId}
                            type="button"
                            className="mr-1 underline"
                            onClick={() => setSelectedId(taskId)}
                          >
                            {t?.key ?? taskId.slice(0, 8)}
                          </button>
                        );
                      })}
                    </p>
                  ) : null}
                  <div className="mt-1 flex gap-1">
                    {risk.status === "OPEN" ? (
                      <button
                        type="button"
                        data-testid="risk-ack-button"
                        className="rounded border px-2 py-0.5 text-xs"
                        onClick={() =>
                          void handleRiskUpdate(risk.riskKey, { status: "ACKNOWLEDGED" })
                        }
                      >
                        Acknowledge
                      </button>
                    ) : null}
                    {risk.status !== "RESOLVED" ? (
                      <button
                        type="button"
                        data-testid="risk-resolve-button"
                        className="rounded border px-2 py-0.5 text-xs"
                        onClick={() => void handleRiskUpdate(risk.riskKey, { status: "RESOLVED" })}
                      >
                        Resolve
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 3.10.19: Living Tasks — requirement change impacts awaiting human approval. */}
        <div
          data-testid="living-panel"
          className="mt-3 rounded border p-3"
          style={focusMode ? { display: "none" } : undefined}
        >
          <p className="font-medium">Living Tasks — pending changes</p>
          {impacts.filter((i) => i.status === "PENDING").length === 0 ? (
            <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
              No pending requirement-change impacts.
            </p>
          ) : (
            <ul className="mt-2 list-none space-y-1">
              {impacts
                .filter((i) => i.status === "PENDING")
                .map((impact) => (
                  <li key={impact.id}>
                    <button
                      type="button"
                      data-testid="impact-row"
                      className={cn(
                        "w-full rounded border px-2 py-1 text-left text-sm",
                        impact.id === selectedImpactId && "font-semibold",
                      )}
                      onClick={() => handleSelectImpact(impact)}
                    >
                      “{impact.beforeText}” → “{impact.afterText}” (
                      {impact.report.proposedChanges.length} proposed change
                      {impact.report.proposedChanges.length === 1 ? "" : "s"})
                      {impact.report.consequences.activeSprintTaskIds.length > 0
                        ? " · ACTIVE sprint"
                        : ""}
                      {impact.report.consequences.milestoneIds.length > 0 ? " · milestone" : ""}
                    </button>
                  </li>
                ))}
            </ul>
          )}
          {(() => {
            const impact = impacts.find((i) => i.id === selectedImpactId && i.status === "PENDING");
            if (!impact) return null;
            return (
              <div
                data-testid="impact-detail"
                className="mt-2 space-y-2 rounded border p-2 text-sm"
              >
                <p>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    Before:{" "}
                  </span>
                  {impact.beforeText}
                </p>
                <p>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    After:{" "}
                  </span>
                  {impact.afterText}
                </p>
                {impact.report.removedTerms.length > 0 ? (
                  <p className="text-xs">
                    Removed terms: {impact.report.removedTerms.join(", ")} · Added:{" "}
                    {impact.report.addedTerms.join(", ") || "—"}
                  </p>
                ) : null}
                {impact.report.consequences.warnings.map((w) => (
                  <p key={w} className="text-xs" style={{ color: "#b45309" }}>
                    ⚠ {w}
                  </p>
                ))}
                {impact.report.proposedChanges.length === 0 ? (
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    No proposed task changes — nothing to apply.
                  </p>
                ) : (
                  <ul className="list-none space-y-1">
                    {impact.report.proposedChanges.map((change) => (
                      <li key={change.changeId} className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          data-testid="impact-change-checkbox"
                          data-change-id={change.changeId}
                          checked={!!checkedChanges[change.changeId]}
                          onChange={(e) =>
                            setCheckedChanges((prev) => ({
                              ...prev,
                              [change.changeId]: e.target.checked,
                            }))
                          }
                        />
                        <span className="text-xs">
                          <span className="font-medium">
                            {change.taskKey} {change.field}
                          </span>{" "}
                          ({change.tier}, confidence {Math.round(change.confidence * 100)}%)
                          {change.inActiveSprint ? " · ACTIVE sprint task" : ""}
                          <br />
                          <span style={{ color: "var(--muted)" }}>− {change.before}</span>
                          <br />+ {change.after}
                          <br />
                          <span style={{ color: "var(--muted)" }}>{change.rationale}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex gap-1">
                  <button
                    type="button"
                    data-testid="impact-approve-button"
                    className="rounded border px-2 py-1 text-xs font-medium"
                    onClick={() => void handleApproveImpact(impact)}
                  >
                    Approve selected
                  </button>
                  <button
                    type="button"
                    data-testid="impact-reject-button"
                    className="rounded border px-2 py-1 text-xs"
                    onClick={() => void handleRejectImpact(impact)}
                  >
                    Reject
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        {/* 3.10.20: in-app notifications inbox + preferences + derived weekly report. */}
        <div
          data-testid="notifications-panel"
          className="mt-3 rounded border p-3"
          style={focusMode ? { display: "none" } : undefined}
        >
          <p className="font-medium">
            Notifications{" "}
            <span
              data-testid="notifications-unread"
              className="text-xs"
              style={{ color: "var(--muted)" }}
            >
              ({notifications?.unreadCount ?? 0} unread)
            </span>
          </p>
          {notifications && notifications.items.length > 0 ? (
            <ul className="mt-2 list-none space-y-1">
              {notifications.items.slice(0, 10).map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    data-testid="notification-row"
                    className={cn(
                      "w-full rounded border px-2 py-1 text-left text-sm",
                      !n.readAt && "font-semibold",
                    )}
                    onClick={() => void handleMarkNotificationRead(n.id, n.entityKind, n.entityId)}
                  >
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      {n.kind} · {n.createdAt.slice(0, 16).replace("T", " ")}
                    </span>
                    <br />
                    {n.title}
                    {n.body ? <span style={{ color: "var(--muted)" }}> — {n.body}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
              No notifications yet.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="notifications-read-all"
              className="rounded border px-2 py-1 text-xs"
              onClick={() => {
                if (!projectId) return;
                void markAllNotificationsReadApi(projectId)
                  .then(() => refreshNotifications())
                  .catch(() => undefined);
              }}
            >
              Mark all read
            </button>
            <button
              type="button"
              data-testid="weekly-report-button"
              className="rounded border px-2 py-1 text-xs font-medium"
              onClick={() => void handleLoadWeeklyReport()}
            >
              Weekly report
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-3" data-testid="notif-prefs">
            {NOTIFICATION_KIND_VALUES.filter((k) => k !== "report.weekly").map((kind) => (
              <label key={kind} className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  data-testid={`pref-${kind}`}
                  checked={notifPrefs?.prefs[kind] !== false}
                  onChange={(e) => void handleToggleNotifPref(kind, e.target.checked)}
                />
                {kind}
              </label>
            ))}
          </div>
          {weeklyReport ? (
            <div data-testid="weekly-report" className="mt-2 rounded border p-2 text-sm">
              <p className="font-medium">{weeklyReport.summary}</p>
              <ul className="mt-1 list-disc pl-4 text-xs">
                {weeklyReport.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                Risks: {weeklyReport.risks.total} · Digest:{" "}
                {weeklyReport.digest.map((d) => `${d.kind}×${d.count}`).join(", ") || "empty"}
              </p>
            </div>
          ) : null}
        </div>

        {/* 3.10.21: bulk edit + saved filters. */}
        <div data-testid="bulk-panel" className="mt-3 rounded border p-3">
          <p className="font-medium">Bulk edit & saved filters</p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Task keys/ids (comma separated)
              </span>
              <input
                data-testid="bulk-ids"
                value={bulkIdsText}
                onChange={(e) => setBulkIdsText(e.target.value)}
                placeholder="TASK-001, TASK-002"
                className="mt-0.5 w-52 rounded border px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Priority
              </span>
              <select
                data-testid="bulk-priority"
                value={bulkPriority}
                onChange={(e) => setBulkPriority(e.target.value)}
                className="mt-0.5 rounded border px-2 py-1.5"
              >
                <option value="">—</option>
                {TASK_PRIORITY_VALUES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Status
              </span>
              <select
                data-testid="bulk-status"
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value)}
                className="mt-0.5 rounded border px-2 py-1.5"
              >
                <option value="">—</option>
                {TASK_STATUS_VALUES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              data-testid="bulk-apply-button"
              className="rounded border px-2 py-1.5 text-sm font-medium"
              onClick={() => void handleBulkApply()}
            >
              Apply
            </button>
          </div>
          {bulkResult ? (
            <p data-testid="bulk-result" className="mt-1 text-xs">
              {bulkResult}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Search
              </span>
              <input
                data-testid="filter-search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Title contains…"
                className="mt-0.5 w-40 rounded border px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Status
              </span>
              <select
                data-testid="filter-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="mt-0.5 rounded border px-2 py-1.5"
              >
                <option value="">All</option>
                {TASK_STATUS_VALUES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Filter name
              </span>
              <input
                data-testid="filter-name"
                value={saveFilterName}
                onChange={(e) => setSaveFilterName(e.target.value)}
                placeholder="My filter"
                className="mt-0.5 w-32 rounded border px-2 py-1.5"
              />
            </label>
            <button
              type="button"
              data-testid="filter-save-button"
              className="rounded border px-2 py-1.5 text-sm"
              onClick={() => void handleSaveCurrentFilter()}
            >
              Save filter
            </button>
          </div>
          {savedFilters.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1" data-testid="saved-filters">
              {savedFilters.map((f) => (
                <span
                  key={f.id}
                  className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs"
                >
                  <button
                    type="button"
                    data-testid="saved-filter-chip"
                    onClick={() => handleApplySavedFilter(f)}
                  >
                    {f.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete filter ${f.name}`}
                    onClick={() => void handleDeleteSavedFilter(f.id)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {/* 3.10.15: AI execution agent — ASK reads, PLAN proposes, AGENT drafts. */}
        <div
          data-testid="io-panel"
          className="mt-3 rounded border p-3"
          style={focusMode ? { display: "none" } : undefined}
        >
          <p className="font-medium">Import / Export &amp; Integrations</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {(["csv", "json", "md", "pdf"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                data-testid={`export-${fmt}`}
                className="rounded border px-2 py-1 text-xs"
                onClick={() => void handleExport(fmt)}
              >
                Export {fmt.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1">
            <input
              type="file"
              data-testid="import-file"
              accept=".csv,.json,.md,text/csv,application/json,text/markdown"
              onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
            />
            <select
              data-testid="import-format"
              value={importFormat}
              onChange={(e) => setImportFormat(e.target.value as TaskExportFormat)}
              className="rounded border px-2 py-1 text-xs"
            >
              {(["csv", "json", "md"] as TaskExportFormat[]).map((f) => (
                <option key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <textarea
            data-testid="import-content"
            value={importContent}
            onChange={(e) => setImportContent(e.target.value)}
            rows={4}
            placeholder="Paste CSV/JSON/MD rows here, or pick a file above"
            className="mt-1 w-full rounded border px-2 py-1 text-xs"
          />
          <button
            type="button"
            data-testid="import-preview-button"
            disabled={!importContent.trim()}
            className="mt-1 rounded border px-2 py-1 text-xs disabled:opacity-50"
            onClick={() => void handleImportPreview()}
          >
            Preview import
          </button>
          {importPreview ? (
            <div data-testid="import-preview" className="mt-1 text-xs">
              <p>
                {importPreview.validRows} valid of {importPreview.totalRows} rows
              </p>
              {importPreview.errors.map((e, i) => (
                <p key={`${e.row}-${i}`} data-testid="import-error">
                  Row {e.row}: {e.message}
                </p>
              ))}
              <ul className="mt-1 list-disc pl-4">
                {importPreview.rows.slice(0, 10).map((r, i) => (
                  <li key={`${r.title}-${i}`}>{r.title}</li>
                ))}
              </ul>
              <button
                type="button"
                data-testid="import-confirm-button"
                disabled={importPreview.errors.length > 0}
                className="mt-1 rounded border px-2 py-1 disabled:opacity-50"
                onClick={() => void handleImportConfirm()}
              >
                Confirm import
              </button>
            </div>
          ) : null}
          {importResult ? (
            <p data-testid="import-result" className="mt-1 text-xs">
              {importResult}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-1">
            <select
              data-testid="integration-provider"
              value={integrationProvider}
              onChange={(e) =>
                setIntegrationProvider(e.target.value as IntegrationContractDto["provider"])
              }
              className="rounded border px-2 py-1 text-xs"
            >
              {INTEGRATION_PROVIDER_VALUES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              data-testid="integration-key"
              value={integrationKey}
              onChange={(e) => setIntegrationKey(e.target.value)}
              placeholder="External project key"
              className="rounded border px-2 py-1 text-xs"
            />
            <button
              type="button"
              data-testid="integration-create"
              disabled={!integrationKey.trim()}
              className="rounded border px-2 py-1 text-xs disabled:opacity-50"
              onClick={() => void handleCreateIntegration()}
            >
              Add integration contract
            </button>
          </div>
          <ul data-testid="integrations-list" className="mt-2 flex flex-col gap-1 text-xs">
            {integrations.map((it) => (
              <li
                key={it.id}
                data-testid="integration-card"
                className="rounded bg-neutral-50 px-2 py-1 dark:bg-neutral-900"
              >
                <span>
                  {it.provider} · {it.externalProjectKey}
                </span>{" "}
                <span data-testid="integration-state" className="font-medium">
                  {it.state}
                </span>{" "}
                <span data-testid="integration-revision">rev {it.lastSyncedRevision ?? "—"}</span>{" "}
                {INTEGRATION_STATE_VALUES.filter(
                  (s) => s !== it.state && canTransitionIntegration(it.state, s),
                ).map((s) => (
                  <button
                    key={s}
                    type="button"
                    data-testid={`integration-transition-${s}`}
                    className="ml-1 rounded border px-1.5"
                    onClick={() => void handleTransitionIntegration(it.id, s)}
                  >
                    {s}
                  </button>
                ))}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            Contracts only — no live sync runs from here.
          </p>
        </div>

        <div
          data-testid="agent-panel"
          className="mt-3 rounded border p-3"
          style={focusMode ? { display: "none" } : undefined}
        >
          <p className="font-medium">Execution Agent</p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Mode
              </span>
              <select
                data-testid="agent-mode"
                value={agentMode}
                onChange={(e) => setAgentMode(e.target.value as ExecutionAgentMode)}
                className="mt-0.5 rounded border px-2 py-1.5"
              >
                {AGENT_MODE_VALUES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Tool
              </span>
              <select
                data-testid="agent-tool"
                value={agentTool}
                onChange={(e) => setAgentTool(e.target.value as ExecutionAgentTool)}
                className="mt-0.5 rounded border px-2 py-1.5"
              >
                {AGENT_TOOL_VALUES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Task
              </span>
              <select
                data-testid="agent-task-id"
                value={agentTaskId}
                onChange={(e) => setAgentTaskId(e.target.value)}
                className="mt-0.5 rounded border px-2 py-1.5"
              >
                <option value="">—</option>
                {tasks
                  .filter((t) => !t.archivedAt)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.key} — {t.title}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block flex-1">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Input (title / requirement / sprint name)
              </span>
              <input
                data-testid="agent-input"
                value={agentInput}
                onChange={(e) => setAgentInput(e.target.value)}
                className="mt-0.5 w-full rounded border px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Capacity (h)
              </span>
              <input
                data-testid="agent-capacity"
                type="number"
                min="0"
                step="any"
                value={agentCapacity}
                onChange={(e) => setAgentCapacity(e.target.value)}
                className="mt-0.5 w-24 rounded border px-2 py-1.5"
              />
            </label>
            <label className="flex items-center gap-1 pb-1.5 text-xs">
              <input
                type="checkbox"
                data-testid="agent-approved"
                checked={agentApproved}
                onChange={(e) => setAgentApproved(e.target.checked)}
              />
              I approve applying this change
            </label>
            <button
              type="button"
              data-testid="agent-run-button"
              disabled={agentBusy}
              onClick={() => void handleRunAgent()}
              className="rounded border px-3 py-1.5 font-medium disabled:opacity-50"
            >
              Run agent
            </button>
          </div>
          {agentResult ? (
            <div data-testid="agent-result" className="mt-2 rounded border px-2 py-1.5 text-xs">
              <p>
                {agentResult.summary}{" "}
                <span style={{ color: "var(--muted)" }}>
                  ({agentResult.tool} · {agentResult.mode} ·{" "}
                  {agentResult.applied ? "applied" : "not applied"})
                </span>
              </p>
              {agentResult.proposal ? (
                <p className="mt-1">
                  Proposal candidates: {agentResult.proposal.candidateKeys.join(", ") || "none"} ·{" "}
                  {agentResult.proposal.committedHours}h committed
                  {agentResult.proposal.risks.length
                    ? ` · Risks: ${agentResult.proposal.risks.join("; ")}`
                    : ""}
                </p>
              ) : null}
            </div>
          ) : null}
          {agentCalls.length > 0 ? (
            <ul data-testid="agent-history" className="mt-2 flex flex-col gap-0.5 text-xs">
              {agentCalls.slice(0, 8).map((c) => (
                <li key={c.id} style={{ color: "var(--muted)" }}>
                  {c.tool} · {c.mode} · {c.status} · {c.createdAt.slice(0, 16).replace("T", " ")}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {/* 3.10.13: optional sprint planning/lifecycle. */}
        <div data-testid="sprints-panel" className="mt-3 rounded border p-3">
          <p className="font-medium">Sprints</p>
          <form
            className="mt-2 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void handleCreateSprint();
            }}
          >
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Name
              </span>
              <input
                data-testid="sprint-name-input"
                value={sprintName}
                onChange={(e) => setSprintName(e.target.value)}
                className="mt-0.5 rounded border px-2 py-1.5"
              />
            </label>
            <label className="block flex-1">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Goal
              </span>
              <input
                data-testid="sprint-goal-input"
                value={sprintGoal}
                onChange={(e) => setSprintGoal(e.target.value)}
                className="mt-0.5 w-full rounded border px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Start
              </span>
              <input
                data-testid="sprint-start-date"
                type="date"
                value={sprintStart}
                onChange={(e) => setSprintStart(e.target.value)}
                className="mt-0.5 rounded border px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                End
              </span>
              <input
                data-testid="sprint-end-date"
                type="date"
                value={sprintEnd}
                onChange={(e) => setSprintEnd(e.target.value)}
                className="mt-0.5 rounded border px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Capacity (h)
              </span>
              <input
                data-testid="sprint-capacity-input"
                type="number"
                min="0"
                step="any"
                value={sprintCapacity}
                onChange={(e) => setSprintCapacity(e.target.value)}
                className="mt-0.5 w-24 rounded border px-2 py-1.5"
              />
            </label>
            <button
              type="submit"
              data-testid="sprint-create-button"
              disabled={!sprintName.trim() || !sprintStart || !sprintEnd}
              className="rounded border px-3 py-1.5 font-medium disabled:opacity-50"
            >
              Create sprint
            </button>
          </form>
          <div className="mt-2 flex flex-col gap-2">
            {sprints.map((s) => {
              const percent = Math.round(s.progress * 100);
              const sprintTasks = tasks.filter((t) => t.sprintId === s.sprint.id && !t.archivedAt);
              return (
                <div
                  key={s.sprint.id}
                  data-testid={`sprint-row-${s.sprint.id}`}
                  className="rounded border px-2 py-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{s.sprint.name}</span>
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-neutral-800">
                      {s.sprint.status}
                    </span>
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      {s.sprint.startDate.slice(0, 10)} → {s.sprint.endDate.slice(0, 10)}
                    </span>
                    <span className="text-xs">
                      {s.doneTasks}/{s.totalTasks} done · {s.committedHours}h committed
                      {s.sprint.capacityHours != null ? ` of ${s.sprint.capacityHours}h` : ""}
                    </span>
                    {s.sprint.status === "PLANNED" ? (
                      <button
                        type="button"
                        data-testid={`sprint-start-${s.sprint.id}`}
                        onClick={() => void handleSprintAction(s.sprint.id, "start")}
                        className="rounded border px-2 py-0.5 text-xs font-medium"
                      >
                        Start sprint
                      </button>
                    ) : null}
                    {s.sprint.status === "ACTIVE" ? (
                      <button
                        type="button"
                        data-testid={`sprint-complete-${s.sprint.id}`}
                        onClick={() => void handleSprintAction(s.sprint.id, "complete")}
                        className="rounded border px-2 py-0.5 text-xs font-medium"
                      >
                        Complete sprint
                      </button>
                    ) : null}
                    {s.sprint.status === "PLANNED" || s.sprint.status === "ACTIVE" ? (
                      <button
                        type="button"
                        data-testid={`sprint-cancel-${s.sprint.id}`}
                        onClick={() => void handleSprintAction(s.sprint.id, "cancel")}
                        className="rounded border px-2 py-0.5 text-xs"
                      >
                        Cancel
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-1 h-1.5 rounded bg-neutral-200 dark:bg-neutral-700">
                    <div
                      className="h-1.5 rounded bg-emerald-500"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  {s.sprint.goal ? (
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      Goal: {s.sprint.goal}
                    </p>
                  ) : null}
                  {s.sprint.retrospective ? (
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      Retrospective: {s.sprint.retrospective}
                    </p>
                  ) : null}
                  {sprintTasks.length > 0 ? (
                    <p className="mt-1 text-xs">{sprintTasks.map((t) => t.key).join(", ")}</p>
                  ) : null}
                </div>
              );
            })}
            {sprints.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>
                No sprints yet — sprints are optional; backlog and board work without them.
              </p>
            ) : null}
          </div>
          {sprints.some((s) => s.sprint.status === "ACTIVE") ? (
            <label className="mt-2 block">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Retrospective (saved when the active sprint completes)
              </span>
              <textarea
                data-testid="sprint-retrospective-input"
                value={retrospective}
                onChange={(e) => setRetrospective(e.target.value)}
                rows={2}
                className="mt-0.5 w-full rounded border px-2 py-1.5"
              />
            </label>
          ) : null}
        </div>

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreate();
          }}
        >
          <input
            data-testid="task-create-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="New task title…"
            aria-label="New task title"
            className="flex-1 rounded border px-2 py-1.5"
          />
          <select
            data-testid="task-template-select"
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            aria-label="Task template"
            className="rounded border px-2 py-1.5"
          >
            <option value="">No template</option>
            {TASK_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            data-testid="task-create-button"
            disabled={creating || !title.trim()}
            className="rounded border px-3 py-1.5 font-medium disabled:opacity-50"
          >
            Create task
          </button>
        </form>

        {/* 3.10.4: capture a task from an approved requirement. */}
        <div className="mt-2 flex gap-2">
          <select
            data-testid="capture-requirement-select"
            value={captureReqId}
            onChange={(e) => setCaptureReqId(e.target.value)}
            aria-label="Requirement to capture from"
            className="flex-1 rounded border px-2 py-1.5"
          >
            <option value="">Capture from requirement…</option>
            {requirements.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="capture-from-requirement-button"
            disabled={!captureReqId || !projectId}
            onClick={() => {
              void (async () => {
                try {
                  const created = await createTaskFromArtifact(projectId, {
                    sourceKind: "REQUIREMENT",
                    sourceId: captureReqId,
                    template: templateId || undefined,
                  });
                  setTasks((prev) => [...prev, created]);
                  setSelectedId(created.id);
                  setError(null);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Capture failed");
                }
              })();
            }}
            className="rounded border px-3 py-1.5 disabled:opacity-50"
          >
            Capture task
          </button>
        </div>

        {/* 3.10.5: AI decomposition preview-first panel. */}
        <div className="mt-4 rounded border p-3" data-testid="decompose-panel">
          <p className="font-medium">AI decomposition</p>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Preview proposes tasks from the selected requirement — nothing is created until you
            confirm. AI-invented owners/deadlines are stripped server-side.
          </p>
          <button
            type="button"
            data-testid="decompose-preview-button"
            disabled={!captureReqId || !projectId || decomposing}
            onClick={() => {
              void (async () => {
                setDecomposing(true);
                try {
                  const result = await decomposePreview(projectId, {
                    sourceKind: "REQUIREMENT",
                    sourceId: captureReqId,
                  });
                  setPreview(result);
                  setAcceptedIdx(
                    new Set(
                      result.proposals
                        .map((p, i) => (p.duplicateOfKey ? -1 : i))
                        .filter((i) => i >= 0),
                    ),
                  );
                  setError(null);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Decomposition failed");
                } finally {
                  setDecomposing(false);
                }
              })();
            }}
            className="mt-2 rounded border px-3 py-1.5 disabled:opacity-50"
          >
            Preview decomposition
          </button>

          {preview ? (
            <div data-testid="decompose-preview" className="mt-3">
              {preview.assumptions.length > 0 ? (
                <ul className="list-disc pl-5 text-xs" style={{ color: "var(--muted)" }}>
                  {preview.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-2 flex flex-col gap-1">
                {preview.proposals.map((p, i) => (
                  <label
                    key={i}
                    data-testid={`proposal-${i}`}
                    className="flex items-start gap-2 rounded border px-2 py-1"
                  >
                    <input
                      type="checkbox"
                      checked={acceptedIdx.has(i)}
                      disabled={!!p.duplicateOfKey}
                      onChange={(e) =>
                        setAcceptedIdx((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(i);
                          else next.delete(i);
                          return next;
                        })
                      }
                    />
                    <span>
                      {p.title}{" "}
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        {p.type} · {p.required ? "required" : "suggested"}
                        {p.uncertainEstimate ? " · estimate uncertain" : ""}
                        {p.duplicateOfKey ? ` · duplicate of ${p.duplicateOfKey}` : ""}
                      </span>
                      {p.notes.map((n, j) => (
                        <span key={j} className="block text-xs" style={{ color: "var(--muted)" }}>
                          {n}
                        </span>
                      ))}
                    </span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                data-testid="decompose-confirm-button"
                disabled={acceptedIdx.size === 0 || !projectId}
                onClick={() => {
                  void (async () => {
                    try {
                      const result = await decomposeConfirm(projectId, {
                        proposals: preview.proposals
                          .filter((_, i) => acceptedIdx.has(i))
                          .map((p) => ({
                            title: p.title,
                            type: p.type,
                            estimate: p.estimate,
                            acceptanceCriteria: p.acceptanceCriteria,
                            required: p.required,
                            sourceLinks: preview.sourceLink ? [preview.sourceLink] : undefined,
                          })),
                      });
                      setTasks((prev) => [...prev, ...result.created]);
                      setPreview(null);
                      setError(null);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Confirm failed");
                    }
                  })();
                }}
                className="mt-2 rounded border px-3 py-1.5 font-medium disabled:opacity-50"
              >
                Create {acceptedIdx.size} task{acceptedIdx.size === 1 ? "" : "s"}
              </button>
            </div>
          ) : null}
        </div>

        {/* 3.10.11: team capacity at a glance. */}
        {capacityRows.length > 0 ? (
          <div className="mt-4 rounded border p-3" data-testid="capacity-panel">
            <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
              TEAM CAPACITY (READY/IN_PROGRESS load)
            </p>
            <ul className="mt-1 flex flex-col gap-0.5 text-sm">
              {capacityRows.map((r) => (
                <li key={r.userId} data-testid={`capacity-${r.userId}`}>
                  {r.name}: {r.workloadHours}h
                  {r.capacityHoursPerWeek != null
                    ? ` of ${r.capacityHoursPerWeek}h`
                    : " (no capacity recorded)"}
                  {r.overAllocated ? <span className="text-red-600"> · over capacity</span> : null}
                  {r.skills.length ? (
                    <span style={{ color: "var(--muted)" }}> · {r.skills.join(", ")}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="mt-2 text-red-600">
            {error}
          </p>
        ) : null}
        {loading ? <p className="mt-4">Loading tasks…</p> : null}

        {!loading && view === "list" ? (
          <div data-testid="task-list" className="mt-4 flex flex-col gap-1">
            {viewTasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-2"
                style={{ paddingLeft: `${(depthById.get(t.id) ?? 0) * 18}px` }}
              >
                <div className="min-w-0 flex-1">{renderCard(t)}</div>
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  {t.status}
                </span>
              </div>
            ))}
            {viewTasks.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No tasks yet. Create the first one above.</p>
            ) : null}
          </div>
        ) : null}

        {!loading && (view === "board" || view === "sprintboard") ? (
          <div data-testid="task-board" className="mt-4 flex gap-3 overflow-x-auto">
            {BOARD_COLUMNS.map((status) => (
              <div
                key={status}
                data-testid={`board-column-${status}`}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => void handleBoardDrop(status)}
                className="w-52 shrink-0 rounded border p-2"
              >
                <p
                  className="text-xs font-semibold tracking-wide"
                  style={{ color: "var(--muted)" }}
                >
                  {status.replace("_", " ")}
                </p>
                <div className="mt-2 flex flex-col gap-1">
                  {viewTasks.filter((t) => t.status === status).map((t) => renderCard(t))}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {view === "sprintboard" && !activeSprint ? (
          <p className="mt-3" style={{ color: "var(--muted)" }}>
            No active sprint. Create a sprint above and start it to use the Sprint Board.
          </p>
        ) : null}

        {view === "calendar" ? (
          <div data-testid="calendar-view" className="mt-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="calendar-prev"
                className="rounded border px-2 py-1"
                onClick={() => setCalMonth(new Date(calYear, calMon - 1, 1))}
              >
                ‹
              </button>
              <p className="font-medium" data-testid="calendar-title">
                {calMonth.toLocaleString("en-US", { month: "long" })} {calYear}
              </p>
              <button
                type="button"
                data-testid="calendar-next"
                className="rounded border px-2 py-1"
                onClick={() => setCalMonth(new Date(calYear, calMon + 1, 1))}
              >
                ›
              </button>
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <p key={d} className="text-center text-xs" style={{ color: "var(--muted)" }}>
                  {d}
                </p>
              ))}
              {Array.from({ length: calFirstWeekday }, (_, i) => (
                <div key={`blank-${i}`} />
              ))}
              {Array.from({ length: calDaysInMonth }, (_, i) => {
                const dayNum = i + 1;
                const dayStr = `${calYear}-${pad2(calMon + 1)}-${pad2(dayNum)}`;
                const dayTasks = calGrouped.byDate.get(dayStr) ?? [];
                return (
                  <div
                    key={dayStr}
                    data-testid={`calendar-day-${dayStr}`}
                    className="min-h-16 rounded border p-1"
                  >
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      {dayNum}
                    </p>
                    <div className="mt-1 flex flex-col gap-0.5">
                      {dayTasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          data-testid={`calendar-task-${t.key}`}
                          onClick={() => setSelectedId(t.id)}
                          className="truncate rounded bg-emerald-100 px-1 py-0.5 text-left text-xs dark:bg-emerald-900"
                        >
                          {t.key} {t.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {calGrouped.undated.length > 0 ? (
              <div data-testid="calendar-undated" className="mt-3">
                <p className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                  No due date
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {calGrouped.undated.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`calendar-task-${t.key}`}
                      onClick={() => setSelectedId(t.id)}
                      className="rounded border px-2 py-0.5 text-xs"
                    >
                      {t.key} {t.title}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {view === "timeline" ? (
          <div data-testid="timeline-view" className="mt-4 flex w-full flex-col gap-1">
            {timeline === null ? (
              <p style={{ color: "var(--muted)" }}>
                No dated tasks yet. Add a start or due date to see the timeline.
              </p>
            ) : (
              timeline.rows.map(({ task: t, range }) => {
                const span = timeline.max - timeline.min;
                const left = ((Date.parse(range.start ?? "") - timeline.min) / span) * 100;
                const width =
                  range.kind === "span"
                    ? Math.max(
                        2,
                        ((Date.parse(range.end ?? "") - Date.parse(range.start ?? "")) / span) *
                          100,
                      )
                    : 0;
                const overdue =
                  !!t.dueDate && Date.parse(t.dueDate) < Date.now() && t.status !== "DONE";
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className="flex w-full items-center gap-2 text-left"
                  >
                    <span className="w-36 shrink-0 truncate text-xs">
                      <span className="font-mono" style={{ color: "var(--muted)" }}>
                        {t.key}
                      </span>{" "}
                      {t.title}
                    </span>
                    <span className="relative h-5 flex-1 rounded bg-neutral-100 dark:bg-neutral-800">
                      {range.kind === "span" ? (
                        <span
                          data-testid={`timeline-bar-${t.key}`}
                          className={`absolute top-1 h-3 rounded ${overdue ? "bg-red-400" : "bg-emerald-400"}`}
                          style={{ left: `${left}%`, width: `${width}%` }}
                        />
                      ) : (
                        <span
                          data-testid={`timeline-marker-${t.key}`}
                          className={`absolute top-1.5 h-2 w-2 rounded-full ${overdue ? "bg-red-400" : "bg-amber-500"}`}
                          style={{ left: `${left}%` }}
                        />
                      )}
                    </span>
                    <span className="w-24 shrink-0 text-xs" style={{ color: "var(--muted)" }}>
                      {(range.start ?? "").slice(0, 10)} → {(range.end ?? "").slice(0, 10)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        ) : null}

        {view === "mytasks" ? (
          <div data-testid="my-tasks-view" className="mt-4 flex flex-col gap-1">
            {viewTasks.map((t) => renderCard(t))}
            {viewTasks.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No tasks assigned to you.</p>
            ) : null}
          </div>
        ) : null}

        {view === "backlog" ? (
          <div data-testid="backlog-view" className="mt-4">
            <div className="flex items-center gap-2">
              <p className="font-medium">Backlog</p>
              <input
                data-testid="backlog-search"
                value={backlogSearch}
                onChange={(e) => setBacklogSearch(e.target.value)}
                placeholder="Filter backlog…"
                aria-label="Filter backlog"
                className="rounded border px-2 py-1 text-sm"
              />
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Drag rows to reorder. Not-ready tasks list their unmet Definition of Ready items.
              </span>
            </div>
            <ol className="mt-2 flex flex-col gap-1">
              {backlogItems
                .filter(
                  (e) =>
                    !backlogSearch.trim() ||
                    e.task.title.toLowerCase().includes(backlogSearch.trim().toLowerCase()),
                )
                .map((entry) => (
                  <li
                    key={entry.task.id}
                    data-testid={`backlog-row-${entry.task.key}`}
                    draggable
                    onDragStart={() => setDraggedId(entry.task.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (!draggedId || draggedId === entry.task.id || !projectId) return;
                      const from = backlogItems.findIndex((x) => x.task.id === draggedId);
                      const to = backlogItems.findIndex((x) => x.task.id === entry.task.id);
                      if (from < 0 || to < 0) return;
                      const next = [...backlogItems];
                      const [moved] = next.splice(from, 1);
                      next.splice(to, 0, moved!);
                      setBacklogItems(next);
                      void reorderTasks(projectId, {
                        orderedIds: next.map((x) => x.task.id),
                      }).catch(() => {
                        void getBacklog(projectId)
                          .then(setBacklogItems)
                          .catch(() => undefined);
                      });
                    }}
                    className="flex cursor-grab items-center gap-2 rounded border px-2 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(entry.task.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                        {entry.task.key}
                      </span>{" "}
                      {entry.task.title}
                    </button>
                    {entry.readiness.ready ? (
                      <span className="rounded bg-emerald-100 px-1 text-xs text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                        Ready
                      </span>
                    ) : (
                      <span className="text-xs text-amber-600">
                        Not ready: {entry.readiness.unmet.join("; ")}
                      </span>
                    )}
                  </li>
                ))}
            </ol>
            {backlogItems.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No backlog tasks.</p>
            ) : null}
            {duplicateClusters.length > 0 ? (
              <div className="mt-4" data-testid="duplicate-clusters">
                <p className="font-medium">Possible duplicates</p>
                <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                  {duplicateClusters.map((c) => (
                    <li key={c.normalizedTitle}>
                      “{c.normalizedTitle}”: {c.tasks.map((t) => t.key).join(", ")}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {selected ? (
          <TaskEditorPanel
            key={`${selected.id}:${selected.version}`}
            task={selected}
            allTasks={tasks}
            sprints={sprints}
            workspaceId={ide.workspaceId}
            onSaved={(updated) =>
              setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
            }
            onArchived={(updated) =>
              setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
            }
            onReload={async () => {
              const fresh = await getTask(selected.id);
              setTasks((prev) => prev.map((t) => (t.id === fresh.id ? fresh : t)));
            }}
            onSelectTask={setSelectedId}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * 3.10.8: task editor / detail workspace.
 * All fields + source links + comments + activity. Save sends the optimistic
 * version; a 409 surfaces a reload action instead of silently overwriting.
 * Status changes go through the lifecycle endpoint (3.10.7 gates apply).
 * Sprint field (3.10.13) assigns the task to an optional sprint.
 */
function TaskEditorPanel({
  task,
  allTasks,
  sprints,
  workspaceId,
  onSaved,
  onArchived,
  onReload,
  onSelectTask,
}: {
  task: TaskDto;
  allTasks: TaskDto[];
  sprints: SprintSummaryDto[];
  workspaceId: string;
  onSaved: (task: TaskDto) => void;
  onArchived: (task: TaskDto) => void;
  onReload: () => Promise<void>;
  onSelectTask?: (id: string) => void;
}): JSX.Element {
  const ide = useIde();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [type, setType] = useState<TaskDto["type"]>(task.type);
  const [priority, setPriority] = useState<TaskDto["priority"]>(task.priority);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [cancelReason, setCancelReason] = useState("");
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? "");
  const [parentId, setParentId] = useState(task.parentId ?? "");
  const [estimateValue, setEstimateValue] = useState(
    task.estimateValue != null ? String(task.estimateValue) : "",
  );
  const [estimateUnit, setEstimateUnit] = useState<EstimateUnit>(task.estimateUnit);
  const [estimateUncertain, setEstimateUncertain] = useState(task.estimateUncertain);
  const [dueDate, setDueDate] = useState(task.dueDate ? task.dueDate.slice(0, 10) : "");
  const [startDate, setStartDate] = useState(task.startDate ? task.startDate.slice(0, 10) : "");
  const [sprintId, setSprintId] = useState(task.sprintId ?? "");
  const [criteriaText, setCriteriaText] = useState(task.acceptanceCriteria.join("\n"));
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [verifications, setVerifications] = useState<TaskVerificationDto[]>([]);
  const [verMethod, setVerMethod] = useState<VerificationMethod>("MANUAL_REVIEW");
  const [verResult, setVerResult] = useState<TaskVerificationResult>("PENDING");
  const [verEvidence, setVerEvidence] = useState("");
  const [verReviewer, setVerReviewer] = useState("");
  const [suggestions, setSuggestions] = useState<AssignmentSuggestion[]>([]);
  const [deps, setDeps] = useState<TaskDependencyDto[]>([]);
  const [depTargetId, setDepTargetId] = useState("");
  const [depDirection, setDepDirection] = useState<
    "BLOCKS" | "BLOCKED_BY" | "RELATES_TO" | "DUPLICATES" | "SUPERSEDES"
  >("BLOCKED_BY");
  const [trace, setTrace] = useState<TaskTrace | null>(null);
  const [comments, setComments] = useState<TaskCommentDto[]>([]);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [mentionTarget, setMentionTarget] = useState("");
  const [attachments, setAttachments] = useState<TaskAttachmentDto[]>([]);
  const [attachName, setAttachName] = useState("");
  const [attachMime, setAttachMime] = useState("text/plain");
  const [attachSize, setAttachSize] = useState("1024");
  const [brief, setBrief] = useState<TaskBrief | null>(null);
  const [activity, setActivity] = useState<TaskActivityDto[]>([]);
  const [commentText, setCommentText] = useState("");
  const [linkKind, setLinkKind] = useState<TaskSourceKind>("REQUIREMENT");
  const [linkId, setLinkId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (workspaceId) {
      void apiFetch<MemberDto[]>(`/workspaces/${workspaceId}/members`)
        .then((m) => alive && setMembers(m))
        .catch(() => undefined);
    }
    void listTaskComments(task.id)
      .then((c) => alive && setComments(c))
      .catch(() => undefined);
    void listAttachments(task.id)
      .then((a) => alive && setAttachments(a))
      .catch(() => undefined);
    void listVerifications(task.id)
      .then((v) => alive && setVerifications(v))
      .catch(() => undefined);
    void listDependencies(task.id)
      .then((d) => alive && setDeps(d))
      .catch(() => undefined);
    void getAssignmentSuggestions(task.id)
      .then((s) => alive && setSuggestions(s))
      .catch(() => undefined);
    void getTaskHistory(task.id)
      .then((h) => alive && setActivity(h))
      .catch(() => undefined);
    void fetchTaskTrace(task.id)
      .then((t) => alive && setTrace(t))
      .catch(() => alive && setTrace(null));
    return () => {
      alive = false;
    };
  }, [task.id, workspaceId]);

  // Valid parent kinds for this task's kind (client-side convenience; the
  // server revalidates on save).
  const parentOptions = allTasks.filter((t) => {
    if (t.id === task.id) return false;
    if (task.kind === "EPIC") return false;
    if (task.kind === "TASK") return t.kind === "EPIC";
    return t.kind === "TASK";
  });

  async function handleSave(): Promise<void> {
    setSaving(true);
    setError(null);
    setSavedNote(null);
    setConflict(false);
    try {
      const parsedEstimate = estimateValue.trim() === "" ? undefined : Number(estimateValue);
      const updated = await updateTask(task.id, {
        title: title.trim() || task.title,
        description,
        type,
        priority,
        kind: task.kind,
        assigneeId: assigneeId || null,
        parentId: parentId || null,
        estimate:
          parsedEstimate == null || Number.isNaN(parsedEstimate)
            ? { unit: estimateUnit, uncertain: estimateUncertain }
            : { value: parsedEstimate, unit: estimateUnit, uncertain: estimateUncertain },
        dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`).toISOString() : undefined,
        clearDueDate: !dueDate && !!task.dueDate,
        startDate: startDate ? new Date(`${startDate}T00:00:00.000Z`).toISOString() : undefined,
        clearStartDate: !startDate && !!task.startDate,
        sprintId: sprintId || null,
        acceptanceCriteria: criteriaText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        version: task.version,
      });
      let current = updated;
      if (status !== task.status) {
        try {
          current = await transitionTask(task.id, {
            toStatus: status,
            version: updated.version,
            reason: cancelReason || undefined,
          });
        } catch (err) {
          setError(
            `Fields saved, but status change was rejected: ${err instanceof Error ? err.message : "transition failed"}`,
          );
          onSaved(updated);
          return;
        }
      }
      onSaved(current);
      setSavedNote(`Saved ${current.key} (v${current.version}).`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Save failed";
      setError(message);
      if (/modified by someone else/i.test(message) || /\b409\b/.test(message)) {
        setConflict(true);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAddComment(): Promise<void> {
    const text = commentText.trim();
    if (!text) return;
    try {
      const created = await addTaskComment(task.id, {
        body: text,
        ...(replyToId ? { parentId: replyToId } : {}),
      });
      setComments((prev) => [...prev, created]);
      setCommentText("");
      setReplyToId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add comment");
    }
  }

  async function handleAddAttachment(): Promise<void> {
    if (!attachName.trim()) return;
    try {
      const created = await createAttachmentApi(task.id, {
        fileName: attachName.trim(),
        mimeType: attachMime.trim() || "application/octet-stream",
        sizeBytes: Math.max(0, Number(attachSize) || 0),
      });
      setAttachments((prev) => [...prev, created]);
      setAttachName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add attachment");
    }
  }

  async function handleDeleteAttachment(attachmentId: string): Promise<void> {
    try {
      await deleteAttachmentApi(task.id, attachmentId);
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove attachment");
    }
  }

  async function handleGenerateBrief(): Promise<void> {
    try {
      setBrief(await generateTaskBriefApi(task.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate brief");
    }
  }

  return (
    <section aria-label="Task editor" data-testid="task-editor" className="mt-6 rounded border p-3">
      <div className="flex items-center gap-2">
        <p className="font-medium">
          {task.key} — {task.kind}
          {task.verified ? " · VERIFIED" : " · not verified"}
        </p>
        <span className="ml-auto flex gap-1">
          {!task.archivedAt ? (
            <button
              type="button"
              data-testid="task-archive-button"
              onClick={() => {
                void archiveTask(task.id)
                  .then(onArchived)
                  .catch((err: unknown) =>
                    setError(err instanceof Error ? err.message : "Archive failed"),
                  );
              }}
              className="rounded border px-2 py-1 text-xs"
            >
              Archive
            </button>
          ) : null}
        </span>
      </div>

      {/* 3.10.18: "Why this exists" traceability — Brain chain, read-only. */}
      <div data-testid="trace-panel" className="mt-3 rounded border p-3">
        <p className="font-medium">Why this exists</p>
        {trace ? (
          <div className="mt-1 space-y-1 text-sm">
            {trace.requirement ? (
              <p data-testid="trace-requirement">
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Requirement:{" "}
                </span>
                {trace.requirement.title} — {trace.requirement.statement}
              </p>
            ) : (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                No linked requirement.
              </p>
            )}
            {trace.requirement ? (
              <button
                type="button"
                data-testid="task-open-in-graph"
                onClick={() =>
                  trace.requirement &&
                  openEntityInGraph(ide, trace.requirement.id, "Task Management")
                }
                className="mt-1 rounded border px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Open in Impact Graph
              </button>
            ) : null}
            {trace.decision ? (
              <p data-testid="trace-decision">
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Decision:{" "}
                </span>
                {trace.decision.title} → {trace.decision.choice}
                {trace.decision.rationale ? ` (${trace.decision.rationale})` : ""}
              </p>
            ) : null}
            {trace.milestone ? (
              <p data-testid="trace-milestone">
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Milestone:{" "}
                </span>
                {trace.milestone.title} — {Math.round(trace.milestone.progress * 100)}% (
                {trace.milestone.doneTasks}/{trace.milestone.totalTasks} tasks done)
              </p>
            ) : null}
            {trace.roadmapItem ? (
              <p data-testid="trace-roadmap">
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Roadmap item:{" "}
                </span>
                {trace.roadmapItem.title}
              </p>
            ) : null}
            <p data-testid="trace-verifications" className="text-xs">
              Verification: {trace.verifications.passed} passed · {trace.verifications.pending}{" "}
              pending · {trace.verifications.failed} failed (of {trace.verifications.total})
            </p>
            {trace.downstream.length > 0 ? (
              <p data-testid="trace-downstream" className="text-xs">
                Delay affects:{" "}
                {trace.downstream.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className="mr-1 underline"
                    onClick={() => onSelectTask?.(d.id)}
                  >
                    {d.key}
                  </button>
                ))}
              </p>
            ) : (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                No downstream dependents.
              </p>
            )}
            {trace.rationale ? (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Rationale: {trace.rationale}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            No traceability data.
          </p>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="col-span-2 block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Title
          </span>
          <input
            data-testid="editor-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          />
        </label>
        <label className="col-span-2 block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Description
          </span>
          <textarea
            data-testid="editor-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          />
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Type
          </span>
          <select
            data-testid="editor-type"
            value={type}
            onChange={(e) => setType(e.target.value as TaskDto["type"])}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          >
            {TASK_TYPE_VALUES.map((t) => (
              <option key={t} value={t}>
                {t.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Priority
          </span>
          <select
            data-testid="editor-priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskDto["priority"])}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          >
            {TASK_PRIORITY_VALUES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Status
          </span>
          <select
            data-testid="editor-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus)}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          >
            {TASK_STATUS_VALUES.map((s) => {
              const allowed =
                s === task.status || isValidTransition(DEFAULT_TASK_WORKFLOW, task.status, s);
              return (
                <option key={s} value={s} disabled={!allowed}>
                  {s.replace("_", " ")}
                  {allowed ? "" : " (not allowed)"}
                </option>
              );
            })}
          </select>
        </label>
        {status === "CANCELLED" ? (
          <label className="block">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Cancellation reason (required)
            </span>
            <input
              data-testid="editor-cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="mt-0.5 w-full rounded border px-2 py-1.5"
            />
          </label>
        ) : null}
        <label className="block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Assignee
          </span>
          <select
            data-testid="editor-assignee"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          >
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name} ({m.email})
              </option>
            ))}
          </select>
        </label>
        {suggestions.length > 0 ? (
          <div className="col-span-2" data-testid="assignment-suggestions">
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Suggested (recorded skills + capacity only — you choose):
            </p>
            <ul className="mt-1 flex flex-col gap-1">
              {suggestions.slice(0, 3).map((s) => {
                const member = members.find((m) => m.userId === s.userId);
                return (
                  <li key={s.userId}>
                    <button
                      type="button"
                      data-testid={`suggestion-${s.userId}`}
                      onClick={() => setAssigneeId(s.userId)}
                      className="rounded border px-2 py-1 text-left text-xs"
                    >
                      {member?.name ?? s.userId} (score {s.score})
                      {s.reasons.length ? ` — ${s.reasons.join("; ")}` : ""}
                      {s.missingInfo.length ? ` · missing: ${s.missingInfo.join("; ")}` : ""}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        <label className="block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Parent / Epic
          </span>
          <select
            data-testid="editor-parent"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          >
            <option value="">None</option>
            {parentOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.key} — {t.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Sprint
          </span>
          <select
            data-testid="editor-sprint"
            value={sprintId}
            onChange={(e) => setSprintId(e.target.value)}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          >
            <option value="">None (backlog)</option>
            {sprints.map((s) => (
              <option key={s.sprint.id} value={s.sprint.id}>
                {s.sprint.name} ({s.sprint.status})
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <label className="block flex-1">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Estimate
            </span>
            <input
              data-testid="editor-estimate"
              type="number"
              min="0"
              step="any"
              value={estimateValue}
              onChange={(e) => setEstimateValue(e.target.value)}
              className="mt-0.5 w-full rounded border px-2 py-1.5"
            />
          </label>
          <select
            data-testid="editor-estimate-unit"
            value={estimateUnit}
            onChange={(e) => setEstimateUnit(e.target.value as EstimateUnit)}
            className="rounded border px-2 py-1.5"
          >
            {ESTIMATE_UNIT_VALUES.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 pb-1.5 text-xs">
            <input
              type="checkbox"
              checked={estimateUncertain}
              onChange={(e) => setEstimateUncertain(e.target.checked)}
            />
            uncertain
          </label>
        </div>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Due date
          </span>
          <input
            data-testid="editor-due-date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          />
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Start date
          </span>
          <input
            data-testid="editor-start-date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          />
        </label>
        <label className="col-span-2 block">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Acceptance criteria (one per line)
          </span>
          <textarea
            data-testid="editor-criteria"
            value={criteriaText}
            onChange={(e) => setCriteriaText(e.target.value)}
            rows={3}
            className="mt-0.5 w-full rounded border px-2 py-1.5"
          />
        </label>
      </div>

      <div className="mt-3">
        <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
          SOURCE LINKS
        </p>
        <ul className="mt-1 flex flex-col gap-1">
          {task.sourceLinks.map((l) => (
            <li key={`${l.kind}:${l.id}`} className="flex items-center gap-2 text-sm">
              <span className="rounded border px-1 text-xs">{l.kind}</span>
              <span className="min-w-0 flex-1 truncate">{l.label ?? l.id}</span>
              <button
                type="button"
                data-testid={`unlink-${l.kind}-${l.id}`}
                onClick={() => {
                  void unlinkTaskSource(task.id, l)
                    .then(onSaved)
                    .catch((err: unknown) =>
                      setError(err instanceof Error ? err.message : "Unlink failed"),
                    );
                }}
                className="rounded border px-1.5 text-xs"
              >
                Unlink
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-1">
          <select
            data-testid="editor-link-kind"
            value={linkKind}
            onChange={(e) => setLinkKind(e.target.value as TaskSourceKind)}
            className="rounded border px-2 py-1"
          >
            {TASK_SOURCE_KIND_VALUES.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <input
            data-testid="editor-link-id"
            value={linkId}
            onChange={(e) => setLinkId(e.target.value)}
            placeholder="Source id"
            className="flex-1 rounded border px-2 py-1"
          />
          <button
            type="button"
            data-testid="editor-link-add"
            disabled={!linkId.trim()}
            onClick={() => {
              void linkTaskSource(task.id, { kind: linkKind, id: linkId.trim() })
                .then((updated) => {
                  onSaved(updated);
                  setLinkId("");
                })
                .catch((err: unknown) =>
                  setError(err instanceof Error ? err.message : "Link failed"),
                );
            }}
            className="rounded border px-2 py-1 disabled:opacity-50"
          >
            Link
          </button>
        </div>
      </div>

      {/* 3.10.21: context (parent epic / sprint) + AI task brief + attachments. */}
      <div className="mt-4" data-testid="editor-context">
        <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
          CONTEXT
        </p>
        <p className="mt-1 text-xs">
          {(() => {
            const parent = task.parentId ? allTasks.find((t) => t.id === task.parentId) : undefined;
            const sprint = task.sprintId
              ? sprints.find((s) => s.sprint.id === task.sprintId)
              : undefined;
            return (
              <>
                {parent ? (
                  <>
                    Epic/parent: {parent.key} — {parent.title} ·{" "}
                  </>
                ) : null}
                {sprint ? (
                  <>
                    Sprint: {sprint.sprint.name} ({sprint.sprint.status}) ·{" "}
                  </>
                ) : null}
                Links: {task.sourceLinks.length}
              </>
            );
          })()}
        </p>
        <button
          type="button"
          data-testid="brief-generate"
          className="mt-1 rounded border px-2 py-1 text-xs"
          onClick={() => void handleGenerateBrief()}
        >
          Generate brief
        </button>
        {brief ? (
          <div data-testid="brief-panel" className="mt-1 rounded border p-2 text-xs">
            <p className="font-medium">{brief.summary}</p>
            <ul className="mt-1 list-disc pl-4">
              {brief.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div className="mt-4" data-testid="editor-attachments">
        <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
          ATTACHMENTS
        </p>
        <ul className="mt-1 flex flex-col gap-1">
          {attachments.map((a) => (
            <li
              key={a.id}
              data-testid="attachment-row"
              className="flex items-center gap-2 rounded bg-neutral-50 px-2 py-1 text-xs dark:bg-neutral-900"
            >
              <span>
                {a.fileName} ({a.mimeType}, {a.sizeBytes}B)
              </span>
              <button
                type="button"
                data-testid="attachment-delete"
                className="ml-auto rounded border px-1.5"
                onClick={() => void handleDeleteAttachment(a.id)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-1 flex flex-wrap gap-1">
          <input
            data-testid="attachment-name"
            value={attachName}
            onChange={(e) => setAttachName(e.target.value)}
            placeholder="file-name.txt"
            className="rounded border px-2 py-1 text-xs"
          />
          <input
            data-testid="attachment-mime"
            value={attachMime}
            onChange={(e) => setAttachMime(e.target.value)}
            className="w-36 rounded border px-2 py-1 text-xs"
          />
          <input
            data-testid="attachment-size"
            value={attachSize}
            onChange={(e) => setAttachSize(e.target.value)}
            inputMode="numeric"
            className="w-20 rounded border px-2 py-1 text-xs"
          />
          <button
            type="button"
            data-testid="attachment-add-button"
            disabled={!attachName.trim()}
            className="rounded border px-2 py-1 text-xs disabled:opacity-50"
            onClick={() => void handleAddAttachment()}
          >
            Attach
          </button>
        </div>
      </div>

      <div className="mt-4">
        <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
          COMMENTS
        </p>
        <ul className="mt-1 flex flex-col gap-1" data-testid="editor-comments">
          {buildThreads(comments).map((thread) => (
            <li key={thread.comment.id}>
              <div className="rounded bg-neutral-50 px-2 py-1 dark:bg-neutral-900">
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  {new Date(thread.comment.createdAt).toLocaleString()}
                </span>{" "}
                {thread.comment.body}{" "}
                <button
                  type="button"
                  data-testid="comment-reply"
                  className="rounded border px-1.5 text-xs"
                  onClick={() => setReplyToId(thread.comment.id)}
                >
                  Reply
                </button>
              </div>
              {thread.replies.map((r) => (
                <div
                  key={r.id}
                  className="ml-4 mt-1 rounded bg-neutral-50 px-2 py-1 dark:bg-neutral-900"
                  data-testid="comment-reply-row"
                >
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    {new Date(r.createdAt).toLocaleString()}
                  </span>{" "}
                  {r.body}{" "}
                  <button
                    type="button"
                    data-testid="comment-reply"
                    className="rounded border px-1.5 text-xs"
                    onClick={() => setReplyToId(thread.comment.id)}
                  >
                    Reply
                  </button>
                </div>
              ))}
            </li>
          ))}
        </ul>
        {replyToId ? (
          <p className="mt-1 text-xs">
            Replying…{" "}
            <button type="button" className="underline" onClick={() => setReplyToId(null)}>
              cancel
            </button>
          </p>
        ) : null}
        <div className="mt-1 flex flex-wrap gap-1">
          <select
            data-testid="comment-mention-target"
            value={mentionTarget}
            onChange={(e) => setMentionTarget(e.target.value)}
            className="rounded border px-2 py-1 text-xs"
          >
            <option value="">Mention…</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="comment-mention-insert"
            disabled={!mentionTarget}
            className="rounded border px-2 py-1 text-xs disabled:opacity-50"
            onClick={() => {
              setCommentText(
                (prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}@${mentionTarget} `,
              );
            }}
          >
            Insert mention
          </button>
        </div>
        <div className="mt-1 flex gap-1">
          <input
            data-testid="editor-comment-input"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Add a comment…"
            className="flex-1 rounded border px-2 py-1"
          />
          <button
            type="button"
            data-testid="editor-comment-add"
            disabled={!commentText.trim()}
            onClick={() => void handleAddComment()}
            className="rounded border px-2 py-1 disabled:opacity-50"
          >
            Comment
          </button>
        </div>
      </div>

      <div className="mt-4">
        <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
          ACTIVITY
        </p>
        <ul
          className="mt-1 flex flex-col gap-0.5 text-xs"
          data-testid="editor-activity"
          style={{ color: "var(--muted)" }}
        >
          {activity
            .slice()
            .reverse()
            .map((a) => {
              const before = (a.beforeJson ?? {}) as Record<string, unknown>;
              const after = (a.afterJson ?? {}) as Record<string, unknown>;
              const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
                (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
              );
              return (
                <li key={a.id}>
                  {new Date(a.createdAt).toLocaleString()} — {a.action}
                  {keys.length > 0 ? (
                    <span data-testid="activity-diff">
                      {" "}
                      ·{" "}
                      {keys.map((k) => (
                        <span key={k}>
                          {k}: {JSON.stringify(before[k] ?? null)} →{" "}
                          {JSON.stringify(after[k] ?? null)}{" "}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </li>
              );
            })}
        </ul>
      </div>

      {/* 3.10.9: verification records. DONE ≠ VERIFIED — evidence is recorded, never inferred. */}
      <div className="mt-4" data-testid="verification-panel">
        <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
          VERIFICATION {task.verified ? "· VERIFIED" : "· not verified"}
        </p>
        <ul className="mt-1 flex flex-col gap-1">
          {verifications.map((v) => (
            <li key={v.id} className="rounded bg-neutral-50 px-2 py-1 dark:bg-neutral-900">
              <span className="text-xs font-medium">{v.result}</span>{" "}
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                {v.method} · {new Date(v.createdAt).toLocaleString()}
              </span>
              <span className="block text-sm">{v.evidence}</span>
              {v.criteriaSnapshot.length > 0 ? (
                <span className="block text-xs" style={{ color: "var(--muted)" }}>
                  Criteria: {v.criteriaSnapshot.join("; ")}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <select
            data-testid="verification-method"
            value={verMethod}
            onChange={(e) => setVerMethod(e.target.value as VerificationMethod)}
            className="rounded border px-2 py-1"
          >
            {VERIFICATION_METHOD_VALUES.map((m) => (
              <option key={m} value={m}>
                {m.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          <select
            data-testid="verification-result"
            value={verResult}
            onChange={(e) => setVerResult(e.target.value as TaskVerificationResult)}
            className="rounded border px-2 py-1"
          >
            {TASK_VERIFICATION_RESULT_VALUES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            data-testid="verification-reviewer"
            value={verReviewer}
            onChange={(e) => setVerReviewer(e.target.value)}
            className="rounded border px-2 py-1"
          >
            <option value="">Reviewer (required for WAIVED)</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </select>
          <input
            data-testid="verification-evidence"
            value={verEvidence}
            onChange={(e) => setVerEvidence(e.target.value)}
            placeholder="Evidence (link, test result, note…)"
            className="rounded border px-2 py-1"
          />
        </div>
        <button
          type="button"
          data-testid="verification-record-button"
          disabled={!verEvidence.trim()}
          onClick={() => {
            void createVerification(task.id, {
              method: verMethod,
              result: verResult,
              evidence: verEvidence.trim(),
              reviewerId: verReviewer || undefined,
            })
              .then(async (created) => {
                setVerifications((prev) => [...prev, created]);
                setVerEvidence("");
                setError(null);
                await onReload();
              })
              .catch((err: unknown) =>
                setError(err instanceof Error ? err.message : "Could not record verification"),
              );
          }}
          className="mt-2 rounded border px-2 py-1 disabled:opacity-50"
        >
          Record verification
        </button>
      </div>

      {/* 3.10.10: dependencies + advisory blocked propagation (never auto-status). */}
      <div className="mt-4" data-testid="dependencies-panel">
        <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
          DEPENDENCIES
        </p>
        {(() => {
          const statusById = new Map(allTasks.map((t) => [t.id, t.status]));
          const blockers = upstreamBlockers(deps, task.id).filter(
            (id) => statusById.get(id) === "BLOCKED",
          );
          return blockers.length > 0 ? (
            <p role="alert" className="mt-1 text-sm text-amber-600">
              Advisory: blocked by{" "}
              {blockers.map((id) => allTasks.find((t) => t.id === id)?.key ?? id).join(", ")} —
              status is not changed automatically.
            </p>
          ) : null;
        })()}
        <ul className="mt-1 flex flex-col gap-1">
          {deps.map((d) => {
            const otherId = d.fromTaskId === task.id ? d.toTaskId : d.fromTaskId;
            const other = allTasks.find((t) => t.id === otherId);
            const label =
              d.type === "BLOCKS"
                ? d.fromTaskId === task.id
                  ? `Blocks ${other?.key ?? otherId}`
                  : `Blocked by ${other?.key ?? otherId}`
                : `${d.type.replaceAll("_", " ")} ${other?.key ?? otherId}`;
            return (
              <li key={d.id} className="flex items-center gap-2 text-sm">
                <span className="flex-1">
                  {label}
                  {other ? ` — ${other.title}` : ""}
                </span>
                <button
                  type="button"
                  data-testid={`dep-remove-${d.id}`}
                  onClick={() => {
                    void removeDependency(task.id, d.id)
                      .then(() => setDeps((prev) => prev.filter((x) => x.id !== d.id)))
                      .catch((err: unknown) =>
                        setError(
                          err instanceof Error ? err.message : "Could not remove dependency",
                        ),
                      );
                  }}
                  className="rounded border px-1.5 text-xs"
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex flex-wrap gap-1">
          <select
            data-testid="dep-direction"
            value={depDirection}
            onChange={(e) => setDepDirection(e.target.value as typeof depDirection)}
            className="rounded border px-2 py-1"
          >
            <option value="BLOCKED_BY">Blocked by</option>
            <option value="BLOCKS">Blocks</option>
            <option value="RELATES_TO">Relates to</option>
            <option value="DUPLICATES">Duplicates</option>
            <option value="SUPERSEDES">Supersedes</option>
          </select>
          <select
            data-testid="dep-target"
            value={depTargetId}
            onChange={(e) => setDepTargetId(e.target.value)}
            className="flex-1 rounded border px-2 py-1"
          >
            <option value="">Select task…</option>
            {allTasks
              .filter((t) => t.id !== task.id && !t.archivedAt)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.key} — {t.title}
                </option>
              ))}
          </select>
          <button
            type="button"
            data-testid="dep-add-button"
            disabled={!depTargetId}
            onClick={() => {
              void (async () => {
                try {
                  const created =
                    depDirection === "BLOCKED_BY"
                      ? await createDependency(depTargetId, { toTaskId: task.id, type: "BLOCKS" })
                      : await createDependency(task.id, {
                          toTaskId: depTargetId,
                          type: depDirection,
                        });
                  setDeps((prev) => [...prev, created]);
                  setDepTargetId("");
                  setError(null);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not add dependency");
                }
              })();
            }}
            className="rounded border px-2 py-1 disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-red-600">
          {error}
          {conflict ? (
            <>
              {" "}
              <button
                type="button"
                data-testid="editor-reload"
                onClick={() => void onReload()}
                className="rounded border px-2 py-0.5 text-xs"
              >
                Reload latest
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {savedNote ? <p className="mt-2 text-emerald-600">{savedNote}</p> : null}

      <button
        type="button"
        data-testid="editor-save"
        disabled={saving}
        onClick={() => void handleSave()}
        className="mt-3 rounded border px-3 py-1.5 font-medium disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save changes"}
      </button>
    </section>
  );
}
