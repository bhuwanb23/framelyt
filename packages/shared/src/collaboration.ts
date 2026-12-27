import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";

// Stage 3.15.1: Collaboration & Team Workspace contracts.
// One definition, used by API (Nest), web (Next), and realtime gateway.
// CRDT sync is for freeform text/canvas only; structured artifacts use
// transactional, version-checked operations (see 3.15.10 conflict DTOs).

// ---- Roles & permissions (3.15.3) ----

/** Collaboration roles. Workspace Membership roles (owner/admin/member/viewer)
 * remain the base layer; team/project roles refine what a member may do. */
export const collaborationRoleSchema = z.enum([
  "owner",
  "admin",
  "editor",
  "reviewer",
  "viewer",
  "guest",
]);
export type CollaborationRole = z.infer<typeof collaborationRoleSchema>;

export const collaborationPermissionSchema = z.enum([
  "workspace.read",
  "workspace.manage",
  "project.read",
  "project.manage",
  "artifact.read",
  "artifact.create",
  "artifact.edit",
  "artifact.review",
  "artifact.approve",
  "member.invite",
  "member.remove",
  "agent.execute",
  "agent.approve",
  "share.create",
]);
export type CollaborationPermission = z.infer<typeof collaborationPermissionSchema>;

/** Deny-by-default role → permission catalog. Unlisted pairs are denied. */
export const PERMISSION_CATALOG: Record<CollaborationRole, CollaborationPermission[]> = {
  owner: [
    "workspace.read",
    "workspace.manage",
    "project.read",
    "project.manage",
    "artifact.read",
    "artifact.create",
    "artifact.edit",
    "artifact.review",
    "artifact.approve",
    "member.invite",
    "member.remove",
    "agent.execute",
    "agent.approve",
    "share.create",
  ],
  admin: [
    "workspace.read",
    "workspace.manage",
    "project.read",
    "project.manage",
    "artifact.read",
    "artifact.create",
    "artifact.edit",
    "artifact.review",
    "artifact.approve",
    "member.invite",
    "member.remove",
    "agent.execute",
    "agent.approve",
    "share.create",
  ],
  editor: [
    "workspace.read",
    "project.read",
    "artifact.read",
    "artifact.create",
    "artifact.edit",
    "artifact.review",
    "agent.execute",
  ],
  reviewer: ["workspace.read", "project.read", "artifact.read", "artifact.review"],
  viewer: ["workspace.read", "project.read", "artifact.read"],
  guest: ["project.read", "artifact.read"],
};

export function permissionsForRole(role: CollaborationRole): CollaborationPermission[] {
  return PERMISSION_CATALOG[role] ?? [];
}

export function roleHasPermission(
  role: CollaborationRole,
  permission: CollaborationPermission,
): boolean {
  return permissionsForRole(role).includes(permission);
}

/** Map a legacy workspace Membership role onto the collaboration catalog. */
export function collaborationRoleForWorkspaceRole(workspaceRole: string): CollaborationRole {
  switch (workspaceRole) {
    case "owner":
      return "owner";
    case "admin":
      return "admin";
    case "member":
      return "editor";
    case "viewer":
      return "viewer";
    default:
      return "guest";
  }
}

/** Rank for ordering comparisons; mirrors AuthorizationService.roleRank. */
export function collaborationRoleRank(role: CollaborationRole): number {
  switch (role) {
    case "owner":
      return 5;
    case "admin":
      return 4;
    case "editor":
      return 3;
    case "reviewer":
      return 2;
    case "viewer":
      return 1;
    case "guest":
      return 0;
    default:
      return -1;
  }
}

// ---- Teams & membership (3.15.2) ----

export const teamStatusSchema = z.enum(["ACTIVE", "ARCHIVED"]);
export type TeamStatus = z.infer<typeof teamStatusSchema>;

export const membershipStatusSchema = z.enum(["ACTIVE", "SUSPENDED", "REMOVED"]);
export type MembershipStatus = z.infer<typeof membershipStatusSchema>;

