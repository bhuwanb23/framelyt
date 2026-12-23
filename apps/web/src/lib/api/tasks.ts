import type {
  AddSprintTasksRequest,
  AgentInvokeRequest,
  AgentInvokeResult,
  BulkMoveRequest,
  ExecutionAgentCallDto,
  CompleteSprintRequest,
  CreateFromArtifactRequest,
  CreateSprintRequest,
  SprintSummaryDto,
  UpdateSprintRequest,
  CreateTaskRequest,
  CreateDependencyRequest,
  AssignmentSuggestion,
  CreateVerificationRequest,
  ReadinessResult,
  DecomposeConfirmRequest,
  DecomposePreviewRequest,
  ReorderBacklogRequest,
  TaskDecompositionProposal,
  TaskActivityDto,
  TaskCommentDto,
  TaskDto,
  TaskDependencyDto,
  TaskSourceLink,
  TaskVerificationDto,
  TransitionTaskRequest,
  UpdateTaskRequest,
  ProgressDashboard,
  SprintBurndown,
  TaskRiskDto,
  UpdateTaskRiskRequest,
  TaskTrace,
  TaskChangeImpactDto,
  AnalyzeImpactRequest,
  NotificationDto,
  NotificationList,
  NotificationPreferences,
  UpdateNotificationPreferencesRequest,
  WeeklyReport,
  CreateTaskCommentRequest,
  TaskAttachmentDto,
  CreateAttachmentRequest,
  BulkEditResult,
  BulkEditRequest,
  SavedTaskFilterDto,
  CreateSavedTaskFilterRequest,
  TaskBrief,
  TaskExportFormat,
  TaskImportRequest,
  TaskImportPreview,
  IntegrationContractDto,
  CreateIntegrationContractRequest,
  UpdateIntegrationContractRequest,
} from "@onesource/shared";
import { apiFetch, apiFetchBlob } from "../api-client";

/** Stage 3.10: Execution Studio API client (native tasks). */

export function createTask(projectId: string, input: CreateTaskRequest): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/projects/${projectId}/tasks`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createTaskFromArtifact(
  projectId: string,
  input: CreateFromArtifactRequest,
): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/projects/${projectId}/tasks/from-artifact`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface DecompositionPreview {
  proposals: TaskDecompositionProposal[];
  assumptions: string[];
  sourceLink: TaskSourceLink | null;
}

export function decomposePreview(
  projectId: string,
  input: DecomposePreviewRequest,
): Promise<DecompositionPreview> {
  return apiFetch<DecompositionPreview>(`/projects/${projectId}/tasks/decompose-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function decomposeConfirm(
  projectId: string,
  input: DecomposeConfirmRequest,
): Promise<{ created: TaskDto[]; skippedDuplicates: string[] }> {
  return apiFetch<{ created: TaskDto[]; skippedDuplicates: string[] }>(
    `/projects/${projectId}/tasks/decompose`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function bulkMoveTasks(projectId: string, input: BulkMoveRequest): Promise<TaskDto[]> {
  return apiFetch<TaskDto[]>(`/projects/${projectId}/tasks/bulk-move`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function reorderTasks(projectId: string, input: ReorderBacklogRequest): Promise<TaskDto[]> {
  return apiFetch<TaskDto[]>(`/projects/${projectId}/tasks/reorder`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listTasks(
  projectId: string,
  params: { status?: string; kind?: string; archived?: string; parentId?: string } = {},
): Promise<TaskDto[]> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== "") as [string, string][],
  ).toString();
  return apiFetch<TaskDto[]>(`/projects/${projectId}/tasks${qs ? `?${qs}` : ""}`);
}

export function getTask(taskId: string): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/tasks/${taskId}`);
}

export function updateTask(taskId: string, input: UpdateTaskRequest): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function transitionTask(taskId: string, input: TransitionTaskRequest): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/tasks/${taskId}/transition`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function archiveTask(taskId: string): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/tasks/${taskId}/archive`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function restoreTask(taskId: string): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/tasks/${taskId}/restore`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function linkTaskSource(taskId: string, link: TaskSourceLink): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/tasks/${taskId}/source-links`, {
    method: "POST",
    body: JSON.stringify(link),
  });
}

export function unlinkTaskSource(taskId: string, link: TaskSourceLink): Promise<TaskDto> {
  return apiFetch<TaskDto>(`/tasks/${taskId}/source-links`, {
    method: "DELETE",
    body: JSON.stringify(link),
  });
}

