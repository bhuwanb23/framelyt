import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  assistantSummaryRequestSchema,
  type AssistantSection,
  type AssistantSummary,
  type AssistantSummaryRequest,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

// Stage 3.15.17: deterministic AI-collaboration assistant. Every line
// is composed from stored, authorized records (comments, reviews,
// approvals, tasks, audit activity) at request time — no generation
// step exists that could invent facts. Pending items are always
// labelled PENDING; completed items come from recorded terminal states.

@Injectable()
export class AssistantService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async summarize(
    userId: string,
    workspaceId: string,
    rawInput: AssistantSummaryRequest,
  ): Promise<AssistantSummary> {
    const input = assistantSummaryRequestSchema.parse(rawInput);
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const generatedAt = new Date().toISOString();
    switch (input.kind) {
      case "discussion":
        return this.discussionSummary(workspaceId, input, generatedAt);
      case "unresolved":
        return this.unresolvedSummary(workspaceId, input, generatedAt);
      case "review-agenda":
        return this.reviewAgenda(workspaceId, generatedAt);
      case "pending-approvals":
        return this.pendingApprovals(workspaceId, generatedAt);
      case "changes":
        return this.changesSince(workspaceId, input, generatedAt);
      case "suggested-reviewers":
        return this.suggestedReviewers(userId, workspaceId, input, generatedAt);
      case "handoff":
        return this.handoff(userId, workspaceId, input, generatedAt);
    }
  }

  private async artifactTarget(
    workspaceId: string,
    artifactId?: string,
  ): Promise<{ targetId: string } | null> {
    if (!artifactId) return null;
    const a = await prisma.artifact.findUnique({
      where: { id: artifactId },
      select: { projectId: true, project: { select: { workspaceId: true } } },
    });
    if (!a || a.project.workspaceId !== workspaceId) {
      throw new NotFoundException("Artifact not found");
    }
    return { targetId: artifactId };
  }

  private async discussionSummary(
    workspaceId: string,
    input: AssistantSummaryRequest,
    generatedAt: string,
  ): Promise<AssistantSummary> {
    const target = await this.artifactTarget(workspaceId, input.artifactId);
    const comments = await prisma.collaborationComment.findMany({
      where: {
        workspaceId,
        deletedAt: null,
        ...(target ? { targetId: target.targetId } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    const roots = comments.filter((c) => !c.parentId);
    const unresolved = roots.filter((c) => !c.resolvedAt);
    const replyCount = comments.length - roots.length;
    const sections: AssistantSection[] = [
      {
        title: "Discussion overview",
        items: [
          `${roots.length} discussion threads (${unresolved.length} unresolved, ${roots.length - unresolved.length} resolved)`,
          `${replyCount} replies`,
          `${comments.filter((c) => c.body.includes("?")).length} comments containing a question`,
        ],
      },
      {
        title: "Unresolved threads",
        items: unresolved.slice(0, 10).map((c) => `- ${c.body.slice(0, 120)}`),
      },
    ];
    return {
      kind: "discussion",
      generatedAt,
      sections,
      counts: { threads: roots.length, unresolved: unresolved.length, replies: replyCount },
    };
  }

  private async unresolvedSummary(
    workspaceId: string,
    input: AssistantSummaryRequest,
    generatedAt: string,
  ): Promise<AssistantSummary> {
    const target = await this.artifactTarget(workspaceId, input.artifactId);
    const comments = await prisma.collaborationComment.findMany({
      where: {
        workspaceId,
        deletedAt: null,
        parentId: null,
        resolvedAt: null,
        ...(target ? { targetId: target.targetId } : {}),
      },
      orderBy: { createdAt: "asc" },
      take: 100,
    });
    const questions = comments.filter((c) => c.body.includes("?"));
    return {
      kind: "unresolved",
      generatedAt,
      sections: [
        {
          title: "Open questions (unresolved threads containing '?')",
          items: questions.slice(0, 15).map((c) => `- ${c.body.slice(0, 160)}`),
        },
        {
          title: "Other unresolved threads",
          items: comments
            .filter((c) => !c.body.includes("?"))
            .slice(0, 15)
            .map((c) => `- ${c.body.slice(0, 160)}`),
        },
      ],
      counts: { unresolved: comments.length, questions: questions.length },
    };
  }

  private async reviewAgenda(workspaceId: string, generatedAt: string): Promise<AssistantSummary> {
    const reviews = await prisma.reviewRequest.findMany({
      where: { workspaceId, status: { in: ["REQUESTED", "IN_REVIEW", "CHANGES_REQUESTED"] } },
      include: { reviewers: true },
      orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
      take: 50,
    });
    return {
      kind: "review-agenda",
      generatedAt,
      sections: [
        {
          title: "PENDING reviews (agenda)",
          items: reviews.map(
            (r) =>
              `- [${r.status}] ${r.title} — reviewers: ${r.reviewers
                .map((x) => `${x.userId.slice(0, 8)} (${x.state})`)
                .join(", ")}${r.dueAt ? ` — due ${r.dueAt.toISOString().slice(0, 10)}` : ""}`,
          ),
        },
      ],
      counts: { pendingReviews: reviews.length },
    };
  }

  private async pendingApprovals(
    workspaceId: string,
    generatedAt: string,
  ): Promise<AssistantSummary> {
    const reviews = await prisma.reviewRequest.findMany({
      where: { workspaceId, status: { in: ["REQUESTED", "IN_REVIEW"] } },
      select: { id: true, title: true, status: true },
      take: 50,
    });
    const approvals = await prisma.approvalRequest.findMany({
      where: {
        state: { in: ["SUBMITTED", "UNDER_REVIEW"] },
        project: { workspaceId },
      },
      select: { id: true, proposedAction: true, state: true },
      take: 50,
    });
    return {
      kind: "pending-approvals",
      generatedAt,
      sections: [
        {
          title: "PENDING review approvals",
          items: reviews.map((r) => `- [${r.status}] ${r.title}`),
        },
        {
          title: "PENDING staged-change approvals",
          items: approvals.map((a) => `- [${a.state}] ${a.proposedAction} (${a.id.slice(0, 8)})`),
        },
      ],
      counts: { pendingReviews: reviews.length, pendingApprovals: approvals.length },
    };
  }

  private async changesSince(
    workspaceId: string,
    input: AssistantSummaryRequest,
    generatedAt: string,
  ): Promise<AssistantSummary> {
    const since = input.since ? new Date(input.since) : new Date(Date.now() - 7 * 24 * 3600 * 1000);
    const events = await prisma.auditEvent.findMany({
      where: { workspaceId, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    const byAction = new Map<string, number>();
    for (const e of events) byAction.set(e.action, (byAction.get(e.action) ?? 0) + 1);
    const actors = new Set(events.map((e) => e.actorId).filter(Boolean));
    return {
      kind: "changes",
      generatedAt,
      sections: [
        {
          title: `Recorded changes since ${since.toISOString().slice(0, 10)}`,
          items: [...byAction.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([action, n]) => `- ${action}: ${n}`),
        },
        {
          title: "Most recent events",
          items: events.slice(0, 15).map((e) => `- ${e.action} (${e.entityId ?? e.entity})`),
        },
      ],
      counts: { events: events.length, actors: actors.size },
    };
  }

  private async suggestedReviewers(
    userId: string,
    workspaceId: string,
    input: AssistantSummaryRequest,
    generatedAt: string,
  ): Promise<AssistantSummary> {
    // Deterministic suggestion: members who previously reviewed in this
    // workspace rank first; then any member except the caller. No
    // inference beyond recorded review participation.
    const past = await prisma.reviewRequestReviewer.findMany({
      where: { review: { workspaceId } },
      select: { userId: true },
      take: 500,
    });
    const pastCounts = new Map<string, number>();
    for (const p of past) pastCounts.set(p.userId, (pastCounts.get(p.userId) ?? 0) + 1);
    const members = await prisma.membership.findMany({
      where: { workspaceId },
      select: { userId: true, role: true, user: { select: { name: true } } },
    });
    const ranked = members
      .filter((m) => m.userId !== userId)
      .map((m) => ({ ...m, past: pastCounts.get(m.userId) ?? 0 }))
      .sort((a, b) => b.past - a.past || a.user.name.localeCompare(b.user.name))
      .slice(0, 8);
    return {
      kind: "suggested-reviewers",
      generatedAt,
      sections: [
        {
          title: "Suggested reviewers (recorded review participation)",
          items: ranked.map(
            (m) =>
              `- ${m.user.name} (${m.role}${m.past ? `, ${m.past} past reviews` : ", no recorded reviews"})`,
          ),
        },
      ],
      counts: { suggestions: ranked.length },
    };
  }

  private async handoff(
    userId: string,
    workspaceId: string,
    input: AssistantSummaryRequest,
    generatedAt: string,
  ): Promise<AssistantSummary> {
    const agenda = await this.reviewAgenda(workspaceId, generatedAt);
    const pending = await this.pendingApprovals(workspaceId, generatedAt);
    const unresolved = await this.unresolvedSummary(workspaceId, input, generatedAt);
    return {
      kind: "handoff",
      generatedAt,
      sections: [
        { title: "Handoff — pending approvals", items: pending.sections.flatMap((s) => s.items) },
        { title: "Handoff — review agenda", items: agenda.sections.flatMap((s) => s.items) },
        {
          title: "Handoff — unresolved discussion",
          items: unresolved.sections.flatMap((s) => s.items),
        },
      ],
      counts: {
        pendingReviews: pending.counts.pendingReviews ?? 0,
        pendingApprovals: pending.counts.pendingApprovals ?? 0,
        unresolved: unresolved.counts.unresolved ?? 0,
      },
    };
  }
}
