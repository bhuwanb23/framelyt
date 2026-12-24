import type { NotificationKind } from "@onesource/shared";
import type { TasksService } from "../tasks/tasks.service.js";

/**
 * Stage 3.11.21: best-effort decision notifications on the 3.10
 * infra. A failed notification must never fail the lifecycle,
 * analysis, application, or comment operation that triggered it.
 * Preference suppression + actor exclusion live in notifyUsers.
 */
export async function notifyDecisionUsers(
  tasks: TasksService,
  args: {
    workspaceId: string;
    projectId: string;
    recipients: Array<string | null | undefined>;
    kind: NotificationKind;
    title: string;
    body: string | null;
    entityKind: string;
    entityId: string;
    actorId: string;
  },
): Promise<void> {
  const recipients = args.recipients.filter(
    (r): r is string => typeof r === "string" && r.length > 0,
  );
  if (recipients.length === 0) return;
  try {
    await tasks.notifyUsers(
      args.workspaceId,
      args.projectId,
      recipients,
      args.kind,
      args.title,
      args.body,
      args.entityKind,
      args.entityId,
      args.actorId,
    );
  } catch {
    // Best-effort: notification failures never break the domain op.
  }
}
