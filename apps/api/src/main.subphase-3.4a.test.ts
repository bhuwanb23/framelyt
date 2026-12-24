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

  it("Subphase 3.4.2: document domain on the Artifact Engine — metadata, PM JSON block ids, status sync, authz", async () => {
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
    async function signIn(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const ownerEmail = `doc-owner-${stamp}@example.com`;
    const viewerEmail = `doc-viewer-${stamp}@example.com`;
    const outsiderEmail = `doc-outsider-${stamp}@example.com`;
    const ownerCookie = await register(ownerEmail, "Doc Owner");
    await register(viewerEmail, "Doc Viewer");
    await register(outsiderEmail, "Doc Outsider");
    const viewerCookie = await signIn(viewerEmail);
    const outsiderCookie = await signIn(outsiderEmail);

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Doc WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Doc Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const docV1 = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { id: "h-onboarding", level: 2 },
          content: [{ type: "text", text: "Onboarding" }],
        },
        {
          type: "paragraph",
          attrs: { id: "p-goal" },
          content: [{ type: "text", text: "Cut setup time." }],
        },
      ],
    });
    const docV2 = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { id: "h-onboarding", level: 2 },
          content: [{ type: "text", text: "Onboarding" }],
        },
        {
          type: "paragraph",
          attrs: { id: "p-goal" },
          content: [{ type: "text", text: "Cut setup time in half." }],
        },
        {
          type: "paragraph",
          attrs: { id: "p-scope" },
          content: [{ type: "text", text: "Guided email setup first." }],
        },
      ],
    });

    // Create: PRD document with canonical PM JSON content.
    const created = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", ownerCookie)
      .send({ documentType: "PRD", title: "Onboarding PRD", content: docV1 })
      .expect(201);
    expect(created.body.documentType).toBe("PRD");
    expect(created.body.status).toBe("DRAFT");
    expect(created.body.currentRevision).toBe(1);
    expect(created.body.contentFormat).toBe("JSON");
    expect(created.body.content).toBe(docV1);
    const artifactId = created.body.artifactId as string;
    expect(artifactId).toBeTruthy();

    // Default content: created without content gets an empty PM doc.
    const bare = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", ownerCookie)
      .send({ documentType: "CUSTOM", title: "Bare doc" })
      .expect(201);
    expect(JSON.parse(bare.body.content).type).toBe("doc");

    // Read back + list.
    const fetched = await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(fetched.body.content).toContain("Cut setup time");
    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect((list.body as { artifactId: string }[]).some((d) => d.artifactId === artifactId)).toBe(
      true,
    );

    // Content save appends a revision (revision-aware, expectedVersion).
    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .send({ content: docV2, expectedVersion: 1 })
      .expect(200);
    expect(saved.body.currentRevision).toBe(2);
    expect(saved.body.content).toBe(docV2);

    // Stale version conflicts; duplicate/missing block ids are rejected.
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .send({ content: docV2, expectedVersion: 1 })
      .expect(409);
    const dupIds = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", attrs: { id: "same" }, content: [] },
        { type: "paragraph", attrs: { id: "same" }, content: [] },
      ],
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .send({ content: dupIds, expectedVersion: 2 })
      .expect(400);
    const missingId = JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [] }],
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .send({ content: missingId, expectedVersion: 2 })
      .expect(400);
    const afterRejects = await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(afterRejects.body.currentRevision).toBe(2);
    expect(afterRejects.body.content).toBe(docV2);

    // Document status syncs to the derived artifact status.
    const inReview = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .send({ status: "IN_REVIEW", expectedVersion: 2 })
      .expect(200);
    expect(inReview.body.status).toBe("IN_REVIEW");
    const artifactAfter = await request(app.getHttpServer())
      .get(`/api/v1/artifacts/${artifactId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(artifactAfter.body.status).toBe("ACTIVE");
    expect(artifactAfter.body.currentVersion).toBe(2);

    // Duplicate copies metadata as a fresh DRAFT.
    const dup = await request(app.getHttpServer())
      .post(`/api/v1/documents/${artifactId}/duplicate`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201);
    expect(dup.body.artifactId).not.toBe(artifactId);
    expect(dup.body.documentType).toBe("PRD");
    expect(dup.body.status).toBe("DRAFT");
    expect(dup.body.content).toBe(docV2);

    // A plain (non-document) artifact is not a document.
    const plain = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/artifacts`)
      .set("Cookie", ownerCookie)
      .send({ type: "DOCUMENT", title: "Plain text doc", contentFormat: "TEXT", content: "hi" })
      .expect(201);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${plain.body.id}`)
      .set("Cookie", ownerCookie)
      .expect(404);

    // Authorization: viewer reads but cannot write; outsider sees nothing.
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", viewerCookie)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", viewerCookie)
      .send({ documentType: "PRD", title: "Viewer doc" })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${artifactId}`)
      .set("Cookie", viewerCookie)
      .send({ content: docV1, expectedVersion: 2 })
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", outsiderCookie)
      .send({ documentType: "PRD", title: "Outsider doc" })
      .expect(404);
  });

  it("Subphase 3.4.8: agent document tools — bounded workflow on drafts, staged-only edits, wired export, authz", async () => {
    const stamp = Date.now() + 19;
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

    const ownerCookie = await register(`agtdoc-owner-${stamp}@example.com`, "Agent Doc Owner");
    const outsiderCookie = await register(
      `agtdoc-outsider-${stamp}@example.com`,
      "Agent Doc Outsider",
    );

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `AgentDoc WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const proj = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "AgentDoc Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    async function run(mode: string, steps: unknown[], cookie = ownerCookie) {
      return request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/agent-runs`)
        .set("Cookie", cookie)
        .send({ mode, prompt: "3.4.8 document workflow", steps });
    }
    async function getDoc(artifactId: string) {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/documents/${artifactId}`)
        .set("Cookie", ownerCookie)
        .expect(200);
      return res.body as {
        artifactId: string;
        status: string;
        currentRevision: number;
        content: string;
      };
    }

    const seedContent = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p1" },
          content: [{ type: "text", text: "Remind students about due dates." }],
        },
      ],
    });
    const seed = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", ownerCookie)
      .send({ documentType: "FEATURE_SPEC", title: "Reminder Spec", content: seedContent })
      .expect(201);
    const seedId = seed.body.artifactId as string;

    // ASK mode cannot write: document.create_draft is rejected.
    const askRun = await run("ASK", [
      { tool: "document.create_draft", input: { title: "Ask Draft" } },
    ]);
    expect(askRun.status).toBe(201);
    expect(askRun.body.state).toBe("FAILED");
    expect(String(askRun.body.error)).toContain("read-only");

    // Read path: search + read + validate.
    const readRun = await run("AGENT", [
      { tool: "document.search", input: { query: "reminder" } },
      { tool: "document.read", input: { artifactId: seedId } },
      { tool: "document.validate", input: { artifactId: seedId } },
    ]);
    expect(readRun.body.state).toBe("COMPLETED");
    expect(readRun.body.result.steps[0].output[0].title).toContain("Reminder");
    expect(readRun.body.result.steps[1].output.artifactId).toBe(seedId);
    expect(readRun.body.result.steps[2].output.valid).toBe(true);

    // Agent creates a DRAFT document with provenance.
    const createRun = await run("AGENT", [
      {
        tool: "document.create_draft",
        input: { title: "Agent Draft PRD", documentType: "PRD", content: seedContent },
      },
    ]);
    expect(createRun.body.state).toBe("COMPLETED");
    const createdDoc = createRun.body.result.steps[0].output.document;
    expect(createdDoc.status).toBe("DRAFT");
    expect(createdDoc.artifactId).toBeTruthy();
    expect(createRun.body.result.steps[0].output.provenance.runId).toBe(createRun.body.id);
    const draftId = createdDoc.artifactId as string;

    // Multi-step workflow: generate section (text only), stage an AI
    // edit, stage a reference, stage an inserted block. Nothing applies.
    const workRun = await run("AGENT", [
      {
        tool: "document.generate_section",
        input: { artifactId: draftId, heading: "Risks", instruction: "List launch risks" },
      },
      {
        tool: "document.propose_edit",
        input: { artifactId: draftId, blockIds: ["p1"], baseRevision: 1, action: "REWRITE" },
      },
      {
        tool: "document.add_reference",
        input: {
          artifactId: draftId,
          label: "Interview evidence",
          afterBlockId: "p1",
          baseRevision: 1,
        },
      },
      {
        tool: "document.insert_block",
        input: {
          artifactId: draftId,
          afterBlockId: "p1",
          baseRevision: 1,
          node: {
            type: "paragraph",
            content: [{ type: "text", text: "Inserted by agent." }],
          },
        },
      },
    ]);
    expect(workRun.body.state).toBe("COMPLETED");
    expect(workRun.body.result.steps[0].output.paragraphs.length).toBeGreaterThanOrEqual(1);
    expect(workRun.body.result.steps[0].output.applied).toBe(false);
    expect(workRun.body.result.steps[1].output.applied).toBe(false);
    expect(workRun.body.result.steps[1].output.suggestion.stagedChangeId).toBeTruthy();
    const afterWork = await getDoc(draftId);
    expect(afterWork.currentRevision).toBe(1);
    expect(afterWork.content).not.toContain("Inserted by agent.");

    // Tool calls are logged on the run.
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/agent-runs/${workRun.body.id}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(
      detail.body.events.some(
        (event: { type: string; tool?: string }) =>
          event.type === "TOOL_RESULT" && event.tool === "document.propose_edit",
      ),
    ).toBe(true);

    // Request review moves DRAFT -> IN_REVIEW through the document flow.
    const reviewRun = await run("AGENT", [
      { tool: "document.request_review", input: { artifactId: draftId } },
    ]);
    expect(reviewRun.body.state).toBe("COMPLETED");
    expect(reviewRun.body.result.steps[0].output.document.status).toBe("IN_REVIEW");

    // Approved documents: agent proposals stage only, never apply.
    const beforeApprove = await getDoc(draftId);
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${draftId}`)
      .set("Cookie", ownerCookie)
      .send({ status: "APPROVED", expectedVersion: beforeApprove.currentRevision })
      .expect(200);
    const approvedSnapshot = await getDoc(draftId);
    expect(approvedSnapshot.status).toBe("APPROVED");
    const proposeOnApproved = await run("AGENT", [
      {
        tool: "document.propose_edit",
        input: {
          artifactId: draftId,
          blockIds: ["p1"],
          baseRevision: approvedSnapshot.currentRevision,
          action: "EXPAND",
        },
      },
    ]);
    expect(proposeOnApproved.body.state).toBe("COMPLETED");
    expect(proposeOnApproved.body.result.steps[0].output.applied).toBe(false);
    const afterPropose = await getDoc(draftId);
    expect(afterPropose.currentRevision).toBe(approvedSnapshot.currentRevision);
    expect(afterPropose.content).toBe(approvedSnapshot.content);

    // 3.4.17 wired the export tool (stub in 3.4.8): a valid format on an
    // existing document completes with export metadata; an invalid
    // format fails validation cleanly.
    const exportRun = await run("AGENT", [
      { tool: "document.export", input: { artifactId: draftId, format: "markdown" } },
    ]);
    expect(exportRun.body.state).toBe("COMPLETED");
    expect(exportRun.body.result.steps[0].output.export?.format).toBe("markdown");
    const badExportRun = await run("AGENT", [
      { tool: "document.export", input: { artifactId: draftId, format: "PDF" } },
    ]);
    expect(badExportRun.body.state).toBe("FAILED");
    expect(String(badExportRun.body.error)).toContain("format must be one of");

    // Bounded limits: >10 steps rejected at creation; outsider refused.
    const tooMany = await run(
      "AGENT",
      Array.from({ length: 11 }, () => ({
        tool: "document.validate",
        input: { artifactId: draftId },
      })),
    );
    expect(tooMany.status).toBe(400);
    const outsiderRun = await run(
      "AGENT",
      [{ tool: "document.read", input: { artifactId: draftId } }],
      outsiderCookie,
    );
    expect(outsiderRun.status).toBe(404);
  });

  it("Subphase 3.4.7: inline AI editing — staged ops anchored to selection, approve applies only selected block, revise supersedes, authz", async () => {
    const stamp = Date.now() + 17;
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
    async function signIn(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const ownerEmail = `edit-owner-${stamp}@example.com`;
    const viewerEmail = `edit-viewer-${stamp}@example.com`;
    const outsiderEmail = `edit-outsider-${stamp}@example.com`;
    const ownerCookie = await register(ownerEmail, "Edit Owner");
    await register(viewerEmail, "Edit Viewer");
    await register(outsiderEmail, "Edit Outsider");
    const viewerCookie = await signIn(viewerEmail);
    const outsiderCookie = await signIn(outsiderEmail);

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Edit WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Edit Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { id: "h1", level: 2 },
          content: [{ type: "text", text: "Login Plan" }],
        },
        {
          type: "paragraph",
          attrs: { id: "p1" },
          content: [{ type: "text", text: "Users should be able to log in quickly." }],
        },
        {
          type: "paragraph",
          attrs: { id: "p2" },
          content: [{ type: "text", text: "Keep this paragraph unchanged." }],
        },
      ],
    });
    const created = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", ownerCookie)
      .send({ documentType: "PRD", title: "Login PRD", content })
      .expect(201);
    const artifactId = created.body.artifactId as string;

    // Suggest: ops staged, anchored to the selected block only; the
    // document itself is untouched until approval.
    const suggestion = await request(app.getHttpServer())
      .post(`/api/v1/documents/${artifactId}/suggest-edit`)
      .set("Cookie", ownerCookie)
      .send({ blockIds: ["p1"], baseRevision: 1, action: "REWRITE" })
      .expect(201);
    expect(suggestion.body.stagedChangeId).toBeTruthy();
    expect(suggestion.body.baseRevision).toBe(1);
    expect(suggestion.body.ops).toHaveLength(1);
    expect(suggestion.body.ops[0].type).toBe("replace_block");
    expect(suggestion.body.ops[0].blockId).toBe("p1");
    expect(suggestion.body.ops[0].beforeText).toContain("log in quickly");
    expect(suggestion.body.ops[0].afterText).toContain("Rewritten selection");

    const unchanged = await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(unchanged.body.currentRevision).toBe(1);
    expect(unchanged.body.content as string).toContain("log in quickly");

    // Stale base revision is a conflict, not a silent overwrite.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${artifactId}/suggest-edit`)
      .set("Cookie", ownerCookie)
      .send({ blockIds: ["p1"], baseRevision: 99, action: "REWRITE" })
      .expect(409);

    // Approve (owner) applies exactly one revised block as revision 2.
    await request(app.getHttpServer())
      .post(`/api/v1/staged-changes/${suggestion.body.stagedChangeId}/approve`)
      .set("Cookie", ownerCookie)
      .send({ expectedBaseVersion: 1 })
      .expect(201);
    const applied = await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(applied.body.currentRevision).toBe(2);
    expect(applied.body.content as string).toContain("Rewritten selection");
    expect(applied.body.content as string).toContain("Keep this paragraph unchanged.");
    expect(applied.body.content as string).not.toContain("log in quickly");

    // Edit-suggestion: revise supersedes the pending staged change.
    const second = await request(app.getHttpServer())
      .post(`/api/v1/documents/${artifactId}/suggest-edit`)
      .set("Cookie", ownerCookie)
      .send({ blockIds: ["p2"], baseRevision: 2, action: "EXPAND" })
      .expect(201);
    const revised = await request(app.getHttpServer())
      .post(`/api/v1/documents/${artifactId}/suggest-edit/revise`)
      .set("Cookie", ownerCookie)
      .send({
        stagedChangeId: second.body.stagedChangeId,
        ops: [
          {
            type: "replace_block",
            blockId: "p2",
            node: {
              type: "paragraph",
              content: [{ type: "text", text: "Edited suggestion text." }],
            },
          },
        ],
      })
      .expect(201);
    expect(revised.body.stagedChangeId).not.toBe(second.body.stagedChangeId);
    expect(revised.body.ops[0].afterText).toContain("Edited suggestion text.");
    const oldStaged = await request(app.getHttpServer())
      .get(`/api/v1/staged-changes/${second.body.stagedChangeId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(oldStaged.body.state).not.toBe("PENDING");

    // Requester can withdraw their own pending suggestion.
    await request(app.getHttpServer())
      .post(`/api/v1/staged-changes/${revised.body.stagedChangeId}/cancel`)
      .set("Cookie", ownerCookie)
      .expect(201);

    // Authz: viewer cannot suggest; outsider cannot access the document.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${artifactId}/suggest-edit`)
      .set("Cookie", viewerCookie)
      .send({ blockIds: ["p2"], baseRevision: 2, action: "REWRITE" })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${artifactId}/suggest-edit`)
      .set("Cookie", outsiderCookie)
      .send({ blockIds: ["p2"], baseRevision: 2, action: "REWRITE" })
      .expect(404);
  });

  it("Subphase 3.4.6: AI document generation — preview validates + persists nothing, save works, section gen, invalid output rejected, authz", async () => {
    const stamp = Date.now() + 13;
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
    async function signIn(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const ownerEmail = `gen-owner-${stamp}@example.com`;
    const viewerEmail = `gen-viewer-${stamp}@example.com`;
    const outsiderEmail = `gen-outsider-${stamp}@example.com`;
    const ownerCookie = await register(ownerEmail, "Gen Owner");
    await register(viewerEmail, "Gen Viewer");
    await register(outsiderEmail, "Gen Outsider");
    const viewerCookie = await signIn(viewerEmail);
    const outsiderCookie = await signIn(outsiderEmail);

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Gen WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Gen Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    type WalkNode = {
      type?: string;
      attrs?: { id?: unknown };
      content?: WalkNode[];
      text?: string;
    };
    const collect = (content: string, pick: (node: WalkNode) => string | null): string[] => {
      const out: string[] = [];
      const walk = (node: WalkNode): void => {
        const value = pick(node);
        if (value !== null) out.push(value);
        for (const child of node.content ?? []) walk(child);
      };
      walk(JSON.parse(content) as WalkNode);
      return out;
    };

    // Generate -> preview DTO only: structured, references + assumptions
    // attached, unique block ids, and NOT persisted.
    const preview = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/generate`)
      .set("Cookie", ownerCookie)
      .send({
        prompt: "Create a complete PRD for our onboarding improvement initiative",
        documentType: "PRD",
        title: "Onboarding PRD (generated)",
      })
      .expect(201);
    expect(preview.body.title).toBe("Onboarding PRD (generated)");
    expect(preview.body.documentType).toBe("PRD");
    expect(preview.body.templateId).toBeNull();
    const headings = collect(preview.body.content as string, (node) =>
      node.type === "heading" ? (node.content ?? []).map((n) => n.text ?? "").join("") : null,
    );
    expect(headings).toContain("Problem");
    expect(headings).toContain("Goals");
    const ids = collect(preview.body.content as string, (node) =>
      typeof node.attrs?.id === "string" ? node.attrs.id : null,
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    expect((preview.body.references as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect((preview.body.assumptions as unknown[]).length).toBeGreaterThanOrEqual(1);

    const before = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect((before.body as unknown[]).length).toBe(0);

    // Save the preview through the normal create path.
    const saved = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", ownerCookie)
      .send({
        documentType: preview.body.documentType,
        title: preview.body.title,
        content: preview.body.content,
      })
      .expect(201);
    const artifactId = saved.body.artifactId as string;
    expect(saved.body.currentRevision).toBe(1);

    // Section generation returns paragraphs without mutating the revision.
    const section = await request(app.getHttpServer())
      .post(`/api/v1/documents/${artifactId}/generate-section`)
      .set("Cookie", ownerCookie)
      .send({ heading: "Risks", instruction: "List launch risks" })
      .expect(201);
    expect(section.body.heading).toBe("Risks");
    expect((section.body.paragraphs as unknown[]).length).toBeGreaterThanOrEqual(1);
    const after = await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(after.body.currentRevision).toBe(1);

    // Malformed model output is refused (400) and persists nothing.
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/generate`)
      .set("Cookie", ownerCookie)
      .send({ prompt: "DOCUMENT_GENERATE_JSON_INVALID produce broken output" })
      .expect(400);

    // Authz: viewer cannot generate; outsider cannot access the project.
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/generate`)
      .set("Cookie", viewerCookie)
      .send({ prompt: "Viewer attempt" })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/generate`)
      .set("Cookie", outsiderCookie)
      .send({ prompt: "Outsider attempt" })
      .expect(404);
  });

  it("Subphase 3.4.5: document templates — built-in seeds scoped, instantiate with variables, CRUD + versioning, authz", async () => {
    const stamp = Date.now() + 11;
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
    async function signIn(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const ownerEmail = `tmpl-owner-${stamp}@example.com`;
    const viewerEmail = `tmpl-viewer-${stamp}@example.com`;
    const outsiderEmail = `tmpl-outsider-${stamp}@example.com`;
    const ownerCookie = await register(ownerEmail, "Tmpl Owner");
    await register(viewerEmail, "Tmpl Viewer");
    await register(outsiderEmail, "Tmpl Outsider");
    const viewerCookie = await signIn(viewerEmail);
    const outsiderCookie = await signIn(outsiderEmail);

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Tmpl WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const proj = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Tmpl Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    type WalkNode = {
      type?: string;
      attrs?: { id?: unknown };
      content?: WalkNode[];
      text?: string;
    };
    const collect = (content: string, pick: (node: WalkNode) => string | null): string[] => {
      const out: string[] = [];
      const walk = (node: WalkNode): void => {
        const value = pick(node);
        if (value !== null) out.push(value);
        for (const child of node.content ?? []) walk(child);
      };
      walk(JSON.parse(content) as WalkNode);
      return out;
    };

    // Built-in seeds are listed for the project scope (10 templates).
    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/templates`)
      .set("Cookie", ownerCookie)
      .expect(200);
    const builtIns = (list.body as Array<{ key: string; isBuiltIn: boolean }>).filter(
      (row) => row.isBuiltIn,
    );
    expect(builtIns.length).toBeGreaterThanOrEqual(10);
    const prd = (list.body as Array<{ id: string; key: string }>).find((row) => row.key === "prd");
    expect(prd).toBeTruthy();

    // Instantiate the PRD built-in: valid PM doc, stable unique block ids.
    const fromPrd = await request(app.getHttpServer())
      .post(`/api/v1/templates/${prd?.id}/instantiate`)
      .set("Cookie", ownerCookie)
      .send({ projectId, title: "Onboarding PRD", variables: { product_name: "StudyLoop" } })
      .expect(201);
    expect(fromPrd.body.documentType).toBe("PRD");
    const headings = collect(fromPrd.body.content as string, (node) =>
      node.type === "heading" ? (node.content ?? []).map((n) => n.text ?? "").join("") : null,
    );
    expect(headings).toContain("Problem");
    const prdIds = collect(fromPrd.body.content as string, (node) =>
      typeof node.attrs?.id === "string" ? node.attrs.id : null,
    );
    expect(prdIds.length).toBeGreaterThan(0);
    expect(new Set(prdIds).size).toBe(prdIds.length);
    expect(prdIds.every((id) => id.trim() !== "")).toBe(true);

    // Custom workspace template: slug key, version 1, variable substitution.
    const custom = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/templates`)
      .set("Cookie", ownerCookie)
      .send({
        name: "Launch Checklist",
        documentType: "CUSTOM",
        description: "Launch-day checklist",
        variables: ["product_name"],
        sections: [
          { heading: "Ship {{product_name}}", level: 2, guidance: "For {{product_name}} launches" },
          { heading: "Verify", level: 2 },
        ],
      })
      .expect(201);
    expect(custom.body.key).toBe("launch-checklist");
    expect(custom.body.version).toBe(1);
    expect(custom.body.isBuiltIn).toBe(false);
    const customId = custom.body.id as string;

    const fromCustom = await request(app.getHttpServer())
      .post(`/api/v1/templates/${customId}/instantiate`)
      .set("Cookie", ownerCookie)
      .send({ projectId, variables: { product_name: "StudyLoop" } })
      .expect(201);
    const customHeadings = collect(fromCustom.body.content as string, (node) =>
      node.type === "heading" ? (node.content ?? []).map((n) => n.text ?? "").join("") : null,
    );
    expect(customHeadings).toContain("Ship StudyLoop");
    expect(fromCustom.body.content as string).toContain("For StudyLoop launches");

    // Workspace template update bumps version; other fields untouched.
    const patched = await request(app.getHttpServer())
      .patch(`/api/v1/templates/${customId}`)
      .set("Cookie", ownerCookie)
      .send({ description: "v2 description" })
      .expect(200);
    expect(patched.body.version).toBe(2);
    expect(patched.body.description).toBe("v2 description");
    expect(patched.body.name).toBe("Launch Checklist");

    // Built-ins are read-only via API.
    await request(app.getHttpServer())
      .patch(`/api/v1/templates/${prd?.id}`)
      .set("Cookie", ownerCookie)
      .send({ description: "nope" })
      .expect(403);

    // Viewer reads templates but cannot create; outsider sees nothing.
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/templates`)
      .set("Cookie", viewerCookie)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/templates`)
      .set("Cookie", viewerCookie)
      .send({ name: "Viewer Template", sections: [{ heading: "X" }] })
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/templates`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/templates/${customId}`)
      .set("Cookie", outsiderCookie)
      .expect(404);
  });

  it("Subphase 3.4.4: artifact archive/restore keeps the 1:1 Document status in sync", async () => {
    const stamp = Date.now() + 7;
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

    const ownerCookie = await register(`sync-owner-${stamp}@example.com`, "Sync Owner");
    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Sync WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const proj = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Sync Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", ownerCookie)
      .send({ documentType: "PRD", title: "Sync Doc" })
      .expect(201);
    const artifactId = created.body.artifactId as string;
    expect(created.body.status).toBe("DRAFT");

    await request(app.getHttpServer())
      .post(`/api/v1/artifacts/${artifactId}/archive`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201)
      .then((res) => expect(res.body.status).toBe("ARCHIVED"));
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .expect(200)
      .then((res) => expect(res.body.status).toBe("ARCHIVED"));

    await request(app.getHttpServer())
      .post(`/api/v1/artifacts/${artifactId}/restore-status`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201)
      .then((res) => expect(res.body.status).toBe("ACTIVE"));
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${artifactId}`)
      .set("Cookie", ownerCookie)
      .expect(200)
      .then((res) => expect(res.body.status).toBe("DRAFT"));

    // Plain artifacts (no Document row) archive/restore unchanged.
    const plain = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/artifacts`)
      .set("Cookie", ownerCookie)
      .send({ type: "DOCUMENT", title: "Plain", contentFormat: "TEXT", content: "hi" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/artifacts/${plain.body.id}/archive`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/artifacts/${plain.body.id}/restore-status`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201)
      .then((res) => expect(res.body.status).toBe("ACTIVE"));
  });
});