export const teamDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  status: teamStatusSchema,
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type TeamDto = z.infer<typeof teamDtoSchema>;

export const createTeamSchema = z.object({
  name: z.string().trim().min(1).max(120),
});
export type CreateTeamInput = z.infer<typeof createTeamSchema>;

export const updateTeamSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  status: teamStatusSchema.optional(),
});
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>;

export const teamMemberDtoSchema = z.object({
  id: idSchema,
  teamId: idSchema,
  userId: idSchema,
  role: collaborationRoleSchema,
  status: membershipStatusSchema,
  joinedAt: timestampSchema,
});
export type TeamMemberDto = z.infer<typeof teamMemberDtoSchema>;

export const addTeamMemberSchema = z.object({
  userId: idSchema,
  role: collaborationRoleSchema.default("editor"),
});
export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;

export const updateTeamMemberSchema = z.object({
  role: collaborationRoleSchema.optional(),
  status: membershipStatusSchema.optional(),
});
export type UpdateTeamMemberInput = z.infer<typeof updateTeamMemberSchema>;

export const transferTeamOwnershipSchema = z.object({
  userId: idSchema,
});
export type TransferTeamOwnershipInput = z.infer<typeof transferTeamOwnershipSchema>;

// ---- Invitations (3.15.4) ----

export const invitationStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "DECLINED",
  "REVOKED",
  "EXPIRED",
]);
export type InvitationStatus = z.infer<typeof invitationStatusSchema>;

/** Public invitation view — never includes the token. */
export const invitationDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  teamId: idSchema.nullable(),
  email: z.string().email(),
  role: collaborationRoleSchema,
  projectIds: z.array(idSchema),
  status: invitationStatusSchema,
  invitedBy: idSchema,
  expiresAt: timestampSchema,
  acceptedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type InvitationDto = z.infer<typeof invitationDtoSchema>;

export const createInvitationSchema = z.object({
  email: z.string().email(),
  teamId: idSchema.optional(),
  role: collaborationRoleSchema.default("editor"),
  projectIds: z.array(idSchema).default([]),
});
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(1),
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

// ---- Presence & sessions (3.15.6/3.15.7) ----

export const presenceUserSchema = z.object({
  userId: idSchema,
  name: z.string(),
  role: collaborationRoleSchema,
  color: z.string().default("#6366f1"),
});
export type PresenceUser = z.infer<typeof presenceUserSchema>;

/** Ephemeral awareness state. Never persisted as activity history. */
export const presenceStateSchema = z.object({
  user: presenceUserSchema,
  artifactId: idSchema.nullable(),
  cursor: z.record(z.string(), z.unknown()).nullable(),
  selection: z.record(z.string(), z.unknown()).nullable(),
  editing: z.boolean().default(false),
  updatedAt: timestampSchema,
});
export type PresenceState = z.infer<typeof presenceStateSchema>;

export const collaborationSessionDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  artifactId: idSchema.nullable(),
  userId: idSchema,
  startedAt: timestampSchema,
  endedAt: timestampSchema.nullable(),
});
export type CollaborationSessionDto = z.infer<typeof collaborationSessionDtoSchema>;

// ---- Realtime transport (3.15.6) ----

export const realtimeRoomSchema = z.object({
  kind: z.enum(["workspace", "artifact"]),
  id: idSchema,
});
export type RealtimeRoom = z.infer<typeof realtimeRoomSchema>;

export const realtimeMessageKindSchema = z.enum([
  "join",
  "leave",
  "yjs-sync",
  "yjs-awareness",
  "presence",
  "event",
  "pong",
]);
export type RealtimeMessageKind = z.infer<typeof realtimeMessageKindSchema>;

/**
 * Wire envelope for the collaboration WebSocket gateway.
 * Yjs payloads travel base64-encoded in `payload.yjs` (ypayload opaque);
 * `event` carries domain collaboration events (comment.created, ...).
 */
