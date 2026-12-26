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

  it("Subphase 3.2.9: streaming start, SSE replay after seq, idempotent restart, cancel terminal, run bridge", async () => {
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

    const ownerCookie = await register(`stream-owner-${stamp}@example.com`, "Stream Owner");
    const outsiderCookie = await register(
      `stream-outsider-${stamp}@example.com`,
      "Stream Outsider",
    );

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Stream WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Stream Project", status: "ACTIVE" })
      .expect(201);
    const projectId = project.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", ownerCookie)
      .send({
        type: "DECISION",
        title: "Remove offline support",
        payload: {
          question: "Do we ship offline mode in the first release?",
          choice: "Remove offline support from the first release",
          rationale: "Cached timetables make offline sync risk unnecessary.",
          decisionStatus: "ACCEPTED",
        },
      })
      .expect(201);

    function parseSse(body: string): Array<{ seq: number; type: string }> {
      const out: Array<{ seq: number; type: string }> = [];
      for (const frame of body.split(/\r?\n\r?\n/)) {
        const dataLine = frame
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.startsWith("data:"));
        if (dataLine)
          out.push(JSON.parse(dataLine.slice(5).trim()) as { seq: number; type: string });
      }
      return out;
    }

    // Start a streaming turn: placeholder pair returns immediately.
    const started = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat/stream`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "ASK",
        prompt: "Why did we remove offline support?",
        idempotencyKey: "stream-key-0001",
      })
      .expect(201);
    const assistantId = started.body.assistantMessage.id as string;
    const conversationId = started.body.conversation.id as string;
    expect(started.body.userMessage.role).toBe("user");

    // Follow the SSE stream: started, deltas, completed in ascending seq.
    const sse = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/chat/messages/${assistantId}/stream`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const events = parseSse(String(sse.text));
    expect(events[0]?.type).toBe("message.started");
    expect(events.some((e) => e.type === "message.delta")).toBe(true);
    expect(events[events.length - 1]?.type).toBe("message.completed");
    const seqs = events.map((e) => e.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));

    // Replay after a seq: nothing at or before it, stream still terminates.
    const replay = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/chat/messages/${assistantId}/stream?after=2`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const replayEvents = parseSse(String(replay.text));
    expect(replayEvents.length).toBeGreaterThan(0);
    expect(replayEvents.every((e) => e.seq > 2)).toBe(true);
    expect(replayEvents[replayEvents.length - 1]?.type).toBe("message.completed");

    // Idempotent restart: same key returns the same pair, no duplicate turn.
    const restarted = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat/stream`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "ASK",
        prompt: "Why did we remove offline support?",
        idempotencyKey: "stream-key-0001",
      })
      .expect(201);
    expect(restarted.body.assistantMessage.id).toBe(assistantId);
    expect(restarted.body.conversation.id).toBe(conversationId);
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(detail.body.messages).toHaveLength(2);
    expect(detail.body.messages[1].content.length).toBeGreaterThan(0);
    expect(detail.body.messages[1].metadata.streaming).toBeUndefined();

    // Buffered send honors the same idempotency contract.
    const bufferedBody = {
      mode: "ASK" as const,
      prompt: "Summarize the offline decision",
      idempotencyKey: "buffered-key-1",
    };
    const b1 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send(bufferedBody)
      .expect(201);
    const b2 = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send(bufferedBody)
      .expect(201);
    expect(b2.body.assistantMessage.id).toBe(b1.body.assistantMessage.id);
    const bDetail = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${b1.body.conversation.id}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(bDetail.body.messages).toHaveLength(2);

    // Cancel on a terminal message is an honest no-op; outsiders see 404.
    const cancelDone = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat/messages/${assistantId}/cancel`)
      .set("Cookie", ownerCookie)
      .expect(201);
    expect(cancelDone.body.cancelled).toBe(false);
    expect(cancelDone.body.state).toBe("completed");
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/chat/messages/${assistantId}/stream`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/chat/messages/${assistantId}/stream`)
      .expect(401);

    // Run bridge: an executed plan's message stream replays tool + run events.
    const planRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "PLAN", prompt: "Plan the study reminder work" })
      .expect(201);
    const planMessageId = planRes.body.assistantMessage.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/approve`)
      .set("Cookie", ownerCookie)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/execute`)
      .set("Cookie", ownerCookie)
      .expect(201);
    const runSse = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/chat/messages/${planMessageId}/stream`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(String(runSse.text)).toContain('"type":"tool.started"');
    expect(String(runSse.text)).toContain('"type":"run.completed"');
  });

  it("Subphase 3.2.10: agent workspace operations create drafts with provenance and evidence links", async () => {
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

    const ownerCookie = await register(`wsops-owner-${stamp}@example.com`, "WsOps Owner");
    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `WsOps WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;

    async function makeProject(name: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/workspaces/${workspaceId}/projects`)
        .set("Cookie", ownerCookie)
        .send({ name, status: "ACTIVE" })
        .expect(201);
      return res.body.id as string;
    }
    const projectA = await makeProject("WsOps Project A");
    const projectB = await makeProject("WsOps Project B");

    async function makeEntity(
      projectId: string,
      type: string,
      title: string,
      payload: Record<string, unknown>,
      status?: string,
    ): Promise<string> {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/entities`)
        .set("Cookie", ownerCookie)
        .send({ type, title, payload, ...(status ? { status } : {}) })
        .expect(201);
      return res.body.id as string;
    }

    const sourceA = await makeEntity(projectA, "SOURCE", "Student interviews", {
      kind: "INTERVIEW",
      origin: "5 interviews, Dec 2026",
    });
    const sourceB = await makeEntity(projectB, "SOURCE", "Foreign interviews", {
      kind: "INTERVIEW",
    });
    const reqEntity = await makeEntity(projectA, "REQUIREMENT", "Remind students about due dates", {
      statement: "Remind students about due dates every Sunday",
      priority: "MUST",
    });
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectA}/knowledge/ingest`)
      .set("Cookie", ownerCookie)
      .send({ sourceKind: "ENTITY", sourceId: reqEntity })
      .expect(201);
    const activeEntity = await makeEntity(
      projectA,
      "REQUIREMENT",
      "Approved requirement",
      { statement: "Students can see upcoming due dates in one list", priority: "MUST" },
      "ACTIVE",
    );

    async function run(projectId: string, mode: string, steps: unknown[]) {
      return request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/agent-runs`)
        .set("Cookie", ownerCookie)
        .send({ mode, prompt: "3.2.10 workspace operations", steps })
        .expect(201);
    }

    // Acceptance scenario: retrieve research, propose a requirement with
    // linked evidence, create an opportunity draft with a source ref.
    const mainRun = await run(projectA, "AGENT", [
      { tool: "knowledge.search", input: { query: "due dates", limit: 3 } },
      {
        tool: "requirement.propose",
        input: {
          title: "Daily study reminder",
          statement: "Remind students about due dates every Sunday evening",
          priority: "MUST",
          sourceRefs: [
            {
              sourceId: sourceA,
              sourceLocation: "Interview 3, minute 12",
              excerpt: "Students said Sunday reminders would help them plan.",
              verificationStatus: "SUPPORTED",
            },
          ],
        },
      },
      {
        tool: "product_entity.create_draft",
        input: {
          type: "OPPORTUNITY",
          title: "Deadline risk radar",
          payload: {
            problem: "Students miss deadlines because due dates live in many places.",
            upside: "One radar could cut missed deadlines measurably.",
          },
          sourceRefs: [
            {
              sourceLocation: "Synthesis",
              excerpt: "Three of five interviews mention missed deadlines.",
            },
          ],
        },
      },
    ]);
    expect(mainRun.body.state).toBe("COMPLETED");
    const reqOut = mainRun.body.result.steps[1].output;
    expect(reqOut.entity.type).toBe("REQUIREMENT");
    expect(reqOut.entity.status).toBe("DRAFT");
    expect(reqOut.entity.projectId).toBe(projectA);
    expect(reqOut.sourceReferences).toHaveLength(1);
    expect(reqOut.sourceReferences[0].sourceId).toBe(sourceA);
    expect(reqOut.provenance.runId).toBe(mainRun.body.id);
    const oppOut = mainRun.body.result.steps[2].output;
    expect(oppOut.entity.type).toBe("OPPORTUNITY");
    expect(oppOut.entity.status).toBe("DRAFT");
    expect(oppOut.sourceReferences).toHaveLength(1);

    // The drafts are real project state, visible through the normal APIs.
    const entities = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectA}/entities?type=REQUIREMENT`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const list = Array.isArray(entities.body) ? entities.body : entities.body.entities;
    expect(
      list.some(
        (e: { id: string; status: string }) => e.id === reqOut.entity.id && e.status === "DRAFT",
      ),
    ).toBe(true);

    // evidence.link attaches to the DRAFT requirement, refuses ACTIVE ones.
    const linkRun = await run(projectA, "AGENT", [
      {
        tool: "evidence.link",
        input: {
          entityId: reqOut.entity.id,
          sourceId: sourceA,
          sourceLocation: "Interview 5, minute 4",
          excerpt: "Another student asked for Sunday evening reminders.",
          verificationStatus: "SUPPORTED",
        },
      },
    ]);
    expect(linkRun.body.state).toBe("COMPLETED");
    expect(linkRun.body.result.steps[0].output.sourceReference.sourceId).toBe(sourceA);

    const linkActive = await run(projectA, "AGENT", [
      {
        tool: "evidence.link",
        input: { entityId: activeEntity, sourceLocation: "Nowhere", excerpt: "x" },
      },
    ]);
    expect(linkActive.body.state).toBe("FAILED");
    expect(linkActive.body.error).toContain("DRAFT");

    // Research summary + task candidates + structured plan all land as drafts.
    const opsRun = await run(projectA, "AGENT", [
      {
        tool: "research_summary.create_draft",
        input: {
          title: "Interview findings summary",
          content: "Students lose track of due dates across courses.",
          sourceRefs: [
            {
              title: "Student interviews",
              url: "https://example.com/findings",
              excerpt: "Five interviews, Dec 2026.",
            },
          ],
        },
      },
      {
        tool: "task_candidates.propose",
        input: {
          tasks: [
            {
              title: "Prototype Sunday reminder",
              description: "Click-through prototype for the reminder.",
            },
            {
              title: "Interview 5 more students",
              description: "Validate reminder timing preference.",
            },
          ],
        },
      },
      {
        tool: "plan.create_draft",
        input: {
          title: "Reminder MVP plan",
          summary: "Ship the smallest reminder loop.",
          steps: [
            {
              id: "step-1",
              objective: "Prototype the reminder",
              dependencies: [],
              expectedOutput: "Clickable prototype",
            },
            {
              id: "step-2",
              objective: "Test with students",
              dependencies: ["step-1"],
              expectedOutput: "Test notes",
            },
          ],
        },
      },
    ]);
    expect(opsRun.body.state).toBe("COMPLETED");
    const summaryArt = opsRun.body.result.steps[0].output.artifact;
    expect(summaryArt.status).toBe("DRAFT");
    expect(summaryArt.content).toContain("https://example.com/findings");
    expect(opsRun.body.result.steps[0].output.sourceCount).toBe(1);
    const tasksOut = opsRun.body.result.steps[1].output;
    expect(tasksOut.count).toBe(2);
    expect(tasksOut.created.every((t: { status: string }) => t.status === "DRAFT")).toBe(true);
    const planArt = opsRun.body.result.steps[2].output.artifact;
    expect(planArt.status).toBe("DRAFT");
    expect(planArt.content).toContain("step-1");
    expect(planArt.content).toContain("Depends on: step-1");

    // Guards: invalid payload, foreign evidence source, ASK-mode writes.
    const badPayload = await run(projectA, "AGENT", [
      {
        tool: "product_entity.create_draft",
        input: { type: "REQUIREMENT", title: "Broken", payload: {} },
      },
    ]);
    expect(badPayload.body.state).toBe("FAILED");

    const foreignEvidence = await run(projectA, "AGENT", [
      {
        tool: "requirement.propose",
        input: {
          statement: "A requirement backed by foreign evidence",
          sourceRefs: [{ sourceId: sourceB, sourceLocation: "Elsewhere", excerpt: "nope" }],
        },
      },
    ]);
    expect(foreignEvidence.body.state).toBe("FAILED");
    expect(foreignEvidence.body.error).toContain("not found in this project");

    const askWrite = await run(projectA, "ASK", [
      {
        tool: "requirement.propose",
        input: { statement: "Ask mode must not write" },
      },
    ]);
    expect(askWrite.body.state).toBe("FAILED");
    expect(askWrite.body.error).toContain("read-only");
  });

  it("Subphase 3.2.2: conversation CRUD, search, archive, resume, isolation", async () => {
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

    const ownerCookie = await register(`conv-owner-${stamp}@example.com`, "Conv Owner");
    const viewerEmail = `conv-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Conv Viewer");
    const outsiderCookie = await register(`conv-outsider-${stamp}@example.com`, "Conv Outsider");

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Conv WS ${stamp}` })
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

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Conv Project", status: "ACTIVE" })
      .expect(201);
    const projectId = project.body.id as string;

    // Create: explicit title, mode ASK, zero messages.
    const created = await request(app.getHttpServer())
      .post("/api/v1/conversations")
      .set("Cookie", ownerCookie)
      .send({ projectId, title: "Due date chat" })
      .expect(201);
    const conversationId = created.body.id as string;
    expect(created.body.projectId).toBe(projectId);
    expect(created.body.mode).toBe("ASK");
    expect(created.body.archivedAt).toBeNull();
    expect(created.body.parentId).toBeNull();
    expect(created.body.messageCount).toBe(0);

    // Send via the conversation endpoint: same ASK handler, both turns stored.
    const sent = await request(app.getHttpServer())
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Cookie", ownerCookie)
      .send({ mode: "ASK", prompt: "What do students forget?" })
      .expect(201);
    expect(sent.body.conversation.id).toBe(conversationId);
    expect(sent.body.conversation.messageCount).toBe(2);
    expect(sent.body.assistantMessage.blocks[0].type).toBe("text");
    expect(sent.body.assistantMessage.metadata.provider).toBeTruthy();

    // Resume path: detail carries conversation + messages in order.
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(detail.body.conversation.id).toBe(conversationId);
    expect(detail.body.messages).toHaveLength(2);
    expect(detail.body.messages[0].role).toBe("user");
    expect(detail.body.messages[0].content).toContain("students forget");
    expect(detail.body.messages[1].role).toBe("assistant");

    // Messages endpoint matches.
    const messages = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}/messages`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(messages.body).toHaveLength(2);

    // List shows it; search by title and by message text finds it.
    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/conversations`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(list.body.some((c: { id: string }) => c.id === conversationId)).toBe(true);
    const byTitle = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/conversations?q=Due%20date`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(byTitle.body.some((c: { id: string }) => c.id === conversationId)).toBe(true);
    const byText = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/conversations?q=students%20forget`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(byText.body.some((c: { id: string }) => c.id === conversationId)).toBe(true);

    // Rename works for members; empty patch is 400.
    const renamed = await request(app.getHttpServer())
      .patch(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", ownerCookie)
      .send({ title: "Due dates renamed" })
      .expect(200);
    expect(renamed.body.title).toBe("Due dates renamed");
    await request(app.getHttpServer())
      .patch(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(400);

    // Archive: leaves the default list, appears with archived=true, blocks sends.
    const archived = await request(app.getHttpServer())
      .patch(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", ownerCookie)
      .send({ archived: true })
      .expect(200);
    expect(archived.body.archivedAt).toBeTruthy();
    const activeList = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/conversations`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(activeList.body.some((c: { id: string }) => c.id === conversationId)).toBe(false);
    const archivedList = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/conversations?archived=true`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(archivedList.body.some((c: { id: string }) => c.id === conversationId)).toBe(true);
    await request(app.getHttpServer())
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Cookie", ownerCookie)
      .send({ mode: "ASK", prompt: "anyone there?" })
      .expect(400);

    // Restore: sends work again.
    const restored = await request(app.getHttpServer())
      .patch(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", ownerCookie)
      .send({ archived: false })
      .expect(200);
    expect(restored.body.archivedAt).toBeNull();
    await request(app.getHttpServer())
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Cookie", ownerCookie)
      .send({ mode: "ASK", prompt: "And the follow-up?" })
      .expect(201);

    // Foreign conversation id in a send stays 404 (3.2.1 rule, new route).
    const otherProject = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Conv Other Project", status: "ACTIVE" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${otherProject.body.id}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "ASK", prompt: "wrong thread", conversationId })
      .expect(404);

    // Viewer reads list + detail, but writes are 403.
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/conversations`)
      .set("Cookie", viewerAuth)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", viewerAuth)
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", viewerAuth)
      .send({ title: "Viewer rename" })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Cookie", viewerAuth)
      .send({ mode: "ASK", prompt: "viewer send" })
      .expect(403);
    await request(app.getHttpServer())
      .delete(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", viewerAuth)
      .expect(403);

    // Outsider: 404 on list, detail, create. Anonymous: 401.
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/conversations`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await request(app.getHttpServer())
      .post("/api/v1/conversations")
      .set("Cookie", outsiderCookie)
      .send({ projectId })
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/conversations`)
      .expect(401);

    // Delete removes it for good.
    const deleted = await request(app.getHttpServer())
      .delete(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(deleted.body.deleted).toBe(true);
    await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}`)
      .set("Cookie", ownerCookie)
      .expect(404);
  });

  it("Subphase 3.2.4: Ask is grounded, read-only, and honest when evidence is missing", async () => {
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

    const ownerCookie = await register(`ask-owner-${stamp}@example.com`, "Ask Owner");
    const outsiderCookie = await register(`ask-outsider-${stamp}@example.com`, "Ask Outsider");

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Ask WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "StudyLoop", status: "ACTIVE", description: "Reminders for students" })
      .expect(201);
    const projectId = project.body.id as string;

    // StudyLoop fact set: a decision with a reason, a requirement, and a spec.
    const decision = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", ownerCookie)
      .send({
        type: "DECISION",
        title: "Remove offline support",
        payload: {
          question: "Do we ship offline mode in the first release?",
          choice: "Remove offline support from the first release",
          rationale:
            "Mobile devices keep the latest timetable cached, so offline mode adds sync risk with no user gain.",
          decisionStatus: "ACCEPTED",
        },
      })
      .expect(201);
    const requirement = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", ownerCookie)
      .send({
        type: "REQUIREMENT",
        title: "Remind students about due dates",
        payload: { statement: "Remind students about due dates every Sunday", priority: "MUST" },
      })
      .expect(201);
    const spec = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/artifacts`)
      .set("Cookie", ownerCookie)
      .send({
        type: "DOCUMENT",
        title: "StudyLoop spec",
        contentFormat: "TEXT",
        content:
          "StudyLoop spec v1. Remind students about due dates. No offline mode in release one.",
        status: "DRAFT",
      })
      .expect(201);

    // Ingest the decision so keyword evidence search can find its reason.
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/knowledge/ingest`)
      .set("Cookie", ownerCookie)
      .send({ sourceKind: "ENTITY", sourceId: decision.body.id })
      .expect(201);

    const artifactsBefore = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/artifacts`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const artifactCountBefore = Array.isArray(artifactsBefore.body)
      ? artifactsBefore.body.length
      : (artifactsBefore.body.artifacts?.length ?? 0);

    // Grounded: why the decision was made. The decision must be cited.
    const grounded = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "ASK", prompt: "Why did we remove offline support?" })
      .expect(201);
    expect(grounded.body.assistantMessage.mode).toBe("ASK");
    expect(grounded.body.assistantMessage.uncertainty).not.toBe("high");
    expect(grounded.body.assistantMessage.content.length).toBeGreaterThan(0);
    expect(
      grounded.body.assistantMessage.sources.some(
        (s: { refId: string | null; title: string }) =>
          s.refId === decision.body.id || s.title === "Remove offline support",
      ),
    ).toBe(true);
    expect(grounded.body.assistantMessage.sources.length).toBeGreaterThan(0);

    // Explain a requirement: its source is cited too.
    const explained = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "ASK",
        prompt: "Explain the due dates reminder requirement",
        conversationId: grounded.body.conversation.id,
      })
      .expect(201);
    expect(explained.body.assistantMessage.uncertainty).not.toBe("high");
    expect(
      explained.body.assistantMessage.sources.some(
        (s: { refId: string | null; title: string }) =>
          s.refId === requirement.body.id || s.title === "Remind students about due dates",
      ),
    ).toBe(true);

    // Missing claim: no source matches, so uncertainty is high. The server
    // stores the model text as-is; it adds no fake citation.
    const missing = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "ASK",
        prompt: "What is our enterprise pricing for universities?",
        conversationId: grounded.body.conversation.id,
      })
      .expect(201);
    expect(missing.body.assistantMessage.uncertainty).toBe("high");

    // Read-only proof: Ask over three sends changed no artifact rows.
    const artifactsAfter = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/artifacts`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const artifactCountAfter = Array.isArray(artifactsAfter.body)
      ? artifactsAfter.body.length
      : (artifactsAfter.body.artifacts?.length ?? 0);
    expect(artifactCountAfter).toBe(artifactCountBefore);
    const specAfter = await request(app.getHttpServer())
      .get(`/api/v1/artifacts/${spec.body.id}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(specAfter.body.currentVersion).toBe(1);

    // Isolation still holds.
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", outsiderCookie)
      .send({ mode: "ASK", prompt: "Why did we remove offline support?" })
      .expect(404);
  });

  it("Subphase 3.2.5: Plan Mode produces an editable plan without changing approved state", async () => {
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

    const ownerCookie = await register(`plan-owner-${stamp}@example.com`, "Plan Owner");
    const viewerEmail = `plan-viewer-${stamp}@example.com`;
    await register(viewerEmail, "Plan Viewer");
    const outsiderCookie = await register(`plan-outsider-${stamp}@example.com`, "Plan Outsider");

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Plan WS ${stamp}` })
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

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "StudyLoop", status: "ACTIVE" })
      .expect(201);
    const projectId = project.body.id as string;

    const spec = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/artifacts`)
      .set("Cookie", ownerCookie)
      .send({
        type: "DOCUMENT",
        title: "Launch spec",
        contentFormat: "TEXT",
        content: "Approved launch spec v1. Do not change without review.",
        status: "DRAFT",
      })
      .expect(201);

    // PLAN send: structured plan stored, nothing executed.
    const planned = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "PLAN", prompt: "Build a product launch strategy" })
      .expect(201);
    expect(planned.body.assistantMessage.mode).toBe("PLAN");
    expect(planned.body.assistantMessage.planStatus).toBe("PROPOSED");
    const planMessageId = planned.body.assistantMessage.id as string;
    const plan = planned.body.assistantMessage.plan;
    expect(Array.isArray(plan.steps)).toBe(true);
    expect(plan.steps.length).toBeGreaterThanOrEqual(2);
    for (const step of plan.steps) {
      expect(step.id).toBeTruthy();
      expect(step.objective).toBeTruthy();
      expect(Array.isArray(step.dependencies)).toBe(true);
      expect(Array.isArray(step.requiredTools)).toBe(true);
      expect(step.expectedOutput).toBeTruthy();
      expect(Array.isArray(step.risks)).toBe(true);
      expect(step.completionCondition).toBeTruthy();
      expect(step.effort.estimate).toBeTruthy();
      expect(["low", "medium", "high"]).toContain(step.effort.uncertainty);
    }
    expect(Array.isArray(plan.assumptions)).toBe(true);
    expect(Array.isArray(plan.risks)).toBe(true);

    // Nothing changed in project state and no agent run was created.
    const specAfterPlan = await request(app.getHttpServer())
      .get(`/api/v1/artifacts/${spec.body.id}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(specAfterPlan.body.currentVersion).toBe(1);
    const runsAfterPlan = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/agent-runs`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(runsAfterPlan.body).toHaveLength(0);

    // Edit: modify a step, reorder, remove. Saved as PROPOSED.
    const editedPlan = {
      ...plan,
      steps: plan.steps.map((step: { id: string; objective: string }, index: number) =>
        index === 0 ? { ...step, objective: "Edited first objective" } : step,
      ),
    };
    const edited = await request(app.getHttpServer())
      .patch(`/api/v1/messages/${planMessageId}/plan`)
      .set("Cookie", ownerCookie)
      .send({ plan: editedPlan })
      .expect(200);
    expect(edited.body.planStatus).toBe("PROPOSED");
    expect(edited.body.plan.steps[0].objective).toBe("Edited first objective");

    // Invalid plans are rejected: unknown tool, unknown dependency, cycle.
    const withTool = {
      ...editedPlan,
      steps: editedPlan.steps.map((s: Record<string, unknown>, i: number) =>
        i === 0 ? { ...s, requiredTools: ["made.up.tool"] } : s,
      ),
    };
    await request(app.getHttpServer())
      .patch(`/api/v1/messages/${planMessageId}/plan`)
      .set("Cookie", ownerCookie)
      .send({ plan: withTool })
      .expect(400);
    const withBadDep = {
      ...editedPlan,
      steps: editedPlan.steps.map((s: Record<string, unknown>, i: number) =>
        i === 0 ? { ...s, dependencies: ["step-99"] } : s,
      ),
    };
    await request(app.getHttpServer())
      .patch(`/api/v1/messages/${planMessageId}/plan`)
      .set("Cookie", ownerCookie)
      .send({ plan: withBadDep })
      .expect(400);
    const withCycle = {
      ...editedPlan,
      steps: editedPlan.steps.map((s: Record<string, unknown>, i: number) =>
        i === 0 ? { ...s, dependencies: [editedPlan.steps[1].id] } : s,
      ),
    };
    await request(app.getHttpServer())
      .patch(`/api/v1/messages/${planMessageId}/plan`)
      .set("Cookie", ownerCookie)
      .send({ plan: withCycle })
      .expect(400);

    // Execute before approval is refused. Viewer and outsider are blocked too.
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/execute`)
      .set("Cookie", ownerCookie)
      .expect(400);
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/approve`)
      .set("Cookie", viewerAuth)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/approve`)
      .set("Cookie", outsiderCookie)
      .expect(404);

    // Approve then run with Agent. Draft creation is allowed; spec stays v1.
    const approved = await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/approve`)
      .set("Cookie", ownerCookie)
      .expect(201);
    expect(approved.body.planStatus).toBe("APPROVED");
    const executed = await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/execute`)
      .set("Cookie", ownerCookie)
      .expect(201);
    expect(executed.body.mode).toBe("AGENT");
    expect(executed.body.state).toBe("COMPLETED");
    expect(executed.body.toolCallCount).toBeGreaterThan(0);
    const specAfterRun = await request(app.getHttpServer())
      .get(`/api/v1/artifacts/${spec.body.id}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(specAfterRun.body.currentVersion).toBe(1);

    // Discard: nothing runs from a discarded plan.
    const fresh = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "PLAN", prompt: "Plan the reminder work" })
      .expect(201);
    const discardId = fresh.body.assistantMessage.id as string;
    const discarded = await request(app.getHttpServer())
      .post(`/api/v1/messages/${discardId}/plan/discard`)
      .set("Cookie", ownerCookie)
      .expect(201);
    expect(discarded.body.planStatus).toBe("DISCARDED");
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${discardId}/plan/execute`)
      .set("Cookie", ownerCookie)
      .expect(400);

    // PLAN is member+ only.
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", viewerAuth)
      .send({ mode: "PLAN", prompt: "Plan something" })
      .expect(403);
  });

  it("Subphase 3.2.6: Agent Mode runs an approved plan and stages changes for human approval", async () => {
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

    const ownerCookie = await register(`agent-owner-${stamp}@example.com`, "Agent Owner");
    const outsiderCookie = await register(`agent-outsider-${stamp}@example.com`, "Agent Outsider");

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Agent WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "StudyLoop", status: "ACTIVE" })
      .expect(201);
    const projectId = project.body.id as string;

    // A DRAFT spec exists so a plan can stage an edit, not create.
    const spec = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/artifacts`)
      .set("Cookie", ownerCookie)
      .send({
        type: "DOCUMENT",
        title: "StudyLoop spec",
        contentFormat: "TEXT",
        content: "Approved spec v1. Do not change without review.",
        status: "DRAFT",
      })
      .expect(201);
    const specId = spec.body.id as string;

    // A plan with a read step and a write step. It runs, but nothing applies.
    const planned = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "PLAN",
        prompt: "Draft a launch plan and stage a spec revision",
        history: [
          { role: "user", content: "Earlier: we need reminders for students." },
          { role: "assistant", content: "Noted." },
        ],
      })
      .expect(201);
    const planMessageId = planned.body.assistantMessage.id as string;
    expect(planned.body.assistantMessage.planStatus).toBe("PROPOSED");

    // Execute before approval is refused, and no run is created.
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/execute`)
      .set("Cookie", ownerCookie)
      .expect(400);
    const runsBefore = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/agent-runs`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(runsBefore.body).toHaveLength(0);

    // Outsider cannot approve or execute.
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/approve`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/execute`)
      .set("Cookie", outsiderCookie)
      .expect(404);

    // Approve and run. The run is AGENT and COMPLETED with tool events recorded.
    const approved = await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/approve`)
      .set("Cookie", ownerCookie)
      .expect(201);
    expect(approved.body.planStatus).toBe("APPROVED");
    const executed = await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/execute`)
      .set("Cookie", ownerCookie)
      .expect(201);
    expect(executed.body.mode).toBe("AGENT");
    expect(executed.body.state).toBe("COMPLETED");
    expect(executed.body.toolCallCount).toBeGreaterThan(0);
    expect(executed.body.events.length).toBeGreaterThan(executed.body.toolCallCount);
    expect(
      executed.body.events.some(
        (event: { type: string; tool?: string }) =>
          event.type === "TOOL_RESULT" && event.tool === "artifact.create_draft",
      ),
    ).toBe(true);

    // The message links to the run and the plan is still APPROVED.
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${planned.body.conversation.id}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const planMessage = detail.body.messages.find(
      (message: { id: string }) => message.id === planMessageId,
    );
    expect(planMessage.runId).toBe(executed.body.id);
    expect(planMessage.planStatus).toBe("APPROVED");

    // The draft created by the run is DRAFT. The approved spec stayed v1 and
    // its content is unchanged. A write did not bypass approval.
    const runArtifacts = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/artifacts`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const drafts = (runArtifacts.body as { status: string }[]).filter(
      (item) => item.status === "DRAFT",
    );
    expect(drafts.length).toBeGreaterThan(0);
    const specAfterRun = await request(app.getHttpServer())
      .get(`/api/v1/artifacts/${specId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(specAfterRun.body.currentVersion).toBe(1);
    expect(specAfterRun.body.content).toBe("Approved spec v1. Do not change without review.");

    // The audit log shows the run start with the plan and run ids.
    const audit = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/audit`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const started = audit.body.find(
      (row: { action: string; metadata: Record<string, unknown> }) =>
        row.action === "chat.agent.run_started",
    );
    expect(started).toBeTruthy();
    expect(started.metadata.runId).toBe(executed.body.id);
    expect(started.metadata.planStepCount).toBeGreaterThan(0);

    // 3.2.14: a second execute is idempotent — it returns the original run
    // instead of repeating side effects (supersedes the pre-3.2.14 rerun
    // behavior asserted here before).
    const second = await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/execute`)
      .set("Cookie", ownerCookie)
      .expect(201);
    expect(second.body.id).toBe(executed.body.id);
    const secondEvents = await request(app.getHttpServer())
      .get(`/api/v1/agent-runs/${second.body.id}/events`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(secondEvents.body.length).toBeGreaterThan(0);

    // A plan with no executable tool step cannot run.
    const inert = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/chat`)
      .set("Cookie", ownerCookie)
      .send({ mode: "PLAN", prompt: "Just think about a launch" })
      .expect(201);
    const inertPlanId = inert.body.assistantMessage.id as string;
    // Overwrite the plan with a thinking-only plan (no required tools). The
    // server must refuse to run it even when approved.
    const noToolPlan = {
      summary: "Thinking only",
      steps: inert.body.assistantMessage.plan.steps.map(
        (step: {
          id: string;
          objective: string;
          dependencies: string[];
          expectedOutput: string;
          risks: string[];
          completionCondition: string;
          effort: { estimate: string; uncertainty: string };
        }) => ({
          ...step,
          requiredTools: [],
          objective: `${step.objective} (thinking)`,
        }),
      ),
    };
    const noToolEdit = await request(app.getHttpServer())
      .patch(`/api/v1/messages/${inertPlanId}/plan`)
      .set("Cookie", ownerCookie)
      .send({ plan: noToolPlan })
      .expect(200);
    expect(
      noToolEdit.body.plan.steps.every(
        (step: { requiredTools: string[] }) => step.requiredTools.length === 0,
      ),
    ).toBe(true);
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${inertPlanId}/plan/approve`)
      .set("Cookie", ownerCookie)
      .expect(201);
    const inertRun = await request(app.getHttpServer())
      .post(`/api/v1/messages/${inertPlanId}/plan/execute`)
      .set("Cookie", ownerCookie);
    expect(inertRun.status).toBe(400);

    // Cancel on a direct run: a terminal state stays terminal, cancel twice
    // is safe, and the event history is unchanged.
    const direct = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/agent-runs`)
      .set("Cookie", ownerCookie)
      .send({
        mode: "AGENT",
        prompt: "Direct run",
        steps: [{ tool: "project.read", input: {} }],
      })
      .expect(201);
    const cancelFirst = await request(app.getHttpServer())
      .post(`/api/v1/agent-runs/${direct.body.id}/cancel`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201);
    expect(["CANCELLED", "COMPLETED"]).toContain(cancelFirst.body.state);
    const cancelSecond = await request(app.getHttpServer())
      .post(`/api/v1/agent-runs/${direct.body.id}/cancel`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201);
    expect(cancelSecond.body.state).toBe(cancelFirst.body.state);
    const history = await request(app.getHttpServer())
      .get(`/api/v1/agent-runs/${direct.body.id}/events`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(history.body.length).toBe(direct.body.events.length);

    // Viewer and outsider isolation on plan actions.
    const viewer = await register(`agent-viewer-${stamp}@example.com`, "Agent Viewer");
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: `agent-viewer-${stamp}@example.com`, role: "viewer" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/approve`)
      .set("Cookie", viewer)
      .expect(403);
    // A viewer cannot execute a plan it did not approve either.
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${planMessageId}/plan/execute`)
      .set("Cookie", viewer)
      .expect(403);
  });
});
