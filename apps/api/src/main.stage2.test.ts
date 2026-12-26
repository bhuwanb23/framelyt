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

  it("Stage 2 final: audit history read is workspace-scoped and outsider gets 404", async () => {
    const auth = cookie.split(";")[0] ?? "";
    const stamp = Date.now();
    const otherEmail = `audit-other-${stamp}@example.com`;
    const otherSignup = await request(app.getHttpServer())
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", "http://localhost:4000")
      .send({ name: "Audit Other", email: otherEmail, password: "TestPass123!" })
      .expect(200);
    const otherSet = otherSignup.headers["set-cookie"];
    const otherAuth = ((Array.isArray(otherSet) ? (otherSet[0] ?? "") : (otherSet ?? "")).split(
      ";",
    )[0] ?? "") as string;

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", auth)
      .send({ name: `Audit WS ${stamp}` })
      .expect(201);
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${ws.body.id}/projects`)
      .set("Cookie", auth)
      .send({ name: "Audit Project", status: "ACTIVE" })
      .expect(201);
    const artifact = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/artifacts`)
      .set("Cookie", auth)
      .send({
        type: "DOCUMENT",
        title: "Audit spec",
        contentFormat: "TEXT",
        content: "audit v1",
      })
      .expect(201);

    const history = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${ws.body.id}/audit`)
      .set("Cookie", auth)
      .expect(200);
    expect(Array.isArray(history.body)).toBe(true);
    const actions = history.body.map((r: { action: string }) => r.action);
    expect(actions).toContain("workspace.created");
    expect(actions).toContain("project.created");
    expect(actions).toContain("artifact.created");
    const first = history.body[0] as { id: string; createdAt: string; metadata: object };
    expect(first.id).toBeTruthy();
    expect(first.createdAt).toBeTruthy();
    expect(typeof first.metadata).toBe("object");

    const filtered = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${ws.body.id}/audit?entityId=${artifact.body.id}`)
      .set("Cookie", auth)
      .expect(200);
    expect(filtered.body.some((r: { action: string }) => r.action === "artifact.created")).toBe(
      true,
    );
    expect(filtered.body.every((r: { entityId: string }) => r.entityId === artifact.body.id)).toBe(
      true,
    );

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${ws.body.id}/audit`)
      .set("Cookie", otherAuth)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${ws.body.id}/audit`)
      .set("Cookie", "framelyt.session_token=invalid")
      .expect(401);
  });

  it("Stage 2 final: oversize JSON body is rejected before routing", async () => {
    const huge = "x".repeat(2 * 1024 * 1024);
    const res = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", cookie.split(";")[0] ?? "")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ name: huge }));
    expect([400, 413]).toContain(res.status);
  });

  it("rejects invalid bodies with the standard error shape", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", cookie.split(";")[0] ?? "")
      .send({ name: "" })
      .expect(400);
    expect(res.body.error.category).toBe("validation");
    expect(res.body.requestId).toBeTruthy();
  });

  it("generates with the fake test provider", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/ai/generate")
      .set("Cookie", cookie.split(";")[0] ?? "")
      .send({ messages: [{ role: "user", content: "Plan a parking app" }] })
      .expect(201);
    expect(res.body.provider).toBe("test");
    expect(res.body.text).toContain("Fake reply");
  });

  it("Subphase 3.1.7: workspace search finds requirement, source, and artifact across projects", async () => {
    const auth = cookie.split(";")[0] ?? "";
    const stamp = Date.now();
    const otherEmail = `research-other-${stamp}@example.com`;
    const otherSignup = await request(app.getHttpServer())
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", "http://localhost:4000")
      .send({ name: "GSearch Other", email: otherEmail, password: "TestPass123!" })
      .expect(200);
    const otherSet = otherSignup.headers["set-cookie"];
    const otherAuth = ((Array.isArray(otherSet) ? (otherSet[0] ?? "") : (otherSet ?? "")).split(
      ";",
    )[0] ?? "") as string;
    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", auth)
      .send({ name: `Search WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projectA = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", auth)
      .send({ name: "Search Project A", status: "ACTIVE" })
      .expect(201);
    const projectAId = projectA.body.id as string;
    const projectB = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", auth)
      .send({ name: "Search Project B", status: "ACTIVE" })
      .expect(201);
    const projectBId = projectB.body.id as string;
    const source = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectAId}/entities`)
      .set("Cookie", auth)
      .send({
        type: "SOURCE",
        title: "Interview notes",
        payload: { kind: "INTERVIEW", origin: "research" },
      })
      .expect(201);
    const req = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectAId}/entities`)
      .set("Cookie", auth)
      .send({
        type: "REQUIREMENT",
        title: "Require calendar sync",
        payload: { statement: "Users need report calendar sync", priority: "MUST" },
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/entities/${req.body.id}/sources`)
      .set("Cookie", auth)
      .send({
        sourceId: source.body.id,
        sourceLocation: "digest",
        excerpt: "Calendar sync complaint in research digest",
        verificationStatus: "SUPPORTED",
      })
      .expect(201);
    const artifactB = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectBId}/artifacts`)
      .set("Cookie", auth)
      .send({
        type: "DOCUMENT",
        title: "Calendar spec",
        contentFormat: "TEXT",
        content: "Users need report calendar sync",
      })
      .expect(201);
    // Hidden after archive: must not appear.
    const hidden = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectAId}/entities`)
      .set("Cookie", auth)
      .send({
        type: "REQUIREMENT",
        title: "Calendar hidden",
        payload: { statement: "Calendar sync secret", priority: "SHOULD" },
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/entities/${hidden.body.id}/archive`)
      .set("Cookie", auth)
      .send({})
      .expect(201);
    const found = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/search`)
      .set("Cookie", auth)
      .send({ query: "calendar sync", mode: "keyword", limit: 20 })
      .expect(201);
    expect(found.body.workspaceId).toBe(workspaceId);
    expect(found.body.mode).toBe("keyword");
    expect(
      found.body.hits.some(
        (h: { id: string; kind: string }) => h.id === req.body.id && h.kind === "entity",
      ),
    ).toBe(true);
    expect(
      found.body.hits.some(
        (h: { id: string; kind: string; projectId: string | null }) =>
          h.id === artifactB.body.id && h.kind === "artifact" && h.projectId === projectBId,
      ),
    ).toBe(true);
    const reqHit = found.body.hits.find((h: { id: string }) => h.id === req.body.id) as
      | {
          sourcePreview?: string | null;
        }
      | undefined;
    expect(reqHit?.sourcePreview).toContain("Calendar sync complaint");
    expect(found.body.hits.some((h: { id: string }) => h.id === hidden.body.id)).toBe(false);
    // Kind filter narrows to artifacts only.
    const arts = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/search`)
      .set("Cookie", auth)
      .send({ query: "calendar sync", mode: "keyword", kind: "artifact" })
      .expect(201);
    expect(arts.body.hits.length).toBe(1);
    expect(arts.body.hits[0].kind).toBe("artifact");
    // Cross-workspace project filter is 404.
    const otherWs = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", auth)
      .send({ name: `Search Other WS ${stamp}` })
      .expect(201);
    const foreignProject = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${otherWs.body.id}/projects`)
      .set("Cookie", auth)
      .send({ name: "Foreign Project", status: "ACTIVE" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/search`)
      .set("Cookie", auth)
      .send({ query: "calendar sync", mode: "keyword", projectId: foreignProject.body.id })
      .expect(404);
    // Semantic mode 400.
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/search`)
      .set("Cookie", auth)
      .send({ query: "calendar sync", mode: "semantic" })
      .expect(400);
    // Outsider 404, anonymous 401.
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/search`)
      .set("Cookie", otherAuth)
      .send({ query: "calendar sync", mode: "keyword" })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/search`)
      .send({ query: "calendar sync", mode: "keyword" })
      .expect(401);
  });

  it("Subphase 3.2.1: chat ASK reaches handler, sources, history, isolation, PLAN/AGENT rejected", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";

    async function register(email: string, name: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const ownerCookie = await register(`chat-owner-${stamp}@example.com`, "Chat Owner");
    const viewerCookie = await register(`chat-viewer-${stamp}@example.com`, "Chat Viewer");
    const outsiderCookie = await register(`chat-outsider-${stamp}@example.com`, "Chat Outsider");

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Chat WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: `chat-viewer-${stamp}@example.com`, role: "viewer" })
      .expect(201);
    const viewerSignIn = await request(app.getHttpServer())
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", "http://localhost:4000")
      .send({ email: `chat-viewer-${stamp}@example.com`, password })
      .expect(200);
    const vSet = viewerSignIn.headers["set-cookie"];
    const viewerAuth = (Array.isArray(vSet) ? (vSet[0] ?? "") : (vSet ?? "")).split(";")[0] ?? "";

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Chat Project", status: "ACTIVE" })
      .expect(201);
    const projectId = project.body.id as string;

    const reqEntity = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", ownerCookie)
      .send({
        type: "REQUIREMENT",
        title: "Remind students about due dates",
        payload: { statement: "Remind students about due dates every Sunday", priority: "MUST" },
      })
      .expect(201);

    // ASK: validated response, non-empty text, requirement in sources.
    const first = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "ASK", prompt: "What must we do about due dates?" })
      .expect(201);
    expect(first.body.conversation.id).toBeTruthy();
    expect(first.body.conversation.projectId).toBe(projectId);
    expect(first.body.userMessage.role).toBe("user");
    expect(first.body.userMessage.content).toContain("due dates");
    expect(first.body.assistantMessage.role).toBe("assistant");
    expect(first.body.assistantMessage.mode).toBe("ASK");
    expect(first.body.assistantMessage.content.length).toBeGreaterThan(0);
    expect(first.body.assistantMessage.plan).toBeNull();
    expect(first.body.provider).toBeTruthy();
    expect(first.body.model).toBeTruthy();
    expect(first.body.usage.totalTokens).toBeGreaterThanOrEqual(0);
    expect(
      first.body.assistantMessage.sources.some(
        (s: { refId: string | null; title: string }) =>
          s.refId === reqEntity.body.id || s.title === "Remind students about due dates",
      ),
    ).toBe(true);

    // Second ASK continues the same conversation.
    const second = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "ASK",
        prompt: "And how often?",
        conversationId: first.body.conversation.id,
      })
      .expect(201);
    expect(second.body.conversation.id).toBe(first.body.conversation.id);
    expect(second.body.assistantMessage.content.length).toBeGreaterThan(0);

    // PLAN is live in 3.2.5: it stores a proposed plan and runs nothing.
    // AGENT is still an honest rejection until 3.2.6. No fake plan, no run.
    const planRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "PLAN", prompt: "Plan the reminder work" });
    expect(planRes.status).toBe(201);
    expect(planRes.body.assistantMessage.planStatus).toBe("PROPOSED");
    expect(planRes.body.assistantMessage.plan).not.toBeNull();
    const agentRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "AGENT", prompt: "Do it" });
    expect(agentRes.status).toBe(400);
    expect(JSON.stringify(agentRes.body)).toContain("3.2.6");

    // Foreign conversation id (other project) is 404, never leaked.
    const otherProject = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Chat Other Project", status: "ACTIVE" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${otherProject.body.id}/chat`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "ASK",
        prompt: "wrong thread",
        conversationId: first.body.conversation.id,
      })
      .expect(404);

    // Empty-evidence project: uncertainty high reaches the response.
    const emptyAsk = await request(app.getHttpServer())
      .post(`/api/v1/projects/${otherProject.body.id}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "ASK", prompt: "What is our enterprise pricing?" })
      .expect(201);
    expect(emptyAsk.body.assistantMessage.uncertainty).toBe("high");

    // Viewer send is 403. Outsider is 404. Anonymous is 401.
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", viewerAuth)
      .send({ mode: "ASK", prompt: "hi" })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", outsiderCookie)
      .send({ mode: "ASK", prompt: "hi" })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .send({ mode: "ASK", prompt: "hi" })
      .expect(401);
    void viewerCookie;
  });

  it("Subphase 3.2.7: context preview, selected text block, dropped foreign refs, snapshot stored", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";

    async function register(email: string, name: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const ownerCookie = await register(`ctx-owner-${stamp}@example.com`, "Ctx Owner");
    const viewerEmail = `ctx-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Ctx Viewer");
    const outsiderCookie = await register(`ctx-outsider-${stamp}@example.com`, "Ctx Outsider");

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Ctx WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const viewerSignIn = await request(app.getHttpServer())
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", "http://localhost:4000")
      .send({ email: viewerEmail, password })
      .expect(200);
    const vSet = viewerSignIn.headers["set-cookie"];
    const viewerAuth = (Array.isArray(vSet) ? (vSet[0] ?? "") : (vSet ?? "")).split(";")[0] ?? "";

    async function makeProject(name: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/workspaces/${workspaceId}/projects`)
        .set("Cookie", ownerCookie)
        .send({ name, status: "ACTIVE" })
        .expect(201);
      return res.body.id as string;
    }
    const projectA = await makeProject("Ctx Project A");
    const projectB = await makeProject("Ctx Project B");

    async function makeEntity(projectId: string, title: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/entities`)
        .set("Cookie", ownerCookie)
        .send({ type: "REQUIREMENT", title, payload: { statement: title, priority: "MUST" } })
        .expect(201);
      return res.body.id as string;
    }
    const entityA = await makeEntity(projectA, "Remind students about due dates");
    const entityB = await makeEntity(projectB, "Launchcode secret roadmap");

    // Preview: same-project refs + selected text are kept; the foreign ref is
    // reported as dropped and never appears as a source.
    const preview = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectA}/chat/context-preview`)
      .set("Cookie", ownerCookie)
      .send({
        prompt: "What must we do about due dates?",
        selectedEntityIds: [entityA, entityB],
        selectedText: "Students forget Sunday reminders.",
        tokenBudget: 2000,
      })
      .expect(201);
    expect(preview.body.projectId).toBe(projectA);
    expect(preview.body.builtAt).toBeTruthy();
    expect(preview.body.tokensUsed).toBeLessThanOrEqual(preview.body.tokenBudget);
    expect(preview.body.droppedRefs).toContain(entityB);
    const previewRefIds = preview.body.sources.map((s: { refId: string | null }) => s.refId);
    expect(previewRefIds).toContain(entityA);
    expect(previewRefIds).not.toContain(entityB);
    expect(JSON.stringify(preview.body.sources)).not.toContain("Launchcode secret roadmap");
    expect(preview.body.sources.some((s: { kind: string }) => s.kind === "SELECTED_TEXT")).toBe(
      true,
    );
    expect(
      preview.body.sources.some(
        (s: { excerpt?: string }) => typeof s.excerpt === "string" && s.excerpt.length > 0,
      ),
    ).toBe(true);

    // Preview is a read: viewers may inspect, outsiders 404, anonymous 401.
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectA}/chat/context-preview`)
      .set("Cookie", viewerAuth)
      .send({ prompt: "preview please" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectA}/chat/context-preview`)
      .set("Cookie", outsiderCookie)
      .send({ prompt: "preview please" })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectA}/chat/context-preview`)
      .send({ prompt: "preview please" })
      .expect(401);

    // A real send keeps the prompt clean, carries the snapshot, and still
    // drops the foreign reference server-side.
    const sent = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectA}/chat`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "ASK",
        prompt: "What must we do about due dates?",
        selectedEntityIds: [entityB],
        selectedText: "Students forget Sunday reminders.",
      })
      .expect(201);
    expect(sent.body.userMessage.content).toBe("What must we do about due dates?");
    expect(sent.body.context.projectId).toBe(projectA);
    expect(sent.body.context.droppedRefs).toContain(entityB);
    expect(JSON.stringify(sent.body)).not.toContain("Launchcode secret roadmap");
    expect(
      sent.body.assistantMessage.sources.some((s: { kind: string }) => s.kind === "SELECTED_TEXT"),
    ).toBe(true);

    // The snapshot survives a reload through stored message metadata.
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${sent.body.conversation.id}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const assistantRow = detail.body.messages.find((m: { role: string }) => m.role === "assistant");
    expect(assistantRow.metadata.context.projectId).toBe(projectA);
    expect(assistantRow.metadata.context.droppedRefs).toContain(entityB);
  });
});
