import type {
  CreateFromArtifactRequest,
  CreateTaskRequest,
  TaskActivityDto,
  TaskCommentDto,
  TaskDto,
  TaskSourceLink,
  TransitionTaskRequest,
  UpdateTaskRequest,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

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

export function listTaskComments(taskId: string): Promise<TaskCommentDto[]> {
  return apiFetch<TaskCommentDto[]>(`/tasks/${taskId}/comments`);
}

export function addTaskComment(taskId: string, body: string): Promise<TaskCommentDto> {
  return apiFetch<TaskCommentDto>(`/tasks/${taskId}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}
