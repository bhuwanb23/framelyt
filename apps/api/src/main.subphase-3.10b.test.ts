import { bootMainTestApp } from "./main-test-helpers.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { prisma } from "@onesource/database";
import { AgentService } from "./agent/agent.service.js";
import { WebResearchService } from "./agent/web-research.service.js";

// Split from the original 18k-line main.test.ts by the Validation & Refactor
// Sweep (S2, doc 180): `it` blocks are byte-identical to the originals; the
// app boot + shared-cookie registration live in main-test-helpers.ts.
describe("API integration", () => {
  let app: NestExpressApplication;
  let cookie = "";

  beforeAll(async () => {
    ({ app, cookie } = await bootMainTestApp());
    // Cold Nest compile under machine load can exceed the 60s default hook
    // timeout (hit once during the S2 split verification, doc 180).
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  it("Subphase 3.10.19: statement change creates PENDING impact (zero writes pre-approval), subset approve applies only selected, reject applies nothing, ACTIVE sprint task never auto-cancelled", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `living-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Living Owner");
    const outsider = await register(`living-outsider-${stamp}@example.com`, "Living Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Living WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Living Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();
    const requirement = await prisma.productEntity.create({
      data: {
        workspace: { connect: { id: workspaceId } },
        project: { connect: { id: projectId } },
        type: "REQUIREMENT",
        title: "Google sign-in",
        payloadJson: JSON.stringify({ statement: "Users can sign in with Google OAuth" }),
        creator: { connect: { id: ownerUser!.id } },
        updater: { connect: { id: ownerUser!.id } },
      },
    });

    async function mkTask(title: string, extra: Record<string, unknown> = {}) {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          acceptanceCriteria: [`${title} verified`],
          estimate: { value: 4, unit: "HOURS", uncertain: false },
          ...extra,
        })
        .expect(201);
      return res.body as { id: string; key: string; version: number };
    }
    function link(taskId: string, kind: string, id: string) {
      return api()
        .post(`/api/v1/tasks/${taskId}/source-links`)
        .set("Cookie", owner)
        .send({ kind, id });
    }

    const epic = await mkTask("Auth epic", { kind: "EPIC" });
    const direct1 = await mkTask("Google OAuth button", { parentId: epic.id });
    await link(direct1.id, "REQUIREMENT", requirement.id).expect(201);
    const direct2 = await mkTask("Google testing suite", { parentId: epic.id });
    await link(direct2.id, "REQUIREMENT", requirement.id).expect(201);
    const possible = await mkTask("Session timeout handling", { parentId: epic.id });
    await link(possible.id, "REQUIREMENT", requirement.id).expect(201);
    const unrelated = await mkTask("Google branding audit", { parentId: epic.id });
    const sprintTask = await mkTask("Google OAuth in sprint");
    await link(sprintTask.id, "REQUIREMENT", requirement.id).expect(201);

    // Put sprintTask in an ACTIVE sprint before the statement change.
    const sprintRes = await api()
      .post(`/api/v1/projects/${projectId}/tasks/sprints`)
      .set("Cookie", owner)
      .send({
        name: "Living Sprint",
        startDate: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        endDate: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
      })
      .expect(201);
    const sprintId = sprintRes.body.sprint.id as string;
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/sprints/${sprintId}/start`)
      .set("Cookie", owner)
      .expect(201);
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/sprints/${sprintId}/tasks`)
      .set("Cookie", owner)
      .send({ taskIds: [sprintTask.id] })
      .expect(201);

    // Hook: changing the requirement statement via the Brain API records a PENDING impact.
    await api()
      .patch(`/api/v1/entities/${requirement.id}`)
      .set("Cookie", owner)
      .send({
        payload: { statement: "Users can sign in with Microsoft OAuth" },
        expectedVersion: requirement.version,
      })
      .expect(200);

    const list = await api()
      .get(`/api/v1/projects/${projectId}/tasks/impacts`)
      .set("Cookie", owner)
      .expect(200);
    const pending = (
      list.body as {
        id: string;
        status: string;
        requirementEntityId: string;
        report: {
          directTaskIds: string[];
          possibleTaskIds: string[];
          proposedChanges: { changeId: string; taskId: string }[];
          consequences: { activeSprintTaskIds: string[] };
        };
      }[]
    ).filter((i) => i.status === "PENDING" && i.requirementEntityId === requirement.id);
    expect(pending).toHaveLength(1);
    const impact = pending[0]!;
    expect([...impact.report.directTaskIds].sort()).toEqual(
      [direct1.id, direct2.id, sprintTask.id].sort(),
    );
    expect(impact.report.possibleTaskIds).toContain(possible.id);
    expect(impact.report.directTaskIds).not.toContain(unrelated.id);
    expect(impact.report.possibleTaskIds).not.toContain(unrelated.id);
    expect(impact.report.consequences.activeSprintTaskIds).toContain(sprintTask.id);

    // Nothing was written to tasks yet.
    const before1 = await api().get(`/api/v1/tasks/${direct1.id}`).set("Cookie", owner).expect(200);
    expect(before1.body.title).toBe("Google OAuth button");

    // Approve ONLY direct1's title change.
    const direct1Change = impact.report.proposedChanges.find(
      (c) => c.taskId === direct1.id && c.changeId.endsWith("#title"),
    )!;
    const approved = await api()
      .post(`/api/v1/projects/${projectId}/tasks/impacts/${impact.id}/approve`)
      .set("Cookie", owner)
      .send({ changeIds: [direct1Change.changeId] })
      .expect(201);
    expect(approved.body.status).toBe("APPLIED");

    const after1 = await api().get(`/api/v1/tasks/${direct1.id}`).set("Cookie", owner).expect(200);
    expect(after1.body.title).toBe("Microsoft OAuth button");
    const after2 = await api().get(`/api/v1/tasks/${direct2.id}`).set("Cookie", owner).expect(200);
    expect(after2.body.title).toBe("Google testing suite"); // unselected -> untouched

    // Deciding twice is a conflict.
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/impacts/${impact.id}/approve`)
      .set("Cookie", owner)
      .send({ changeIds: [] })
      .expect(409);

    // Explicit analyze + reject applies nothing; sprint task keeps status + membership.
    const analyzed = await api()
      .post(`/api/v1/projects/${projectId}/tasks/impacts/analyze`)
      .set("Cookie", owner)
      .send({
        requirementId: requirement.id,
        beforeText: "Users can sign in with Microsoft OAuth",
        afterText: "Users can sign in with Apple OAuth",
      })
      .expect(201);
    expect(analyzed.body.status).toBe("PENDING");
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/impacts/${analyzed.body.id}/reject`)
      .set("Cookie", owner)
      .expect(201);
    const sprintAfter = await api()
      .get(`/api/v1/tasks/${sprintTask.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(sprintAfter.body.title).toBe("Google OAuth in sprint"); // rejected impact changed nothing
    expect(sprintAfter.body.status).not.toBe("CANCELLED");
    expect(sprintAfter.body.sprintId).toBe(sprintId);

    await api()
      .get(`/api/v1/projects/${projectId}/tasks/impacts`)
      .set("Cookie", outsider)
      .expect(404);
  });

  it("Subphase 3.10.20: assignment notifies assignee (actor excluded), preference-off suppresses, status change notifies, mark-read persists, weekly report composes", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    async function signIn(email: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `notif-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Notif Owner");
    const memberEmail = `notif-member-${stamp}@example.com`;
    await register(memberEmail, "Notif Member");
    const member = await signIn(memberEmail);
    const outsider = await register(`notif-outsider-${stamp}@example.com`, "Notif Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Notif WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Notif Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    expect(memberUser).not.toBeNull();

    async function mkAssigned(title: string) {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          acceptanceCriteria: [`${title} verified`],
          estimate: { value: 4, unit: "HOURS", uncertain: false },
          assigneeId: memberUser!.id,
        })
        .expect(201);
      return res.body as { id: string; key: string; version: number };
    }
    const notifBase = `/api/v1/projects/${projectId}/tasks/notifications`;
    async function myNotifications(cookie: string) {
      const res = await api().get(notifBase).set("Cookie", cookie).expect(200);
      return res.body as {
        items: {
          id: string;
          kind: string;
          title: string;
          entityId: string;
          readAt: string | null;
        }[];
        unreadCount: number;
      };
    }

    // 1) Assignment on create notifies the assignee, not the actor.
    const t1 = await mkAssigned("Assigned work one");
    const memberInbox1 = await myNotifications(member);
    const assigned = memberInbox1.items.filter(
      (n) => n.kind === "task.assigned" && n.entityId === t1.id,
    );
    expect(assigned).toHaveLength(1);
    expect(memberInbox1.unreadCount).toBeGreaterThanOrEqual(1);
    const ownerInbox = await myNotifications(owner);
    expect(ownerInbox.items.filter((n) => n.entityId === t1.id)).toHaveLength(0);

    // 2) Preference-off suppresses assignment notifications.
    await api()
      .put(`/api/v1/projects/${projectId}/tasks/notification-preferences`)
      .set("Cookie", member)
      .send({ prefs: { "task.assigned": false } })
      .expect(200);
    const t2 = await mkAssigned("Assigned work two");
    const memberInbox2 = await myNotifications(member);
    expect(memberInbox2.items.filter((n) => n.entityId === t2.id)).toHaveLength(0);

    // 3) Status change notifies the assignee; re-enabling prefs lets it through.
    await api()
      .put(`/api/v1/projects/${projectId}/tasks/notification-preferences`)
      .set("Cookie", member)
      .send({ prefs: { "task.assigned": true } })
      .expect(200);
    const fresh = await api().get(`/api/v1/tasks/${t2.id}`).set("Cookie", owner).expect(200);
    await api()
      .post(`/api/v1/tasks/${t2.id}/transition`)
      .set("Cookie", owner)
      .send({ toStatus: "READY", version: fresh.body.version })
      .expect(201);
    const memberInbox3 = await myNotifications(member);
    expect(
      memberInbox3.items.filter((n) => n.kind === "task.status_changed" && n.entityId === t2.id),
    ).toHaveLength(1);

    // 4) Mark-read persists; read-all zeroes the unread count.
    const target = memberInbox3.items.find((n) => !n.readAt)!;
    const readRes = await api()
      .post(`${notifBase}/${target.id}/read`)
      .set("Cookie", member)
      .expect(201);
    expect(readRes.body.readAt).not.toBeNull();
    const beforeAll = (await myNotifications(member)).unreadCount;
    expect(beforeAll).toBeGreaterThanOrEqual(1);
    await api().post(`${notifBase}/read-all`).set("Cookie", member).expect(201);
    expect((await myNotifications(member)).unreadCount).toBe(0);

    // 5) Weekly report composes dashboard + risks + digest + narrative.
    const report = await api()
      .get(`/api/v1/projects/${projectId}/tasks/reports/weekly`)
      .set("Cookie", owner)
      .expect(200);
    expect(report.body.projectId).toBe(projectId);
    expect(report.body.dashboard.totalTasks).toBeGreaterThanOrEqual(2);
    expect(typeof report.body.risks.total).toBe("number");
    expect(report.body.summary).toContain("Weekly report");
    expect(Array.isArray(report.body.bullets)).toBe(true);
    expect(Array.isArray(report.body.digest)).toBe(true);

    await api().get(notifBase).set("Cookie", outsider).expect(404);
  });

  it("Subphase 3.10.21: threaded comments + mention fan-out, atomic bulk edit, attachment lifecycle, own saved filters, task brief", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    async function signIn(email: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `collab-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Collab Owner");
    const memberEmail = `collab-member-${stamp}@example.com`;
    await register(memberEmail, "Collab Member");
    const member = await signIn(memberEmail);
    const viewerEmail = `collab-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Collab Viewer");
    const viewer = await signIn(viewerEmail);
    const outsider = await register(`collab-outsider-${stamp}@example.com`, "Collab Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Collab WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Collab Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    expect(memberUser).not.toBeNull();

    async function mkTask(title: string, priority = "LOW") {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          acceptanceCriteria: [`${title} verified`],
          estimate: { value: 2, unit: "HOURS", uncertain: false },
          priority,
        })
        .expect(201);
      return res.body as { id: string; key: string; version: number; priority: string };
    }
    const t1 = await mkTask("Collab anchor task");
    const t2 = await mkTask("Collab bulk task");

    // 1) Threaded comments: reply persists parentId; bogus/cross-task parents rejected.
    const root = await api()
      .post(`/api/v1/tasks/${t1.id}/comments`)
      .set("Cookie", owner)
      .send({ body: "Root comment" })
      .expect(201);
    expect(root.body.parentId).toBeNull();
    const reply = await api()
      .post(`/api/v1/tasks/${t1.id}/comments`)
      .set("Cookie", member)
      .send({ body: "Reply here", parentId: root.body.id })
      .expect(201);
    expect(reply.body.parentId).toBe(root.body.id);
    await api()
      .post(`/api/v1/tasks/${t1.id}/comments`)
      .set("Cookie", owner)
      .send({ body: "Bad parent", parentId: "missing-comment-id" })
      .expect(400);
    const otherRoot = await api()
      .post(`/api/v1/tasks/${t2.id}/comments`)
      .set("Cookie", owner)
      .send({ body: "Other task root" })
      .expect(201);
    await api()
      .post(`/api/v1/tasks/${t1.id}/comments`)
      .set("Cookie", owner)
      .send({ body: "Cross-task reply", parentId: otherRoot.body.id })
      .expect(400);
    const commentList = await api()
      .get(`/api/v1/tasks/${t1.id}/comments`)
      .set("Cookie", viewer)
      .expect(200);
    expect(commentList.body.some((c: { id: string }) => c.id === reply.body.id)).toBe(true);
    await api().get(`/api/v1/tasks/${t1.id}/comments`).set("Cookie", outsider).expect(404);

    // 2) @mention fans out a comment.mentioned notification to the member only.
    await api()
      .post(`/api/v1/tasks/${t1.id}/comments`)
      .set("Cookie", owner)
      .send({ body: `@${memberUser!.id} please review this` })
      .expect(201);
    const memberInbox = await api()
      .get(`/api/v1/projects/${projectId}/tasks/notifications`)
      .set("Cookie", member)
      .expect(200);
    expect(
      (memberInbox.body.items as { kind: string; entityId: string }[]).filter(
        (n) => n.kind === "comment.mentioned" && n.entityId === t1.id,
      ),
    ).toHaveLength(1);
    const ownerInbox = await api()
      .get(`/api/v1/projects/${projectId}/tasks/notifications`)
      .set("Cookie", owner)
      .expect(200);
    expect(
      (ownerInbox.body.items as { kind: string; entityId: string }[]).filter(
        (n) => n.kind === "comment.mentioned" && n.entityId === t1.id,
      ),
    ).toHaveLength(0);

    // 3) Bulk edit applies to all; one bad id rejects everything atomically.
    const bulk = await api()
      .post(`/api/v1/projects/${projectId}/tasks/bulk-edit`)
      .set("Cookie", owner)
      .send({ taskIds: [t1.id, t2.id], patch: { priority: "HIGH" } })
      .expect(201);
    expect(bulk.body.updated).toBe(2);
    const t1After = await api().get(`/api/v1/tasks/${t1.id}`).set("Cookie", owner).expect(200);
    expect(t1After.body.priority).toBe("HIGH");
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/bulk-edit`)
      .set("Cookie", owner)
      .send({ taskIds: [t1.id, "missing-task-id"], patch: { priority: "LOW" } })
      .expect(400);
    const t1Still = await api().get(`/api/v1/tasks/${t1.id}`).set("Cookie", owner).expect(200);
    expect(t1Still.body.priority).toBe("HIGH");
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/bulk-edit`)
      .set("Cookie", viewer)
      .send({ taskIds: [t1.id], patch: { priority: "LOW" } })
      .expect(403);

    // 4) Attachments: metadata lifecycle, viewer upload forbidden.
    const att = await api()
      .post(`/api/v1/tasks/${t1.id}/attachments`)
      .set("Cookie", member)
      .send({ fileName: "spec.pdf", mimeType: "application/pdf", sizeBytes: 2048 })
      .expect(201);
    expect(String(att.body.storageKey)).toMatch(/^local\//);
    expect(att.body.fileName).toBe("spec.pdf");
    await api()
      .post(`/api/v1/tasks/${t1.id}/attachments`)
      .set("Cookie", viewer)
      .send({ fileName: "nope.pdf", mimeType: "application/pdf", sizeBytes: 10 })
      .expect(403);
    const attList = await api()
      .get(`/api/v1/tasks/${t1.id}/attachments`)
      .set("Cookie", viewer)
      .expect(200);
    expect(attList.body.some((a: { id: string }) => a.id === att.body.id)).toBe(true);
    await api()
      .delete(`/api/v1/tasks/${t1.id}/attachments/${att.body.id}`)
      .set("Cookie", member)
      .expect(200);
    const attList2 = await api()
      .get(`/api/v1/tasks/${t1.id}/attachments`)
      .set("Cookie", owner)
      .expect(200);
    expect(attList2.body.some((a: { id: string }) => a.id === att.body.id)).toBe(false);

    // 5) Saved filters are private to their owner.
    const filter = await api()
      .post(`/api/v1/projects/${projectId}/tasks/filters`)
      .set("Cookie", member)
      .send({ name: "Ready mine", filter: { statuses: ["READY"] } })
      .expect(201);
    const memberFilters = await api()
      .get(`/api/v1/projects/${projectId}/tasks/filters`)
      .set("Cookie", member)
      .expect(200);
    expect(memberFilters.body.some((f: { id: string }) => f.id === filter.body.id)).toBe(true);
    const ownerFilters = await api()
      .get(`/api/v1/projects/${projectId}/tasks/filters`)
      .set("Cookie", owner)
      .expect(200);
    expect(ownerFilters.body.some((f: { id: string }) => f.id === filter.body.id)).toBe(false);
    await api()
      .delete(`/api/v1/projects/${projectId}/tasks/filters/${filter.body.id}`)
      .set("Cookie", owner)
      .expect(404);
    await api()
      .delete(`/api/v1/projects/${projectId}/tasks/filters/${filter.body.id}`)
      .set("Cookie", member)
      .expect(200);

    // 6) AI task brief composes deterministic summary keyed by the task key.
    const brief = await api()
      .post(`/api/v1/tasks/${t1.id}/brief`)
      .set("Cookie", member)
      .expect(201);
    expect(brief.body.taskKey).toBe(t1.key);
    expect(String(brief.body.summary)).toContain(t1.key);
    expect(Array.isArray(brief.body.bullets)).toBe(true);
    await api().post(`/api/v1/tasks/${t1.id}/brief`).set("Cookie", outsider).expect(404);
  });

  it("Subphase 3.10.22: export formats + PDF, import preview/confirm atomicity, integration contract state machine (no live sync)", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    async function signIn(email: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `io-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "IO Owner");
    const memberEmail = `io-member-${stamp}@example.com`;
    await register(memberEmail, "IO Member");
    const member = await signIn(memberEmail);
    const viewerEmail = `io-viewer-${stamp}@example.com`;
    await register(viewerEmail, "IO Viewer");
    const viewer = await signIn(viewerEmail);
    const outsider = await register(`io-outsider-${stamp}@example.com`, "IO Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `IO WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "IO Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    async function mkTask(title: string) {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          acceptanceCriteria: [`${title} verified`],
          estimate: { value: 2, unit: "HOURS", uncertain: false },
        })
        .expect(201);
      return res.body as { id: string; key: string };
    }
    await mkTask("Exportable alpha");
    await mkTask("Exportable beta");

    // 1) Exports: CSV/JSON/MD contain seeded tasks; bad format 400; outsider 404.
    const csvRes = await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=csv`)
      .set("Cookie", viewer)
      .expect(200);
    expect(String(csvRes.headers["content-type"])).toContain("text/csv");
    expect(csvRes.text).toContain("key,title,kind");
    expect(csvRes.text).toContain("Exportable alpha");
    expect(csvRes.text).toContain("Exportable beta");

    const jsonRes = await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=json`)
      .set("Cookie", owner)
      .expect(200);
    const jsonRows = JSON.parse(jsonRes.text) as { title: string }[];
    expect(jsonRows.map((r) => r.title)).toContain("Exportable alpha");

    const mdRes = await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=md`)
      .set("Cookie", owner)
      .expect(200);
    expect(mdRes.text).toContain("| key | title |");
    expect(mdRes.text).toContain("Exportable beta");

    await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=xml`)
      .set("Cookie", owner)
      .expect(400);
    await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=csv`)
      .set("Cookie", outsider)
      .expect(404);

    // 2) PDF summary export streams a minimal PDF.
    const pdfRes = await api()
      .get(`/api/v1/projects/${projectId}/tasks/export.pdf`)
      .set("Cookie", viewer)
      .expect(200);
    expect(String(pdfRes.headers["content-type"])).toContain("application/pdf");
    const pdfBody = pdfRes.body as Buffer;
    expect(Buffer.isBuffer(pdfBody)).toBe(true);
    expect(pdfBody.subarray(0, 4).toString("utf8")).toBe("%PDF");

    async function taskTitles(): Promise<string[]> {
      const res = await api()
        .get(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .expect(200);
      return (res.body as { title: string }[]).map((t) => t.title);
    }

    const badCsv = [
      "title,kind,type,priority,estimateValue,estimateUnit,estimateUncertain",
      "Imported one,TASK,FEATURE_IMPLEMENTATION,HIGH,3,HOURS,false",
      ",TASK,FEATURE_IMPLEMENTATION,LOW,1,HOURS,false",
    ].join("\n");
    const goodCsv = [
      "title,kind,type,priority,estimateValue,estimateUnit,estimateUncertain",
      "Imported one,TASK,FEATURE_IMPLEMENTATION,HIGH,3,HOURS,false",
      "Imported two,TASK,BUG_FIX,LOW,1,DAYS,true",
    ].join("\n");

    // 3) Preview is a dry run: reports errors, creates nothing; viewer forbidden.
    const beforeIds = await taskTitles();
    const preview = await api()
      .post(`/api/v1/projects/${projectId}/tasks/import/preview`)
      .set("Cookie", member)
      .send({ format: "csv", content: badCsv })
      .expect(201);
    expect(preview.body.totalRows).toBe(2);
    expect(preview.body.validRows).toBe(1);
    expect(preview.body.errors).toHaveLength(1);
    expect(preview.body.errors[0].row).toBe(2);
    expect(await taskTitles()).toEqual(beforeIds);
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/import/preview`)
      .set("Cookie", viewer)
      .send({ format: "csv", content: goodCsv })
      .expect(403);

    // 4) Confirm with an invalid row aborts everything (atomic).
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/import/confirm`)
      .set("Cookie", member)
      .send({ format: "csv", content: badCsv })
      .expect(400);
    expect(await taskTitles()).toEqual(beforeIds);

    // 5) Confirm with clean payload creates via the normal create path.
    const confirm = await api()
      .post(`/api/v1/projects/${projectId}/tasks/import/confirm`)
      .set("Cookie", member)
      .send({ format: "csv", content: goodCsv })
      .expect(201);
    expect(confirm.body.created).toBe(2);
    const afterTitles = await taskTitles();
    expect(afterTitles).toContain("Imported one");
    expect(afterTitles).toContain("Imported two");

    // 6) Integration contracts: manual state machine only, no sync endpoints.
    const contract = await api()
      .post(`/api/v1/projects/${projectId}/integrations`)
      .set("Cookie", owner)
      .send({
        provider: "JIRA",
        externalProjectKey: "CRM-EXT",
        fieldOwnership: { title: "external" },
      })
      .expect(201);
    expect(contract.body.state).toBe("NOT_CONNECTED");
    expect(contract.body.fieldOwnership).toEqual({ title: "external" });
    const contractId = contract.body.id as string;
    await api()
      .patch(`/api/v1/projects/${projectId}/integrations/${contractId}`)
      .set("Cookie", owner)
      .send({ state: "CONNECTED" })
      .expect(400);
    const connecting = await api()
      .patch(`/api/v1/projects/${projectId}/integrations/${contractId}`)
      .set("Cookie", owner)
      .send({ state: "CONNECTING" })
      .expect(200);
    expect(connecting.body.state).toBe("CONNECTING");
    await api()
      .patch(`/api/v1/projects/${projectId}/integrations/${contractId}`)
      .set("Cookie", owner)
      .send({ state: "CONNECTED" })
      .expect(200);
    const syncing = await api()
      .patch(`/api/v1/projects/${projectId}/integrations/${contractId}`)
      .set("Cookie", owner)
      .send({ state: "SYNCING", lastSyncedRevision: 42 })
      .expect(200);
    expect(syncing.body.state).toBe("SYNCING");
    expect(syncing.body.lastSyncedRevision).toBe(42);
    const list = await api()
      .get(`/api/v1/projects/${projectId}/integrations`)
      .set("Cookie", viewer)
      .expect(200);
    expect(list.body.some((c: { id: string }) => c.id === contractId)).toBe(true);
    await api()
      .post(`/api/v1/projects/${projectId}/integrations`)
      .set("Cookie", viewer)
      .send({ provider: "LINEAR", externalProjectKey: "X-1" })
      .expect(403);
    await api()
      .get(`/api/v1/projects/${projectId}/integrations`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .patch(`/api/v1/projects/${projectId}/integrations/missing-id`)
      .set("Cookie", owner)
      .send({ state: "CONNECTING" })
      .expect(404);
    await api()
      .post(`/api/v1/projects/${projectId}/integrations/${contractId}/sync`)
      .set("Cookie", owner)
      .send({})
      .expect(404);
  });

  it("Subphase 3.10.23: authz sweep outsider-404/viewer-403 across task surface, payload caps, consistent error envelope, queue fallback diagnostics", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    async function signIn(email: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `sweep-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Sweep Owner");
    const memberEmail = `sweep-member-${stamp}@example.com`;
    await register(memberEmail, "Sweep Member");
    const member = await signIn(memberEmail);
    const viewerEmail = `sweep-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Sweep Viewer");
    const viewer = await signIn(viewerEmail);
    const outsider = await register(`sweep-outsider-${stamp}@example.com`, "Sweep Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sweep WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Sweep Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const taskRes = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({
        title: "Sweep anchor task",
        acceptanceCriteria: ["Sweep anchor verified"],
        estimate: { value: 2, unit: "HOURS", uncertain: false },
      })
      .expect(201);
    const taskId = taskRes.body.id as string;
    const fresh = await api().get(`/api/v1/tasks/${taskId}`).set("Cookie", owner).expect(200);
    const version = fresh.body.version as number;
    const goodCsv =
      "title,kind,type,priority,estimateValue,estimateUnit,estimateUncertain\nSweep imported,TASK,FEATURE_IMPLEMENTATION,HIGH,1,HOURS,false";

    // 1) Outsider sweep: every task-surface path 404s (existence never leaks).
    const outsider404 = await api().get(`/api/v1/tasks/${taskId}`).set("Cookie", outsider);
    expect(outsider404.status).toBe(404);
    await api().get(`/api/v1/tasks/${taskId}/comments`).set("Cookie", outsider).expect(404);
    await api()
      .get(`/api/v1/projects/${projectId}/tasks/notifications`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=csv`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .get(`/api/v1/projects/${projectId}/integrations`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .post(`/api/v1/tasks/${taskId}/transition`)
      .set("Cookie", outsider)
      .send({ toStatus: "READY", version })
      .expect(404);
    await api()
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set("Cookie", outsider)
      .send({ body: "intrusion" })
      .expect(404);
    await api().post(`/api/v1/tasks/${taskId}/brief`).set("Cookie", outsider).expect(404);
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/bulk-edit`)
      .set("Cookie", outsider)
      .send({ taskIds: [taskId], patch: { priority: "HIGH" } })
      .expect(404);
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/import/confirm`)
      .set("Cookie", outsider)
      .send({ format: "csv", content: goodCsv })
      .expect(404);

    // 2) Viewer sweep: reads pass, every mutation 403s.
    await api().get(`/api/v1/tasks/${taskId}`).set("Cookie", viewer).expect(200);
    await api().get(`/api/v1/tasks/${taskId}/comments`).set("Cookie", viewer).expect(200);
    await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=csv`)
      .set("Cookie", viewer)
      .expect(200);
    await api().get(`/api/v1/projects/${projectId}/integrations`).set("Cookie", viewer).expect(200);
    await api()
      .post(`/api/v1/tasks/${taskId}/transition`)
      .set("Cookie", viewer)
      .send({ toStatus: "READY", version })
      .expect(403);
    await api()
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set("Cookie", viewer)
      .send({ body: "viewer comment" })
      .expect(403);
    await api()
      .post(`/api/v1/tasks/${taskId}/attachments`)
      .set("Cookie", viewer)
      .send({ fileName: "v.pdf", mimeType: "application/pdf", sizeBytes: 10 })
      .expect(403);
    const viewerBulk = await api()
      .post(`/api/v1/projects/${projectId}/tasks/bulk-edit`)
      .set("Cookie", viewer)
      .send({ taskIds: [taskId], patch: { priority: "HIGH" } });
    expect(viewerBulk.status).toBe(403);
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/import/confirm`)
      .set("Cookie", viewer)
      .send({ format: "csv", content: goodCsv })
      .expect(403);
    await api()
      .post(`/api/v1/projects/${projectId}/integrations`)
      .set("Cookie", viewer)
      .send({ provider: "JIRA", externalProjectKey: "SWEEP-1" })
      .expect(403);
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/filters`)
      .set("Cookie", viewer)
      .send({ name: "viewer filter", filter: {} })
      .expect(403);

    // 3) Payload caps reject oversize inputs with 400.
    const capped404 = outsider404.body as Record<string, unknown>;
    const comment400 = await api()
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set("Cookie", member)
      .send({ body: "x".repeat(10001) });
    expect(comment400.status).toBe(400);
    await api()
      .post(`/api/v1/tasks/${taskId}/attachments`)
      .set("Cookie", member)
      .send({ fileName: "big.pdf", mimeType: "application/pdf", sizeBytes: 10 * 1024 * 1024 + 1 })
      .expect(400);
    const hugeContent = `title\n${"a".repeat(2_000_001)}`;
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/import/preview`)
      .set("Cookie", member)
      .send({ format: "csv", content: hugeContent })
      .expect(400);

    // 4) Error envelope is consistent across 400/403/404.
    const shapes = [comment400.body, viewerBulk.body, capped404].map((b) => {
      const body = b as { error?: { code?: unknown }; path?: unknown; timestamp?: unknown };
      return {
        keys: Object.keys(body).sort(),
        codeType: typeof body.error?.code,
        path: body.path,
        timestamp: typeof body.timestamp,
      };
    });
    expect(shapes[0]?.codeType).toBe("string");
    expect(shapes[0]?.keys).toEqual(shapes[1]?.keys);
    expect(shapes[0]?.keys).toEqual(shapes[2]?.keys);
    expect(typeof shapes[0]?.path).toBe("string");
    expect(shapes[0]?.timestamp).toBe("string");

    // 5) Queue fallback: without Redis the API reports in-process execution.
    const diag = await api().get("/api/v1/health/diagnostics").expect(200);
    expect(diag.body.queue).toBe("in-process fallback");
    expect(["not-configured", "down"]).toContain(diag.body.checks.redis);
  });

  it("Subphase 3.10.24: SaaS-CRM-MVP 14-step journey over quality fixture (200 tasks/40 epics/100 subtasks/80 deps/10 sprints)", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    async function signIn(email: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `crm-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "CRM Owner");
    const memberEmail = `crm-member-${stamp}@example.com`;
    await register(memberEmail, "CRM Member");
    const member = await signIn(memberEmail);
    const outsider = await register(`crm-outsider-${stamp}@example.com`, "CRM Outsider");

    // Step 1: execution workspace + approved roadmap requirement.
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `CRM WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "SaaS CRM MVP", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    expect(ownerUser).not.toBeNull();
    expect(memberUser).not.toBeNull();
    const requirement = await prisma.productEntity.create({
      data: {
        workspace: { connect: { id: workspaceId } },
        project: { connect: { id: projectId } },
        type: "REQUIREMENT",
        title: "Authentication and customer management",
        payloadJson: JSON.stringify({
          statement: "Users can sign in with social login via Google OAuth",
        }),
        creator: { connect: { id: ownerUser!.id } },
        updater: { connect: { id: ownerUser!.id } },
      },
    });

    // Quality fixture (deterministic): 40 epics + 60 tasks + 100 subtasks,
    // 80 BLOCKS deps, 10 sprints — seeded in bulk alongside the journey.
    const fxStatuses = ["BACKLOG", "READY", "IN_PROGRESS", "IN_REVIEW", "DONE"];
    const epicRows = Array.from({ length: 40 }, (_, i) => ({
      id: `q4-${stamp}-epic-${i}`,
      key: `Q4E-${i}`,
      projectId,
      workspaceId,
      kind: "EPIC",
      title: `CRM epic ${i}`,
      status: fxStatuses[i % fxStatuses.length]!,
      priority: ["LOW", "MEDIUM", "HIGH", "CRITICAL"][i % 4]!,
      priorityRank: i,
      estimateValue: 8,
      estimateUnit: "HOURS",
      estimateUncertain: false,
    }));
    const fxTaskRows = Array.from({ length: 60 }, (_, i) => ({
      id: `q4-${stamp}-task-${i}`,
      key: `Q4T-${i}`,
      projectId,
      workspaceId,
      kind: "TASK",
      title: `CRM task ${i}`,
      status: fxStatuses[(i + 1) % fxStatuses.length]!,
      priority: ["LOW", "MEDIUM", "HIGH", "CRITICAL"][(i + 1) % 4]!,
      priorityRank: 100 + i,
      parentId: epicRows[i % 40]!.id,
      estimateValue: 4,
      estimateUnit: "HOURS",
      estimateUncertain: i % 3 === 0,
      acceptanceCriteriaJson: JSON.stringify([`CRM task ${i} verified`]),
    }));
    const fxSubRows = Array.from({ length: 100 }, (_, i) => ({
      id: `q4-${stamp}-sub-${i}`,
      key: `Q4S-${i}`,
      projectId,
      workspaceId,
      kind: "SUBTASK",
      title: `CRM subtask ${i}`,
      status: fxStatuses[(i + 2) % fxStatuses.length]!,
      priority: "MEDIUM",
      priorityRank: 200 + i,
      parentId: fxTaskRows[i % 60]!.id,
      estimateValue: 2,
      estimateUnit: "HOURS",
      estimateUncertain: false,
      acceptanceCriteriaJson: JSON.stringify([`CRM subtask ${i} verified`]),
    }));
    await prisma.task.createMany({ data: [...epicRows, ...fxTaskRows, ...fxSubRows] });
    const pool = [...fxTaskRows, ...fxSubRows];
    await prisma.taskDependency.createMany({
      data: Array.from({ length: 80 }, (_, i) => ({
        fromTaskId: pool[i]!.id,
        toTaskId: pool[i + 1]!.id,
        type: "BLOCKS",
        createdById: ownerUser!.id,
      })),
    });
    await prisma.sprint.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({
        id: `q4-${stamp}-sprint-${i}`,
        projectId,
        workspaceId,
        name: `Fixture sprint ${i}`,
        status: i % 2 === 0 ? "COMPLETED" : "PLANNED",
        startDate: new Date(Date.now() - i * 14 * 24 * 3600 * 1000),
        endDate: new Date(Date.now() - i * 14 * 24 * 3600 * 1000 + 13 * 24 * 3600 * 1000),
      })),
    });
    expect(await prisma.task.count({ where: { projectId, kind: "EPIC" } })).toBe(40);
    expect(await prisma.task.count({ where: { projectId, kind: "SUBTASK" } })).toBe(100);
    expect(await prisma.task.count({ where: { projectId } })).toBe(200);
    expect(await prisma.sprint.count({ where: { projectId } })).toBe(10);
    const fxDeps = await prisma.taskDependency.count({
      where: { fromTask: { projectId } },
    });
    expect(fxDeps).toBe(80);

    async function mkTask(title: string, extra: Record<string, unknown> = {}) {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          acceptanceCriteria: [`${title} verified`],
          estimate: { value: 4, unit: "HOURS", uncertain: false },
          ...extra,
        })
        .expect(201);
      return res.body as { id: string; key: string; version: number };
    }
    async function freshVersion(taskId: string): Promise<number> {
      const res = await api().get(`/api/v1/tasks/${taskId}`).set("Cookie", owner).expect(200);
      return res.body.version as number;
    }
    async function moveTo(taskId: string, toStatus: string): Promise<void> {
      await api()
        .post(`/api/v1/tasks/${taskId}/transition`)
        .set("Cookie", owner)
        .send({ toStatus, version: await freshVersion(taskId) })
        .expect(201);
    }

    // Step 2: decompose the requirement — structured candidates, nothing invented.
    const preview = await api()
      .post(`/api/v1/projects/${projectId}/tasks/decompose-preview`)
      .set("Cookie", owner)
      .send({ sourceKind: "REQUIREMENT", sourceId: requirement.id })
      .expect(201);
    const proposals = preview.body.proposals as {
      title: string;
      type: string;
      required: boolean;
      duplicateOfKey: string | null;
      notes: string[];
    }[];
    expect(proposals.length).toBeGreaterThanOrEqual(3);
    expect(proposals.flatMap((p) => p.notes).join(" ")).toContain("owner");
    expect(preview.body.sourceLink.id).toBe(requirement.id);
    expect(await prisma.task.count({ where: { projectId } })).toBe(200); // preview persisted nothing

    // Step 3: approve a subset — persistent identities, no invented owner/deadline.
    const accepted = proposals
      .filter((p) => !p.duplicateOfKey)
      .slice(0, 3)
      .map((p) => ({
        title: p.title,
        type: p.type,
        acceptanceCriteria: [] as string[],
        required: p.required,
        sourceLinks: [preview.body.sourceLink],
      }));
    const confirmed = await api()
      .post(`/api/v1/projects/${projectId}/tasks/decompose`)
      .set("Cookie", owner)
      .send({ proposals: accepted })
      .expect(201);
    const created = confirmed.body.created as {
      id: string;
      key: string;
      assigneeId: string | null;
      dueDate: string | null;
      sourceLinks: { id: string }[];
    }[];
    expect(created).toHaveLength(3);
    for (const t of created) {
      expect(t.key).toBeTruthy();
      expect(t.assigneeId).toBeNull();
      expect(t.dueDate).toBeNull();
      expect(t.sourceLinks.some((l) => l.id === requirement.id)).toBe(true);
    }
    const lead = created[0]!;

    // Step 4: organize into epic hierarchy (anchors used again in steps 10-11).
    const authEpic = await mkTask("Authentication epic", { kind: "EPIC" });
    const socialTask = await mkTask("Social OAuth button", {
      parentId: authEpic.id,
      assigneeId: memberUser!.id,
    });
    await api()
      .post(`/api/v1/tasks/${socialTask.id}/source-links`)
      .set("Cookie", owner)
      .send({ kind: "REQUIREMENT", id: requirement.id })
      .expect(201);
    const loginTask = await mkTask("Login session handling", { parentId: authEpic.id });
    await api()
      .post(`/api/v1/tasks/${loginTask.id}/source-links`)
      .set("Cookie", owner)
      .send({ kind: "REQUIREMENT", id: requirement.id })
      .expect(201);
    const leadSub = await mkTask("Lead subtask", { kind: "SUBTASK", parentId: lead.id });
    const children = await api()
      .get(`/api/v1/projects/${projectId}/tasks?parentId=${authEpic.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(children.body).toHaveLength(2);
    expect(leadSub.id).toBeTruthy();

    // Step 5: assign the member (membership validated by the API).
    await api()
      .patch(`/api/v1/tasks/${lead.id}`)
      .set("Cookie", owner)
      .send({ assigneeId: memberUser!.id, version: await freshVersion(lead.id) })
      .expect(200);
    const leadNow = await api().get(`/api/v1/tasks/${lead.id}`).set("Cookie", owner).expect(200);
    expect(leadNow.body.assigneeId).toBe(memberUser!.id);

    // Step 6: two-week sprint with the lead task + login anchor; agent PREPARE (no writes).
    const sprintRes = await api()
      .post(`/api/v1/projects/${projectId}/tasks/sprints`)
      .set("Cookie", owner)
      .send({
        name: "CRM MVP sprint 1",
        goal: "Authentication slice",
        startDate: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        endDate: new Date(Date.now() + 13 * 24 * 3600 * 1000).toISOString(),
      })
      .expect(201);
    const sprintId = sprintRes.body.sprint.id as string;
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/sprints/${sprintId}/start`)
      .set("Cookie", owner)
      .expect(201);
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/sprints/${sprintId}/tasks`)
      .set("Cookie", owner)
      .send({ taskIds: [lead.id, loginTask.id] })
      .expect(201);
    const sprintsBefore = await api()
      .get(`/api/v1/projects/${projectId}/tasks/sprints`)
      .set("Cookie", owner)
      .expect(200);
    const sprintCountBefore = (sprintsBefore.body as unknown[]).length;
    const prep = await api()
      .post(`/api/v1/projects/${projectId}/tasks/agent/invoke`)
      .set("Cookie", owner)
      .send({ tool: "task.prepare_sprint", mode: "PLAN", input: { capacityHours: 10 } })
      .expect(201);
    expect(prep.body.applied).toBe(false);
    const sprintsAfter = await api()
      .get(`/api/v1/projects/${projectId}/tasks/sprints`)
      .set("Cookie", owner)
      .expect(200);
    expect((sprintsAfter.body as unknown[]).length).toBe(sprintCountBefore);

    // Step 7: execute — firm up the estimate, then move into progress.
    await api()
      .patch(`/api/v1/tasks/${lead.id}`)
      .set("Cookie", owner)
      .send({
        acceptanceCriteria: ["Lead task acceptance verified"],
        estimate: { value: 4, unit: "HOURS", uncertain: false },
        version: await freshVersion(lead.id),
      })
      .expect(200);
    await moveTo(lead.id, "READY");
    await moveTo(lead.id, "IN_PROGRESS");

    // Step 8: block an API task — downstream identified + risk notified.
    const blocker = await mkTask("Payments API client");
    const downstream = await mkTask("Checkout summary page");
    await api()
      .post(`/api/v1/tasks/${blocker.id}/dependencies`)
      .set("Cookie", owner)
      .send({ toTaskId: downstream.id, type: "BLOCKS" })
      .expect(201);
    await moveTo(downstream.id, "READY");
    await moveTo(blocker.id, "READY");
    await moveTo(blocker.id, "IN_PROGRESS");
    await moveTo(blocker.id, "BLOCKED");
    // Blocked-dependency risks only fire after >=2 blocked days; rewrite the
    // blocker history as synthetic aging events (mirrors the 3.10.17 fixture).
    const dayMs = 24 * 3600 * 1000;
    await prisma.taskActivity.deleteMany({ where: { taskId: blocker.id } });
    await prisma.taskActivity.createMany({
      data: [
        {
          taskId: blocker.id,
          actorId: "seed",
          action: "task.status_changed",
          afterJson: JSON.stringify({ status: "IN_PROGRESS" }),
          createdAt: new Date(Date.now() - 5 * dayMs),
        },
        {
          taskId: blocker.id,
          actorId: "seed",
          action: "task.status_changed",
          afterJson: JSON.stringify({ status: "BLOCKED" }),
          createdAt: new Date(Date.now() - 4 * dayMs),
        },
      ],
    });
    const graph = await api()
      .get(`/api/v1/projects/${projectId}/tasks/dependency-graph`)
      .set("Cookie", owner)
      .expect(200);
    const advisory = (graph.body.advisoryBlocked as { taskId: string; blockedBy: string[] }[]).find(
      (a) => a.taskId === downstream.id,
    );
    expect(advisory).toBeTruthy();
    expect(advisory!.blockedBy).toContain(blocker.id);
    const risks = await api()
      .get(`/api/v1/projects/${projectId}/tasks/risks`)
      .set("Cookie", owner)
      .expect(200);
    const blockedRisk = (risks.body as { riskKey: string }[]).find(
      (r) => r.riskKey === `blocked-dependency:${blocker.id}`,
    );
    expect(blockedRisk).toBeTruthy();
    await api()
      .patch(
        `/api/v1/projects/${projectId}/tasks/risks/${encodeURIComponent(blockedRisk!.riskKey)}`,
      )
      .set("Cookie", owner)
      .send({ status: "ACKNOWLEDGED", ownerId: memberUser!.id, note: "Vendor delayed credentials" })
      .expect(200);
    const memberInbox = await api()
      .get(`/api/v1/projects/${projectId}/tasks/notifications`)
      .set("Cookie", member)
      .expect(200);
    expect(
      (memberInbox.body.items as { kind: string; entityId: string }[]).filter(
        (n) => n.kind === "risk.detected" && n.entityId === blockedRisk!.riskKey,
      ).length,
    ).toBeGreaterThanOrEqual(1);

    // Step 9: verify the lead task with evidence + reviewer.
    const verification = await api()
      .post(`/api/v1/tasks/${lead.id}/verifications`)
      .set("Cookie", owner)
      .send({
        method: "TEST",
        result: "PASSED",
        evidence: "CI run #4242 green: https://ci.example/run/4242",
        reviewerId: ownerUser!.id,
      })
      .expect(201);
    expect(verification.body.result).toBe("PASSED");
    const leadVerified = await api()
      .get(`/api/v1/tasks/${lead.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(leadVerified.body.verified).toBe(true);

    // Step 10: remove social login from scope — impact proposed, nothing auto-applied.
    await api()
      .patch(`/api/v1/entities/${requirement.id}`)
      .set("Cookie", owner)
      .send({
        payload: { statement: "Users can sign in with email via Google OAuth" },
        expectedVersion: requirement.version,
      })
      .expect(200);
    const impacts = await api()
      .get(`/api/v1/projects/${projectId}/tasks/impacts`)
      .set("Cookie", owner)
      .expect(200);
    const pendingImpacts = (
      impacts.body as {
        id: string;
        status: string;
        requirementEntityId: string;
        report: {
          directTaskIds: string[];
          proposedChanges: { changeId: string; taskId: string; after: string }[];
          consequences: { activeSprintTaskIds: string[] };
        };
      }[]
    ).filter((i) => i.status === "PENDING" && i.requirementEntityId === requirement.id);
    expect(pendingImpacts).toHaveLength(1);
    const impact = pendingImpacts[0]!;
    expect(impact.report.directTaskIds).toContain(socialTask.id);
    expect(impact.report.directTaskIds).toContain(loginTask.id);
    expect(impact.report.consequences.activeSprintTaskIds).toContain(loginTask.id);
    const socialBefore = await api()
      .get(`/api/v1/tasks/${socialTask.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(socialBefore.body.title).toBe("Social OAuth button");
    const loginBefore = await api()
      .get(`/api/v1/tasks/${loginTask.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(loginBefore.body.status).not.toBe("CANCELLED");
    expect(loginBefore.body.sprintId).toBe(sprintId);

    // Step 11: approve only the social task's title change.
    const socialChange = impact.report.proposedChanges.find(
      (c) => c.taskId === socialTask.id && c.changeId.endsWith("#title"),
    )!;
    expect(socialChange).toBeTruthy();
    const approved = await api()
      .post(`/api/v1/projects/${projectId}/tasks/impacts/${impact.id}/approve`)
      .set("Cookie", owner)
      .send({ changeIds: [socialChange.changeId] })
      .expect(201);
    expect(approved.body.status).toBe("APPLIED");
    const socialAfter = await api()
      .get(`/api/v1/tasks/${socialTask.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(socialAfter.body.title.toLowerCase()).toContain("email");
    expect(socialAfter.body.title.toLowerCase()).not.toContain("social");
    const loginAfter = await api()
      .get(`/api/v1/tasks/${loginTask.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(loginAfter.body.title).toBe("Login session handling"); // unselected -> untouched

    // Step 12: report — sprint burndown + weekly narrative with blockers/risks.
    const burn = await api()
      .get(`/api/v1/projects/${projectId}/tasks/progress/sprints/${sprintId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(burn.body.sprintId).toBe(sprintId);
    expect((burn.body.series as unknown[]).length).toBeGreaterThanOrEqual(3);
    const weekly = await api()
      .get(`/api/v1/projects/${projectId}/tasks/reports/weekly`)
      .set("Cookie", owner)
      .expect(200);
    expect(weekly.body.dashboard).toBeTruthy();
    expect(typeof weekly.body.summary).toBe("string");
    expect((weekly.body.risks as { total: number }).total).toBeGreaterThanOrEqual(1);

    // Step 13: export carries the revised title, key, status, and assignee.
    const csv = await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=csv`)
      .set("Cookie", owner)
      .expect(200);
    expect(csv.text).toContain(socialTask.key);
    expect(csv.text).toContain("Email OAuth button");
    expect(csv.text).toContain(memberUser!.id);

    // Step 14: unauthorized access is denied without leaking task data.
    const denied = await api().get(`/api/v1/tasks/${socialTask.id}`).set("Cookie", outsider);
    expect(denied.status).toBe(404);
    expect(JSON.stringify(denied.body)).not.toContain("Email OAuth button");
    await api()
      .get(`/api/v1/projects/${projectId}/tasks/export?format=csv`)
      .set("Cookie", outsider)
      .expect(404);
  });
});