export function getTaskHistory(taskId: string): Promise<TaskActivityDto[]> {
  return apiFetch<TaskActivityDto[]>(`/tasks/${taskId}/history`);
}

export function listDependencies(taskId: string): Promise<TaskDependencyDto[]> {
  return apiFetch<TaskDependencyDto[]>(`/tasks/${taskId}/dependencies`);
}

export function createDependency(
  fromTaskId: string,
  input: CreateDependencyRequest,
): Promise<TaskDependencyDto> {
  return apiFetch<TaskDependencyDto>(`/tasks/${fromTaskId}/dependencies`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function removeDependency(
  fromTaskId: string,
  dependencyId: string,
): Promise<{ removed: boolean }> {
  return apiFetch<{ removed: boolean }>(`/tasks/${fromTaskId}/dependencies/${dependencyId}`, {
    method: "DELETE",
  });
}

export function getDependencyGraph(projectId: string): Promise<{
  edges: TaskDependencyDto[];
  advisoryBlocked: { taskId: string; blockedBy: string[] }[];
}> {
  return apiFetch(`/projects/${projectId}/tasks/dependency-graph`);
}

export interface MemberCapacityRow {
  userId: string;
  name: string;
  email: string;
  capacityHoursPerWeek: number | null;
  workloadHours: number;
  assignedActiveCount: number;
  overAllocated: boolean;
  skills: string[];
  unavailableDays: string[];
}

export function getCapacity(projectId: string): Promise<MemberCapacityRow[]> {
  return apiFetch<MemberCapacityRow[]>(`/projects/${projectId}/tasks/capacity`);
}

export function getAssignmentSuggestions(
  taskId: string,
  skills?: string[],
): Promise<AssignmentSuggestion[]> {
  const qs = skills?.length ? `?skills=${encodeURIComponent(skills.join(","))}` : "";
  return apiFetch<AssignmentSuggestion[]>(`/tasks/${taskId}/assignment-suggestions${qs}`);
}

export function upsertMemberProfile(
  projectId: string,
  memberUserId: string,
  input: { capacityHoursPerWeek?: number | null; skills?: string[]; unavailableDays?: string[] },
): Promise<unknown> {
  return apiFetch(`/projects/${projectId}/tasks/member-profiles/${memberUserId}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export interface BacklogEntry {
  task: TaskDto;
  readiness: ReadinessResult;
}

export function getBacklog(projectId: string): Promise<BacklogEntry[]> {
  return apiFetch<BacklogEntry[]>(`/projects/${projectId}/tasks/backlog`);
}

export function getDuplicates(
  projectId: string,
): Promise<{ normalizedTitle: string; tasks: { id: string; key: string; title: string }[] }[]> {
  return apiFetch(`/projects/${projectId}/tasks/duplicates`);
}

export function listVerifications(taskId: string): Promise<TaskVerificationDto[]> {
  return apiFetch<TaskVerificationDto[]>(`/tasks/${taskId}/verifications`);
}

export function createVerification(
  taskId: string,
  input: CreateVerificationRequest,
): Promise<TaskVerificationDto> {
  return apiFetch<TaskVerificationDto>(`/tasks/${taskId}/verifications`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listTaskComments(taskId: string): Promise<TaskCommentDto[]> {
  return apiFetch<TaskCommentDto[]>(`/tasks/${taskId}/comments`);
}

export function addTaskComment(
  taskId: string,
  input: string | CreateTaskCommentRequest,
): Promise<TaskCommentDto> {
  return apiFetch<TaskCommentDto>(`/tasks/${taskId}/comments`, {
    method: "POST",
    body: JSON.stringify(typeof input === "string" ? { body: input } : input),
  });
}

export function listAttachments(taskId: string): Promise<TaskAttachmentDto[]> {
  return apiFetch<TaskAttachmentDto[]>(`/tasks/${taskId}/attachments`);
}

export function createAttachment(
  taskId: string,
  input: CreateAttachmentRequest,
): Promise<TaskAttachmentDto> {
  return apiFetch<TaskAttachmentDto>(`/tasks/${taskId}/attachments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteAttachment(taskId: string, attachmentId: string): Promise<TaskAttachmentDto> {
  return apiFetch<TaskAttachmentDto>(`/tasks/${taskId}/attachments/${attachmentId}`, {
    method: "DELETE",
  });
}

export function bulkEditTasks(projectId: string, input: BulkEditRequest): Promise<BulkEditResult> {
  return apiFetch<BulkEditResult>(`/projects/${projectId}/tasks/bulk-edit`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listSavedTaskFilters(projectId: string): Promise<SavedTaskFilterDto[]> {
  return apiFetch<SavedTaskFilterDto[]>(`/projects/${projectId}/tasks/filters`);
}

export function createSavedTaskFilter(
  projectId: string,
  input: CreateSavedTaskFilterRequest,
): Promise<SavedTaskFilterDto> {
  return apiFetch<SavedTaskFilterDto>(`/projects/${projectId}/tasks/filters`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteSavedTaskFilter(
  projectId: string,
  filterId: string,
): Promise<SavedTaskFilterDto> {
  return apiFetch<SavedTaskFilterDto>(`/projects/${projectId}/tasks/filters/${filterId}`, {
    method: "DELETE",
  });
}

export function generateTaskBrief(taskId: string): Promise<TaskBrief> {
  return apiFetch<TaskBrief>(`/tasks/${taskId}/brief`, { method: "POST" });
}

// --- Sprints (3.10.13) ------------------------------------------------------

export function createSprint(
  projectId: string,
  input: CreateSprintRequest,
): Promise<SprintSummaryDto> {
  return apiFetch<SprintSummaryDto>(`/projects/${projectId}/tasks/sprints`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listSprints(projectId: string): Promise<SprintSummaryDto[]> {
  return apiFetch<SprintSummaryDto[]>(`/projects/${projectId}/tasks/sprints`);
}

export function getSprint(projectId: string, sprintId: string): Promise<SprintSummaryDto> {
  return apiFetch<SprintSummaryDto>(`/projects/${projectId}/tasks/sprints/${sprintId}`);
}

export function updateSprint(
  projectId: string,
  sprintId: string,
  input: UpdateSprintRequest,
): Promise<SprintSummaryDto> {
  return apiFetch<SprintSummaryDto>(`/projects/${projectId}/tasks/sprints/${sprintId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function startSprint(projectId: string, sprintId: string): Promise<SprintSummaryDto> {
  return apiFetch<SprintSummaryDto>(`/projects/${projectId}/tasks/sprints/${sprintId}/start`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function completeSprint(
  projectId: string,
  sprintId: string,
  input: CompleteSprintRequest,
): Promise<SprintSummaryDto> {
  return apiFetch<SprintSummaryDto>(`/projects/${projectId}/tasks/sprints/${sprintId}/complete`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function cancelSprint(projectId: string, sprintId: string): Promise<SprintSummaryDto> {
  return apiFetch<SprintSummaryDto>(`/projects/${projectId}/tasks/sprints/${sprintId}/cancel`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function addTasksToSprint(
  projectId: string,
  sprintId: string,
  input: AddSprintTasksRequest,
): Promise<SprintSummaryDto> {
  return apiFetch<SprintSummaryDto>(`/projects/${projectId}/tasks/sprints/${sprintId}/tasks`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function removeTasksFromSprint(
  projectId: string,
  sprintId: string,
  input: AddSprintTasksRequest,
): Promise<SprintSummaryDto> {
  return apiFetch<SprintSummaryDto>(
    `/projects/${projectId}/tasks/sprints/${sprintId}/remove-tasks`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

// --- AI execution agent (3.10.15) -------------------------------------------

export function invokeAgent(
  projectId: string,
  input: AgentInvokeRequest,
): Promise<AgentInvokeResult> {
  return apiFetch<AgentInvokeResult>(`/projects/${projectId}/tasks/agent/invoke`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listAgentCalls(projectId: string): Promise<ExecutionAgentCallDto[]> {
  return apiFetch<ExecutionAgentCallDto[]>(`/projects/${projectId}/tasks/agent/calls`);
}

export function getProgressDashboard(projectId: string): Promise<ProgressDashboard> {
  return apiFetch<ProgressDashboard>(`/projects/${projectId}/tasks/progress`);
}

export function getSprintBurndown(projectId: string, sprintId: string): Promise<SprintBurndown> {
  return apiFetch<SprintBurndown>(`/projects/${projectId}/tasks/progress/sprints/${sprintId}`);
}

export function getTaskTrace(taskId: string): Promise<TaskTrace> {
  return apiFetch<TaskTrace>(`/tasks/${taskId}/trace`);
}

export function listImpacts(projectId: string): Promise<TaskChangeImpactDto[]> {
  return apiFetch<TaskChangeImpactDto[]>(`/projects/${projectId}/tasks/impacts`);
}

export function analyzeImpact(
  projectId: string,
  input: AnalyzeImpactRequest,
): Promise<TaskChangeImpactDto | null> {
  return apiFetch<TaskChangeImpactDto | null>(`/projects/${projectId}/tasks/impacts/analyze`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function approveImpact(
  projectId: string,
  impactId: string,
  changeIds: string[],
): Promise<TaskChangeImpactDto> {
  return apiFetch<TaskChangeImpactDto>(`/projects/${projectId}/tasks/impacts/${impactId}/approve`, {
    method: "POST",
    body: JSON.stringify({ changeIds }),
  });
}

export function rejectImpact(projectId: string, impactId: string): Promise<TaskChangeImpactDto> {
  return apiFetch<TaskChangeImpactDto>(`/projects/${projectId}/tasks/impacts/${impactId}/reject`, {
    method: "POST",
  });
}

export function listNotifications(projectId: string): Promise<NotificationList> {
  return apiFetch<NotificationList>(`/projects/${projectId}/tasks/notifications`);
}

export function markNotificationRead(
  projectId: string,
  notificationId: string,
): Promise<NotificationDto> {
  return apiFetch<NotificationDto>(
    `/projects/${projectId}/tasks/notifications/${notificationId}/read`,
    { method: "POST" },
  );
}

export function markAllNotificationsRead(projectId: string): Promise<{ updated: number }> {
  return apiFetch<{ updated: number }>(`/projects/${projectId}/tasks/notifications/read-all`, {
    method: "POST",
  });
}

export function getNotificationPreferences(projectId: string): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>(`/projects/${projectId}/tasks/notification-preferences`);
}

export function updateNotificationPreferences(
  projectId: string,
  input: UpdateNotificationPreferencesRequest,
): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>(
    `/projects/${projectId}/tasks/notification-preferences`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  );
}

export function getWeeklyReport(projectId: string): Promise<WeeklyReport> {
  return apiFetch<WeeklyReport>(`/projects/${projectId}/tasks/reports/weekly`);
}

export function downloadTaskExport(
  projectId: string,
  format: TaskExportFormat | "pdf",
): Promise<{ blob: Blob; filename: string | null }> {
  const path =
    format === "pdf"
      ? `/projects/${projectId}/tasks/export.pdf`
      : `/projects/${projectId}/tasks/export?format=${format}`;
  return apiFetchBlob(path);
}

export function previewTaskImport(
  projectId: string,
  input: TaskImportRequest,
): Promise<TaskImportPreview> {
  return apiFetch<TaskImportPreview>(`/projects/${projectId}/tasks/import/preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function confirmTaskImport(
  projectId: string,
  input: TaskImportRequest,
): Promise<{ created: number; taskIds: string[] }> {
  return apiFetch<{ created: number; taskIds: string[] }>(
    `/projects/${projectId}/tasks/import/confirm`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function listIntegrations(projectId: string): Promise<IntegrationContractDto[]> {
  return apiFetch<IntegrationContractDto[]>(`/projects/${projectId}/integrations`);
}

export function createIntegration(
  projectId: string,
  input: CreateIntegrationContractRequest,
): Promise<IntegrationContractDto> {
  return apiFetch<IntegrationContractDto>(`/projects/${projectId}/integrations`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateIntegration(
  projectId: string,
  id: string,
  input: UpdateIntegrationContractRequest,
): Promise<IntegrationContractDto> {
  return apiFetch<IntegrationContractDto>(`/projects/${projectId}/integrations/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function getRisks(projectId: string): Promise<TaskRiskDto[]> {
  return apiFetch<TaskRiskDto[]>(`/projects/${projectId}/tasks/risks`);
}

export function updateRisk(
  projectId: string,
  riskKey: string,
  input: UpdateTaskRiskRequest,
): Promise<TaskRiskDto> {
  return apiFetch<TaskRiskDto>(
    `/projects/${projectId}/tasks/risks/${encodeURIComponent(riskKey)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}
