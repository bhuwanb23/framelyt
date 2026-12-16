import type { ApprovalDto, ApprovalHistoryEventDto } from "@onesource/shared";
import { apiFetch } from "../api-client";

/**
 * 3.2.11: approval client for in-panel diff review. Same Stage 2 endpoints
 * the Overview workflow uses — no parallel approval engine.
 */

export function getApproval(approvalId: string): Promise<ApprovalDto> {
  return apiFetch<ApprovalDto>(`/approvals/${approvalId}`);
}

export function listApprovals(projectId: string): Promise<ApprovalDto[]> {
  return apiFetch<ApprovalDto[]>(`/projects/${projectId}/approvals`);
}

export function getApprovalHistory(approvalId: string): Promise<ApprovalHistoryEventDto[]> {
  return apiFetch<ApprovalHistoryEventDto[]>(`/approvals/${approvalId}/history`);
}

export function submitApproval(approvalId: string): Promise<ApprovalDto> {
  return apiFetch<ApprovalDto>(`/approvals/${approvalId}/submit`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function approveApproval(
  approvalId: string,
  expectedBaseVersion: number,
  note?: string,
): Promise<ApprovalDto> {
  return apiFetch<ApprovalDto>(`/approvals/${approvalId}/approve`, {
    method: "POST",
    body: JSON.stringify({
      expectedBaseVersion,
      ...(note?.trim() ? { note: note.trim() } : {}),
    }),
  });
}

export function applyApproval(approvalId: string): Promise<ApprovalDto> {
  return apiFetch<ApprovalDto>(`/approvals/${approvalId}/apply`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function rejectApproval(approvalId: string, note?: string): Promise<ApprovalDto> {
  return apiFetch<ApprovalDto>(`/approvals/${approvalId}/reject`, {
    method: "POST",
    body: JSON.stringify(note?.trim() ? { note: note.trim() } : {}),
  });
}

export function requestRevisionApproval(approvalId: string, note?: string): Promise<ApprovalDto> {
  return apiFetch<ApprovalDto>(`/approvals/${approvalId}/request-revision`, {
    method: "POST",
    body: JSON.stringify(note?.trim() ? { note: note.trim() } : {}),
  });
}