export const realtimeEnvelopeSchema = z.object({
  kind: realtimeMessageKindSchema,
  room: z.string().min(1),
  payload: z.record(z.string(), z.unknown()).optional(),
});
export type RealtimeEnvelope = z.infer<typeof realtimeEnvelopeSchema>;

// ---- Collaboration events (3.15.1.4) ----

export const COLLABORATION_EVENTS = [
  "member.invited",
  "member.joined",
  "member.removed",
  "comment.created",
  "comment.resolved",
  "review.requested",
  "review.completed",
  "notification.created",
  "collaboration.session.started",
  "collaboration.session.ended",
] as const;
export type CollaborationEventKind = (typeof COLLABORATION_EVENTS)[number];

// ---- Comments (3.15.11) ----

export const commentTargetTypeSchema = z.enum([
  "DOCUMENT",
  "DOCUMENT_BLOCK",
  "CANVAS_ELEMENT",
  "REQUIREMENT",
  "TASK",
  "ROADMAP_ITEM",
  "DECISION",
  "RESEARCH_FINDING",
  "PRESENTATION",
  "ANALYTICS_REPORT",
  "ARTIFACT",
  "PROJECT",
  // Stage 3.14.22: Product Analytics collaboration targets (additive).
  "ANALYSIS",
  "DASHBOARD",
]);
export type CommentTargetType = z.infer<typeof commentTargetTypeSchema>;

export const sourceRefSchema = z.object({
  kind: z.string().min(1),
  id: idSchema,
});
export type SourceRef = z.infer<typeof sourceRefSchema>;

export const createCommentSchema = z.object({
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  parentId: idSchema.optional(),
  body: z.string().trim().min(1).max(10000),
  /** Optional anchor inside the target (document block id, canvas element id). */
  anchorId: z.string().max(200).optional(),
  sourceRefs: z.array(sourceRefSchema).default([]),
});
export type CreateCollaborationCommentInput = z.infer<typeof createCommentSchema>;

export const updateCommentSchema = z.object({
  body: z.string().trim().min(1).max(10000).optional(),
  resolved: z.boolean().optional(),
});
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;

export const commentDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  projectId: idSchema.nullable(),
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  anchorId: z.string().nullable(),
  parentId: idSchema.nullable(),
  authorId: idSchema,
  body: z.string(),
  resolvedAt: timestampSchema.nullable(),
  deletedAt: timestampSchema.nullable(),
  sourceRefs: z.array(sourceRefSchema),
  /** True when the comment's target no longer exists (3.15.11). */
  targetMissing: z.boolean().default(false),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type CommentDto = z.infer<typeof commentDtoSchema>;

// ---- Mentions (3.15.12) ----

export const mentionDtoSchema = z.object({
  id: idSchema,
  commentId: idSchema.nullable(),
  taskId: idSchema.nullable(),
  mentionedUserId: idSchema,
  mentionedById: idSchema,
  createdAt: timestampSchema,
});
export type MentionDto = z.infer<typeof mentionDtoSchema>;

export const memberSuggestionDtoSchema = z.object({
  userId: idSchema,
  name: z.string(),
  email: z.string(),
  role: collaborationRoleSchema,
});
export type MemberSuggestionDto = z.infer<typeof memberSuggestionDtoSchema>;

/** Collaboration-originated notification kinds (stored on Notification.kind). */
export const collaborationNotificationKindSchema = z.enum([
  "mention",
  "comment.reply",
  "comment.created",
  "review.requested",
  "member.invited",
  "member.joined",
]);
export type CollaborationNotificationKind = z.infer<typeof collaborationNotificationKindSchema>;

// ---- Structured-artifact concurrency (3.15.10) ----

/** Client sends the version it read; server rejects stale writes. */
export const versionedUpdateBaseSchema = z.object({
  expectedVersion: z.number().int().min(0),
});
export type VersionedUpdateBase = z.infer<typeof versionedUpdateBaseSchema>;

export const fieldConflictSchema = z.object({
  field: z.string().min(1),
  baseValue: z.unknown(),
  yourValue: z.unknown(),
  currentValue: z.unknown(),
});
export type FieldConflict = z.infer<typeof fieldConflictSchema>;

