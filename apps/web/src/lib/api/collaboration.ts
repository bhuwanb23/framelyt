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
