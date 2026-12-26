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

  it("Subphase 3.10.2: task domain create/revise/link/archive/retrieve preserves identity and history, optimistic 409, viewer 403 / outsider 404", async () => {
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
    const owner = await register(`task-owner-${stamp}@example.com`, "Task Owner");
    const viewerEmail = `task-viewer-${stamp}@example.com`;
    const outsiderEmail = `task-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Task Viewer");
    await register(outsiderEmail, "Task Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Task WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Execution Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const epicRes = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Billing overhaul", kind: "EPIC", priority: "HIGH" })
      .expect(201);
    expect(epicRes.body.key).toBe("TASK-001");

    const created = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({
        title: "Reset password flow",
        kind: "TASK",
        parentId: epicRes.body.id,
        type: "BUG_FIX",
        priority: "CRITICAL",
        estimate: { value: 8, unit: "HOURS", uncertain: true },
        acceptanceCriteria: ["Email arrives", "Link expires in 15m"],
      })
      .expect(201);
    expect(created.body.key).toBe("TASK-002");
    expect(created.body.status).toBe("BACKLOG");
    expect(created.body.estimateUncertain).toBe(true);
    expect(created.body.verified).toBe(false);
    const taskId = created.body.id as string;

    const revised = await api()
      .patch(`/api/v1/tasks/${taskId}`)
      .set("Cookie", owner)
      .send({ title: "Reset password flow (revised)", version: created.body.version })
      .expect(200);
    expect(revised.body.title).toContain("revised");
    expect(revised.body.version).toBe(created.body.version + 1);

    await api()
      .patch(`/api/v1/tasks/${taskId}`)
      .set("Cookie", owner)
      .send({ title: "Stale write", version: created.body.version })
      .expect(409);

    const linked = await api()
      .post(`/api/v1/tasks/${taskId}/source-links`)
      .set("Cookie", owner)
      .send({ kind: "REQUIREMENT", id: "req-123", label: "Password reset requirement" })
      .expect(201);
    expect(linked.body.sourceLinks).toHaveLength(1);

    const comment = await api()
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set("Cookie", owner)
      .send({ body: "Spike done, flow mapped" })
      .expect(201);
    expect(comment.body.body).toBe("Spike done, flow mapped");

    const archived = await api()
      .post(`/api/v1/tasks/${taskId}/archive`)
      .set("Cookie", owner)
      .send({})
      .expect(201);
    expect(archived.body.archivedAt).not.toBeNull();

    const list = await api()
      .get(`/api/v1/projects/${projectId}/tasks?archived=true`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.some((t: { id: string }) => t.id === taskId)).toBe(true);

    const history = await api()
      .get(`/api/v1/tasks/${taskId}/history`)
      .set("Cookie", owner)
      .expect(200);
    const actions = (history.body as { action: string }[]).map((h) => h.action);
    expect(actions).toContain("task.created");
    expect(actions).toContain("task.updated");
    expect(actions).toContain("task.archived");
    expect(actions).toContain("task.commented");

    await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", viewer)
      .send({ title: "Viewer attempt" })
      .expect(403);
    await api().get(`/api/v1/projects/${projectId}/tasks`).set("Cookie", outsider).expect(404);
  });

  it("Subphase 3.10.4: capture from requirement keeps navigable source link, duplicate guarded (409), bogus source 400, template fills type+criteria, viewer 403", async () => {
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
    const ownerEmail = `cap-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Capture Owner");
    const viewerEmail = `cap-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Capture Viewer");
    const viewer = await signIn(viewerEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Capture WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Capture Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();
    const requirement = await prisma.productEntity.create({
      data: {
        workspace: { connect: { id: workspaceId } },
        project: { connect: { id: projectId } },
        type: "REQUIREMENT",
        title: "Users can reset their password",
        creator: { connect: { id: ownerUser!.id } },
        updater: { connect: { id: ownerUser!.id } },
      },
    });

    const captured = await api()
      .post(`/api/v1/projects/${projectId}/tasks/from-artifact`)
      .set("Cookie", owner)
      .send({ sourceKind: "REQUIREMENT", sourceId: requirement.id, template: "feature" })
      .expect(201);
    expect(captured.body.title).toBe("Users can reset their password");
    expect(captured.body.sourceLinks).toHaveLength(1);
    expect(captured.body.sourceLinks[0].kind).toBe("REQUIREMENT");
    expect(captured.body.sourceLinks[0].id).toBe(requirement.id);
    expect(captured.body.acceptanceCriteria).toContain("Acceptance criteria defined");

    const fetched = await api()
      .get(`/api/v1/tasks/${captured.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(fetched.body.sourceLinks[0].id).toBe(requirement.id);

    await api()
      .post(`/api/v1/projects/${projectId}/tasks/from-artifact`)
      .set("Cookie", owner)
      .send({ sourceKind: "REQUIREMENT", sourceId: requirement.id, template: "feature" })
      .expect(409);

    await api()
      .post(`/api/v1/projects/${projectId}/tasks/from-artifact`)
      .set("Cookie", owner)
      .send({ sourceKind: "REQUIREMENT", sourceId: "does-not-exist" })
      .expect(400);

    const templated = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Crash on save", template: "bug-fix" })
      .expect(201);
    expect(templated.body.type).toBe("BUG_FIX");
    expect(templated.body.acceptanceCriteria).toContain("Reproduced");

    await api()
      .post(`/api/v1/projects/${projectId}/tasks/from-artifact`)
      .set("Cookie", viewer)
      .send({ sourceKind: "REQUIREMENT", sourceId: requirement.id, title: "Viewer capture" })
      .expect(403);
  });

  it("Subphase 3.10.5: decomposition preview persists nothing, strips invented owner/due date, marks duplicate, confirm creates linked tasks without assignees", async () => {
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
    const ownerEmail = `dec-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Decompose Owner");
    const viewerEmail = `dec-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Decompose Viewer");
    const viewer = await signIn(viewerEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Decompose WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Decompose Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    const requirement = await prisma.productEntity.create({
      data: {
        workspace: { connect: { id: workspaceId } },
        project: { connect: { id: projectId } },
        type: "REQUIREMENT",
        title: "Users must be able to reset their passwords securely",
        creator: { connect: { id: ownerUser!.id } },
        updater: { connect: { id: ownerUser!.id } },
      },
    });

    // Pre-existing captured task with the requirement title → duplicate bait.
    const capturedRes = await api()
      .post(`/api/v1/projects/${projectId}/tasks/from-artifact`)
      .set("Cookie", owner)
      .send({ sourceKind: "REQUIREMENT", sourceId: requirement.id })
      .expect(201);
    expect(capturedRes.body.key).toBe("TASK-001");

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
      uncertainEstimate: boolean;
    }[];
    expect(proposals.length).toBeGreaterThanOrEqual(10);
    expect(proposals[0]!.duplicateOfKey).toBe("TASK-001");
    const allNotes = proposals.flatMap((p) => p.notes).join(" ");
    expect(allNotes).toContain("owner");
    expect(allNotes).toContain("due date");
    expect(proposals.some((p) => p.type === "TESTING")).toBe(true);
    expect(proposals.some((p) => p.required === false)).toBe(true);
    expect(preview.body.sourceLink.id).toBe(requirement.id);

    // Preview persists nothing.
    const afterPreview = await api()
      .get(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .expect(200);
    expect(afterPreview.body).toHaveLength(1);

    const accepted = proposals
      .filter((p) => !p.duplicateOfKey)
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
    expect(confirmed.body.created).toHaveLength(accepted.length);
    expect(confirmed.body.skippedDuplicates).toHaveLength(0);
    for (const t of confirmed.body.created as {
      assigneeId: string | null;
      dueDate: string | null;
      sourceLinks: { id: string }[];
    }[]) {
      expect(t.assigneeId).toBeNull();
      expect(t.dueDate).toBeNull();
      expect(t.sourceLinks[0]?.id).toBe(requirement.id);
    }

    await api()
      .post(`/api/v1/projects/${projectId}/tasks/decompose-preview`)
      .set("Cookie", viewer)
      .send({ sourceKind: "REQUIREMENT", sourceId: requirement.id })
      .expect(403);
  }, 120000);

  it("Subphase 3.10.6: hierarchy kind/depth/cycle rules, bulk move atomicity, reorder persists", async () => {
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
    const owner = await register(`hier-owner-${stamp}@example.com`, "Hierarchy Owner");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Hierarchy WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Hierarchy Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const create = (body: Record<string, unknown>) =>
      api().post(`/api/v1/projects/${projectId}/tasks`).set("Cookie", owner).send(body);

    const epic = (await create({ title: "Epic A", kind: "EPIC" }).expect(201)).body;
    const epic2 = (await create({ title: "Epic B", kind: "EPIC" }).expect(201)).body;
    const task = (await create({ title: "Task A1", kind: "TASK", parentId: epic.id }).expect(201))
      .body;
    const sub = (await create({ title: "Sub A1a", kind: "SUBTASK", parentId: task.id }).expect(201))
      .body;

    // Kind/depth violations on create.
    await create({ title: "Bad sub under epic", kind: "SUBTASK", parentId: epic.id }).expect(400);
    await create({ title: "Sub under sub", kind: "SUBTASK", parentId: sub.id }).expect(400);
    await create({ title: "Orphan subtask", kind: "SUBTASK" }).expect(400);
    await create({ title: "Epic under task", kind: "EPIC", parentId: task.id }).expect(400);

    // Cycle guard on reparent: epic under its own descendant.
    await api()
      .patch(`/api/v1/tasks/${epic.id}`)
      .set("Cookie", owner)
      .send({ parentId: task.id, version: epic.version })
      .expect(400);

    // Bulk move: valid move applies; batch with invalid move applies nothing.
    const moved = await api()
      .post(`/api/v1/projects/${projectId}/tasks/bulk-move`)
      .set("Cookie", owner)
      .send({ moves: [{ taskId: task.id, parentId: epic2.id }] })
      .expect(201);
    expect(moved.body[0].parentId).toBe(epic2.id);

    await api()
      .post(`/api/v1/projects/${projectId}/tasks/bulk-move`)
      .set("Cookie", owner)
      .send({
        moves: [
          { taskId: task.id, parentId: epic.id },
          { taskId: sub.id, parentId: epic.id },
        ],
      })
      .expect(400);
    const afterBadBatch = await api()
      .get(`/api/v1/tasks/${task.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(afterBadBatch.body.parentId).toBe(epic2.id);

    // Reorder persists via priorityRank.
    const reordered = await api()
      .post(`/api/v1/projects/${projectId}/tasks/reorder`)
      .set("Cookie", owner)
      .send({ orderedIds: [epic2.id, epic.id] })
      .expect(201);
    expect(reordered.body.map((t: { id: string }) => t.id)).toEqual([epic2.id, epic.id]);
    expect(reordered.body[0].priorityRank).toBe(0);
    expect(reordered.body[1].priorityRank).toBe(1);
  });

  it("Subphase 3.10.7: lifecycle gates (READY needs criteria+estimate, CANCELLED needs reason, invalid 400), history written, custom workflow honored, viewer 403", async () => {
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
    const owner = await register(`life-owner-${stamp}@example.com`, "Lifecycle Owner");
    const viewerEmail = `life-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Lifecycle Viewer");
    const viewer = await signIn(viewerEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Lifecycle WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Lifecycle Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const workflow = await api()
      .get(`/api/v1/projects/${projectId}/tasks/workflow`)
      .set("Cookie", owner)
      .expect(200);
    expect(workflow.body.states).toContain("BACKLOG");
    expect(workflow.body.transitions.BACKLOG).toContain("READY");

    const created = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Lifecycle probe" })
      .expect(201);
    let version = created.body.version as number;
    const transition = (toStatus: string, extra: Record<string, unknown> = {}) =>
      api()
        .post(`/api/v1/tasks/${created.body.id}/transition`)
        .set("Cookie", owner)
        .send({ toStatus, version, ...extra });

    await transition("DONE").expect(400);
    await transition("READY").expect(400);

    const withCriteria = await api()
      .patch(`/api/v1/tasks/${created.body.id}`)
      .set("Cookie", owner)
      .send({ acceptanceCriteria: ["Works end to end"], version })
      .expect(200);
    version = withCriteria.body.version;
    await transition("READY").expect(400);

    const ready = await transition("READY", { estimateException: true }).expect(201);
    version = ready.body.version;
    const inProgress = await transition("IN_PROGRESS").expect(201);
    version = inProgress.body.version;
    await transition("DONE").expect(400);
    const inReview = await transition("IN_REVIEW").expect(201);
    version = inReview.body.version;
    const done = await transition("DONE").expect(201);
    expect(done.body.status).toBe("DONE");
    expect(done.body.verified).toBe(false);
    version = done.body.version;

    const reopened = await transition("IN_PROGRESS").expect(201);
    expect(reopened.body.status).toBe("IN_PROGRESS");
    version = reopened.body.version;

    const history = await api()
      .get(`/api/v1/tasks/${created.body.id}/history`)
      .set("Cookie", owner)
      .expect(200);
    const actions = (history.body as { action: string }[]).map((h) => h.action);
    expect(actions).toContain("task.status_changed");
    expect(actions).toContain("task.completed");
    expect(actions).toContain("task.reopened");

    await api()
      .post(`/api/v1/tasks/${created.body.id}/transition`)
      .set("Cookie", viewer)
      .send({ toStatus: "BLOCKED", version })
      .expect(403);

    // Custom workflow: remove BACKLOG -> CANCELLED, then prove it is honored.
    await api()
      .patch(`/api/v1/projects/${projectId}/tasks/workflow`)
      .set("Cookie", owner)
      .send({ transitions: { BACKLOG: ["READY"] } })
      .expect(200);
    const second = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Custom workflow probe" })
      .expect(201);
    await api()
      .post(`/api/v1/tasks/${second.body.id}/transition`)
      .set("Cookie", owner)
      .send({ toStatus: "CANCELLED", version: second.body.version, reason: "dup" })
      .expect(400);
  });

  it("Subphase 3.10.8: editor fields persist (type/priority/assignee/estimate/due/criteria), estimate+assignment history rows, concurrent edit 409, comments + unlink work", async () => {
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
    const ownerEmail = `edit-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Editor Owner");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Editor WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Editor Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });

    const created = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({
        title: "Editor probe",
        sourceLinks: [{ kind: "MANUAL", id: "note-1", label: "Field note" }],
      })
      .expect(201);
    const taskId = created.body.id as string;

    const saved = await api()
      .patch(`/api/v1/tasks/${taskId}`)
      .set("Cookie", owner)
      .send({
        version: created.body.version,
        title: "Editor probe (revised)",
        description: "Rich-enough description text",
        type: "TESTING",
        priority: "HIGH",
        assigneeId: ownerUser!.id,
        estimate: { value: 6, unit: "DAYS", uncertain: true },
        dueDate: "2027-01-15T00:00:00.000Z",
        acceptanceCriteria: ["Criterion one", "Criterion two"],
      })
      .expect(200);
    expect(saved.body.title).toBe("Editor probe (revised)");
    expect(saved.body.type).toBe("TESTING");
    expect(saved.body.priority).toBe("HIGH");
    expect(saved.body.assigneeId).toBe(ownerUser!.id);
    expect(saved.body.estimateValue).toBe(6);
    expect(saved.body.estimateUnit).toBe("DAYS");
    expect(saved.body.estimateUncertain).toBe(true);
    expect(saved.body.dueDate).toContain("2027-01-15");
    expect(saved.body.acceptanceCriteria).toEqual(["Criterion one", "Criterion two"]);

    const estimates = await prisma.taskEstimate.findMany({ where: { taskId } });
    expect(estimates).toHaveLength(1);
    expect(estimates[0]!.value).toBe(6);
    const assignments = await prisma.taskAssignment.findMany({ where: { taskId } });
    expect(assignments).toHaveLength(1);
    expect(assignments[0]!.userId).toBe(ownerUser!.id);

    // Concurrent edit: stale version must not silently overwrite.
    await api()
      .patch(`/api/v1/tasks/${taskId}`)
      .set("Cookie", owner)
      .send({ version: created.body.version, title: "Stale overwrite attempt" })
      .expect(409);
    const current = await api().get(`/api/v1/tasks/${taskId}`).set("Cookie", owner).expect(200);
    expect(current.body.title).toBe("Editor probe (revised)");

    await api()
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set("Cookie", owner)
      .send({ body: "Editor comment" })
      .expect(201);
    const comments = await api()
      .get(`/api/v1/tasks/${taskId}/comments`)
      .set("Cookie", owner)
      .expect(200);
    expect(comments.body).toHaveLength(1);
    expect(comments.body[0].body).toBe("Editor comment");

    const unlinked = await api()
      .delete(`/api/v1/tasks/${taskId}/source-links`)
      .set("Cookie", owner)
      .send({ kind: "MANUAL", id: "note-1" })
      .expect(200);
    expect(unlinked.body.sourceLinks).toHaveLength(0);
  });

  it("Subphase 3.10.9: verification records are evidence-based (PASSED flips verified without touching status, snapshot frozen, WAIVED needs reviewer), viewer reads but cannot record", async () => {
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
    const ownerEmail = `ver-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Verification Owner");
    const viewerEmail = `ver-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Verification Viewer");
    const viewer = await signIn(viewerEmail);
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Verification WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Verification Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Verification probe", acceptanceCriteria: ["Criterion A", "Criterion B"] })
      .expect(201);
    const taskId = created.body.id as string;
    expect(created.body.verified).toBe(false);

    const pending = await api()
      .post(`/api/v1/tasks/${taskId}/verifications`)
      .set("Cookie", owner)
      .send({ method: "TEST", result: "PENDING", evidence: "QA run scheduled" })
      .expect(201);
    expect(pending.body.criteriaSnapshot).toEqual(["Criterion A", "Criterion B"]);

    const passed = await api()
      .post(`/api/v1/tasks/${taskId}/verifications`)
      .set("Cookie", owner)
      .send({
        method: "TEST",
        result: "PASSED",
        evidence: "CI run #42 green: https://ci.example/run/42",
        reviewerId: ownerUser!.id,
      })
      .expect(201);
    expect(passed.body.result).toBe("PASSED");

    const fetched = await api().get(`/api/v1/tasks/${taskId}`).set("Cookie", owner).expect(200);
    expect(fetched.body.verified).toBe(true);
    expect(fetched.body.status).toBe("BACKLOG");

    // WAIVED without a reviewer is rejected; with one it records.
    await api()
      .post(`/api/v1/tasks/${taskId}/verifications`)
      .set("Cookie", owner)
      .send({ method: "MANUAL_REVIEW", result: "WAIVED", evidence: "Risk accepted verbally" })
      .expect(400);
    const waived = await api()
      .post(`/api/v1/tasks/${taskId}/verifications`)
      .set("Cookie", owner)
      .send({
        method: "MANUAL_REVIEW",
        result: "WAIVED",
        evidence: "Risk accepted by owner",
        reviewerId: ownerUser!.id,
      })
      .expect(201);
    expect(waived.body.result).toBe("WAIVED");

    const list = await api()
      .get(`/api/v1/tasks/${taskId}/verifications`)
      .set("Cookie", viewer)
      .expect(200);
    expect(list.body).toHaveLength(3);

    await api()
      .post(`/api/v1/tasks/${taskId}/verifications`)
      .set("Cookie", viewer)
      .send({ method: "TEST", result: "PASSED", evidence: "viewer attempt" })
      .expect(403);

    const history = await api()
      .get(`/api/v1/tasks/${taskId}/history`)
      .set("Cookie", owner)
      .expect(200);
    expect((history.body as { action: string }[]).some((h) => h.action === "task.verified")).toBe(
      true,
    );
  });

  it("Subphase 3.10.10: BLOCKS cycle rejected 400, self/cross-project rejected, graph advisory lists downstream of a BLOCKED task, remove works, viewer 403", async () => {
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
    const owner = await register(`dep-owner-${stamp}@example.com`, "Dependency Owner");
    const viewerEmail = `dep-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Dependency Viewer");
    const viewer = await signIn(viewerEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Dependency WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Dependency Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const proj2 = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Other Project", status: "ACTIVE" })
      .expect(201);

    const mk = async (title: string) =>
      (
        await api()
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set("Cookie", owner)
          .send({
            title,
            acceptanceCriteria: ["Done when verified"],
            estimate: { value: 4, unit: "HOURS", uncertain: false },
          })
          .expect(201)
      ).body;
    const a = await mk("Define API contract");
    const b = await mk("Build auth UI");
    const c = await mk("Ship onboarding");
    const foreign = (
      await api()
        .post(`/api/v1/projects/${proj2.body.id}/tasks`)
        .set("Cookie", owner)
        .send({ title: "Foreign task" })
        .expect(201)
    ).body;

    const edgeAB = await api()
      .post(`/api/v1/tasks/${a.id}/dependencies`)
      .set("Cookie", owner)
      .send({ toTaskId: b.id, type: "BLOCKS" })
      .expect(201);
    await api()
      .post(`/api/v1/tasks/${b.id}/dependencies`)
      .set("Cookie", owner)
      .send({ toTaskId: c.id, type: "BLOCKS" })
      .expect(201);

    // Cycle C -> A would close the loop.
    await api()
      .post(`/api/v1/tasks/${c.id}/dependencies`)
      .set("Cookie", owner)
      .send({ toTaskId: a.id, type: "BLOCKS" })
      .expect(400);
    await api()
      .post(`/api/v1/tasks/${a.id}/dependencies`)
      .set("Cookie", owner)
      .send({ toTaskId: a.id, type: "BLOCKS" })
      .expect(400);
    await api()
      .post(`/api/v1/tasks/${a.id}/dependencies`)
      .set("Cookie", owner)
      .send({ toTaskId: foreign.id, type: "BLOCKS" })
      .expect(400);
    await api()
      .post(`/api/v1/tasks/${a.id}/dependencies`)
      .set("Cookie", viewer)
      .send({ toTaskId: c.id, type: "BLOCKS" })
      .expect(403);

    // Drive A to BLOCKED through the lifecycle, then check the advisory graph.
    let version = a.version as number;
    for (const toStatus of ["READY", "IN_PROGRESS", "BLOCKED"]) {
      const res = await api()
        .post(`/api/v1/tasks/${a.id}/transition`)
        .set("Cookie", owner)
        .send({ toStatus, version })
        .expect(201);
      version = res.body.version;
    }
    const graph = await api()
      .get(`/api/v1/projects/${projectId}/tasks/dependency-graph`)
      .set("Cookie", owner)
      .expect(200);
    expect(graph.body.edges).toHaveLength(2);
    const advisoryIds = (graph.body.advisoryBlocked as { taskId: string }[])
      .map((x) => x.taskId)
      .sort();
    expect(advisoryIds).toEqual([b.id, c.id].sort());

    const depsOfC = await api()
      .get(`/api/v1/tasks/${c.id}/dependencies`)
      .set("Cookie", owner)
      .expect(200);
    expect(depsOfC.body).toHaveLength(1);

    await api()
      .delete(`/api/v1/tasks/${a.id}/dependencies/${edgeAB.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    const graphAfter = await api()
      .get(`/api/v1/projects/${projectId}/tasks/dependency-graph`)
      .set("Cookie", owner)
      .expect(200);
    expect(graphAfter.body.edges).toHaveLength(1);
    expect(graphAfter.body.advisoryBlocked).toHaveLength(0);
  });

  it("Subphase 3.10.11: capacity math reproducible (over-allocation flagged), suggestions explainable and ranked, manual assignment authoritative, viewer 403 / outsider 404", async () => {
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
    const ownerEmail = `cap11-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Capacity Owner");
    const member2Email = `cap11-member-${stamp}@example.com`;
    await register(member2Email, "Capacity Member");
    const viewerEmail = `cap11-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Capacity Viewer");
    const viewer = await signIn(viewerEmail);
    const outsiderEmail = `cap11-outsider-${stamp}@example.com`;
    await register(outsiderEmail, "Capacity Outsider");
    const outsider = await signIn(outsiderEmail);
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    const member2User = await prisma.user.findUnique({ where: { email: member2Email } });

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Capacity WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: member2Email, role: "member" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Capacity Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    await api()
      .put(`/api/v1/projects/${projectId}/tasks/member-profiles/${ownerUser!.id}`)
      .set("Cookie", owner)
      .send({ capacityHoursPerWeek: 40, skills: ["testing"], unavailableDays: [] })
      .expect(200);
    await api()
      .put(`/api/v1/projects/${projectId}/tasks/member-profiles/${member2User!.id}`)
      .set("Cookie", owner)
      .send({ capacityHoursPerWeek: 10, skills: [], unavailableDays: ["Fri"] })
      .expect(200);
    await api()
      .put(`/api/v1/projects/${projectId}/tasks/member-profiles/${ownerUser!.id}`)
      .set("Cookie", viewer)
      .send({ capacityHoursPerWeek: 1 })
      .expect(403);

    const mkReady = async (title: string) => {
      const created = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          type: "TESTING",
          acceptanceCriteria: ["Verified"],
          estimate: { value: 8, unit: "HOURS", uncertain: false },
        })
        .expect(201);
      const assigned = await api()
        .patch(`/api/v1/tasks/${created.body.id}`)
        .set("Cookie", owner)
        .send({ version: created.body.version, assigneeId: member2User!.id })
        .expect(200);
      const ready = await api()
        .post(`/api/v1/tasks/${created.body.id}/transition`)
        .set("Cookie", owner)
        .send({ toStatus: "READY", version: assigned.body.version })
        .expect(201);
      return ready.body;
    };
    await mkReady("Load one");
    await mkReady("Load two");

    const capacity = await api()
      .get(`/api/v1/projects/${projectId}/tasks/capacity`)
      .set("Cookie", owner)
      .expect(200);
    const member2Row = (
      capacity.body as {
        userId: string;
        workloadHours: number;
        capacityHoursPerWeek: number | null;
        overAllocated: boolean;
      }[]
    ).find((r) => r.userId === member2User!.id);
    expect(member2Row).toBeDefined();
    expect(member2Row!.workloadHours).toBe(16);
    expect(member2Row!.capacityHoursPerWeek).toBe(10);
    expect(member2Row!.overAllocated).toBe(true);

    const probe = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Suggestion probe", type: "TESTING" })
      .expect(201);
    const suggestions = await api()
      .get(`/api/v1/tasks/${probe.body.id}/assignment-suggestions`)
      .set("Cookie", owner)
      .expect(200);
    expect(suggestions.body[0].userId).toBe(ownerUser!.id);
    expect((suggestions.body[0].reasons as string[]).join(" ")).toContain("testing");
    const member2Suggestion = (
      suggestions.body as { userId: string; reasons: string[]; overAllocated: boolean }[]
    ).find((s) => s.userId === member2User!.id);
    expect(member2Suggestion!.overAllocated).toBe(true);
    expect(member2Suggestion!.reasons.join(" ")).toContain("Over capacity");

    // Suggestions never assign: the task is still unassigned, and a manual
    // assignment to the non-top suggestion is authoritative.
    const unassigned = await api()
      .get(`/api/v1/tasks/${probe.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(unassigned.body.assigneeId).toBeNull();
    const manual = await api()
      .patch(`/api/v1/tasks/${probe.body.id}`)
      .set("Cookie", owner)
      .send({ version: unassigned.body.version, assigneeId: member2User!.id })
      .expect(200);
    expect(manual.body.assigneeId).toBe(member2User!.id);

    await api()
      .get(`/api/v1/projects/${projectId}/tasks/capacity`)
      .set("Cookie", outsider)
      .expect(404);
  });

  it("Subphase 3.10.12: backlog order persists after reorder, readiness lists unmet items, duplicates surfaced, viewer reorder 403", async () => {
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
    const ownerEmail = `backlog-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Backlog Owner");
    const viewerEmail = `backlog-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Backlog Viewer");
    const viewer = await signIn(viewerEmail);
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Backlog WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Backlog Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const bare = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Bare idea" })
      .expect(201);
    const ready = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({
        title: "Refined task",
        description: "Users can reset passwords securely",
        acceptanceCriteria: ["Token expires in 15m"],
        estimate: { value: 8, unit: "HOURS", uncertain: false },
        assigneeId: ownerUser!.id,
      })
      .expect(201);
    const dupA = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Reset Password" })
      .expect(201);
    const dupB = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "reset password" })
      .expect(201);

    const before = await api()
      .get(`/api/v1/projects/${projectId}/tasks/backlog`)
      .set("Cookie", owner)
      .expect(200);
    expect(before.body[0].task.id).toBe(bare.body.id);
    const bareEntry = (
      before.body as { task: { id: string }; readiness: { ready: boolean; unmet: string[] } }[]
    ).find((e) => e.task.id === bare.body.id)!;
    expect(bareEntry.readiness.ready).toBe(false);
    expect(bareEntry.readiness.unmet).toContain("Clear description");
    const readyEntry = (
      before.body as { task: { id: string }; readiness: { ready: boolean } }[]
    ).find((e) => e.task.id === ready.body.id)!;
    expect(readyEntry.readiness.ready).toBe(true);

    await api()
      .post(`/api/v1/projects/${projectId}/tasks/reorder`)
      .set("Cookie", viewer)
      .send({ orderedIds: [ready.body.id, bare.body.id, dupA.body.id, dupB.body.id] })
      .expect(403);

    await api()
      .post(`/api/v1/projects/${projectId}/tasks/reorder`)
      .set("Cookie", owner)
      .send({ orderedIds: [ready.body.id, bare.body.id, dupA.body.id, dupB.body.id] })
      .expect(201);

    const after = await api()
      .get(`/api/v1/projects/${projectId}/tasks/backlog`)
      .set("Cookie", owner)
      .expect(200);
    expect((after.body as { task: { id: string } }[]).map((e) => e.task.id)).toEqual([
      ready.body.id,
      bare.body.id,
      dupA.body.id,
      dupB.body.id,
    ]);

    const duplicates = await api()
      .get(`/api/v1/projects/${projectId}/tasks/duplicates`)
      .set("Cookie", owner)
      .expect(200);
    expect(duplicates.body).toHaveLength(1);
    expect(duplicates.body[0].normalizedTitle).toBe("reset password");
    expect(duplicates.body[0].tasks).toHaveLength(2);
  });

  it("Subphase 3.10.13: sprint lifecycle with carryover, single-active guard, viewer/outsider authz, startDate round-trip", async () => {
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
    const ownerEmail = `sprint-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Sprint Owner");
    const viewerEmail = `sprint-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Sprint Viewer");
    const viewer = await signIn(viewerEmail);
    const outsiderEmail = `sprint-outsider-${stamp}@example.com`;
    await register(outsiderEmail, "Sprint Outsider");
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sprint WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Sprint Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const base = `/api/v1/projects/${projectId}/tasks/sprints`;

    const s1 = await api()
      .post(base)
      .set("Cookie", owner)
      .send({
        name: "Sprint 1",
        goal: "Ship password reset",
        startDate: "2026-01-05T00:00:00.000Z",
        endDate: "2026-01-16T00:00:00.000Z",
        capacityHours: 40,
      })
      .expect(201);
    expect(s1.body.sprint.status).toBe("PLANNED");
    expect(s1.body.sprint.capacityHours).toBe(40);
    expect(s1.body.totalTasks).toBe(0);
    const sprint1Id = s1.body.sprint.id as string;

    const s2 = await api()
      .post(base)
      .set("Cookie", owner)
      .send({
        name: "Sprint 2",
        startDate: "2026-01-19T00:00:00.000Z",
        endDate: "2026-01-30T00:00:00.000Z",
      })
      .expect(201);
    const sprint2Id = s2.body.sprint.id as string;

    // endDate before startDate is rejected by the schema.
    await api()
      .post(base)
      .set("Cookie", owner)
      .send({
        name: "Bad sprint",
        startDate: "2026-01-10T00:00:00.000Z",
        endDate: "2026-01-01T00:00:00.000Z",
      })
      .expect(400);

    // Tasks: one driven to DONE, one left IN_PROGRESS, one BACKLOG, one outside.
    const doneTask = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({
        title: "Reset token service",
        acceptanceCriteria: ["Token expires in 15m"],
        estimate: { value: 8, unit: "HOURS", uncertain: false },
      })
      .expect(201);
    const wipTask = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({
        title: "Reset email template",
        acceptanceCriteria: ["Branded email sent"],
        estimate: { value: 4, unit: "HOURS", uncertain: false },
        startDate: "2026-01-06T00:00:00.000Z",
        dueDate: "2026-01-09T00:00:00.000Z",
      })
      .expect(201);
    const backlogTask = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Reset audit log" })
      .expect(201);
    const outsideTask = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({
        title: "Datable chore",
        startDate: "2026-02-02T00:00:00.000Z",
      })
      .expect(201);

    // Create with an unknown sprintId is rejected.
    await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", owner)
      .send({ title: "Bad sprint task", sprintId: "does-not-exist" })
      .expect(400);

    // Add three tasks to Sprint 1; a nonexistent id in the batch rejects all.
    const added = await api()
      .post(`${base}/${sprint1Id}/tasks`)
      .set("Cookie", owner)
      .send({ taskIds: [doneTask.body.id, wipTask.body.id, backlogTask.body.id] })
      .expect(201);
    expect(added.body.totalTasks).toBe(3);
    expect(added.body.committedHours).toBe(12);
    await api()
      .post(`${base}/${sprint1Id}/tasks`)
      .set("Cookie", owner)
      .send({ taskIds: [outsideTask.body.id, "does-not-exist"] })
      .expect(400);

    // Drive DONE task through the lifecycle; WIP task to IN_PROGRESS.
    async function moveTo(taskId: string, version: number, toStatus: string): Promise<number> {
      const res = await api()
        .post(`/api/v1/tasks/${taskId}/transition`)
        .set("Cookie", owner)
        .send({ toStatus, version })
        .expect(201);
      return res.body.version as number;
    }
    // Sprint membership bumped DB versions; fetch fresh ones before transitions.
    const doneFresh = await api()
      .get(`/api/v1/tasks/${doneTask.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    let v = doneFresh.body.version as number;
    v = await moveTo(doneTask.body.id, v, "READY");
    v = await moveTo(doneTask.body.id, v, "IN_PROGRESS");
    v = await moveTo(doneTask.body.id, v, "IN_REVIEW");
    await moveTo(doneTask.body.id, v, "DONE");
    const wipFresh = await api()
      .get(`/api/v1/tasks/${wipTask.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    let wv = wipFresh.body.version as number;
    wv = await moveTo(wipTask.body.id, wv, "READY");
    await moveTo(wipTask.body.id, wv, "IN_PROGRESS");

    // Authz: viewer can read but not mutate; outsider sees nothing (404).
    await api().get(base).set("Cookie", viewer).expect(200);
    await api()
      .post(base)
      .set("Cookie", viewer)
      .send({
        name: "Viewer sprint",
        startDate: "2026-02-02T00:00:00.000Z",
        endDate: "2026-02-13T00:00:00.000Z",
      })
      .expect(403);
    await api().get(base).set("Cookie", outsider).expect(404);
    await api().get(`${base}/${sprint1Id}`).set("Cookie", outsider).expect(404);

    // Start Sprint 1; starting Sprint 2 while one is ACTIVE conflicts (409).
    const started = await api()
      .post(`${base}/${sprint1Id}/start`)
      .set("Cookie", owner)
      .send({})
      .expect(201);
    expect(started.body.sprint.status).toBe("ACTIVE");
    await api().post(`${base}/${sprint2Id}/start`).set("Cookie", owner).send({}).expect(409);

    // Complete Sprint 1 with a retrospective: DONE retained, others carry over.
    const completed = await api()
      .post(`${base}/${sprint1Id}/complete`)
      .set("Cookie", owner)
      .send({ retrospective: "Token work went smoothly; email copy needs review." })
      .expect(201);
    expect(completed.body.sprint.status).toBe("COMPLETED");
    expect(completed.body.sprint.retrospective).toContain("Token work went smoothly");
    expect(completed.body.totalTasks).toBe(1);
    expect(completed.body.doneTasks).toBe(1);

    const doneAfter = await api()
      .get(`/api/v1/tasks/${doneTask.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(doneAfter.body.sprintId).toBe(sprint1Id);
    const wipAfter = await api()
      .get(`/api/v1/tasks/${wipTask.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(wipAfter.body.sprintId).toBeNull();
    expect(wipAfter.body.startDate).toBe("2026-01-06T00:00:00.000Z");
    const backlogAfter = await api()
      .get(`/api/v1/tasks/${backlogTask.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(backlogAfter.body.sprintId).toBeNull();

    // Carryover is recorded in task history.
    const history = await api()
      .get(`/api/v1/tasks/${wipTask.body.id}/history`)
      .set("Cookie", owner)
      .expect(200);
    expect(
      (history.body as { action: string }[]).some((h) => h.action === "sprint.carryover"),
    ).toBe(true);

    // clearStartDate round-trip (3.10.14 date handling).
    const cleared = await api()
      .patch(`/api/v1/tasks/${outsideTask.body.id}`)
      .set("Cookie", owner)
      .send({ version: outsideTask.body.version, clearStartDate: true })
      .expect(200);
    expect(cleared.body.startDate).toBeNull();

    // Finished sprints no longer accept members.
    await api()
      .post(`${base}/${sprint1Id}/tasks`)
      .set("Cookie", owner)
      .send({ taskIds: [outsideTask.body.id] })
      .expect(400);
  });

  it("Subphase 3.10.15: agent modes enforced (ASK 403 on write, PLAN proposal-only, AGENT draft + approved update), prepare_sprint respects capacity/blockers, every call recorded", async () => {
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
    const ownerEmail = `agent-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Agent Owner");
    const viewerEmail = `agent-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Agent Viewer");
    const viewer = await signIn(viewerEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Agent WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Agent Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const invoke = `/api/v1/projects/${projectId}/tasks/agent/invoke`;

    async function mkTask(title: string, extra: Record<string, unknown> = {}) {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          acceptanceCriteria: [`${title} verified`],
          estimate: { value: 8, unit: "HOURS", uncertain: false },
          ...extra,
        })
        .expect(201);
      return res.body as { id: string; key: string; version: number };
    }
    async function moveTo(taskId: string, version: number, toStatus: string): Promise<number> {
      const res = await api()
        .post(`/api/v1/tasks/${taskId}/transition`)
        .set("Cookie", owner)
        .send({ toStatus, version })
        .expect(201);
      return res.body.version as number;
    }
    async function drive(task: { id: string; version: number }, path: string[]): Promise<void> {
      let v = task.version;
      for (const s of path) v = await moveTo(task.id, v, s);
    }

    const blocker = await mkTask("Blocker API");
    await drive(blocker, ["READY", "IN_PROGRESS", "BLOCKED"]);
    const blockedReady = await mkTask("Downstream ready");
    await drive(blockedReady, ["READY"]);
    await api()
      .post(`/api/v1/tasks/${blocker.id}/dependencies`)
      .set("Cookie", owner)
      .send({ toTaskId: blockedReady.id, type: "BLOCKS" })
      .expect(201);
    const readyHigh = await mkTask("High ready", { priority: "HIGH" });
    await drive(readyHigh, ["READY"]);
    // Give readyHigh a 16h estimate via PATCH (mkTask used 8h default).
    const rhFresh = await api()
      .get(`/api/v1/tasks/${readyHigh.id}`)
      .set("Cookie", owner)
      .expect(200);
    await api()
      .patch(`/api/v1/tasks/${readyHigh.id}`)
      .set("Cookie", owner)
      .send({
        version: rhFresh.body.version,
        estimate: { value: 16, unit: "HOURS", uncertain: false },
      })
      .expect(200);
    const readyCrit = await mkTask("Critical ready", { priority: "CRITICAL" });
    await drive(readyCrit, ["READY"]);

    // ASK: reads allowed, writes forbidden (403), viewer may ASK but not PLAN.
    const askSearch = await api()
      .post(invoke)
      .set("Cookie", viewer)
      .send({ tool: "task.search", mode: "ASK", input: {} })
      .expect(201);
    expect(askSearch.body.applied).toBe(false);
    expect((askSearch.body.data.tasks as unknown[]).length).toBeGreaterThanOrEqual(4);
    await api()
      .post(invoke)
      .set("Cookie", owner)
      .send({ tool: "task.create_draft", mode: "ASK", input: { title: "Nope" } })
      .expect(403);
    await api()
      .post(invoke)
      .set("Cookie", viewer)
      .send({ tool: "task.prepare_sprint", mode: "PLAN", input: {} })
      .expect(403);

    // PLAN prepare_sprint: proposal only — capacity 10 fits CRITICAL 8h, skips
    // the advisory-blocked READY task, persists no sprint.
    const prep = await api()
      .post(invoke)
      .set("Cookie", owner)
      .send({ tool: "task.prepare_sprint", mode: "PLAN", input: { capacityHours: 10 } })
      .expect(201);
    expect(prep.body.applied).toBe(false);
    expect(prep.body.proposal.candidateKeys).toContain(readyCrit.key);
    expect(prep.body.proposal.candidateKeys).not.toContain(blockedReady.key);
    expect(prep.body.proposal.skippedBlockedKeys).toContain(blockedReady.key);
    expect(prep.body.proposal.committedHours).toBeLessThanOrEqual(10);
    const sprints = await api()
      .get(`/api/v1/projects/${projectId}/tasks/sprints`)
      .set("Cookie", owner)
      .expect(200);
    expect(sprints.body).toHaveLength(0);

    // PLAN cannot persist drafts either.
    await api()
      .post(invoke)
      .set("Cookie", owner)
      .send({ tool: "task.create_draft", mode: "PLAN", input: { title: "Plan draft" } })
      .expect(403);

    // AGENT create_draft persists a real task.
    const draft = await api()
      .post(invoke)
      .set("Cookie", owner)
      .send({ tool: "task.create_draft", mode: "AGENT", input: { title: "Agent draft task" } })
      .expect(201);
    expect(draft.body.applied).toBe(true);
    expect(draft.body.data.task.title).toBe("Agent draft task");

    // propose_update: unapproved → proposal only; approved → applied;
    // protected status patch → never applied.
    const unapproved = await api()
      .post(invoke)
      .set("Cookie", owner)
      .send({
        tool: "task.propose_update",
        mode: "AGENT",
        input: { taskId: readyCrit.id, patch: { title: "Renamed by agent" } },
      })
      .expect(201);
    expect(unapproved.body.applied).toBe(false);
    const critNow = await api()
      .get(`/api/v1/tasks/${readyCrit.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(critNow.body.title).toBe("Critical ready");

    const approvedRes = await api()
      .post(invoke)
      .set("Cookie", owner)
      .send({
        tool: "task.propose_update",
        mode: "AGENT",
        input: { taskId: readyCrit.id, approved: true, patch: { title: "Renamed by agent" } },
      })
      .expect(201);
    expect(approvedRes.body.applied).toBe(true);
    const critAfter = await api()
      .get(`/api/v1/tasks/${readyCrit.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(critAfter.body.title).toBe("Renamed by agent");

    const protectedRes = await api()
      .post(invoke)
      .set("Cookie", owner)
      .send({
        tool: "task.propose_update",
        mode: "AGENT",
        input: { taskId: readyCrit.id, approved: true, patch: { status: "DONE" } },
      })
      .expect(201);
    expect(protectedRes.body.applied).toBe(false);
    const critStill = await api()
      .get(`/api/v1/tasks/${readyCrit.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(critStill.body.status).toBe("READY");

    // Summary tool uses the deterministic fake provider.
    const summary = await api()
      .post(invoke)
      .set("Cookie", owner)
      .send({ tool: "task.generate_summary", mode: "ASK", input: {} })
      .expect(201);
    expect(summary.body.summary).toContain("Execution summary");
    expect(Array.isArray(summary.body.data.bullets)).toBe(true);

    // Every invocation recorded (including the 403s).
    const calls = await api()
      .get(`/api/v1/projects/${projectId}/tasks/agent/calls`)
      .set("Cookie", owner)
      .expect(200);
    const callRows = calls.body as { tool: string; status: string }[];
    expect(callRows.length).toBeGreaterThanOrEqual(8);
    expect(callRows.some((c) => c.status === "REJECTED")).toBe(true);
    expect(callRows.some((c) => c.tool === "task.prepare_sprint")).toBe(true);
  });

  it("Subphase 3.10.16: progress dashboard exact rates + sprint burndown series", async () => {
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
    const ownerEmail = `progress-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Progress Owner");
    const outsider = await register(`progress-outsider-${stamp}@example.com`, "Progress Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Progress WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Progress Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    async function mkTask(title: string, extra: Record<string, unknown> = {}) {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({ title, acceptanceCriteria: [`${title} verified`], ...extra })
        .expect(201);
      return res.body as { id: string; key: string; version: number };
    }
    async function moveTo(taskId: string, version: number, toStatus: string): Promise<number> {
      const res = await api()
        .post(`/api/v1/tasks/${taskId}/transition`)
        .set("Cookie", owner)
        .send({
          toStatus,
          version,
          ...(toStatus === "CANCELLED" ? { reason: "Scope dropped" } : {}),
        })
        .expect(201);
      return res.body.version as number;
    }
    async function drive(task: { id: string; version: number }, path: string[]): Promise<void> {
      let v = task.version;
      for (const s of path) v = await moveTo(task.id, v, s);
    }

    const doneTask = await mkTask("Progress done task", {
      estimate: { value: 2, unit: "HOURS", uncertain: false },
    });
    await drive(doneTask, ["READY", "IN_PROGRESS", "IN_REVIEW", "DONE"]);
    const readyTask = await mkTask("Progress ready task", {
      estimate: { value: 6, unit: "HOURS", uncertain: false },
    });
    await drive(readyTask, ["READY"]);
    await mkTask("Progress unestimated task");
    const cancelledTask = await mkTask("Progress cancelled task", {
      estimate: { value: 100, unit: "HOURS", uncertain: false },
    });
    await drive(cancelledTask, ["CANCELLED"]);

    const dash = await api()
      .get(`/api/v1/projects/${projectId}/tasks/progress`)
      .set("Cookie", owner)
      .expect(200);
    expect(dash.body.totalTasks).toBe(4);
    expect(dash.body.cancelledTasks).toBe(1);
    expect(dash.body.doneTasks).toBe(1);
    expect(dash.body.remainingTasks).toBe(2);
    expect(dash.body.wipTasks).toBe(0);
    expect(dash.body.blockedTasks).toBe(0);
    // count rate: 1 done / 3 included (cancelled excluded)
    expect(dash.body.completionRate).toBeCloseTo(1 / 3);
    // weighted rate: 2h done / (2h + 6h) estimated = 0.25 (unestimated + cancelled excluded)
    expect(dash.body.weightedCompletionRate).toBeCloseTo(0.25);
    expect(dash.body.estimatedHours).toBe(8);
    expect(dash.body.throughputByWeek).toHaveLength(1);
    expect(dash.body.throughputByWeek[0].count).toBe(1);
    expect(dash.body.throughputPerWeek).toBe(1);
    expect(dash.body.avgCycleHours).toBeGreaterThanOrEqual(0);
    expect(dash.body.avgCycleHours).toBeLessThan(1);
    expect(dash.body.avgLeadHours).toBeGreaterThanOrEqual(dash.body.avgCycleHours);
    expect((dash.body.limitations as string[]).join(" ")).toContain("cancelled");

    await api()
      .get(`/api/v1/projects/${projectId}/tasks/progress`)
      .set("Cookie", outsider)
      .expect(404);

    const sprintRes = await api()
      .post(`/api/v1/projects/${projectId}/tasks/sprints`)
      .set("Cookie", owner)
      .send({
        name: "Progress Sprint",
        startDate: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        endDate: new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString(),
      })
      .expect(201);
    const sprintId = sprintRes.body.sprint.id as string;
    await api()
      .post(`/api/v1/projects/${projectId}/tasks/sprints/${sprintId}/tasks`)
      .set("Cookie", owner)
      .send({ taskIds: [doneTask.id, readyTask.id] })
      .expect(201);

    const burn = await api()
      .get(`/api/v1/projects/${projectId}/tasks/progress/sprints/${sprintId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(burn.body.sprintId).toBe(sprintId);
    const series = burn.body.series as {
      date: string;
      remaining: number;
      remainingHours: number;
    }[];
    expect(series.length).toBeGreaterThanOrEqual(3);
    for (const pt of series) expect(pt.remaining).toBeGreaterThanOrEqual(0);
    const lastPt = series[series.length - 1]!;
    // By the final day only the READY task (6h) remains; DONE + cancelled are excluded.
    expect(lastPt.remaining).toBe(1);
    expect(lastPt.remainingHours).toBe(6);
  });

  it("Subphase 3.10.17: blocked-dependency risk detects 3 impacted tasks; ownership persists; viewer read-only", async () => {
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
    const ownerEmail = `risk-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Risk Owner");
    const viewerEmail = `risk-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Risk Viewer");
    const viewer = await signIn(viewerEmail);
    const outsider = await register(`risk-outsider-${stamp}@example.com`, "Risk Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Risk WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Risk Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    async function mkTask(title: string) {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          acceptanceCriteria: [`${title} verified`],
          estimate: { value: 4, unit: "HOURS", uncertain: false },
        })
        .expect(201);
      return res.body as { id: string; key: string; version: number };
    }

    const blocker = await mkTask("Risk blocker");
    const deps = [
      await mkTask("Risk dependent one"),
      await mkTask("Risk dependent two"),
      await mkTask("Risk dependent three"),
    ];
    for (const dep of deps) {
      await api()
        .post(`/api/v1/tasks/${blocker.id}/dependencies`)
        .set("Cookie", owner)
        .send({ toTaskId: dep.id, type: "BLOCKS" })
        .expect(201);
    }
    // Backdate the blockage: blocker went IN_PROGRESS 5d ago, BLOCKED 4d ago.
    // Clear API-written activities first (creation snapshot would break the trailing BLOCKED run).
    const day = 24 * 3600 * 1000;
    await prisma.taskActivity.deleteMany({ where: { taskId: blocker.id } });
    await prisma.task.update({ where: { id: blocker.id }, data: { status: "BLOCKED" } });
    await prisma.taskActivity.create({
      data: {
        taskId: blocker.id,
        actorId: "seed",
        action: "task.status_changed",
        afterJson: JSON.stringify({ status: "IN_PROGRESS" }),
        createdAt: new Date(Date.now() - 5 * day),
      },
    });
    await prisma.taskActivity.create({
      data: {
        taskId: blocker.id,
        actorId: "seed",
        action: "task.status_changed",
        afterJson: JSON.stringify({ status: "BLOCKED" }),
        createdAt: new Date(Date.now() - 4 * day),
      },
    });

    const risksRes = await api()
      .get(`/api/v1/projects/${projectId}/tasks/risks`)
      .set("Cookie", owner)
      .expect(200);
    const all = risksRes.body as {
      riskKey: string;
      category: string;
      severity: string;
      impactedTaskIds: string[];
      status: string;
      ownerId: string | null;
    }[];
    const blockedRisk = all.find((r) => r.riskKey === `blocked-dependency:${blocker.id}`);
    expect(blockedRisk).toBeDefined();
    expect(blockedRisk!.severity).toBe("HIGH"); // 4 days blocked
    expect([...blockedRisk!.impactedTaskIds].sort()).toEqual(deps.map((d) => d.id).sort());
    expect(blockedRisk!.status).toBe("OPEN");
    expect(blockedRisk!.ownerId).toBeNull();

    // Viewer can read but not mutate.
    await api().get(`/api/v1/projects/${projectId}/tasks/risks`).set("Cookie", viewer).expect(200);
    await api()
      .patch(
        `/api/v1/projects/${projectId}/tasks/risks/${encodeURIComponent(blockedRisk!.riskKey)}`,
      )
      .set("Cookie", viewer)
      .send({ status: "RESOLVED" })
      .expect(403);

    // Owner acknowledges + assigns; persisted state merges into later reads.
    await api()
      .patch(
        `/api/v1/projects/${projectId}/tasks/risks/${encodeURIComponent(blockedRisk!.riskKey)}`,
      )
      .set("Cookie", owner)
      .send({
        status: "ACKNOWLEDGED",
        ownerId: "risk-owner-user",
        note: "Vendor delayed credentials",
      })
      .expect(200);
    const after = await api()
      .get(`/api/v1/projects/${projectId}/tasks/risks`)
      .set("Cookie", owner)
      .expect(200);
    const merged = (after.body as typeof all).find((r) => r.riskKey === blockedRisk!.riskKey);
    expect(merged!.status).toBe("ACKNOWLEDGED");
    expect(merged!.ownerId).toBe("risk-owner-user");

    await api()
      .get(`/api/v1/projects/${projectId}/tasks/risks`)
      .set("Cookie", outsider)
      .expect(404);
  });

  it("Subphase 3.10.18: trace returns full Brain chain (requirement/decision/milestone progress/verifications/downstream); cross-project link rejected; unlinked task empty chain", async () => {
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
    const ownerEmail = `trace-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Trace Owner");
    const outsider = await register(`trace-outsider-${stamp}@example.com`, "Trace Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Trace WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    async function mkProject(name: string): Promise<string> {
      const res = await api()
        .post(`/api/v1/workspaces/${workspaceId}/projects`)
        .set("Cookie", owner)
        .send({ name, status: "ACTIVE" })
        .expect(201);
      return res.body.id as string;
    }
    const projectId = await mkProject("Trace Project A");
    const otherProjectId = await mkProject("Trace Project B");

    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();
    async function seedEntity(
      project: string,
      type: string,
      title: string,
      payload: Record<string, unknown>,
    ) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: project } },
          type,
          title,
          payloadJson: JSON.stringify(payload),
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const requirement = await seedEntity(projectId, "REQUIREMENT", "Google sign-in", {
      statement: "Users can sign in with Google OAuth",
    });
    const decision = await seedEntity(projectId, "DECISION", "Use OAuth provider", {
      question: "How should users sign in?",
      choice: "Delegated OAuth",
      rationale: "Avoid storing passwords",
    });
    const milestone = await seedEntity(projectId, "MILESTONE", "Auth launch", {
      targetDate: "2026-03-01T00:00:00.000Z",
    });
    const foreignMilestone = await seedEntity(otherProjectId, "MILESTONE", "Foreign launch", {
      targetDate: "2026-04-01T00:00:00.000Z",
    });

    async function mkTask(title: string) {
      const res = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set("Cookie", owner)
        .send({
          title,
          acceptanceCriteria: [`${title} verified`],
          estimate: { value: 4, unit: "HOURS", uncertain: false },
        })
        .expect(201);
      return res.body as { id: string; key: string; version: number };
    }
    async function moveTo(taskId: string, version: number, toStatus: string): Promise<number> {
      const res = await api()
        .post(`/api/v1/tasks/${taskId}/transition`)
        .set("Cookie", owner)
        .send({ toStatus, version })
        .expect(201);
      return res.body.version as number;
    }
    function link(taskId: string, kind: string, id: string) {
      return api()
        .post(`/api/v1/tasks/${taskId}/source-links`)
        .set("Cookie", owner)
        .send({ kind, id });
    }

    const traced = await mkTask("Google OAuth button");
    await link(traced.id, "REQUIREMENT", requirement.id).expect(201);
    await link(traced.id, "DECISION", decision.id).expect(201);
    await link(traced.id, "MILESTONE", milestone.id).expect(201);

    // Cross-project milestone link must be rejected.
    await link(traced.id, "MILESTONE", foreignMilestone.id).expect(400);

    // Sibling task on the same milestone, driven to DONE -> milestone progress 1/2.
    const sibling = await mkTask("Google OAuth callback");
    const siblingLink = await link(sibling.id, "MILESTONE", milestone.id).expect(201);
    let v = siblingLink.body.version as number;
    for (const s of ["READY", "IN_PROGRESS", "IN_REVIEW", "DONE"])
      v = await moveTo(sibling.id, v, s);

    // Downstream dependent + one passed / one pending verification.
    const downstream = await mkTask("Session management");
    await api()
      .post(`/api/v1/tasks/${traced.id}/dependencies`)
      .set("Cookie", owner)
      .send({ toTaskId: downstream.id, type: "BLOCKS" })
      .expect(201);
    await prisma.taskVerification.create({
      data: {
        taskId: traced.id,
        method: "MANUAL_REVIEW",
        evidence: "Button clicked",
        result: "PASSED",
        createdById: ownerUser!.id,
      },
    });
    await prisma.taskVerification.create({
      data: {
        taskId: traced.id,
        method: "MANUAL_REVIEW",
        evidence: "Pending review",
        result: "PENDING",
        createdById: ownerUser!.id,
      },
    });

    const traceRes = await api()
      .get(`/api/v1/tasks/${traced.id}/trace`)
      .set("Cookie", owner)
      .expect(200);
    expect(traceRes.body.taskId).toBe(traced.id);
    expect(traceRes.body.requirement.id).toBe(requirement.id);
    expect(traceRes.body.requirement.statement).toBe("Users can sign in with Google OAuth");
    expect(traceRes.body.decision.id).toBe(decision.id);
    expect(traceRes.body.decision.choice).toBe("Delegated OAuth");
    expect(traceRes.body.rationale).toBe("Avoid storing passwords");
    expect(traceRes.body.milestone.id).toBe(milestone.id);
    expect(traceRes.body.milestone.totalTasks).toBe(2);
    expect(traceRes.body.milestone.doneTasks).toBe(1);
    expect(traceRes.body.milestone.progress).toBeCloseTo(0.5);
    expect(traceRes.body.roadmapItem).toBeNull();
    expect(traceRes.body.verifications).toMatchObject({
      total: 2,
      passed: 1,
      pending: 1,
      failed: 0,
    });
    expect(traceRes.body.downstream).toHaveLength(1);
    expect(traceRes.body.downstream[0].key).toBe(downstream.key);

    // Unlinked task: empty chain, never an error.
    const lonely = await mkTask("Unlinked chore");
    const empty = await api()
      .get(`/api/v1/tasks/${lonely.id}/trace`)
      .set("Cookie", owner)
      .expect(200);
    expect(empty.body.requirement).toBeNull();
    expect(empty.body.decision).toBeNull();
    expect(empty.body.milestone).toBeNull();
    expect(empty.body.rationale).toBeNull();
    expect(empty.body.downstream).toEqual([]);
    expect(empty.body.verifications.total).toBe(0);

    await api().get(`/api/v1/tasks/${traced.id}/trace`).set("Cookie", outsider).expect(404);
  });
});