/** 409 body additions for structured edits (merged into the API error shape). */
export const versionConflictBodySchema = z.object({
  code: z.literal("VERSION_CONFLICT"),
  currentVersion: z.number().int().min(0),
  conflicts: z.array(fieldConflictSchema),
  mergedFields: z.array(z.string()).default([]),
});
export type VersionConflictBody = z.infer<typeof versionConflictBodySchema>;

// ---- Review requests (3.15.13–3.15.14) ----

export const reviewStatusSchema = z.enum([
  "DRAFT",
  "REQUESTED",
  "IN_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
]);
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;

export const reviewResponseStateSchema = z.enum([
  "PENDING",
  "APPROVED",
  "CHANGES_REQUESTED",
  "REJECTED",
]);
export type ReviewResponseState = z.infer<typeof reviewResponseStateSchema>;

export const createReviewRequestSchema = z.object({
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  title: z.string().min(1).max(200),
  summary: z.string().max(5000).optional(),
  reviewerIds: z.array(idSchema).min(1).max(25),
  dueAt: timestampSchema.optional(),
  baseVersion: z.number().int().min(0).optional(),
  preparedByAgentRunId: idSchema.optional(),
});
export type CreateReviewRequestInput = z.infer<typeof createReviewRequestSchema>;

export const reviewActionSchema = z.enum([
  "submit",
  "start",
  "approve",
  "request_changes",
  "reject",
  "cancel",
]);

export const reviewActionRequestSchema = z.object({
  action: reviewActionSchema,
  note: z.string().max(5000).optional(),
  expectedBaseVersion: z.number().int().min(0).optional(),
});
export type ReviewActionRequest = z.infer<typeof reviewActionRequestSchema>;

export const reviewReviewerDtoSchema = z.object({
  userId: idSchema,
  state: reviewResponseStateSchema,
  note: z.string().nullable(),
  respondedAt: timestampSchema.nullable(),
});
export type ReviewReviewerDto = z.infer<typeof reviewReviewerDtoSchema>;

export const reviewRequestDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  projectId: idSchema.nullable(),
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  title: z.string(),
  summary: z.string().nullable(),
  status: reviewStatusSchema,
  baseVersion: z.number().int().min(0).nullable(),
  currentVersion: z.number().int().min(0).nullable(),
  stale: z.boolean().default(false),
  requesterId: idSchema,
  preparedByAgentRunId: idSchema.nullable(),
  approvalRequestId: idSchema.nullable(),
  decisionNote: z.string().nullable(),
  dueAt: timestampSchema.nullable(),
  reviewers: z.array(reviewReviewerDtoSchema).default([]),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ReviewRequestDto = z.infer<typeof reviewRequestDtoSchema>;

// ---- Notification engine + activity (3.15.15–3.15.16) ----

export const notificationInboxItemSchema = z.object({
  id: idSchema,
  kind: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  entityKind: z.string(),
  entityId: z.string(),
  projectId: idSchema,
  workspaceId: idSchema,
  groupKey: z.string().nullable(),
  deepLink: z.string().nullable(),
  readAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
});
export type NotificationInboxItem = z.infer<typeof notificationInboxItemSchema>;

export const quietHoursSchema = z.object({
  enabled: z.boolean().default(false),
  start: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default("22:00"),
  end: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default("07:00"),
});
export type QuietHours = z.infer<typeof quietHoursSchema>;

export const savedDashboardFilterSchema = z.object({
  name: z.string().min(1).max(80),
  workspaceId: idSchema,
  filter: z.record(z.string(), z.unknown()).default({}),
});
export type SavedDashboardFilter = z.infer<typeof savedDashboardFilterSchema>;

