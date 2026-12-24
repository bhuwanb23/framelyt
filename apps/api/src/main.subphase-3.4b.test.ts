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

  it("runs a diagnostic job to completion", async () => {
    const submitted = await request(app.getHttpServer())
      .post("/api/v1/jobs/diagnostic")
      .set("Cookie", cookie.split(";")[0] ?? "")
      .send({ message: "hello job" })
      .expect(201);
    await new Promise((r) => setTimeout(r, 500));
    const fetched = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${submitted.body.id}`)
      .set("Cookie", cookie.split(";")[0] ?? "")
      .expect(200);
    expect(fetched.body.status).toBe("completed");
  });

  it("retries then fails a failing job", async () => {
    const submitted = await request(app.getHttpServer())
      .post("/api/v1/jobs/diagnostic-fail")
      .set("Cookie", cookie.split(";")[0] ?? "")
      .send({ message: "please fail" })
      .expect(201);
    await new Promise((r) => setTimeout(r, 2500));
    const fetched = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${submitted.body.id}`)
      .set("Cookie", cookie.split(";")[0] ?? "")
      .expect(200);
    expect(fetched.body.status).toBe("failed");
    expect(fetched.body.attemptsMade).toBe(3);
  });

  it("Subphase 3.4.9: Product Brain references resolve in-project, missing/cross-project stay unresolved, entity-less reference save rejected", async () => {
    const stamp = Date.now() + 3490;
    const email = `sub349-${stamp}@example.com`;
    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password: "TestPass123!" })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const cookie = await register(email);
    const auth = cookie.split(";")[0] ?? "";

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", auth)
      .send({ name: `Sub349 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", auth)
      .send({ name: "Sub349 Project" })
      .expect(201);
    const projectId = project.body.id as string;

    const project2 = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", auth)
      .send({ name: "Sub349 Other Project" })
      .expect(201);
    const project2Id = project2.body.id as string;

    const entity = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", auth)
      .send({
        type: "REQUIREMENT",
        title: "Login via SSO",
        payload: { statement: "Users sign in with company SSO", priority: "MUST" },
      })
      .expect(201);

    const foreign = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project2Id}/entities`)
      .set("Cookie", auth)
      .send({
        type: "REQUIREMENT",
        title: "Foreign Requirement",
        payload: { statement: "Must not leak", priority: "MUST" },
      })
      .expect(201);

    const content = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", attrs: { id: "p-349" }, content: [{ type: "text", text: "Refs:" }] },
        {
          type: "reference",
          attrs: {
            id: "ref-ok",
            entityId: entity.body.id,
            entityType: "REQUIREMENT",
            label: "Login via SSO",
          },
        },
        {
          type: "reference",
          attrs: { id: "ref-missing", entityId: "missing-entity-id", label: "Gone" },
        },
        {
          type: "reference",
          attrs: { id: "ref-foreign", entityId: foreign.body.id, label: "Foreign Requirement" },
        },
      ],
    });
    const doc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", auth)
      .send({ documentType: "PRD", title: "Ref Doc", content })
      .expect(201);
    const docId = doc.body.artifactId as string;

    const refs = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/references`)
      .set("Cookie", auth)
      .expect(200);
    expect(Array.isArray(refs.body)).toBe(true);
    expect(refs.body).toHaveLength(3);
    const ok = refs.body.find((r: { blockId: string }) => r.blockId === "ref-ok");
    expect(ok.found).toBe(true);
    expect(ok.title).toBe("Login via SSO");
    expect(ok.entityType).toBe("REQUIREMENT");
    expect(ok.version).toBe(entity.body.version);
    const missing = refs.body.find((r: { blockId: string }) => r.blockId === "ref-missing");
    expect(missing.found).toBe(false);
    expect(missing.title).toBeNull();
    const cross = refs.body.find((r: { blockId: string }) => r.blockId === "ref-foreign");
    expect(cross.found).toBe(false);
    expect(cross.title).toBeNull();

    // Saving a reference without entityId is rejected.
    const badContent = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", attrs: { id: "p-349" }, content: [{ type: "text", text: "Refs:" }] },
        { type: "reference", attrs: { id: "ref-bad", label: "No target" } },
      ],
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}`)
      .set("Cookie", auth)
      .send({ content: badContent, expectedVersion: doc.body.currentRevision })
      .expect(400);

    // Outsider gets 404, not a leak.
    const outsiderCookie = await register(`sub349-out-${stamp}@example.com`);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/references`)
      .set("Cookie", outsiderCookie.split(";")[0] ?? "")
      .expect(404);
  });

  it("Subphase 3.4.10: citations validate supported/unsupported/stale-version/missing with outsider 404", async () => {
    const stamp = Date.now() + 3410;
    const email = `sub3410-${stamp}@example.com`;
    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password: "TestPass123!" })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const cookie = await register(email);
    const auth = cookie.split(";")[0] ?? "";

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", auth)
      .send({ name: `Sub3410 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", auth)
      .send({ name: "Sub3410 Project" })
      .expect(201);
    const projectId = project.body.id as string;

    const metric = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", auth)
      .send({
        type: "METRIC",
        title: "Checkout latency",
        payload: {
          metricName: "Checkout latency p95",
          definition: "Checkout latency p95 is 240ms in production",
          unit: "ms",
        },
      })
      .expect(201);

    const makeDoc = async (title: string, citations: unknown[]) => {
      const content = JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            attrs: { id: "p-3410" },
            content: [{ type: "text", text: "Evidence:" }],
          },
          ...citations,
        ],
      });
      const created = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/documents`)
        .set("Cookie", auth)
        .send({ documentType: "RESEARCH_REPORT", title, content })
        .expect(201);
      return created.body.artifactId as string;
    };

    const supportedDoc = await makeDoc("Supported Citations", [
      {
        type: "reference",
        attrs: {
          id: "cit-ok",
          entityId: metric.body.id,
          label: "Checkout latency",
          sourceVersion: metric.body.version,
          sourceLocation: "payload.definition",
          excerpt: "Checkout latency p95 is 240ms",
        },
      },
    ]);
    const supported = await request(app.getHttpServer())
      .get(`/api/v1/documents/${supportedDoc}/citations`)
      .set("Cookie", auth)
      .expect(200);
    expect(supported.body).toHaveLength(1);
    expect(supported.body[0].status).toBe("supported");
    expect(supported.body[0].sourceTitle).toBe("Checkout latency");
    expect(supported.body[0].currentVersion).toBe(metric.body.version);

    const tamperedDoc = await makeDoc("Tampered Citations", [
      {
        type: "reference",
        attrs: {
          id: "cit-bad",
          entityId: metric.body.id,
          label: "Checkout latency",
          sourceVersion: metric.body.version,
          excerpt: "Checkout latency p95 is 12ms",
        },
      },
    ]);
    const tampered = await request(app.getHttpServer())
      .get(`/api/v1/documents/${tamperedDoc}/citations`)
      .set("Cookie", auth)
      .expect(200);
    expect(tampered.body[0].status).toBe("unsupported");

    const staleDoc = await makeDoc("Stale Citations", [
      {
        type: "reference",
        attrs: {
          id: "cit-stale",
          entityId: metric.body.id,
          label: "Checkout latency",
          sourceVersion: 99,
          excerpt: "Checkout latency p95 is 240ms",
        },
      },
    ]);
    const stale = await request(app.getHttpServer())
      .get(`/api/v1/documents/${staleDoc}/citations`)
      .set("Cookie", auth)
      .expect(200);
    expect(stale.body[0].status).toBe("stale-version");

    const missingDoc = await makeDoc("Missing Citations", [
      {
        type: "reference",
        attrs: {
          id: "cit-gone",
          entityId: "deleted-source-id",
          label: "Gone",
          sourceVersion: 1,
          excerpt: "anything",
        },
      },
    ]);
    const missing = await request(app.getHttpServer())
      .get(`/api/v1/documents/${missingDoc}/citations`)
      .set("Cookie", auth)
      .expect(200);
    expect(missing.body[0].status).toBe("missing");
    expect(missing.body[0].sourceTitle).toBeNull();

    const outsiderCookie = await register(`sub3410-out-${stamp}@example.com`);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${supportedDoc}/citations`)
      .set("Cookie", outsiderCookie.split(";")[0] ?? "")
      .expect(404);
  });

  it("Subphase 3.4.11: embeds resolve live/pinned-current/outdated/missing/forbidden with outsider 404", async () => {
    const stamp = Date.now() + 3411;
    const email = `sub3411-${stamp}@example.com`;
    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password: "TestPass123!" })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const cookie = await register(email);
    const auth = cookie.split(";")[0] ?? "";

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", auth)
      .send({ name: `Sub3411 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", auth)
      .send({ name: "Sub3411 Project" })
      .expect(201);
    const projectId = project.body.id as string;

    const project2 = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", auth)
      .send({ name: "Sub3411 Other Project" })
      .expect(201);
    const project2Id = project2.body.id as string;

    const emptyDoc = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-src" },
          content: [{ type: "text", text: "Source v1" }],
        },
      ],
    });
    const source = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", auth)
      .send({ documentType: "CUSTOM", title: "Embed Source", content: emptyDoc })
      .expect(201);
    const sourceId = source.body.artifactId as string;

    const foreignDoc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project2Id}/documents`)
      .set("Cookie", auth)
      .send({ documentType: "CUSTOM", title: "Foreign Doc", content: emptyDoc })
      .expect(201);

    // Bump source to version 2 so a pin at 1 reads outdated.
    const bumped = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-src" },
          content: [{ type: "text", text: "Source v2" }],
        },
      ],
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${sourceId}`)
      .set("Cookie", auth)
      .send({ content: bumped, expectedVersion: source.body.currentRevision })
      .expect(200);

    const hostContent = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-host" },
          content: [{ type: "text", text: "Embeds:" }],
        },
        {
          type: "embeddedArtifact",
          attrs: { id: "emb-live", artifactId: sourceId, pinnedVersion: null },
        },
        {
          type: "embeddedArtifact",
          attrs: { id: "emb-pinned", artifactId: sourceId, pinnedVersion: 2 },
        },
        {
          type: "embeddedArtifact",
          attrs: { id: "emb-old", artifactId: sourceId, pinnedVersion: 1 },
        },
        {
          type: "embeddedArtifact",
          attrs: { id: "emb-missing", artifactId: "missing-artifact-id", pinnedVersion: null },
        },
        {
          type: "embeddedArtifact",
          attrs: { id: "emb-foreign", artifactId: foreignDoc.body.artifactId, pinnedVersion: null },
        },
      ],
    });
    const host = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", auth)
      .send({ documentType: "CUSTOM", title: "Embed Host", content: hostContent })
      .expect(201);
    const hostId = host.body.artifactId as string;

    const embeds = await request(app.getHttpServer())
      .get(`/api/v1/documents/${hostId}/embeds`)
      .set("Cookie", auth)
      .expect(200);
    const byBlock = new Map(
      (
        embeds.body as Array<{
          blockId: string;
          state: string;
          currentVersion: number | null;
          title: string | null;
        }>
      ).map((e) => [e.blockId, e]),
    );
    expect(byBlock.get("emb-live")?.state).toBe("live");
    expect(byBlock.get("emb-live")?.currentVersion).toBe(2);
    expect(byBlock.get("emb-live")?.title).toBe("Embed Source");
    expect(byBlock.get("emb-pinned")?.state).toBe("pinned-current");
    expect(byBlock.get("emb-old")?.state).toBe("outdated");
    expect(byBlock.get("emb-missing")?.state).toBe("missing");
    expect(byBlock.get("emb-foreign")?.state).toBe("forbidden");
    expect(byBlock.get("emb-foreign")?.title).toBeNull();

    const outsiderCookie = await register(`sub3411-out-${stamp}@example.com`);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${hostId}/embeds`)
      .set("Cookie", outsiderCookie.split(";")[0] ?? "")
      .expect(404);
  });

  it("Subphase 3.4.12: revision label/note round-trips, viewer 403, outsider 404, restore stays copy-forward", async () => {
    const stamp = Date.now() + 3412;
    const password = "TestPass123!";

    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const owner = await register(`sub3412-owner-${stamp}@example.com`);
    const viewerEmail = `sub3412-viewer-${stamp}@example.com`;
    const viewer = await register(viewerEmail);
    const outsider = await register(`sub3412-out-${stamp}@example.com`);

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sub3412 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Sub3412 Project" })
      .expect(201);
    const projectId = project.body.id as string;

    const v1Content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-3412" },
          content: [{ type: "text", text: "Alpha body" }],
        },
      ],
    });
    const doc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({ documentType: "CUSTOM", title: "Versioned Doc", content: v1Content })
      .expect(201);
    const docId = doc.body.artifactId as string;

    const v2Content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-3412" },
          content: [{ type: "text", text: "Beta body" }],
        },
      ],
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}`)
      .set("Cookie", owner)
      .send({ content: v2Content, expectedVersion: 1 })
      .expect(200);

    // Label v1.
    const labeled = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/versions/1/label`)
      .set("Cookie", owner)
      .send({ label: "Kickoff draft", note: "First pass" })
      .expect(200);
    expect(labeled.body.version).toBe(1);
    expect(labeled.body.label).toBe("Kickoff draft");
    expect(labeled.body.note).toBe("First pass");

    // Versions list carries label/note (additive DTO fields).
    const versions = await request(app.getHttpServer())
      .get(`/api/v1/artifacts/${docId}/versions`)
      .set("Cookie", owner)
      .expect(200);
    const v1 = (
      versions.body as Array<{ version: number; label: string | null; note: string | null }>
    ).find((v) => v.version === 1);
    expect(v1?.label).toBe("Kickoff draft");
    expect(v1?.note).toBe("First pass");

    // Viewer cannot label; outsider gets 404.
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/versions/1/label`)
      .set("Cookie", viewer)
      .send({ label: "Nope" })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/versions/1/label`)
      .set("Cookie", outsider)
      .send({ label: "Nope" })
      .expect(404);

    // Unknown version → 404.
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/versions/99/label`)
      .set("Cookie", owner)
      .send({ label: "Ghost" })
      .expect(404);

    // Restore is still copy-forward after labeling: v1 content returns as
    // a NEW version and the labeled v1 row is untouched.
    const restored = await request(app.getHttpServer())
      .post(`/api/v1/artifacts/${docId}/restore`)
      .set("Cookie", owner)
      .send({ version: 1, expectedVersion: 2 })
      .expect(201);
    expect(restored.body.currentVersion).toBe(3);
    expect(restored.body.content).toContain("Alpha body");

    const after = await request(app.getHttpServer())
      .get(`/api/v1/artifacts/${docId}/versions`)
      .set("Cookie", owner)
      .expect(200);
    expect(after.body).toHaveLength(3);
    const v1After = (after.body as Array<{ version: number; label: string | null }>).find(
      (v) => v.version === 1,
    );
    expect(v1After?.label).toBe("Kickoff draft");
  });

  it("Subphase 3.4.13: partial apply lands only chosen ops, stale base 409, non-approver 403, bad index 400, review history", async () => {
    const stamp = Date.now() + 3413;
    const password = "TestPass123!";

    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const owner = await register(`sub3413-owner-${stamp}@example.com`);
    const memberEmail = `sub3413-member-${stamp}@example.com`;
    const member = await register(memberEmail);
    const outsider = await register(`sub3413-out-${stamp}@example.com`);

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sub3413 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);

    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Sub3413 Project" })
      .expect(201);
    const projectId = project.body.id as string;

    const doc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({
        documentType: "PRD",
        title: "Partial Doc",
        content: JSON.stringify({
          type: "doc",
          content: [
            {
              type: "paragraph",
              attrs: { id: "p-1" },
              content: [{ type: "text", text: "First block" }],
            },
            {
              type: "paragraph",
              attrs: { id: "p-2" },
              content: [{ type: "text", text: "Second block" }],
            },
          ],
        }),
      })
      .expect(201);
    const docId = doc.body.artifactId as string;

    // Stage a suggestion, then revise it into two known ops.
    const suggested = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit`)
      .set("Cookie", owner)
      .send({ blockIds: ["p-1"], baseRevision: 1, action: "REWRITE" })
      .expect(201);
    const revised = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit/revise`)
      .set("Cookie", owner)
      .send({
        stagedChangeId: suggested.body.stagedChangeId,
        ops: [
          {
            type: "replace_block",
            blockId: "p-1",
            node: { type: "paragraph", content: [{ type: "text", text: "First edited" }] },
          },
          {
            type: "replace_block",
            blockId: "p-2",
            node: { type: "paragraph", content: [{ type: "text", text: "Second edited" }] },
          },
        ],
      })
      .expect(201);
    const stagedId = revised.body.stagedChangeId as string;

    // Out-of-range index → 400.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit/apply-partial`)
      .set("Cookie", owner)
      .send({ stagedChangeId: stagedId, opIndexes: [9], expectedBaseVersion: 1 })
      .expect(400);

    // Plain member is not an approver → 403.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit/apply-partial`)
      .set("Cookie", member)
      .send({ stagedChangeId: stagedId, opIndexes: [0], expectedBaseVersion: 1 })
      .expect(403);

    // Outsider → 404.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit/apply-partial`)
      .set("Cookie", outsider)
      .send({ stagedChangeId: stagedId, opIndexes: [0], expectedBaseVersion: 1 })
      .expect(404);

    // Owner applies only op 0.
    const applied = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit/apply-partial`)
      .set("Cookie", owner)
      .send({ stagedChangeId: stagedId, opIndexes: [0], expectedBaseVersion: 1 })
      .expect(201);
    expect(applied.body.newRevision).toBe(2);
    expect(applied.body.appliedOpIndexes).toEqual([0]);
    expect(applied.body.state).toBe("APPLIED");

    const after = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(after.body.content).toContain("First edited");
    expect(after.body.content).toContain("Second block");
    expect(after.body.content).not.toContain("Second edited");

    // Review history reflects apply + supersede.
    const history = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/review-history`)
      .set("Cookie", owner)
      .expect(200);
    const byId = new Map(
      (history.body as Array<{ id: string; state: string }>).map((r) => [r.id, r]),
    );
    expect(byId.get(stagedId)?.state).toBe("APPLIED");
    expect(byId.get(suggested.body.stagedChangeId)?.state).toBe("CANCELLED");

    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/review-history`)
      .set("Cookie", outsider)
      .expect(404);

    // Stale base: new suggestion at v2, doc bumps to v3, partial apply 409s.
    const suggested2 = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit`)
      .set("Cookie", owner)
      .send({ blockIds: ["p-2"], baseRevision: 2, action: "REWRITE" })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}`)
      .set("Cookie", owner)
      .send({
        content: JSON.stringify({
          type: "doc",
          content: [
            {
              type: "paragraph",
              attrs: { id: "p-1" },
              content: [{ type: "text", text: "First edited" }],
            },
            {
              type: "paragraph",
              attrs: { id: "p-2" },
              content: [{ type: "text", text: "Human tweak" }],
            },
          ],
        }),
        expectedVersion: 2,
      })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit/apply-partial`)
      .set("Cookie", owner)
      .send({
        stagedChangeId: suggested2.body.stagedChangeId,
        opIndexes: [0],
        expectedBaseVersion: 2,
      })
      .expect(409);
  });

  it("Subphase 3.4.14: save stamps entityVersion, impact scan flags only the stale linked block, archived entity missing, unstamped citation unknown", async () => {
    const stamp = Date.now() + 3414;
    const password = "TestPass123!";

    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const owner = await register(`sub3414-owner-${stamp}@example.com`);
    const outsider = await register(`sub3414-out-${stamp}@example.com`);

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sub3414 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Sub3414 Project" })
      .expect(201);
    const projectId = project.body.id as string;

    const reqEntity = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", owner)
      .send({
        type: "REQUIREMENT",
        title: "Google and Microsoft login",
        payload: { statement: "Support Google and Microsoft login", priority: "MUST" },
      })
      .expect(201);
    const stable = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", owner)
      .send({
        type: "REQUIREMENT",
        title: "Stable requirement",
        payload: { statement: "Users can reset their password", priority: "MUST" },
      })
      .expect(201);
    const gone = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", owner)
      .send({
        type: "REQUIREMENT",
        title: "Soon archived requirement",
        payload: { statement: "Legacy import path", priority: "MUST" },
      })
      .expect(201);

    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-3414" },
          content: [{ type: "text", text: "Auth section:" }],
        },
        {
          type: "reference",
          attrs: {
            id: "ref-login",
            entityId: reqEntity.body.id,
            label: "Google and Microsoft login",
          },
        },
        {
          type: "reference",
          attrs: { id: "ref-stable", entityId: stable.body.id, label: "Stable requirement" },
        },
        {
          type: "reference",
          attrs: { id: "ref-gone", entityId: gone.body.id, label: "Soon archived requirement" },
        },
        {
          type: "reference",
          attrs: {
            id: "cit-nobase",
            entityId: stable.body.id,
            label: "Stable requirement",
            excerpt: "reset their password",
          },
        },
        {
          type: "paragraph",
          attrs: { id: "p-plain" },
          content: [{ type: "text", text: "Unrelated paragraph." }],
        },
      ],
    });
    const doc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({ documentType: "PRD", title: "Living Doc", content })
      .expect(201);
    const docId = doc.body.artifactId as string;

    // Stamping rode the create write.
    expect(doc.body.content).toContain('"entityVersion":1');

    // Bump the login requirement to v2; archive the third entity.
    await request(app.getHttpServer())
      .patch(`/api/v1/entities/${reqEntity.body.id}`)
      .set("Cookie", owner)
      .send({
        payload: { statement: "Support Microsoft login only", priority: "MUST" },
        expectedVersion: 1,
      })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/entities/${gone.body.id}/archive`)
      .set("Cookie", owner)
      .send({})
      .expect(201);

    const impact = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/impact`)
      .set("Cookie", owner)
      .expect(200);
    const byBlock = new Map(
      (
        impact.body as Array<{
          blockId: string;
          state: string;
          baselineVersion: number | null;
          currentVersion: number | null;
          kind: string;
        }>
      ).map((e) => [e.blockId, e]),
    );
    expect(byBlock.get("ref-login")?.state).toBe("stale");
    expect(byBlock.get("ref-login")?.baselineVersion).toBe(1);
    expect(byBlock.get("ref-login")?.currentVersion).toBe(2);
    expect(byBlock.get("ref-stable")?.state).toBe("current");
    expect(byBlock.get("ref-gone")?.state).toBe("missing");
    expect(byBlock.get("cit-nobase")?.state).toBe("unknown");
    expect(byBlock.get("cit-nobase")?.kind).toBe("citation");
    // The plain paragraph has no entry — unrelated sections untouched.
    expect(byBlock.has("p-plain")).toBe(false);
    expect(byBlock.has("p-3414")).toBe(false);

    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/impact`)
      .set("Cookie", outsider)
      .expect(404);

    // Draft-corrections path: suggest-edit anchored on the stale reference
    // block stages a suggestion (response body shown on failure).
    const draft = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/suggest-edit`)
      .set("Cookie", owner)
      .send({
        blockIds: ["ref-login"],
        baseRevision: 1,
        action: "REWRITE",
        instruction: "Update to reflect changed requirement",
      });
    expect({ status: draft.status, body: draft.body }).toEqual({
      status: 201,
      body: expect.anything(),
    });
    expect(draft.body.stagedChangeId).toBeTruthy();
  });

  it("Subphase 3.4.15: deterministic findings on seeded defects, AI critique labeled, resolve persists, authz", async () => {
    const stamp = Date.now() + 3415;
    const password = "TestPass123!";

    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const owner = await register(`sub3415-owner-${stamp}@example.com`);
    const viewerEmail = `sub3415-viewer-${stamp}@example.com`;
    const viewer = await register(viewerEmail);
    const outsider = await register(`sub3415-out-${stamp}@example.com`);

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sub3415 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Sub3415 Project" })
      .expect(201);
    const projectId = project.body.id as string;

    const entity = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", owner)
      .send({
        type: "REQUIREMENT",
        title: "Fast checkout",
        payload: { statement: "Checkout completes quickly", priority: "MUST" },
      })
      .expect(201);

    const longSentence = `${"filler ".repeat(40).trim()}.`;
    const defective = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({
        documentType: "PRD",
        title: "Defective PRD",
        content: JSON.stringify({
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { id: "h-1", level: 2 },
              content: [{ type: "text", text: "Overview" }],
            },
            {
              type: "paragraph",
              attrs: { id: "p-stat" },
              content: [{ type: "text", text: "Checkout latency is 240ms for 95% of users soon." }],
            },
            {
              type: "paragraph",
              attrs: { id: "p-must" },
              content: [{ type: "text", text: "The system must handle onboarding." }],
            },
            {
              type: "paragraph",
              attrs: { id: "p-long" },
              content: [{ type: "text", text: longSentence }],
            },
            {
              type: "reference",
              attrs: { id: "ref-3415", entityId: entity.body.id, label: "Fast checkout" },
            },
          ],
        }),
      })
      .expect(201);
    const docId = defective.body.artifactId as string;

    // No report yet → 404.
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/quality/report`)
      .set("Cookie", owner)
      .expect(404);

    // Make the linked entity stale (v1 → v2) for the FRESHNESS finding.
    await request(app.getHttpServer())
      .patch(`/api/v1/entities/${entity.body.id}`)
      .set("Cookie", owner)
      .send({
        payload: { statement: "Checkout completes within two seconds", priority: "MUST" },
        expectedVersion: 1,
      })
      .expect(200);

    const report = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/quality/report`)
      .set("Cookie", owner)
      .send({ includeAi: false })
      .expect(201);
    const dimensions = new Set(
      (report.body.findings as Array<{ dimension: string }>).map((f) => f.dimension),
    );
    for (const expected of [
      "COMPLETENESS",
      "EVIDENCE",
      "TESTABILITY",
      "READABILITY",
      "CLARITY",
      "SCOPE",
      "FRESHNESS",
    ]) {
      expect(dimensions.has(expected)).toBe(true);
    }
    expect(
      (report.body.findings as Array<{ source: string }>).every(
        (f) => f.source === "deterministic",
      ),
    ).toBe(true);
    const evidenceFinding = (
      report.body.findings as Array<{ dimension: string; blockId: string | null }>
    ).find((f) => f.dimension === "EVIDENCE");
    expect(evidenceFinding?.blockId).toBe("p-stat");

    // AI critique adds ai-sourced findings.
    const aiReport = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/quality/report`)
      .set("Cookie", owner)
      .send({ includeAi: true })
      .expect(201);
    const aiFindings = (
      aiReport.body.findings as Array<{ source: string; dimension: string }>
    ).filter((f) => f.source === "ai");
    expect(aiFindings.length).toBeGreaterThan(0);
    expect(aiFindings.some((f) => f.dimension === "CONSISTENCY")).toBe(true);

    // Resolve round-trip persists on the latest report.
    const firstFinding = (aiReport.body.findings as Array<{ id: string }>)[0];
    expect(firstFinding).toBeTruthy();
    const resolved = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/quality/report/${aiReport.body.id}/resolve`)
      .set("Cookie", owner)
      .send({ findingId: firstFinding?.id ?? "", resolved: true })
      .expect(200);
    expect(resolved.body.resolvedFindingIds).toContain(firstFinding?.id ?? "");
    const latest = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/quality/report`)
      .set("Cookie", owner)
      .expect(200);
    expect(latest.body.id).toBe(aiReport.body.id);
    expect(latest.body.resolvedFindingIds).toContain(firstFinding?.id ?? "");

    // Viewer cannot run or resolve; outsider gets 404.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/quality/report`)
      .set("Cookie", viewer)
      .send({ includeAi: false })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/quality/report/${aiReport.body.id}/resolve`)
      .set("Cookie", viewer)
      .send({ findingId: firstFinding?.id ?? "", resolved: false })
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/quality/report`)
      .set("Cookie", outsider)
      .expect(404);

    // Clean-ish doc: no completeness/traceability/testability findings.
    const clean = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({
        documentType: "PRD",
        title: "Clean PRD",
        content: JSON.stringify({
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { id: "h-1", level: 2 },
              content: [{ type: "text", text: "Problem" }],
            },
            {
              type: "heading",
              attrs: { id: "h-2", level: 2 },
              content: [{ type: "text", text: "Scope and non-goals" }],
            },
            {
              type: "heading",
              attrs: { id: "h-3", level: 2 },
              content: [{ type: "text", text: "Requirements" }],
            },
            {
              type: "paragraph",
              attrs: { id: "p-ok" },
              content: [{ type: "text", text: "Users must complete signup within 2 minutes." }],
            },
            {
              type: "reference",
              attrs: { id: "ref-clean", entityId: entity.body.id, label: "Fast checkout" },
            },
          ],
        }),
      })
      .expect(201);
    const cleanReport = await request(app.getHttpServer())
      .post(`/api/v1/documents/${clean.body.artifactId}/quality/report`)
      .set("Cookie", owner)
      .send({})
      .expect(201);
    const cleanDims = new Set(
      (cleanReport.body.findings as Array<{ dimension: string }>).map((f) => f.dimension),
    );
    expect(cleanDims.has("COMPLETENESS")).toBe(false);
    expect(cleanDims.has("TRACEABILITY")).toBe(false);
    expect(cleanDims.has("TESTABILITY")).toBe(false);
    expect(cleanDims.has("SCOPE")).toBe(false);
  });

  it("Subphase 3.4.16: threaded comments with mentions and block anchors, resolve authz, CHANGES_REQUESTED state, feedback survives restore", async () => {
    const stamp = Date.now() + 3416;
    const password = "TestPass123!";

    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const owner = await register(`sub3416-owner-${stamp}@example.com`);
    const memberEmail = `sub3416-member-${stamp}@example.com`;
    const member = await register(memberEmail);
    const viewerEmail = `sub3416-viewer-${stamp}@example.com`;
    const viewer = await register(viewerEmail);
    const outsider = await register(`sub3416-out-${stamp}@example.com`);

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sub3416 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Sub3416 Project" })
      .expect(201);
    const projectId = project.body.id as string;

    const doc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({
        documentType: "PRD",
        title: "Reviewed Doc",
        content: JSON.stringify({
          type: "doc",
          content: [
            {
              type: "paragraph",
              attrs: { id: "p-3416" },
              content: [{ type: "text", text: "Review me." }],
            },
          ],
        }),
      })
      .expect(201);
    const docId = doc.body.artifactId as string;

    // Owner comments with a mention and a block anchor.
    const comment = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/comments`)
      .set("Cookie", owner)
      .send({ body: "Please review @alice this claim", blockId: "p-3416" })
      .expect(201);
    expect(comment.body.blockId).toBe("p-3416");
    expect(comment.body.mentions).toContain("alice");
    expect(comment.body.resolved).toBe(false);
    const commentId = comment.body.id as string;

    // Member replies in-thread.
    const reply = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/comments/${commentId}/replies`)
      .set("Cookie", member)
      .send({ body: "Looking into it now" })
      .expect(201);
    expect(reply.body.parentId).toBe(commentId);
    expect(reply.body.blockId).toBe("p-3416");

    const list = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/comments`)
      .set("Cookie", member)
      .expect(200);
    expect(list.body).toHaveLength(2);

    // Resolve authorization: other member 403, author(owner) ok, reopen ok.
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/comments/${commentId}`)
      .set("Cookie", member)
      .send({ resolved: true })
      .expect(403);
    const resolvedRes = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/comments/${commentId}`)
      .set("Cookie", owner)
      .send({ resolved: true })
      .expect(200);
    expect(resolvedRes.body.resolved).toBe(true);
    const reopened = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}/comments/${commentId}`)
      .set("Cookie", owner)
      .send({ resolved: false })
      .expect(200);
    expect(reopened.body.resolved).toBe(false);

    // Viewer cannot comment; outsider cannot read.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/comments`)
      .set("Cookie", viewer)
      .send({ body: "viewer should not post" })
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/comments`)
      .set("Cookie", outsider)
      .expect(404);

    // Review state round-trip: DRAFT → IN_REVIEW → CHANGES_REQUESTED.
    const inReview = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}`)
      .set("Cookie", owner)
      .send({ status: "IN_REVIEW", expectedVersion: doc.body.currentRevision })
      .expect(200);
    expect(inReview.body.status).toBe("IN_REVIEW");
    const changesRequested = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${docId}`)
      .set("Cookie", owner)
      .send({ status: "CHANGES_REQUESTED", expectedVersion: inReview.body.currentRevision })
      .expect(200);
    expect(changesRequested.body.status).toBe("CHANGES_REQUESTED");

    // Feedback survives a copy-forward restore.
    await request(app.getHttpServer())
      .post(`/api/v1/artifacts/${docId}/restore`)
      .set("Cookie", owner)
      .send({ version: 1, expectedVersion: changesRequested.body.currentRevision })
      .expect(201);
    const afterRestore = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/comments`)
      .set("Cookie", owner)
      .expect(200);
    expect(afterRestore.body).toHaveLength(2);
  });

  it("Subphase 3.4.17: export renders md/html/text/docx/pdf, import round-trips md/html/docx/pdf, authz enforced", async () => {
    const stamp = Date.now() + 3417;
    const password = "TestPass123!";

    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const owner = await register(`sub3417-owner-${stamp}@example.com`);
    const memberEmail = `sub3417-member-${stamp}@example.com`;
    const member = await register(memberEmail);
    const viewerEmail = `sub3417-viewer-${stamp}@example.com`;
    const viewer = await register(viewerEmail);
    const outsider = await register(`sub3417-out-${stamp}@example.com`);

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sub3417 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", owner)
      .send({ name: `Sub3417 Project ${stamp}` })
      .expect(201);
    const projectId = project.body.id as string;

    const entity = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", owner)
      .send({
        type: "REQUIREMENT",
        title: "Login Requirement",
        payload: { statement: "Support login", priority: "MUST" },
      })
      .expect(201);

    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { id: "h-auth", level: 1 },
          content: [{ type: "text", text: "Auth Plan" }],
        },
        {
          type: "paragraph",
          attrs: { id: "p-intro" },
          content: [{ type: "text", text: "Intro paragraph." }],
        },
        {
          type: "reference",
          attrs: { id: "ref-login", entityId: entity.body.id, label: "Login Requirement" },
        },
        {
          type: "bulletList",
          attrs: { id: "list-1" },
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  attrs: { id: "li-1" },
                  content: [{ type: "text", text: "Ship it" }],
                },
              ],
            },
          ],
        },
      ],
    });
    const doc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({ documentType: "PRD", title: "Export Doc", content })
      .expect(201);
    const docId = doc.body.artifactId as string;

    // Markdown export: headings, citation label, list items.
    const md = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", member)
      .send({ format: "markdown" })
      .expect(200);
    expect(md.headers["content-disposition"]).toContain(".md");
    expect(md.text).toContain("# Auth Plan");
    expect(md.text).toContain("[Login Requirement]");
    expect(md.text).toContain("- Ship it");

    // HTML export.
    const html = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", owner)
      .send({ format: "html" })
      .expect(200);
    expect(html.text).toContain("<h1>Auth Plan</h1>");
    expect(html.text).toContain("Login Requirement");

    // Text export.
    const txt = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", owner)
      .send({ format: "text" })
      .expect(200);
    expect(txt.text).toContain("Auth Plan");
    expect(txt.text).toContain("Ship it");

    // DOCX export: zip magic.
    const docxRes = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", owner)
      .send({ format: "docx" })
      .responseType("blob")
      .expect(200);
    const docxBytes = docxRes.body as Buffer;
    expect(Buffer.isBuffer(docxBytes)).toBe(true);
    expect(docxBytes.subarray(0, 2).toString()).toBe("PK");

    // PDF export: pdf magic.
    const pdfRes = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", owner)
      .send({ format: "pdf" })
      .responseType("blob")
      .expect(200);
    const pdfBytes = pdfRes.body as Buffer;
    expect(Buffer.isBuffer(pdfBytes)).toBe(true);
    expect(pdfBytes.subarray(0, 4).toString()).toBe("%PDF");

    // Authz: viewer 403, outsider 404, bad format 400.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", viewer)
      .send({ format: "markdown" })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", outsider)
      .send({ format: "markdown" })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", owner)
      .send({ format: "rtf" })
      .expect(400);

    // Markdown import round-trip.
    const mdImport = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", member)
      .send({
        format: "markdown",
        title: "Imported MD",
        content: "# Imported Head\n\nFirst para.\n\n- one\n- two\n",
      })
      .expect(201);
    expect(mdImport.body.blockCount).toBeGreaterThanOrEqual(3);
    const mdDoc = await request(app.getHttpServer())
      .get(`/api/v1/documents/${mdImport.body.artifactId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(mdDoc.body.content).toContain("Imported Head");
    expect(mdDoc.body.content).toContain("First para.");

    // HTML import: extract-only, script/handlers never reach stored content.
    const htmlImport = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", owner)
      .send({
        format: "html",
        title: "Imported HTML",
        content: '<p onclick="steal()">Safe text<script>alert(1)</script> tail</p><h2>Section</h2>',
      })
      .expect(201);
    const htmlDoc = await request(app.getHttpServer())
      .get(`/api/v1/documents/${htmlImport.body.artifactId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(htmlDoc.body.content).toContain("Safe text");
    expect(htmlDoc.body.content).toContain("Section");
    expect(htmlDoc.body.content).not.toContain("alert");
    expect(htmlDoc.body.content).not.toContain("onclick");
    expect(htmlDoc.body.content).not.toContain("<script");

    // DOCX import (generated in-test via the docx package).
    const docxPkg = await import("docx");
    const generated = new docxPkg.Document({
      sections: [
        {
          children: [
            new docxPkg.Paragraph({
              heading: docxPkg.HeadingLevel.HEADING_1,
              children: [new docxPkg.TextRun("Docx Heading")],
            }),
            new docxPkg.Paragraph({ children: [new docxPkg.TextRun("Docx body line.")] }),
          ],
        },
      ],
    });
    const generatedBuf = await docxPkg.Packer.toBuffer(generated);
    const docxImport = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", owner)
      .send({
        format: "docx",
        title: "Imported DOCX",
        fileBase64: generatedBuf.toString("base64"),
      })
      .expect(201);
    const docxDoc = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docxImport.body.artifactId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(docxDoc.body.content).toContain("Docx Heading");
    expect(docxDoc.body.content).toContain("Docx body line.");

    // PDF import (generated in-test via pdfkit; extraction via unpdf).
    const PDFDocumentCtor = (await import("pdfkit")).default as new () => {
      on(event: "data", cb: (chunk: Buffer) => void): void;
      on(event: "end", cb: () => void): void;
      text(value: string): void;
      end(): void;
    };
    const pdfBuffer = await new Promise<Buffer>((resolve) => {
      const pdf = new PDFDocumentCtor();
      const chunks: Buffer[] = [];
      pdf.on("data", (c: Buffer) => chunks.push(c));
      pdf.on("end", () => resolve(Buffer.concat(chunks)));
      pdf.text("Imported PDF body text.");
      pdf.end();
    });
    const pdfImport = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", owner)
      .send({
        format: "pdf",
        title: "Imported PDF",
        fileBase64: pdfBuffer.toString("base64"),
      })
      .expect(201);
    const pdfDoc = await request(app.getHttpServer())
      .get(`/api/v1/documents/${pdfImport.body.artifactId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(pdfDoc.body.content).toContain("Imported PDF body text.");

    // Import authz + validation.
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", viewer)
      .send({ format: "text", content: "hello" })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", outsider)
      .send({ format: "text", content: "hello" })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", owner)
      .send({ format: "markdown" })
      .expect(400);
  });

  it("Subphase 3.4.18: lean document branches create/list/compare with authz, read-only diff", async () => {
    const stamp = Date.now() + 3418;
    const password = "TestPass123!";

    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const owner = await register(`sub3418-owner-${stamp}@example.com`);
    const memberEmail = `sub3418-member-${stamp}@example.com`;
    const member = await register(memberEmail);
    const viewerEmail = `sub3418-viewer-${stamp}@example.com`;
    const viewer = await register(viewerEmail);
    const outsider = await register(`sub3418-out-${stamp}@example.com`);

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sub3418 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", owner)
      .send({ name: `Sub3418 Project ${stamp}` })
      .expect(201);
    const projectId = project.body.id as string;

    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { id: "h-branch", level: 1 },
          content: [{ type: "text", text: "Branch Doc" }],
        },
        {
          type: "paragraph",
          attrs: { id: "p-body" },
          content: [{ type: "text", text: "Original body text." }],
        },
      ],
    });
    const doc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({ documentType: "PRD", title: "Branch Source", content })
      .expect(201);
    const docId = doc.body.artifactId as string;

    // Member creates a lean branch (duplicate-backed, stamped).
    const created = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/branch`)
      .set("Cookie", member)
      .send({ name: "draft-v2" })
      .expect(201);
    expect(created.body.branchName).toBe("draft-v2");
    expect(created.body.branchOfArtifactId).toBe(docId);
    expect(created.body.artifactId).not.toBe(docId);
    const branchId = created.body.artifactId as string;

    // Branch list contains it; outsider gets 404.
    const list = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/branches`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.some((b: { artifactId: string }) => b.artifactId === branchId)).toBe(true);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/branches`)
      .set("Cookie", outsider)
      .expect(404);

    // Viewer cannot create branches.
    await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/branch`)
      .set("Cookie", viewer)
      .send({ name: "viewer-branch" })
      .expect(403);

    // Edit the branch head (ordinary document update pipeline).
    const branchDoc = await request(app.getHttpServer())
      .get(`/api/v1/documents/${branchId}`)
      .set("Cookie", owner)
      .expect(200);
    const editedContent = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { id: "h-branch", level: 1 },
          content: [{ type: "text", text: "Branch Doc" }],
        },
        {
          type: "paragraph",
          attrs: { id: "p-body" },
          content: [{ type: "text", text: "Edited branch body." }],
        },
      ],
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${branchId}`)
      .set("Cookie", owner)
      .send({ content: editedContent, expectedVersion: branchDoc.body.currentRevision })
      .expect(200);

    // Read-only compare shows the differing block.
    const compare = await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/branches/${branchId}/compare`)
      .set("Cookie", member)
      .expect(200);
    expect(compare.body.branch.branchName).toBe("draft-v2");
    const modified = (
      compare.body.diffs as Array<{ kind: string; beforeText: string; afterText: string }>
    ).find((d) => d.kind === "modified");
    expect(modified?.beforeText).toContain("Original body text.");
    expect(modified?.afterText).toContain("Edited branch body.");

    // Non-branch artifact id and outsider compare both 404.
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/branches/${docId}/compare`)
      .set("Cookie", owner)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${docId}/branches/${branchId}/compare`)
      .set("Cookie", outsider)
      .expect(404);
  });

  it("Subphase 3.4.19: security matrix (outsider 404 / viewer 403 / anon 401), malicious + oversized imports, agent export authz", async () => {
    const stamp = Date.now() + 3419;
    const password = "TestPass123!";

    async function register(email: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name: "Sub Test User", email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }

    const owner = await register(`sub3419-owner-${stamp}@example.com`);
    const memberEmail = `sub3419-member-${stamp}@example.com`;
    await register(memberEmail);
    const viewerEmail = `sub3419-viewer-${stamp}@example.com`;
    const viewer = await register(viewerEmail);
    const outsider = await register(`sub3419-out-${stamp}@example.com`);

    const workspace = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Sub3419 Workspace ${stamp}` })
      .expect(201);
    const wsId = workspace.body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set("Cookie", owner)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/projects`)
      .set("Cookie", owner)
      .send({ name: `Sub3419 Project ${stamp}` })
      .expect(201);
    const projectId = project.body.id as string;

    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { id: "h-sec", level: 1 },
          content: [{ type: "text", text: "Security Doc" }],
        },
        {
          type: "paragraph",
          attrs: { id: "p-1" },
          content: [{ type: "text", text: "Protected body text." }],
        },
      ],
    });
    const doc = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", owner)
      .send({ documentType: "PRD", title: "Security Doc", content })
      .expect(201);
    const docId = doc.body.artifactId as string;

    // Positive fixtures owned by the owner (comment + quality report ids).
    const comment = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/comments`)
      .set("Cookie", owner)
      .send({ body: "owner thread", blockId: "p-1" })
      .expect(201);
    const commentId = comment.body.id as string;
    const report = await request(app.getHttpServer())
      .post(`/api/v1/documents/${docId}/quality/report`)
      .set("Cookie", owner)
      .send({})
      .expect(201);
    const reportId = report.body.id as string;

    const api = () => request(app.getHttpServer());
    const validPatch = { content, expectedVersion: 1 };

    // Outsider: 404 across the whole /documents/:id/* surface (no existence leak).
    const outsiderChecks: Array<() => request.Test> = [
      () => api().get(`/api/v1/documents/${docId}`).set("Cookie", outsider),
      () => api().patch(`/api/v1/documents/${docId}`).set("Cookie", outsider).send(validPatch),
      () => api().post(`/api/v1/documents/${docId}/duplicate`).set("Cookie", outsider).send({}),
      () =>
        api().post(`/api/v1/documents/${docId}/branch`).set("Cookie", outsider).send({ name: "x" }),
      () => api().get(`/api/v1/documents/${docId}/branches`).set("Cookie", outsider),
      () =>
        api().get(`/api/v1/documents/${docId}/branches/${docId}/compare`).set("Cookie", outsider),
      () => api().get(`/api/v1/documents/${docId}/references`).set("Cookie", outsider),
      () => api().get(`/api/v1/documents/${docId}/citations`).set("Cookie", outsider),
      () => api().get(`/api/v1/documents/${docId}/impact`).set("Cookie", outsider),
      () => api().get(`/api/v1/documents/${docId}/embeds`).set("Cookie", outsider),
      () => api().get(`/api/v1/documents/${docId}/comments`).set("Cookie", outsider),
      () =>
        api()
          .post(`/api/v1/documents/${docId}/comments`)
          .set("Cookie", outsider)
          .send({ body: "hi" }),
      () =>
        api()
          .patch(`/api/v1/documents/${docId}/comments/${commentId}`)
          .set("Cookie", outsider)
          .send({ resolved: true }),
      () =>
        api().post(`/api/v1/documents/${docId}/quality/report`).set("Cookie", outsider).send({}),
      () => api().get(`/api/v1/documents/${docId}/quality/report`).set("Cookie", outsider),
      () =>
        api()
          .patch(`/api/v1/documents/${docId}/quality/report/${reportId}/resolve`)
          .set("Cookie", outsider)
          .send({ findingId: "nope", resolved: true }),
      () =>
        api()
          .post(`/api/v1/documents/${docId}/export`)
          .set("Cookie", outsider)
          .send({ format: "markdown" }),
      () =>
        api()
          .post(`/api/v1/documents/${docId}/generate-section`)
          .set("Cookie", outsider)
          .send({ heading: "X" }),
      () =>
        api()
          .post(`/api/v1/documents/${docId}/suggest-edit`)
          .set("Cookie", outsider)
          .send({ blockIds: ["p-1"], baseRevision: 1, action: "REWRITE", instruction: "tighten" }),
      () => api().get(`/api/v1/documents/${docId}/review-history`).set("Cookie", outsider),
      () =>
        api()
          .patch(`/api/v1/documents/${docId}/versions/1/label`)
          .set("Cookie", outsider)
          .send({ label: "v1" }),
      () =>
        api()
          .post(`/api/v1/projects/${projectId}/documents/generate`)
          .set("Cookie", outsider)
          .send({ prompt: "write something" }),
      () =>
        api()
          .post(`/api/v1/projects/${projectId}/documents/import`)
          .set("Cookie", outsider)
          .send({ format: "text", content: "hello" }),
    ];
    for (const run of outsiderChecks) {
      await run().expect(404);
    }

    // Anonymous: 401 from the auth guard.
    await api().get(`/api/v1/documents/${docId}`).expect(401);

    // Viewer: reads allowed (200), every write/export denied (403).
    await api().get(`/api/v1/documents/${docId}`).set("Cookie", viewer).expect(200);
    await api().get(`/api/v1/documents/${docId}/comments`).set("Cookie", viewer).expect(200);
    await api().get(`/api/v1/documents/${docId}/branches`).set("Cookie", viewer).expect(200);
    await api().get(`/api/v1/documents/${docId}/references`).set("Cookie", viewer).expect(200);
    await api()
      .patch(`/api/v1/documents/${docId}`)
      .set("Cookie", viewer)
      .send(validPatch)
      .expect(403);
    await api()
      .post(`/api/v1/documents/${docId}/duplicate`)
      .set("Cookie", viewer)
      .send({})
      .expect(403);
    await api()
      .post(`/api/v1/documents/${docId}/branch`)
      .set("Cookie", viewer)
      .send({ name: "x" })
      .expect(403);
    await api()
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", viewer)
      .send({ format: "markdown" })
      .expect(403);
    await api()
      .post(`/api/v1/documents/${docId}/comments`)
      .set("Cookie", viewer)
      .send({ body: "viewer says hi" })
      .expect(403);
    await api()
      .post(`/api/v1/documents/${docId}/quality/report`)
      .set("Cookie", viewer)
      .send({})
      .expect(403);
    await api()
      .post(`/api/v1/documents/${docId}/generate-section`)
      .set("Cookie", viewer)
      .send({ heading: "X" })
      .expect(403);
    await api()
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", viewer)
      .send({ format: "text", content: "hello" })
      .expect(403);

    // Malicious HTML import: extract-only sanitization keeps dangerous
    // markup (scripts, handlers, javascript: URLs, style bodies) out.
    const malicious =
      '<html><head><title>t</title><style>.x{content:"STYLEMARKER"}</style></head><body>' +
      "<h1>Safe Heading</h1><p>Safe paragraph.</p>" +
      '<script>alert(1)</script><img src="x" onerror="alert(2)">' +
      '<a href="javascript:alert(3)" onclick="alert(4)">clickable</a>' +
      '<iframe src="https://evil.example/frame"></iframe></body></html>';
    const imported = await api()
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", owner)
      .send({ format: "html", title: "Malicious Import", content: malicious })
      .expect(201);
    const importedDoc = await api()
      .get(`/api/v1/documents/${imported.body.artifactId}`)
      .set("Cookie", owner)
      .expect(200);
    const stored = importedDoc.body.content as string;
    expect(stored).toContain("Safe paragraph.");
    expect(stored).not.toContain("alert(1)");
    expect(stored).not.toContain("alert(2)");
    expect(stored).not.toContain("alert(3)");
    expect(stored).not.toContain("alert(4)");
    expect(stored).not.toContain("onerror");
    expect(stored).not.toContain("onclick");
    expect(stored).not.toContain("javascript:");
    expect(stored).not.toContain("evil.example");
    expect(stored).not.toContain("STYLEMARKER");

    // Oversized / malformed payloads are rejected (413 at the body-parser
    // limit or 400 from schema validation), never 500.
    const oversized = await api()
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", owner)
      .send({ format: "markdown", content: "x".repeat(1_500_001) });
    expect([400, 413]).toContain(oversized.status);
    await api()
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", owner)
      .send({ format: "docx", fileBase64: "%%%not-base64%%%" })
      .expect(400);
    await api()
      .post(`/api/v1/projects/${projectId}/documents/import`)
      .set("Cookie", owner)
      .send({ format: "exe", content: "MZ" })
      .expect(400);
    await api()
      .post(`/api/v1/documents/${docId}/export`)
      .set("Cookie", owner)
      .send({ format: "zip" })
      .expect(400);

    // Agent document.export cannot bypass project access: owner run
    // completes; outsider is denied at the run gate or fails the step;
    // viewer fails the tool permission check.
    const ownerRun = await api()
      .post(`/api/v1/projects/${projectId}/agent-runs`)
      .set("Cookie", owner)
      .send({
        mode: "AGENT",
        prompt: "Export the security doc",
        steps: [{ tool: "document.export", input: { artifactId: docId, format: "markdown" } }],
      })
      .expect(201);
    expect(ownerRun.body.state).toBe("COMPLETED");

    const outsiderRun = await api()
      .post(`/api/v1/projects/${projectId}/agent-runs`)
      .set("Cookie", outsider)
      .send({
        mode: "AGENT",
        prompt: "Export the security doc",
        steps: [{ tool: "document.export", input: { artifactId: docId, format: "markdown" } }],
      });
    expect(outsiderRun.status === 404 || outsiderRun.body?.state === "FAILED").toBe(true);
    expect(outsiderRun.body?.state).not.toBe("COMPLETED");

    const viewerRun = await api()
      .post(`/api/v1/projects/${projectId}/agent-runs`)
      .set("Cookie", viewer)
      .send({
        mode: "AGENT",
        prompt: "Export the security doc",
        steps: [{ tool: "document.export", input: { artifactId: docId, format: "markdown" } }],
      });
    expect(viewerRun.status === 403 || viewerRun.body?.state === "FAILED").toBe(true);
    expect(viewerRun.body?.state).not.toBe("COMPLETED");
  });
});
