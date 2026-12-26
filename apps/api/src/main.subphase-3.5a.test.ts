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

  it("Subphase 3.5.3: research sessions persist plans, runs, sources, findings, evidence, brain save, and stay isolated", async () => {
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

    const ownerEmail = `res-owner-${stamp}@example.com`;
    const viewerEmail = `res-viewer-${stamp}@example.com`;
    const outsiderEmail = `res-outsider-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Research Owner");
    await register(viewerEmail, "Research Viewer");
    await register(outsiderEmail, "Research Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Research WS ${stamp}` })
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
      .send({ name: "Research Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const otherProj = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "Other Project", status: "ACTIVE" })
      .expect(201);
    const otherProjectId = otherProj.body.id as string;

    // Strict input validation: missing objective, unknown capability.
    await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({ capability: "MARKET" })
      .expect(400);
    await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({ question: "Q", capability: "SEMANTIC" })
      .expect(400);

    // Create with full metadata.
    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "India CRM market",
        question: "Which CRM segments are underserved in India?",
        capability: "MARKET",
        depth: "deep",
        geographicScope: "India",
        industryScope: "CRM",
        timeScope: "2024-2026",
        scope: "Small businesses only",
      })
      .expect(201);
    const sessionId = created.body.id as string;
    expect(created.body.workspaceId).toBe(workspaceId);
    expect(created.body.projectId).toBe(projectId);
    expect(created.body.status).toBe("DRAFT");
    expect(created.body.geographicScope).toBe("India");
    expect(created.body.industryScope).toBe("CRM");
    expect(created.body.timeScope).toBe("2024-2026");
    expect(created.body.createdBy).toBeTruthy();
    expect(created.body.limits.allowExternalActions).toBe(false);
    expect(created.body.limits.maxSources).toBe(30);
    expect(created.body.latestPlan).toBeNull();
    expect(created.body.counts).toEqual({ sources: 0, findings: 0, runs: 0 });

    // Project isolation: list only shows its own project sessions.
    const list = await api()
      .get(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .expect(200);
    expect((list.body as { id: string }[]).some((s) => s.id === sessionId)).toBe(true);
    const otherList = await api()
      .get(`/api/v1/projects/${otherProjectId}/research`)
      .set("Cookie", owner)
      .expect(200);
    expect((otherList.body as { id: string }[]).some((s) => s.id === sessionId)).toBe(false);

    // Read one session.
    const got = await api().get(`/api/v1/research/${sessionId}`).set("Cookie", owner).expect(200);
    expect(got.body.question).toContain("underserved");
    expect(got.body.title).toBe("India CRM market");

    // Invalid lifecycle jumps: DRAFT -> APPROVED and DRAFT -> RUNNING are 400.
    await api()
      .patch(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .send({ status: "APPROVED" })
      .expect(400);
    await api()
      .patch(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .send({ status: "RUNNING" })
      .expect(400);

    // Viewer reads 200, writes 403.
    await api().get(`/api/v1/research/${sessionId}`).set("Cookie", viewer).expect(200);
    await api().get(`/api/v1/research/${sessionId}/sources`).set("Cookie", viewer).expect(200);
    await api()
      .patch(`/api/v1/research/${sessionId}`)
      .set("Cookie", viewer)
      .send({ title: "Nope" })
      .expect(403);
    await api().post(`/api/v1/research/${sessionId}/plan`).set("Cookie", viewer).expect(403);
    await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", viewer)
      .send({ question: "Q", capability: "MARKET" })
      .expect(403);

    // Outsider 404 on every route, anonymous 401.
    const outsiderGets = [
      `/api/v1/research/${sessionId}`,
      `/api/v1/research/${sessionId}/sources`,
      `/api/v1/research/${sessionId}/findings`,
      `/api/v1/research/${sessionId}/runs`,
    ];
    for (const path of outsiderGets) {
      await api().get(path).set("Cookie", outsider).expect(404);
    }
    await api()
      .patch(`/api/v1/research/${sessionId}`)
      .set("Cookie", outsider)
      .send({ title: "Hack" })
      .expect(404);
    await api().post(`/api/v1/research/${sessionId}/plan`).set("Cookie", outsider).expect(404);
    await api().post(`/api/v1/research/${sessionId}/runs`).set("Cookie", outsider).expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", outsider)
      .send({ title: "Bad" })
      .expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", outsider)
      .send({ statement: "Bad" })
      .expect(404);
    await api().get(`/api/v1/research/${sessionId}`).expect(401);

    // Plan: baseline plan with registered tools only, status becomes PLANNED.
    const planned = await api()
      .post(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .expect(201);
    expect(planned.body.version).toBe(1);
    expect(planned.body.steps.length).toBeGreaterThan(0);
    expect(planned.body.inScope.some((x: string) => x.includes("Geography: India"))).toBe(true);
    for (const step of planned.body.steps as { requiredTools: string[] }[]) {
      for (const tool of step.requiredTools) expect(typeof tool).toBe("string");
    }
    const afterPlan = await api()
      .get(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(afterPlan.body.status).toBe("PLANNED");
    expect(afterPlan.body.latestPlan.version).toBe(1);
    expect(afterPlan.body.latestPlan.steps.length).toBe(planned.body.steps.length);

    // Runs: blocked before approval, queued after approval.
    await api().post(`/api/v1/research/${sessionId}/runs`).set("Cookie", owner).expect(400);
    const approved = await api()
      .patch(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .send({ status: "APPROVED" })
      .expect(200);
    expect(approved.body.status).toBe("APPROVED");
    const run = await api()
      .post(`/api/v1/research/${sessionId}/runs`)
      .set("Cookie", owner)
      .expect(201);
    expect(run.body.status).toBe("QUEUED");
    expect(run.body.limits.maxToolCalls).toBe(60);
    const runs = await api()
      .get(`/api/v1/research/${sessionId}/runs`)
      .set("Cookie", owner)
      .expect(200);
    expect((runs.body as { id: string }[]).some((r) => r.id === run.body.id)).toBe(true);

    // Sources: EXTERNAL_URL needs a url; valid source gets a content hash.
    await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({ kind: "EXTERNAL_URL", title: "No link" })
      .expect(400);
    const source = await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({
        kind: "EXTERNAL_URL",
        url: "https://example.com/pricing",
        title: "CRM pricing page",
        publisher: "ExampleCRM",
        trust: "PRIMARY",
        excerpt: "Free tier for up to 3 users.",
      })
      .expect(201);
    expect(source.body.contentHash.length).toBeGreaterThanOrEqual(16);
    expect(source.body.trust).toBe("PRIMARY");
    const sources = await api()
      .get(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .expect(200);
    expect((sources.body as { id: string }[]).some((s) => s.id === source.body.id)).toBe(true);

    // A second session in the same project; its source must not be usable here.
    const second = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({ question: "Compare competitor pricing", capability: "COMPETITOR" })
      .expect(201);
    const secondSource = await api()
      .post(`/api/v1/research/${second.body.id}/sources`)
      .set("Cookie", owner)
      .send({ title: "Second session note", excerpt: "Other source text" })
      .expect(201);

    // Findings: supported needs evidence; foreign-session source is rejected.
    await api()
      .post(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", owner)
      .send({ statement: "Free tier is common", status: "SUPPORTED" })
      .expect(400);
    await api()
      .post(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", owner)
      .send({ statement: "Leak attempt", status: "SUPPORTED", sourceIds: [secondSource.body.id] })
      .expect(400);
    const finding = await api()
      .post(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", owner)
      .send({
        statement: "A free entry tier appears common among the investigated competitors",
        status: "SUPPORTED",
        sourceIds: [source.body.id],
        notes: "Observed on the pricing page",
      })
      .expect(201);
    expect(finding.body.sourceIds).toEqual([source.body.id]);
    expect(finding.body.brainEntityId).toBeNull();
    const assumption = await api()
      .post(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", owner)
      .send({ statement: "Buyers may prefer annual billing", status: "ASSUMPTION" })
      .expect(201);
    expect(assumption.body.sourceIds).toEqual([]);
    const findings = await api()
      .get(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", owner)
      .expect(200);
    expect((findings.body as { id: string }[]).length).toBe(2);

    // Save finding to Product Brain as a DRAFT insight (idempotent).
    const saved = await api()
      .post(`/api/v1/research/${sessionId}/findings/${finding.body.id}/save-to-brain`)
      .set("Cookie", owner)
      .expect(201);
    const entityId = saved.body.brainEntityId as string;
    expect(entityId).toBeTruthy();
    const again = await api()
      .post(`/api/v1/research/${sessionId}/findings/${finding.body.id}/save-to-brain`)
      .set("Cookie", owner)
      .expect(201);
    expect(again.body.brainEntityId).toBe(entityId);
    const entity = await api().get(`/api/v1/entities/${entityId}`).set("Cookie", owner).expect(200);
    expect(entity.body.type).toBe("INSIGHT");
    expect(entity.body.status).toBe("DRAFT");
    expect(entity.body.payload.evidenceSummary).toContain("free entry tier");

    // Persistence: rows are stored in SQLite and survive a fresh read.
    const dbSession = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    expect(dbSession?.status).toBe("APPROVED");
    expect(dbSession?.geographicScope).toBe("India");
    const dbEvidence = await prisma.researchEvidence.findMany({
      where: { findingId: finding.body.id },
    });
    expect(dbEvidence.length).toBe(1);
    expect(dbEvidence[0]?.sourceId).toBe(source.body.id);
    const reloaded = await api()
      .get(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(reloaded.body.counts).toEqual({ sources: 1, findings: 2, runs: 1 });
    const reloadedSources = await api()
      .get(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .expect(200);
    expect(reloadedSources.body[0].title).toBe("CRM pricing page");
    const reloadedFindings = await api()
      .get(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", owner)
      .expect(200);
    const reloadedFinding = (
      reloadedFindings.body as { id: string; brainEntityId: string | null }[]
    ).find((f) => f.id === finding.body.id);
    expect(reloadedFinding?.brainEntityId).toBe(entityId);

    // Cancel is allowed from any non-terminal state, then edits are refused.
    const secondPlan = await api()
      .post(`/api/v1/research/${second.body.id}/plan`)
      .set("Cookie", owner)
      .expect(201);
    expect(secondPlan.body.version).toBe(1);
    await api()
      .patch(`/api/v1/research/${second.body.id}`)
      .set("Cookie", owner)
      .send({ status: "CANCELLED" })
      .expect(200);
    await api()
      .patch(`/api/v1/research/${second.body.id}`)
      .set("Cookie", owner)
      .send({ status: "APPROVED" })
      .expect(400);
    await api().post(`/api/v1/research/${second.body.id}/plan`).set("Cookie", owner).expect(400);
  }, 30000);

  it("Subphase 3.5.4: AI planning engine produces a bounded editable plan with questions, sources, dependencies, budget, and validation", async () => {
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
    const owner = await register(`plan-owner-${stamp}@example.com`, "Plan Owner");
    const viewerEmail = `plan-viewer-${stamp}@example.com`;
    const outsiderEmail = `plan-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Plan Viewer");
    await register(outsiderEmail, "Plan Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Plan WS ${stamp}` })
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
      .send({ name: "Plan Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "India CRM opportunities",
        question: "Research opportunities in the Indian CRM market.",
        capability: "MARKET",
        geographicScope: "India",
        timeScope: "2024-2026",
        limits: { maxSources: 10, maxToolCalls: 20, tokenBudget: 1000, maxDurationMs: 300000 },
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // AI planning (deterministic test provider).
    const planned = await api()
      .post(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .expect(201);
    expect(planned.body.version).toBe(1);
    expect(planned.body.summary).toContain("Research opportunities");
    const steps = planned.body.steps as Array<{
      id: string;
      objective: string;
      requiredTools: string[];
      questions: string[];
      sourceTypes: string[];
      dependencies: string[];
      expectedOutputs: string[];
      completionCriteria: string[];
    }>;
    expect(steps.length).toBe(6);
    expect(steps[0]?.id).toBe("step-1");
    expect(steps[0]?.questions.length).toBeGreaterThan(0);
    expect(steps[0]?.sourceTypes).toContain("PRODUCT_BRAIN");
    expect(steps[0]?.expectedOutputs.length).toBeGreaterThan(0);
    expect(steps[0]?.completionCriteria.length).toBeGreaterThan(0);
    expect(steps[0]?.dependencies).toEqual([]);
    expect(steps[2]?.dependencies).toEqual(["step-2"]);
    for (const step of steps) {
      expect(step.requiredTools.length).toBeGreaterThan(0);
    }
    expect(planned.body.searchQueries.length).toBeGreaterThan(0);
    expect(planned.body.coverageCriteria.length).toBeGreaterThan(0);
    // Budget is clamped to the session limits.
    expect(planned.body.budget.estimatedSources).toBeLessThanOrEqual(10);
    expect(planned.body.budget.estimatedToolCalls).toBeLessThanOrEqual(20);
    expect(planned.body.budget.tokenBudget).toBeLessThanOrEqual(1000);
    expect(planned.body.budget.timeLimitMs).toBeLessThanOrEqual(300000);
    expect(planned.body.inScope.some((x: string) => x.includes("Geography: India"))).toBe(true);
    expect(planned.body.missingInformation).toContain("Industry scope not stated");

    const afterPlan = await api()
      .get(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(afterPlan.body.status).toBe("PLANNED");
    expect(afterPlan.body.latestPlan.version).toBe(1);

    // Editable plan: save a new version with an edited objective.
    const editedSteps = steps.map((step, index) =>
      index === 0 ? { ...step, objective: "Collect internal evidence and constraints" } : step,
    );
    const edited = await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .send({ steps: editedSteps, summary: "Edited investigation plan" })
      .expect(200);
    expect(edited.body.version).toBe(2);
    expect(edited.body.summary).toBe("Edited investigation plan");
    expect(edited.body.steps[0].objective).toBe("Collect internal evidence and constraints");

    // Validation: unknown dependency, cycle, duplicate id, empty steps are 400.
    await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .send({
        steps: [{ ...editedSteps[0], dependencies: ["missing-step"] }, ...editedSteps.slice(1)],
      })
      .expect(400);
    await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .send({
        steps: editedSteps.map((step) => {
          if (step.id === "step-1") return { ...step, dependencies: ["step-2"] };
          if (step.id === "step-2") return { ...step, dependencies: ["step-1"] };
          return step;
        }),
      })
      .expect(400);
    await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .send({ steps: [editedSteps[0], editedSteps[0]] })
      .expect(400);
    await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .send({ steps: [] })
      .expect(400);
    // Failed edits stored nothing: version is still 2.
    const stillTwo = await api()
      .get(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .expect(200);
    expect(stillTwo.body.latestPlan.version).toBe(2);

    // Approval gate + editing an approved plan resets it to PLANNED.
    await api()
      .patch(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .send({ status: "APPROVED" })
      .expect(200);
    const reedit = await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .send({ steps: editedSteps })
      .expect(200);
    expect(reedit.body.version).toBe(3);
    const reset = await api().get(`/api/v1/research/${sessionId}`).set("Cookie", owner).expect(200);
    expect(reset.body.status).toBe("PLANNED");
    expect(reset.body.latestPlan.version).toBe(3);

    // Authz on plan edit.
    await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", viewer)
      .send({ steps: editedSteps })
      .expect(403);
    await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", outsider)
      .send({ steps: editedSteps })
      .expect(404);
    await api().post(`/api/v1/research/${sessionId}/plan`).set("Cookie", outsider).expect(404);
  }, 30000);

  it("Subphase 3.5.5: connector registry reports capabilities, normalizes errors, hides credentials, and guards fetch", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    const res = await api()
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", "http://localhost:4000")
      .send({ name: "Connector User", email: `conn-${stamp}@example.com`, password })
      .expect(200);
    const setCookie = res.headers["set-cookie"];
    const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
    const cookie = first.split(";")[0] ?? "";

    // Anonymous is refused.
    await api().get("/api/v1/research/connectors").expect(401);
    await api()
      .post("/api/v1/research/connectors/web-search/search")
      .send({ query: "crm" })
      .expect(401);

    const savedUrl = process.env.WEB_SEARCH_API_URL;
    const savedKey = process.env.WEB_SEARCH_API_KEY;
    delete process.env.WEB_SEARCH_API_URL;
    delete process.env.WEB_SEARCH_API_KEY;
    try {
      // Truthful capabilities and configuration without credentials.
      const list = await api().get("/api/v1/research/connectors").set("Cookie", cookie).expect(200);
      const connectors = list.body as Array<{
        id: string;
        kind: string;
        capabilities: { search: boolean; fetch: boolean };
        configured: boolean;
        status: string;
        requires: string[];
        rateLimitPerMin: number | null;
      }>;
      const webSearch = connectors.find((c) => c.id === "web-search");
      expect(webSearch?.capabilities).toEqual({ search: true, fetch: false });
      expect(webSearch?.status).toBe("not_configured");
      expect(webSearch?.requires).toContain("WEB_SEARCH_API_URL");
      const webFetch = connectors.find((c) => c.id === "web-fetch");
      expect(webFetch?.capabilities).toEqual({ search: false, fetch: true });
      expect(webFetch?.status).toBe("ready");
      expect(connectors.some((c) => c.kind === "NEWS_SEARCH")).toBe(true);
      expect(connectors.some((c) => c.kind === "RESEARCH_REPOSITORY")).toBe(true);
      expect(connectors.some((c) => c.kind === "USER_UPLOAD")).toBe(true);

      // Health check.
      const health = await api()
        .get("/api/v1/research/connectors/health")
        .set("Cookie", cookie)
        .expect(200);
      expect(health.body.checkedAt).toBeTruthy();
      expect(health.body.connectors.length).toBe(connectors.length);

      // Search without a configured endpoint fails with a stable code.
      const notConfigured = await api()
        .post("/api/v1/research/connectors/web-search/search")
        .set("Cookie", cookie)
        .send({ query: "crm pricing", limit: 3 });
      expect(notConfigured.status).toBe(503);
      expect(notConfigured.body.error.code).toBe("CONNECTOR_NOT_CONFIGURED");

      // Capability mismatch is 404; guarded fetch refuses private hosts.
      const unsupported = await api()
        .post("/api/v1/research/connectors/web-fetch/search")
        .set("Cookie", cookie)
        .send({ query: "crm" });
      expect(unsupported.status).toBe(404);
      expect(unsupported.body.error.code).toBe("CONNECTOR_NOT_FOUND");
      const blocked = await api()
        .post("/api/v1/research/connectors/web-fetch/fetch")
        .set("Cookie", cookie)
        .send({ url: "https://127.0.0.1/private" });
      expect(blocked.status).toBe(400);
      expect(blocked.body.error.code).toBe("CONNECTOR_BLOCKED_URL");

      // Configured endpoint flips status to ready and never leaks values.
      process.env.WEB_SEARCH_API_URL = "https://search.example.com/query";
      process.env.WEB_SEARCH_API_KEY = "sk-connector-secret-value";
      const configuredList = await api()
        .get("/api/v1/research/connectors")
        .set("Cookie", cookie)
        .expect(200);
      const ready = (configuredList.body as Array<{ id: string; status: string }>).find(
        (c) => c.id === "web-search",
      );
      expect(ready?.status).toBe("ready");
      const raw = JSON.stringify(configuredList.body);
      expect(raw).not.toContain("sk-connector-secret-value");
      expect(raw).not.toContain("search.example.com");
    } finally {
      if (savedUrl === undefined) delete process.env.WEB_SEARCH_API_URL;
      else process.env.WEB_SEARCH_API_URL = savedUrl;
      if (savedKey === undefined) delete process.env.WEB_SEARCH_API_KEY;
      else process.env.WEB_SEARCH_API_KEY = savedKey;
    }
  }, 30000);

  it("Subphase 3.5.6: source acquisition captures traceable metadata, sanitizes, hashes, dedupes, versions, indexes, and never fabricates content on failure", async () => {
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
    const owner = await register(`acq-owner-${stamp}@example.com`, "Acq Owner");
    const viewerEmail = `acq-viewer-${stamp}@example.com`;
    const outsiderEmail = `acq-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Acq Viewer");
    await register(outsiderEmail, "Acq Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Acq WS ${stamp}` })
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
      .send({ name: "Acq Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "Competitor pricing evidence",
        question: "What do competitor pricing pages offer?",
        capability: "COMPETITOR",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // Fake guarded fetch (no network): robots.txt + page fixtures.
    const web = app.get(WebResearchService);
    const savedFetchImpl = web.fetchImpl;
    const savedSkipDns = web.skipDnsCheck;
    const savedRate = process.env.WEB_RESEARCH_RATE_PER_MIN;
    const savedMode = process.env.RESEARCH_SNAPSHOT_MODE;
    const pageUrl = "https://example.com/pricing";
    const pricingHtml =
      `<html><head><title>Acme Pricing</title>` +
      `<link rel="canonical" href="https://www.example.com/pricing">` +
      `<meta name="author" content="Jane Doe">` +
      `<meta property="article:published_time" content="2026-01-15T09:00:00.000Z">` +
      `<meta property="og:site_name" content="Acme Corp">` +
      `<script>evil()</script></head>` +
      `<body><p>The competitor offers a free tier for up to three users.</p>` +
      `<p>Paid pricing starts at 24 dollars per user each month.</p></body></html>`;
    const pricingV2Html =
      `<html><head><title>Acme Pricing v2</title>` +
      `<link rel="canonical" href="https://www.example.com/pricing"></head>` +
      `<body><p>Acme now charges 29 dollars per user each month.</p></body></html>`;
    const fetchCalls: string[] = [];
    const fakeFetch = (async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push(url);
      const parsed = new URL(url);
      if (parsed.pathname === "/robots.txt") {
        return new Response("User-agent: *\nDisallow: /private\n", {
          status: 200,
          headers: { "content-type": "text/plain" },
        });
      }
      if (parsed.hostname === "example.com" && parsed.pathname === "/pricing") {
        return new Response(pricingHtml, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      if (parsed.hostname === "example.com" && parsed.pathname === "/pricing-v2") {
        return new Response(pricingV2Html, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      if (parsed.hostname === "example.com" && parsed.pathname === "/blocked") {
        return new Response("Sign in to read", {
          status: 403,
          headers: { "content-type": "text/html" },
        });
      }
      if (parsed.hostname === "example.com" && parsed.pathname === "/fail") {
        return new Response("server error", {
          status: 500,
          headers: { "content-type": "text/html" },
        });
      }
      if (parsed.hostname === "example.com" && parsed.pathname === "/large") {
        return new Response("<html><body>big</body></html>", {
          status: 200,
          headers: { "content-type": "text/html", "content-length": "999999" },
        });
      }
      return new Response("not found", {
        status: 404,
        headers: { "content-type": "text/plain" },
      });
    }) as unknown as typeof fetch;
    web.fetchImpl = fakeFetch;
    web.skipDnsCheck = true;
    process.env.WEB_RESEARCH_RATE_PER_MIN = "1000";
    delete process.env.RESEARCH_SNAPSHOT_MODE;

    try {
      // Capture one page: full metadata, sanitized snapshot, hash, index.
      const acquired = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: pageUrl, trust: "PRIMARY" })
        .expect(201);
      expect(acquired.body.deduplicated).toBe(false);
      const source = acquired.body.source as Record<string, unknown>;
      expect(source.kind).toBe("EXTERNAL_URL");
      expect(source.originalUrl).toBe(pageUrl);
      expect(source.canonicalUrl).toBe(pageUrl);
      expect(source.title).toBe("Acme Pricing");
      expect(source.publisher).toBe("Acme Corp");
      expect(source.author).toBe("Jane Doe");
      expect(source.publishedAt).toBe("2026-01-15T09:00:00.000Z");
      expect(source.retrievedAt).toBeTruthy();
      expect(String(source.contentType)).toContain("text/html");
      expect(source.extractionStatus).toBe("EXTRACTED");
      expect(source.sourceVersion).toBe(1);
      expect(String(source.contentHash)).toMatch(/^[a-f0-9]{64}$/);
      expect(String(source.excerpt)).toContain("free tier for up to three users");
      expect(String(source.snapshot)).toContain("free tier for up to three users");
      expect(String(source.snapshot)).not.toContain("evil()");
      expect(Array.isArray(source.injectionFlags)).toBe(true);
      expect(Number(source.knowledgeChunkCount)).toBeGreaterThan(0);
      const sourceId = String(source.id);

      // Content is indexed in project knowledge and searchable.
      const search = await api()
        .post(`/api/v1/projects/${projectId}/search`)
        .set("Cookie", owner)
        .send({ query: "competitor free tier" })
        .expect(201);
      expect(
        (search.body.hits as Array<{ sourceTitle: string; text: string }>).some(
          (hit) => hit.sourceTitle === "Acme Pricing" && hit.text.includes("free tier"),
        ),
      ).toBe(true);

      // Dedupe: same content at another URL returns the existing source.
      const duplicate = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://example.com/pricing?utm_source=news" })
        .expect(201);
      expect(duplicate.body.deduplicated).toBe(true);
      expect(duplicate.body.source.id).toBe(sourceId);
      expect(
        (await api().get(`/api/v1/research/${sessionId}/sources`).set("Cookie", owner).expect(200))
          .body.length,
      ).toBe(1);

      // Versioning: different content on the same canonical URL is version 2.
      const v2 = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://example.com/pricing-v2" })
        .expect(201);
      expect(v2.body.deduplicated).toBe(false);
      expect(v2.body.source.sourceVersion).toBe(2);
      expect(v2.body.source.canonicalUrl).toBe(pageUrl);
      expect(v2.body.source.id).not.toBe(sourceId);

      // Access policy: robots.txt disallow fails with a code and stores nothing.
      const beforeRobots = (
        await api().get(`/api/v1/research/${sessionId}/sources`).set("Cookie", owner).expect(200)
      ).body.length;
      const robotsRes = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://example.com/private/secret" });
      expect(robotsRes.status).toBe(400);
      expect(robotsRes.body.error.code).toBe("SOURCE_ROBOTS_DISALLOWED");
      expect(fetchCalls.includes("https://example.com/private/secret")).toBe(false);

      // Private-network and metadata-service destinations are blocked.
      const metadataRes = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://169.254.169.254/latest/meta-data" });
      expect(metadataRes.status).toBe(400);
      const gcpRes = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://metadata.google.internal/computeMetadata/v1" });
      expect(gcpRes.status).toBe(400);
      const localRes = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://localhost/secret" });
      expect(localRes.status).toBe(400);

      // Failed fetches store metadata and status only — no fabricated content.
      const blocked = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://example.com/blocked" })
        .expect(201);
      expect(blocked.body.source.extractionStatus).toBe("BLOCKED");
      expect(blocked.body.source.excerpt).toBeNull();
      expect(blocked.body.source.snapshot).toBeNull();
      expect(blocked.body.source.knowledgeChunkCount).toBe(0);
      expect(blocked.body.source.contentHash).toBe(
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      );

      const failed = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://example.com/fail" })
        .expect(201);
      expect(failed.body.source.extractionStatus).toBe("FAILED");
      expect(failed.body.source.excerpt).toBeNull();
      expect(failed.body.source.snapshot).toBeNull();

      const large = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://example.com/large" })
        .expect(201);
      expect(large.body.source.extractionStatus).toBe("FAILED");
      expect(large.body.source.excerpt).toBeNull();

      // Failed extractions are not indexed: blocked/failed text yields no hits.
      const blockedSearch = await api()
        .post(`/api/v1/projects/${projectId}/search`)
        .set("Cookie", owner)
        .send({ query: "Sign in to read" })
        .expect(201);
      expect(
        (blockedSearch.body.hits as Array<{ sourceTitle: string }>).some(
          (hit) => hit.sourceTitle === "example.com",
        ),
      ).toBe(false);

      // Only policy failures stored no rows: 1 original + 1 v2 + 3 failed rows.
      const allSources = await api()
        .get(`/api/v1/research/${sessionId}/sources`)
        .set("Cookie", owner)
        .expect(200);
      expect(allSources.body.length).toBe(beforeRobots + 3);

      // Manual capture uses the same snapshot/hash/index rules.
      const manual = await api()
        .post(`/api/v1/research/${sessionId}/sources`)
        .set("Cookie", owner)
        .send({
          kind: "UPLOAD",
          title: "Interview note",
          excerpt: "  Free  trial\u200b users convert better.  ",
        })
        .expect(201);
      expect(manual.body.extractionStatus).toBe("MANUAL");
      expect(manual.body.snapshot).toBe("Free trial users convert better.");
      expect(manual.body.knowledgeChunkCount).toBeGreaterThan(0);
      expect(manual.body.contentHash).toMatch(/^[a-f0-9]{64}$/);

      // Retention policy: excerpt mode stores no full snapshot.
      process.env.RESEARCH_SNAPSHOT_MODE = "excerpt";
      const excerptOnly = await api()
        .post(`/api/v1/research/${sessionId}/sources`)
        .set("Cookie", owner)
        .send({ kind: "UPLOAD", title: "Retention note", excerpt: "Keep only the excerpt." })
        .expect(201);
      expect(excerptOnly.body.snapshot).toBeNull();
      expect(excerptOnly.body.excerpt).toBe("Keep only the excerpt.");

      // Authz.
      await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", viewer)
        .send({ url: "https://example.com/pricing" })
        .expect(403);
      await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", outsider)
        .send({ url: "https://example.com/pricing" })
        .expect(404);
    } finally {
      web.fetchImpl = savedFetchImpl;
      web.skipDnsCheck = savedSkipDns;
      if (savedRate === undefined) delete process.env.WEB_RESEARCH_RATE_PER_MIN;
      else process.env.WEB_RESEARCH_RATE_PER_MIN = savedRate;
      if (savedMode === undefined) delete process.env.RESEARCH_SNAPSHOT_MODE;
      else process.env.RESEARCH_SNAPSHOT_MODE = savedMode;
    }
  }, 30000);

  it("Subphase 3.5.7: evidence repository separates sources from claims, grounds extraction, links evidence to findings, and tracks review/conflicts", async () => {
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
    const owner = await register(`ev-owner-${stamp}@example.com`, "Evidence Owner");
    const viewerEmail = `ev-viewer-${stamp}@example.com`;
    const outsiderEmail = `ev-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Evidence Viewer");
    await register(outsiderEmail, "Evidence Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Evidence WS ${stamp}` })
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
      .send({ name: "Evidence Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;
    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "Competitor pricing evidence",
        question: "Do competitors offer a free tier?",
        capability: "COMPETITOR",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // Capture one source through the 3.5.6 pipeline with a fake fetch.
    const web = app.get(WebResearchService);
    const savedFetchImpl = web.fetchImpl;
    const savedSkipDns = web.skipDnsCheck;
    const savedRate = process.env.WEB_RESEARCH_RATE_PER_MIN;
    const savedMode = process.env.RESEARCH_SNAPSHOT_MODE;
    const pricingHtml =
      `<html><head><title>Acme Pricing</title>` +
      `<link rel="canonical" href="https://www.example.com/pricing"></head>` +
      `<body><p>The competitor offers a free tier for up to three users.</p>` +
      `<p>Paid pricing starts at 24 dollars per user each month.</p></body></html>`;
    const fakeFetch = (async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(url);
      if (parsed.pathname === "/robots.txt") {
        return new Response("User-agent: *\nAllow: /\n", {
          status: 200,
          headers: { "content-type": "text/plain" },
        });
      }
      if (parsed.hostname === "example.com" && parsed.pathname === "/pricing") {
        return new Response(pricingHtml, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      return new Response("not found", {
        status: 404,
        headers: { "content-type": "text/plain" },
      });
    }) as unknown as typeof fetch;
    web.fetchImpl = fakeFetch;
    web.skipDnsCheck = true;
    process.env.WEB_RESEARCH_RATE_PER_MIN = "1000";
    delete process.env.RESEARCH_SNAPSHOT_MODE;

    try {
      const acquired = await api()
        .post(`/api/v1/research/${sessionId}/sources/acquire`)
        .set("Cookie", owner)
        .send({ url: "https://example.com/pricing", trust: "PRIMARY" })
        .expect(201);
      const sourceId = acquired.body.source.id as string;
      const snapshot = acquired.body.source.snapshot as string;

      const manual = await api()
        .post(`/api/v1/research/${sessionId}/sources`)
        .set("Cookie", owner)
        .send({
          kind: "EXTERNAL_URL",
          url: "https://rival.example/pricing",
          title: "Rival pricing page",
          excerpt: "A rival offers a free plan for teams of up to five people.",
          trust: "SECONDARY",
        })
        .expect(201);
      const manualId = manual.body.id as string;

      // Claim extraction: grounded quotes only, AI origin, review pending.
      const extracted = await api()
        .post(`/api/v1/research/${sessionId}/sources/${sourceId}/extract-claims`)
        .set("Cookie", owner)
        .expect(201);
      const claims = extracted.body.claims as Array<{
        id: string;
        text: string;
        quote: string | null;
        status: string;
        origin: string;
        sourceId: string;
      }>;
      expect(claims.length).toBeGreaterThanOrEqual(2);
      expect(claims[0]?.origin).toBe("AI_EXTRACTED");
      expect(claims[0]?.status).toBe("UNVERIFIED");
      expect(claims[0]?.sourceId).toBe(sourceId);
      for (const claim of claims) {
        expect(claim.quote).toBeTruthy();
        expect(snapshot.replace(/\s+/g, " ").toLowerCase()).toContain(
          (claim.quote ?? "").replace(/\s+/g, " ").toLowerCase(),
        );
      }
      const claimA = claims[0]!;
      const claimB = claims[1]!;

      // Duplicate claim detection: identical claim text is skipped on extract.
      const again = await api()
        .post(`/api/v1/research/${sessionId}/sources/${sourceId}/extract-claims`)
        .set("Cookie", owner)
        .expect(201);
      expect(again.body.claims).toEqual([]);
      expect(again.body.skipped).toBeGreaterThanOrEqual(2);

      // Manual claim with a valid quote works; fabricated quote is refused.
      const userClaim = await api()
        .post(`/api/v1/research/${sessionId}/claims`)
        .set("Cookie", owner)
        .send({
          sourceId: manualId,
          text: "A rival has a free plan",
          quote: "A rival offers a free plan",
        })
        .expect(201);
      expect(userClaim.body.origin).toBe("USER");
      expect(userClaim.body.status).toBe("UNVERIFIED");
      const userClaimId = userClaim.body.id as string;

      const duplicateUser = await api()
        .post(`/api/v1/research/${sessionId}/claims`)
        .set("Cookie", owner)
        .send({
          sourceId: sourceId,
          text: claimA.text,
          quote: claimA.quote ?? undefined,
        })
        .expect(201);
      expect(duplicateUser.body.id).toBeTruthy();

      const fabricated = await api()
        .post(`/api/v1/research/${sessionId}/claims`)
        .set("Cookie", owner)
        .send({
          sourceId,
          text: "The competitor charges nothing forever",
          quote: "The competitor charges nothing forever.",
        });
      expect(fabricated.status).toBe(400);

      // Source/claim validation.
      await api()
        .post(`/api/v1/research/${sessionId}/claims`)
        .set("Cookie", owner)
        .send({ sourceId: "not-a-source", text: "Bad source claim" })
        .expect(400);

      // Review workflow: edit status, review with note, history is append-only.
      const contradicted = await api()
        .patch(`/api/v1/research/${sessionId}/claims/${claimB.id}`)
        .set("Cookie", owner)
        .send({ status: "CONTRADICTED" })
        .expect(200);
      expect(contradicted.body.status).toBe("CONTRADICTED");

      const reviewed = await api()
        .post(`/api/v1/research/${sessionId}/claims/${claimA.id}/review`)
        .set("Cookie", owner)
        .send({ status: "SUPPORTED", note: "Checked on the pricing page" })
        .expect(201);
      expect(reviewed.body.status).toBe("SUPPORTED");

      // Finding links the claim; evidence keeps the exact source, quote, claim.
      const finding = await api()
        .post(`/api/v1/research/${sessionId}/findings`)
        .set("Cookie", owner)
        .send({
          statement: "A free entry tier appears common among the investigated competitors",
          status: "SUPPORTED",
          claimIds: [claimA.id, userClaimId],
        })
        .expect(201);
      expect(finding.body.claimIds.sort()).toEqual([claimA.id, userClaimId].sort());
      expect(finding.body.sourceIds.sort()).toEqual([sourceId, manualId].sort());

      const linkedClaim = await api()
        .post(`/api/v1/research/${sessionId}/findings`)
        .set("Cookie", owner)
        .send({ statement: "Bad link", status: "UNVERIFIED", claimIds: ["missing-claim"] })
        .expect(400);
      expect(linkedClaim.status).toBe(400);

      // Saving the finding to Product Brain includes the supporting quote.
      const saved = await api()
        .post(`/api/v1/research/${sessionId}/findings/${finding.body.id}/save-to-brain`)
        .set("Cookie", owner)
        .expect(201);
      expect(saved.body.brainEntityId).toBeTruthy();
      const entities = await api()
        .get(`/api/v1/projects/${projectId}/entities?type=INSIGHT`)
        .set("Cookie", owner)
        .expect(200);
      const insight = (entities.body as Array<{ payload: { evidenceSummary?: string } }>).find(
        (e) => e.payload.evidenceSummary?.includes("free entry tier"),
      );
      expect(insight?.payload.evidenceSummary).toContain(claimA.quote ?? "");

      // Evidence repository view + duplicates + conflicts + history.
      const repo = await api()
        .get(`/api/v1/research/${sessionId}/evidence`)
        .set("Cookie", owner)
        .expect(200);
      expect(repo.body.sources.length).toBe(2);
      expect(repo.body.claims.length).toBeGreaterThanOrEqual(4);
      const repoFinding = (repo.body.findings as Array<Record<string, unknown>>).find(
        (f) => f.id === finding.body.id,
      );
      expect(repoFinding).toBeTruthy();
      const ev = (repoFinding!.evidence as Array<Record<string, unknown>>).find(
        (e) => e.claimId === claimA.id,
      );
      expect(ev?.sourceId).toBe(sourceId);
      expect(ev?.excerpt).toBe(claimA.quote);
      const duplicates = repo.body.duplicates as Array<{
        normalizedText: string;
        claimIds: string[];
      }>;
      const duplicateGroup = duplicates.find(
        (g) => g.claimIds.includes(claimA.id) && g.claimIds.includes(duplicateUser.body.id),
      );
      expect(duplicateGroup).toBeTruthy();
      const conflicts = repo.body.conflicts as Array<{ claimId: string | null; summary: string }>;
      expect(conflicts.some((c) => c.claimId === claimB.id)).toBe(true);

      const history = await api()
        .get(`/api/v1/research/${sessionId}/claims/${claimA.id}/history`)
        .set("Cookie", owner)
        .expect(200);
      const actions = (history.body as Array<{ action: string; note: string | null }>).map(
        (h) => h.action,
      );
      expect(actions).toContain("CREATED");
      expect(actions).toContain("REVIEWED");
      expect(actions).toContain("LINKED");
      expect(
        (history.body as Array<{ note: string | null }>).some(
          (h) => h.note === "Checked on the pricing page",
        ),
      ).toBe(true);

      // Source comparison: side-by-side sources with their claims.
      const compare = await api()
        .get(`/api/v1/research/${sessionId}/sources/compare?ids=${sourceId},${manualId}`)
        .set("Cookie", owner)
        .expect(200);
      expect(compare.body.sources.length).toBe(2);
      expect(compare.body.sources[0].source.id).toBe(sourceId);
      expect(compare.body.sources[1].claims.length).toBeGreaterThanOrEqual(1);
      await api()
        .get(`/api/v1/research/${sessionId}/sources/compare?ids=${sourceId}`)
        .set("Cookie", owner)
        .expect(400);
      await api()
        .get(`/api/v1/research/${sessionId}/sources/compare?ids=${sourceId},missing-source`)
        .set("Cookie", owner)
        .expect(400);

      // Authz: viewer can inspect evidence but not write; outsider sees nothing.
      await api().get(`/api/v1/research/${sessionId}/evidence`).set("Cookie", viewer).expect(200);
      await api().get(`/api/v1/research/${sessionId}/claims`).set("Cookie", viewer).expect(200);
      await api()
        .post(`/api/v1/research/${sessionId}/claims`)
        .set("Cookie", viewer)
        .send({ sourceId, text: "Viewer claim" })
        .expect(403);
      await api()
        .post(`/api/v1/research/${sessionId}/sources/${sourceId}/extract-claims`)
        .set("Cookie", viewer)
        .expect(403);
      await api().get(`/api/v1/research/${sessionId}/evidence`).set("Cookie", outsider).expect(404);
    } finally {
      web.fetchImpl = savedFetchImpl;
      web.skipDnsCheck = savedSkipDns;
      if (savedRate === undefined) delete process.env.WEB_RESEARCH_RATE_PER_MIN;
      else process.env.WEB_RESEARCH_RATE_PER_MIN = savedRate;
      if (savedMode === undefined) delete process.env.RESEARCH_SNAPSHOT_MODE;
      else process.env.RESEARCH_SNAPSHOT_MODE = savedMode;
    }
  }, 30000);

  it("Subphase 3.5.8: bounded runtime executes SEARCH→FETCH→EXTRACT→COVERAGE→VERIFY→SYNTHESIZE with durable steps, pause/resume, cancel, and clean tools-unavailable stop", async () => {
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
    const owner = await register(`rt-owner-${stamp}@example.com`, "Runtime Owner");
    const viewerEmail = `rt-viewer-${stamp}@example.com`;
    const outsiderEmail = `rt-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Runtime Viewer");
    await register(outsiderEmail, "Runtime Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Runtime WS ${stamp}` })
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
      .send({ name: "Runtime Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "Acme pricing investigation",
        question: "What pricing does Acme offer?",
        capability: "COMPETITOR",
        limits: { maxSources: 10, maxToolCalls: 50, tokenBudget: 4000, maxDurationMs: 900000 },
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // Deterministic plan via the fake provider, then pin search + coverage.
    const planned = await api()
      .post(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .expect(201);
    await api()
      .patch(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .send({
        steps: planned.body.steps,
        searchQueries: ["acme pricing evidence"],
        coverageCriteria: ["At least 1 pricing claim"],
      })
      .expect(200);
    await api()
      .patch(`/api/v1/research/${sessionId}`)
      .set("Cookie", owner)
      .send({ status: "APPROVED" })
      .expect(200);

    // Fake search + fetch (no network): one search endpoint, one page.
    const web = app.get(WebResearchService);
    const savedFetchImpl = web.fetchImpl;
    const savedSkipDns = web.skipDnsCheck;
    const savedRate = process.env.WEB_RESEARCH_RATE_PER_MIN;
    const savedSearchUrl = process.env.WEB_SEARCH_API_URL;
    const savedSearchKey = process.env.WEB_SEARCH_API_KEY;
    const pricingHtml =
      `<html><head><title>Acme Pricing</title></head>` +
      `<body><p>The competitor offers a free tier for up to three users.</p>` +
      `<p>Paid pricing starts at 24 dollars per user each month.</p></body></html>`;
    const fakeFetch = (async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(url);
      if (parsed.hostname === "search.example.com") {
        return new Response(
          JSON.stringify({
            results: [
              {
                title: "Acme Pricing",
                url: "https://example.com/pricing",
                snippet: "Acme pricing and plans",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (parsed.pathname === "/robots.txt") {
        return new Response("User-agent: *\nAllow: /\n", {
          status: 200,
          headers: { "content-type": "text/plain" },
        });
      }
      if (parsed.hostname === "example.com" && parsed.pathname === "/pricing") {
        return new Response(pricingHtml, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      return new Response("not found", { status: 404, headers: { "content-type": "text/plain" } });
    }) as unknown as typeof fetch;
    web.fetchImpl = fakeFetch;
    web.skipDnsCheck = true;
    process.env.WEB_RESEARCH_RATE_PER_MIN = "1000";
    process.env.WEB_SEARCH_API_URL = "https://search.example.com/query";
    delete process.env.WEB_SEARCH_API_KEY;

    try {
      const runRes = await api()
        .post(`/api/v1/research/${sessionId}/runs`)
        .set("Cookie", owner)
        .expect(201);
      const runId = runRes.body.id as string;
      expect(runRes.body.status).toBe("QUEUED");
      expect(runRes.body.stopReason).toBeNull();
      expect(runRes.body.stepCount).toBe(0);

      // Step 1 SEARCH, step 2 FETCH, then pause blocks execution.
      const step1 = await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/step`)
        .set("Cookie", owner)
        .expect(201);
      expect(step1.body.step.kind).toBe("SEARCH");
      expect(step1.body.step.seq).toBe(1);
      expect(step1.body.run.status).toBe("RUNNING");
      const step2 = await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/step`)
        .set("Cookie", owner)
        .expect(201);
      expect(step2.body.step.kind).toBe("FETCH");

      const paused = await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/pause`)
        .set("Cookie", owner)
        .expect(201);
      expect(paused.body.status).toBe("PAUSED");
      await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/step`)
        .set("Cookie", owner)
        .expect(409);

      const resumed = await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/resume`)
        .set("Cookie", owner)
        .expect(201);
      expect(resumed.body.status).toBe("RUNNING");

      const finished = await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/execute`)
        .set("Cookie", owner)
        .expect(201);
      expect(finished.body.status).toBe("COMPLETED");
      expect(finished.body.stopReason).toBe("COVERAGE_SATISFIED");
      expect(finished.body.completedAt).toBeTruthy();

      const stepsRes = await api()
        .get(`/api/v1/research/${sessionId}/runs/${runId}/steps`)
        .set("Cookie", owner)
        .expect(200);
      const kinds = (stepsRes.body as Array<{ kind: string; seq: number }>).map((s) => s.kind);
      expect(kinds).toEqual(["SEARCH", "FETCH", "EXTRACT", "COVERAGE", "VERIFY", "SYNTHESIZE"]);
      const seqs = (stepsRes.body as Array<{ seq: number }>).map((s) => s.seq);
      expect(seqs).toEqual([1, 2, 3, 4, 5, 6]);
      const coverageStep = (
        stepsRes.body as Array<{ kind: string; detail: Record<string, unknown> }>
      ).find((s) => s.kind === "COVERAGE");
      expect(coverageStep?.detail.satisfied).toBe(true);
      expect(finished.body.stepCount).toBe(6);

      // Terminal runs refuse further steps.
      await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/step`)
        .set("Cookie", owner)
        .expect(409);

      // Evidence: one captured source, grounded claims, drafted findings.
      const sources = await api()
        .get(`/api/v1/research/${sessionId}/sources`)
        .set("Cookie", owner)
        .expect(200);
      expect(sources.body.length).toBeGreaterThanOrEqual(1);
      const repo = await api()
        .get(`/api/v1/research/${sessionId}/evidence`)
        .set("Cookie", owner)
        .expect(200);
      expect(repo.body.claims.length).toBeGreaterThanOrEqual(1);
      const findings = await api()
        .get(`/api/v1/research/${sessionId}/findings`)
        .set("Cookie", owner)
        .expect(200);
      expect(findings.body.length).toBeGreaterThanOrEqual(1);

      // Cancel preserves evidence gathered so far.
      const run2 = await api()
        .post(`/api/v1/research/${sessionId}/runs`)
        .set("Cookie", owner)
        .expect(201);
      await api()
        .post(`/api/v1/research/${sessionId}/runs/${run2.body.id}/step`)
        .set("Cookie", owner)
        .expect(201);
      const cancelled = await api()
        .post(`/api/v1/research/${sessionId}/runs/${run2.body.id}/cancel`)
        .set("Cookie", owner)
        .expect(201);
      expect(cancelled.body.status).toBe("CANCELLED");
      expect(cancelled.body.stopReason).toBe("USER_CANCELLED");

      // Without a search provider the run stops cleanly, evidence intact.
      const sourcesBefore = (
        await api().get(`/api/v1/research/${sessionId}/sources`).set("Cookie", owner).expect(200)
      ).body.length as number;
      delete process.env.WEB_SEARCH_API_URL;
      const run3 = await api()
        .post(`/api/v1/research/${sessionId}/runs`)
        .set("Cookie", owner)
        .expect(201);
      const unavailable = await api()
        .post(`/api/v1/research/${sessionId}/runs/${run3.body.id}/execute`)
        .set("Cookie", owner)
        .expect(201);
      expect(unavailable.body.status).toBe("COMPLETED");
      expect(unavailable.body.stopReason).toBe("TOOLS_UNAVAILABLE");
      const sourcesAfter = (
        await api().get(`/api/v1/research/${sessionId}/sources`).set("Cookie", owner).expect(200)
      ).body.length as number;
      expect(sourcesAfter).toBe(sourcesBefore);
      process.env.WEB_SEARCH_API_URL = "https://search.example.com/query";

      // Authz: outsider 404, viewer 403 on mutations, viewer may read steps.
      await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/step`)
        .set("Cookie", outsider)
        .expect(404);
      await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/step`)
        .set("Cookie", viewer)
        .expect(403);
      await api()
        .post(`/api/v1/research/${sessionId}/runs/${runId}/execute`)
        .set("Cookie", viewer)
        .expect(403);
      await api()
        .get(`/api/v1/research/${sessionId}/runs/${runId}/steps`)
        .set("Cookie", viewer)
        .expect(200);
      await api()
        .get(`/api/v1/research/${sessionId}/runs/${runId}/steps`)
        .set("Cookie", outsider)
        .expect(404);
      await api()
        .post(`/api/v1/research/${sessionId}/runs/does-not-exist/step`)
        .set("Cookie", owner)
        .expect(404);
    } finally {
      web.fetchImpl = savedFetchImpl;
      web.skipDnsCheck = savedSkipDns;
      if (savedRate === undefined) delete process.env.WEB_RESEARCH_RATE_PER_MIN;
      else process.env.WEB_RESEARCH_RATE_PER_MIN = savedRate;
      if (savedSearchUrl === undefined) delete process.env.WEB_SEARCH_API_URL;
      else process.env.WEB_SEARCH_API_URL = savedSearchUrl;
      if (savedSearchKey === undefined) delete process.env.WEB_SEARCH_API_KEY;
      else process.env.WEB_SEARCH_API_KEY = savedSearchKey;
    }
  }, 120000);
});