export const collaborationPreferenceSchema = z.object({
  quietHours: quietHoursSchema.default({ enabled: false, start: "22:00", end: "07:00" }),
  presenceVisible: z.boolean().default(true),
  defaultReviewerIds: z.array(idSchema).max(25).default([]),
  defaultDueDays: z.number().int().min(0).max(90).nullable().default(null),
  mutedKinds: z.array(z.string().max(60)).max(50).default([]),
  savedDashboardFilters: z.array(savedDashboardFilterSchema).max(20).default([]),
});
export type CollaborationPreferenceDto = z.infer<typeof collaborationPreferenceSchema>;
export type UpdateCollaborationPreferenceInput = Partial<CollaborationPreferenceDto>;

export const activityEntrySchema = z.object({
  id: idSchema,
  action: z.string(),
  label: z.string(),
  actorId: idSchema.nullable(),
  actorName: z.string().nullable(),
  entity: z.string(),
  entityId: idSchema.nullable(),
  projectId: idSchema.nullable(),
  workspaceId: idSchema.nullable(),
  targetType: z.string().nullable(),
  targetId: idSchema.nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: timestampSchema,
});
export type ActivityEntry = z.infer<typeof activityEntrySchema>;

// ---- AI collaboration assistant (3.15.17, deterministic) ----

export const assistantSummaryKindSchema = z.enum([
  "discussion",
  "unresolved",
  "review-agenda",
  "pending-approvals",
  "changes",
  "suggested-reviewers",
  "handoff",
]);
export type AssistantSummaryKind = z.infer<typeof assistantSummaryKindSchema>;

export const assistantSummaryRequestSchema = z.object({
  kind: assistantSummaryKindSchema,
  artifactId: idSchema.optional(),
  targetType: commentTargetTypeSchema.optional(),
  targetId: idSchema.optional(),
  since: timestampSchema.optional(),
});
export type AssistantSummaryRequest = z.infer<typeof assistantSummaryRequestSchema>;

export const assistantSectionSchema = z.object({
  title: z.string(),
  items: z.array(z.string()).default([]),
});
export type AssistantSection = z.infer<typeof assistantSectionSchema>;

export const assistantSummarySchema = z.object({
  kind: assistantSummaryKindSchema,
  generatedAt: timestampSchema,
  // Deterministic read-model: every item is derived from stored,
  // authorized records. Pending work is listed as PENDING — the
  // assistant never reports an approval that has not been recorded.
  sections: z.array(assistantSectionSchema),
  counts: z.record(z.string(), z.number().int().min(0)).default({}),
});
export type AssistantSummary = z.infer<typeof assistantSummarySchema>;

// ---- Shared agent workflows (3.15.18) ----

export const sharedAgentRunSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  workspaceId: idSchema,
  mode: z.string(),
  state: z.string(),
  prompt: z.string(),
  // Dual attribution: the model/provider that executed + the human who
  // authorized the run (createdBy). Approvals always need a human session.
  provider: z.string().nullable(),
  modelName: z.string(),
  authorizingUserId: idSchema,
  authorizingUserName: z.string().nullable(),
  takenOverById: idSchema.nullable(),
  takenOverAt: timestampSchema.nullable(),
  toolCallCount: z.number().int().min(0),
  error: z.string().nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type SharedAgentRunDto = z.infer<typeof sharedAgentRunSchema>;

export const sharedAgentRunDetailSchema = sharedAgentRunSchema.extend({
  events: z
    .array(
      z.object({
        seq: z.number().int().min(0),
        type: z.string(),
        tool: z.string().nullable(),
        status: z.string(),
        message: z.string(),
        createdAt: timestampSchema,
      }),
    )
    .default([]),
});
export type SharedAgentRunDetail = z.infer<typeof sharedAgentRunDetailSchema>;

// ---- Guest access & external sharing (3.15.19) ----

export const shareAccessSchema = z.enum(["READ", "COMMENT"]);
export type ShareAccess = z.infer<typeof shareAccessSchema>;

export const createShareLinkSchema = z.object({
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  expiresInDays: z.number().int().min(1).max(365).optional(),
});
export type CreateShareLinkInput = z.infer<typeof createShareLinkSchema>;

