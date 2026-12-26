import type {
  AddTeamMemberInput,
  CommentDto,
  CreateCollaborationCommentInput,
  UpdateCommentInput,
  CreateInvitationInput,
  CreateTeamInput,
  InvitationDto,
  MemberDto,
  MemberSuggestionDto,
  TeamDto,
  TeamMemberDto,
  TransferTeamOwnershipInput,
  UpdateTeamInput,
  UpdateTeamMemberInput,
  CreateReviewRequestInput,
  ReviewActionRequest,
  ReviewRequestDto,
  ActivityEntry,
  CollaborationPreferenceDto,
  NotificationInboxItem,
  UpdateCollaborationPreferenceInput,
  AssistantSummary,
  AssistantSummaryRequest,
  SharedAgentRunDto,
  CreateShareLinkInput,
  ShareLinkDto,
  CreateGuestAccessInput,
  GuestAccessDto,
  SharedResourceDto,
  TeamDashboard,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

// Stage 3.15.2/3.15.4: Collaboration & Team Workspace API client.

export interface CreateInvitationResult {
  invitation: InvitationDto;
  token: string;
}

export interface AcceptInvitationResult {
  workspaceId: string;
  teamId: string | null;
  role: string;
  workspaceRole: string;
}

export interface InvitationPreview {
  email: string;
  role: string;
  workspaceId: string;
  workspaceName: string | null;
  teamId: string | null;
  status: string;
  expiresAt: string;
}

export function listWorkspaceMembers(workspaceId: string): Promise<MemberDto[]> {
  return apiFetch<MemberDto[]>(`/workspaces/${workspaceId}/members`);
}

export function listTeams(workspaceId: string): Promise<TeamDto[]> {
  return apiFetch<TeamDto[]>(`/workspaces/${workspaceId}/teams`);
}

export function createTeam(workspaceId: string, input: CreateTeamInput): Promise<TeamDto> {
  return apiFetch<TeamDto>(`/workspaces/${workspaceId}/teams`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateTeam(
  workspaceId: string,
  teamId: string,
  input: UpdateTeamInput,
): Promise<TeamDto> {
  return apiFetch<TeamDto>(`/workspaces/${workspaceId}/teams/${teamId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function listTeamMembers(workspaceId: string, teamId: string): Promise<TeamMemberDto[]> {
  return apiFetch<TeamMemberDto[]>(`/workspaces/${workspaceId}/teams/${teamId}/members`);
}

export function addTeamMember(
  workspaceId: string,
  teamId: string,
  input: AddTeamMemberInput,
): Promise<TeamMemberDto> {
  return apiFetch<TeamMemberDto>(`/workspaces/${workspaceId}/teams/${teamId}/members`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateTeamMember(
  workspaceId: string,
  teamId: string,
  userId: string,
  input: UpdateTeamMemberInput,
): Promise<TeamMemberDto> {
  return apiFetch<TeamMemberDto>(`/workspaces/${workspaceId}/teams/${teamId}/members/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function removeTeamMember(
  workspaceId: string,
  teamId: string,
  userId: string,
): Promise<{ removed: true }> {
  return apiFetch<{ removed: true }>(
    `/workspaces/${workspaceId}/teams/${teamId}/members/${userId}`,
    { method: "DELETE" },
  );
}

export function transferTeamOwnership(
  workspaceId: string,
  teamId: string,
  input: TransferTeamOwnershipInput,
): Promise<TeamMemberDto> {
  return apiFetch<TeamMemberDto>(`/workspaces/${workspaceId}/teams/${teamId}/transfer-ownership`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listInvitations(workspaceId: string): Promise<InvitationDto[]> {
  return apiFetch<InvitationDto[]>(`/workspaces/${workspaceId}/invitations`);
}

export function createInvitation(
  workspaceId: string,
  input: CreateInvitationInput,
): Promise<CreateInvitationResult> {
  return apiFetch<CreateInvitationResult>(`/workspaces/${workspaceId}/invitations`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function resendInvitation(
  workspaceId: string,
  invitationId: string,
): Promise<CreateInvitationResult> {
  return apiFetch<CreateInvitationResult>(
    `/workspaces/${workspaceId}/invitations/${invitationId}/resend`,
    { method: "POST" },
  );
}

export function revokeInvitation(
  workspaceId: string,
  invitationId: string,
): Promise<InvitationDto> {
  return apiFetch<InvitationDto>(`/workspaces/${workspaceId}/invitations/${invitationId}/revoke`, {
    method: "POST",
  });
}

export function previewInvitation(token: string): Promise<InvitationPreview> {
  return apiFetch<InvitationPreview>(`/invitations/preview?token=${encodeURIComponent(token)}`);
}

export function acceptInvitation(token: string): Promise<AcceptInvitationResult> {
  return apiFetch<AcceptInvitationResult>(`/invitations/accept`, {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export function declineInvitation(token: string): Promise<InvitationDto> {
  return apiFetch<InvitationDto>(`/invitations/decline`, {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

// Stage 3.15.11: unified collaboration comments.

export function listComments(
  workspaceId: string,
  targetType: string,
  targetId: string,
): Promise<CommentDto[]> {
  return apiFetch<CommentDto[]>(
    `/workspaces/${workspaceId}/comments?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`,
  );
}

export function createComment(
  workspaceId: string,
  input: CreateCollaborationCommentInput,
): Promise<CommentDto> {
  return apiFetch<CommentDto>(`/workspaces/${workspaceId}/comments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateComment(
  workspaceId: string,
  commentId: string,
  input: UpdateCommentInput,
): Promise<CommentDto> {
  return apiFetch<CommentDto>(`/workspaces/${workspaceId}/comments/${commentId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function listMentionSuggestions(
  workspaceId: string,
  q: string,
): Promise<MemberSuggestionDto[]> {
  return apiFetch<MemberSuggestionDto[]>(
    `/workspaces/${workspaceId}/mentions/suggestions?q=${encodeURIComponent(q)}`,
  );
}

export function deleteComment(workspaceId: string, commentId: string): Promise<CommentDto> {
  return apiFetch<CommentDto>(`/workspaces/${workspaceId}/comments/${commentId}`, {
    method: "DELETE",
  });
}

// Stage 3.15.13–3.15.14: structured review requests + governance actions.

export function listReviews(
  workspaceId: string,
  targetType: string,
  targetId: string,
): Promise<ReviewRequestDto[]> {
  return apiFetch<ReviewRequestDto[]>(
    `/workspaces/${workspaceId}/reviews?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`,
  );
}

export function listPendingReviews(workspaceId: string): Promise<ReviewRequestDto[]> {
  return apiFetch<ReviewRequestDto[]>(`/workspaces/${workspaceId}/reviews/pending-mine`);
}

export function createReview(
  workspaceId: string,
  input: CreateReviewRequestInput,
): Promise<ReviewRequestDto> {
  return apiFetch<ReviewRequestDto>(`/workspaces/${workspaceId}/reviews`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function actOnReview(
  workspaceId: string,
  reviewId: string,
  input: ReviewActionRequest,
): Promise<ReviewRequestDto> {
  return apiFetch<ReviewRequestDto>(`/workspaces/${workspaceId}/reviews/${reviewId}/actions`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// Stage 3.15.15–3.15.16: notification inbox + activity feed.

export function listNotificationInbox(params: {
  workspaceId?: string;
  unreadOnly?: boolean;
}): Promise<NotificationInboxItem[]> {
  const qs = new URLSearchParams();
  if (params.workspaceId) qs.set("workspaceId", params.workspaceId);
  if (params.unreadOnly) qs.set("unreadOnly", "true");
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<NotificationInboxItem[]>(`/notifications/inbox${suffix}`);
}

export function getUnreadNotificationCount(workspaceId?: string): Promise<{ count: number }> {
  const suffix = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
  return apiFetch<{ count: number }>(`/notifications/unread-count${suffix}`);
}

export function markNotificationRead(notificationId: string): Promise<NotificationInboxItem> {
  return apiFetch<NotificationInboxItem>(`/notifications/${notificationId}/read`, {
    method: "PATCH",
  });
}

export function getCollaborationPreferences(): Promise<CollaborationPreferenceDto> {
  return apiFetch<CollaborationPreferenceDto>(`/notifications/preferences`);
}

export function updateCollaborationPreferences(
  input: UpdateCollaborationPreferenceInput,
): Promise<CollaborationPreferenceDto> {
  return apiFetch<CollaborationPreferenceDto>(`/notifications/preferences`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

// Stage 3.15.17–3.15.18: deterministic assistant + shared agent runs.

export function summarizeCollaboration(
  workspaceId: string,
  input: AssistantSummaryRequest,
): Promise<AssistantSummary> {
  return apiFetch<AssistantSummary>(`/workspaces/${workspaceId}/assistant/summarize`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listSharedAgentRuns(workspaceId: string): Promise<SharedAgentRunDto[]> {
  return apiFetch<SharedAgentRunDto[]>(`/workspaces/${workspaceId}/agent-runs`);
}

export function takeoverAgentRun(workspaceId: string, runId: string): Promise<SharedAgentRunDto> {
  return apiFetch<SharedAgentRunDto>(`/workspaces/${workspaceId}/agent-runs/${runId}/takeover`, {
    method: "POST",
  });
}

export function cancelSharedAgentRun(
  workspaceId: string,
  runId: string,
): Promise<SharedAgentRunDto> {
  return apiFetch<SharedAgentRunDto>(`/workspaces/${workspaceId}/agent-runs/${runId}/cancel`, {
    method: "POST",
  });
}

// Stage 3.15.19: share links + guest access + public preview.

export function createShareLink(
  workspaceId: string,
  input: CreateShareLinkInput,
): Promise<{ share: ShareLinkDto; token: string }> {
  return apiFetch<{ share: ShareLinkDto; token: string }>(`/workspaces/${workspaceId}/shares`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listShareLinks(workspaceId: string): Promise<ShareLinkDto[]> {
  return apiFetch<ShareLinkDto[]>(`/workspaces/${workspaceId}/shares`);
}

export function revokeShareLink(workspaceId: string, shareId: string): Promise<ShareLinkDto> {
  return apiFetch<ShareLinkDto>(`/workspaces/${workspaceId}/shares/${shareId}`, {
    method: "DELETE",
  });
}

export function createGuestAccess(
  workspaceId: string,
  input: CreateGuestAccessInput,
): Promise<GuestAccessDto> {
  return apiFetch<GuestAccessDto>(`/workspaces/${workspaceId}/guests`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listGuestAccesses(workspaceId: string): Promise<GuestAccessDto[]> {
  return apiFetch<GuestAccessDto[]>(`/workspaces/${workspaceId}/guests`);
}

export function revokeGuestAccess(workspaceId: string, accessId: string): Promise<GuestAccessDto> {
  return apiFetch<GuestAccessDto>(`/workspaces/${workspaceId}/guests/${accessId}`, {
    method: "DELETE",
  });
}

export function previewSharedResource(token: string): Promise<SharedResourceDto> {
  return apiFetch<SharedResourceDto>(`/share/${encodeURIComponent(token)}`);
}

export function getTeamDashboard(workspaceId: string): Promise<TeamDashboard> {
  return apiFetch<TeamDashboard>(`/workspaces/${workspaceId}/dashboards/summary`);
}

// Stage 3.15.22: cross-studio target resolution + generic tab target.

export interface CollabTarget {
  targetType: string;
  targetId: string;
  room: string;
}

export function resolveCollaborationTarget(
  workspaceId: string,
  targetId: string,
): Promise<{ targetType: string; targetId: string }> {
  return apiFetch<{ targetType: string; targetId: string }>(
    `/workspaces/${workspaceId}/comments/resolve-target?targetId=${encodeURIComponent(targetId)}`,
  );
}

export function listActivity(
  workspaceId: string,
  params?: { entityId?: string; limit?: number },
): Promise<ActivityEntry[]> {
  const qs = new URLSearchParams();
  if (params?.entityId) qs.set("entityId", params.entityId);
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<ActivityEntry[]>(`/workspaces/${workspaceId}/activity${suffix}`);
}