export const shareLinkDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  projectId: idSchema.nullable(),
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  access: shareAccessSchema,
  expiresAt: timestampSchema.nullable(),
  revokedAt: timestampSchema.nullable(),
  createdById: idSchema,
  createdAt: timestampSchema,
});
export type ShareLinkDto = z.infer<typeof shareLinkDtoSchema>;

export const createGuestAccessSchema = z.object({
  userId: idSchema,
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  access: shareAccessSchema.default("READ"),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});
export type CreateGuestAccessInput = z.infer<typeof createGuestAccessSchema>;

export const guestAccessDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  userId: idSchema,
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  access: shareAccessSchema,
  expiresAt: timestampSchema.nullable(),
  revokedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
});
export type GuestAccessDto = z.infer<typeof guestAccessDtoSchema>;

export const sharedResourceSchema = z.object({
  targetType: commentTargetTypeSchema,
  targetId: idSchema,
  title: z.string(),
  kind: z.string(),
  content: z.string().nullable(),
  access: shareAccessSchema,
  expiresAt: timestampSchema.nullable(),
});
export type SharedResourceDto = z.infer<typeof sharedResourceSchema>;

// ---- Team dashboards (3.15.20) ----

export const dashboardTaskItemSchema = z.object({
  id: idSchema,
  title: z.string(),
  status: z.string(),
  projectId: idSchema,
  dueDate: timestampSchema.nullable(),
});
export type DashboardTaskItem = z.infer<typeof dashboardTaskItemSchema>;

export const teamDashboardSchema = z.object({
  workspaceId: idSchema,
  generatedAt: timestampSchema,
  myTasks: z.object({
    openCount: z.number().int().min(0),
    items: z.array(dashboardTaskItemSchema).default([]),
  }),
  pendingReviewsMine: z.number().int().min(0),
  pendingReviewsTeam: z.number().int().min(0),
  assignedDecisions: z.object({
    count: z.number().int().min(0),
    items: z.array(z.object({ id: idSchema, title: z.string(), status: z.string() })).default([]),
  }),
  activeProjects: z.number().int().min(0),
  blockedWork: z.object({
    count: z.number().int().min(0),
    items: z.array(dashboardTaskItemSchema).default([]),
  }),
  upcomingDeadlines: z.array(dashboardTaskItemSchema).default([]),
  recentChanges: z
    .array(z.object({ action: z.string(), label: z.string(), createdAt: timestampSchema }))
    .default([]),
  agentActivity: z.object({
    runsLast7Days: z.number().int().min(0),
    byState: z.record(z.string(), z.number().int().min(0)).default({}),
  }),
});
export type TeamDashboard = z.infer<typeof teamDashboardSchema>;

// ---- Service contract (3.15.1.3) ----

/** Authenticated actor context carried by every production operation. */
export interface ActorContext {
  userId: string;
  workspaceId: string;
  role: CollaborationRole;
}

export interface InviteMemberInput {
  actor: ActorContext;
  workspaceId: string;
  email: string;
  role: CollaborationRole;
  teamId?: string;
  projectIds?: string[];
}

export interface CreateCommentContractInput {
  actor: ActorContext;
  input: CreateCollaborationCommentInput;
}

export interface ReviewRequestInput {
  actor: ActorContext;
  projectId: string;
  targetType: CommentTargetType;
  targetId: string;
  reviewerIds: string[];
  message?: string;
}

export interface ActivityQuery {
  actor: ActorContext;
  workspaceId: string;
  limit?: number;
  before?: string;
}

/**
 * Collaboration domain contract. Implementations must run authenticated
 * actor + resource authorization on every operation; AI agents act under
 * their own attributable identity and can never impersonate members.
 */
export interface CollaborationServiceContract {
  inviteMember(input: InviteMemberInput): Promise<InvitationDto>;
  createComment(input: CreateCommentContractInput): Promise<CommentDto>;
  requestReview(input: ReviewRequestInput): Promise<{ id: string }>;
  getActivity(request: ActivityQuery): Promise<Record<string, unknown>[]>;
  getPresence(artifactId: string): Promise<PresenceState[]>;
}
