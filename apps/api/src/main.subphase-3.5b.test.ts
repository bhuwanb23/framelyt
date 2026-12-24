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

  it("Subphase 3.5.9: market engine seeds the blueprint, synthesizes typed sizing from grounded claims, recomputes CALCULATED figures, persists snapshots, and enforces authz", async () => {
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
    const owner = await register(`mkt-owner-${stamp}@example.com`, "Market Owner");
    const viewerEmail = `mkt-viewer-${stamp}@example.com`;
    const outsiderEmail = `mkt-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Market Viewer");
    await register(outsiderEmail, "Market Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Market WS ${stamp}` })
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
      .send({ name: "Market Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "CRM market sizing",
        question: "How large is the Indian CRM market?",
        capability: "MARKET",
        geographicScope: "India",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // MARKET blueprint seeding: deterministic §12 scaffold steps.
    const planned = await api()
      .post(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .expect(201);
    const objectives = (planned.body.steps as Array<{ objective: string }>).map((s) => s.objective);
    expect(objectives).toContain("Map the market landscape and definitions");
    expect(objectives).toContain("Size the market (TAM, SAM, SOM) with typed provenance");
    expect(objectives).toContain("Synthesize the opportunity");
    expect(planned.body.coverageCriteria).toContain("Sizing figures typed with provenance");

    // No claims yet: synthesis is refused, nothing fabricated.
    await api()
      .post(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(400);

    // Grounded evidence: manual source + AI extraction (3.5.7 path).
    const manual = await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({
        kind: "EXTERNAL_URL",
        url: "https://rival.example/pricing",
        title: "Rival pricing page",
        excerpt:
          "A rival offers a free plan for teams of up to five people. Paid pricing starts at twenty four dollars per user each month.",
        trust: "SECONDARY",
      })
      .expect(201);
    const extracted = await api()
      .post(`/api/v1/research/${sessionId}/sources/${manual.body.id}/extract-claims`)
      .set("Cookie", owner)
      .expect(201);
    const claimIds = (extracted.body.claims as Array<{ id: string }>).map((c) => c.id);
    expect(claimIds.length).toBeGreaterThanOrEqual(1);

    // Bad runId is rejected before synthesis.
    await api()
      .post(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", owner)
      .send({ runId: "run-does-not-exist" })
      .expect(400);

    const generated = await api()
      .post(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201);
    expect(generated.body.kind).toBe("MARKET");
    expect(generated.body.sessionId).toBe(sessionId);
    const report = generated.body.report as {
      landscape: string;
      segments: Array<{ claimIds: string[] }>;
      sizing: {
        tam: {
          type: string;
          amount: number | null;
          claimId: string | null;
          sourceId: string | null;
        };
        sam: { type: string; amount: number | null; note: string | null };
        som: { type: string; amount: number | null };
      };
    };
    expect(report.landscape.length).toBeGreaterThan(0);
    // PUBLISHED TAM cites a real session claim and survives validation.
    expect(report.sizing.tam.type).toBe("PUBLISHED");
    expect(report.sizing.tam.amount).toBe(1250000);
    expect(claimIds).toContain(report.sizing.tam.claimId);
    expect(report.sizing.tam.sourceId).toBe(manual.body.id);
    // CALCULATED SAM is recomputed from inputs (10000 × 120), not trusted.
    expect(report.sizing.sam.type).toBe("CALCULATED");
    expect(report.sizing.sam.amount).toBe(1200000);
    expect(report.sizing.sam.note).toContain("recomputed");
    // UNSUPPORTED SOM carries no invented number.
    expect(report.sizing.som.type).toBe("UNSUPPORTED");
    expect(report.sizing.som.amount).toBeNull();
    for (const segment of report.segments) {
      for (const claimId of segment.claimIds) expect(claimIds).toContain(claimId);
    }

    // Snapshot persistence: list + get by id.
    const list = await api()
      .get(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.length).toBe(1);
    expect(list.body[0].id).toBe(generated.body.id);
    const fetched = await api()
      .get(`/api/v1/research/${sessionId}/market-analysis/${generated.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(fetched.body.report.sizing.tam.type).toBe("PUBLISHED");
    await api()
      .get(`/api/v1/research/${sessionId}/market-analysis/does-not-exist`)
      .set("Cookie", owner)
      .expect(404);

    // Authz: viewer read-only, outsider invisible.
    await api()
      .post(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", viewer)
      .send({ runId: null })
      .expect(403);
    await api()
      .get(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", viewer)
      .expect(200);
    await api()
      .get(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", outsider)
      .send({ runId: null })
      .expect(404);
  }, 120000);

  it("Subphase 3.5.10: competitor engine grounds VERIFIED capabilities in claim quotes, keeps not-mentioned as UNVERIFIED, stamps pricing retrieval, diffs snapshots, and enforces authz", async () => {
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
    const owner = await register(`comp-owner-${stamp}@example.com`, "Competitor Owner");
    const viewerEmail = `comp-viewer-${stamp}@example.com`;
    const outsiderEmail = `comp-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Competitor Viewer");
    await register(outsiderEmail, "Competitor Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Competitor WS ${stamp}` })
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
      .send({ name: "Competitor Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "Rival tracking",
        question: "What does the rival offer and charge?",
        capability: "COMPETITOR",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // COMPETITOR blueprint seeding.
    const planned = await api()
      .post(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .expect(201);
    const objectives = (planned.body.steps as Array<{ objective: string }>).map((s) => s.objective);
    expect(objectives).toContain("Discover competitors and classify direct vs indirect rivals");
    expect(objectives).toContain("Monitor competitors with snapshot compares");
    expect(planned.body.coverageCriteria).toContain(
      "Competitor capabilities resolved as VERIFIED, UNVERIFIED, or NOT_MENTIONED",
    );

    // No claims yet: refused.
    await api()
      .post(`/api/v1/research/${sessionId}/competitor-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(400);

    const manual = await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({
        kind: "EXTERNAL_URL",
        url: "https://rival.example/pricing",
        title: "Rival pricing page",
        excerpt:
          "Paid pricing starts at twenty four dollars per user each month. A rival offers a free plan for teams of up to five people.",
        trust: "SECONDARY",
      })
      .expect(201);
    const sourceRetrievedAt = manual.body.retrievedAt as string;
    const extracted = await api()
      .post(`/api/v1/research/${sessionId}/sources/${manual.body.id}/extract-claims`)
      .set("Cookie", owner)
      .expect(201);
    const claimIds = (extracted.body.claims as Array<{ id: string }>).map((c) => c.id);
    expect(claimIds.length).toBeGreaterThanOrEqual(1);

    const generated = await api()
      .post(`/api/v1/research/${sessionId}/competitor-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201);
    expect(generated.body.kind).toBe("COMPETITOR");
    const report = generated.body.report as {
      profiles: Array<{
        company: string;
        capabilities: Array<{
          name: string;
          status: string;
          evidence: Array<{
            claimId: string;
            quote: string;
            sourceId: string;
            retrievedAt: string;
          }>;
        }>;
        pricing: Array<{
          label: string;
          amount: number | null;
          claimId: string | null;
          retrievedAt: string | null;
        }>;
        sourceIds: string[];
        lastVerifiedAt: string | null;
      }>;
      generatedAt: string;
    };
    expect(report.profiles.length).toBe(1);
    const rival = report.profiles[0]!;
    expect(rival.company).toBe("Rival");
    expect(rival.sourceIds).toEqual([manual.body.id]);

    // VERIFIED capability: quote grounded in the cited claim, source-stamped.
    const verifiedCap = rival.capabilities.find((c) => c.status === "VERIFIED")!;
    expect(verifiedCap).toBeTruthy();
    expect(verifiedCap.evidence.length).toBe(1);
    expect(claimIds).toContain(verifiedCap.evidence[0]!.claimId);
    expect(verifiedCap.evidence[0]!.quote.length).toBeGreaterThan(10);
    expect(verifiedCap.evidence[0]!.sourceId).toBe(manual.body.id);
    expect(verifiedCap.evidence[0]!.retrievedAt).toBe(sourceRetrievedAt);

    // Asserted but unevidenced: downgraded to UNVERIFIED, still listed.
    const sso = rival.capabilities.find((c) => c.name === "Single sign-on")!;
    expect(sso).toBeTruthy();
    expect(sso.status).toBe("UNVERIFIED");
    expect(sso.evidence).toEqual([]);

    // Explicit absence of mention stays NOT_MENTIONED with no evidence.
    const mobile = rival.capabilities.find((c) => c.name === "Mobile apps")!;
    expect(mobile.status).toBe("NOT_MENTIONED");
    expect(mobile.evidence).toEqual([]);

    // Pricing cites a claim and preserves the source retrieval stamp.
    expect(rival.pricing.length).toBe(1);
    expect(rival.pricing[0]!.label).toBe("Entry plan");
    expect(claimIds).toContain(rival.pricing[0]!.claimId);
    expect(rival.pricing[0]!.retrievedAt).toBe(sourceRetrievedAt);
    expect(rival.lastVerifiedAt).toBe(sourceRetrievedAt);

    // Snapshot round-trip + kind isolation.
    const list = await api()
      .get(`/api/v1/research/${sessionId}/competitor-analysis`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.length).toBe(1);
    const fetched = await api()
      .get(`/api/v1/research/${sessionId}/competitor-analysis/${generated.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(fetched.body.report.profiles[0].company).toBe("Rival");
    const market = await api()
      .post(`/api/v1/research/${sessionId}/market-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201);
    await api()
      .get(`/api/v1/research/${sessionId}/competitor-analysis/${market.body.id}`)
      .set("Cookie", owner)
      .expect(404);

    // Compare: identical snapshots diff empty; missing params 400; unknown 404.
    const second = await api()
      .post(`/api/v1/research/${sessionId}/competitor-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201);
    const diff = await api()
      .get(
        `/api/v1/research/${sessionId}/competitor-analysis/compare?from=${generated.body.id}&to=${second.body.id}`,
      )
      .set("Cookie", owner)
      .expect(200);
    expect(diff.body.fromId).toBe(generated.body.id);
    expect(diff.body.toId).toBe(second.body.id);
    expect(diff.body.profilesAdded).toEqual([]);
    expect(diff.body.profilesRemoved).toEqual([]);
    expect(diff.body.capabilityChanges).toEqual([]);
    expect(diff.body.pricingChanges).toEqual([]);
    await api()
      .get(`/api/v1/research/${sessionId}/competitor-analysis/compare`)
      .set("Cookie", owner)
      .expect(400);
    await api()
      .get(
        `/api/v1/research/${sessionId}/competitor-analysis/compare?from=${generated.body.id}&to=does-not-exist`,
      )
      .set("Cookie", owner)
      .expect(404);

    // Authz: viewer read-only (compare is a read), outsider invisible.
    await api()
      .post(`/api/v1/research/${sessionId}/competitor-analysis`)
      .set("Cookie", viewer)
      .send({ runId: null })
      .expect(403);
    await api()
      .get(
        `/api/v1/research/${sessionId}/competitor-analysis/compare?from=${generated.body.id}&to=${second.body.id}`,
      )
      .set("Cookie", viewer)
      .expect(200);
    await api()
      .get(`/api/v1/research/${sessionId}/competitor-analysis`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/competitor-analysis`)
      .set("Cookie", outsider)
      .send({ runId: null })
      .expect(404);
  }, 120000);

  it("Subphase 3.5.11: customer engine preserves verbatim quotes, recomputes observation counts and sample size, strips fabricated participants, flags small samples, and enforces authz", async () => {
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
    const owner = await register(`cust-owner-${stamp}@example.com`, "Customer Owner");
    const viewerEmail = `cust-viewer-${stamp}@example.com`;
    const outsiderEmail = `cust-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Customer Viewer");
    await register(outsiderEmail, "Customer Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Customer WS ${stamp}` })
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
      .send({ name: "Customer Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "SMB onboarding feedback",
        question: "What do small-business customers struggle with?",
        capability: "CUSTOMER",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // CUSTOMER blueprint seeding.
    const planned = await api()
      .post(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .expect(201);
    const objectives = (planned.body.steps as Array<{ objective: string }>).map((s) => s.objective);
    expect(objectives).toContain("Extract pain-point themes with sentiment");
    expect(objectives).toContain("Identify research gaps and sample limits");
    expect(planned.body.coverageCriteria).toContain("Themes linked to verbatim customer quotes");

    // No claims yet: refused.
    await api()
      .post(`/api/v1/research/${sessionId}/customer-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(400);

    const manual = await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({
        kind: "EXTERNAL_URL",
        url: "https://feedback.example/interviews",
        title: "Interview notes",
        excerpt:
          "Paid pricing starts at twenty four dollars per user each month. A rival offers a free plan for teams of up to five people.",
        trust: "SECONDARY",
      })
      .expect(201);
    const extracted = await api()
      .post(`/api/v1/research/${sessionId}/sources/${manual.body.id}/extract-claims`)
      .set("Cookie", owner)
      .expect(201);
    const claimIds = (extracted.body.claims as Array<{ id: string }>).map((c) => c.id);
    expect(claimIds.length).toBe(2);

    const generated = await api()
      .post(`/api/v1/research/${sessionId}/customer-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201);
    expect(generated.body.kind).toBe("CUSTOMER");
    const report = generated.body.report as {
      sampleSize: { sources: number; claims: number; participantsReported: number };
      themes: Array<{
        name: string;
        sentiment: string;
        claimIds: string[];
        supportingObservations: number;
        quotes: Array<{ claimId: string; quote: string; participantName: string | null }>;
      }>;
      painPoints: Array<{ claimIds: string[] }>;
      contradictions: Array<{ claimIds: string[] }>;
      gaps: Array<{ area: string; observations: number }>;
      generalizationWarning: string | null;
    };
    // Server-computed sample (fake claimed 999 across the board).
    expect(report.sampleSize).toEqual({ sources: 1, claims: 2, participantsReported: 0 });
    expect(report.generalizationWarning).toContain("Small sample");
    // Themes link to verbatim quotes with recomputed counts (fake said 999).
    expect(report.themes.length).toBeGreaterThanOrEqual(1);
    const theme = report.themes[0]!;
    expect(theme.supportingObservations).toBe(1);
    expect(theme.quotes.length).toBe(1);
    expect(claimIds).toContain(theme.quotes[0]!.claimId);
    expect(theme.quotes[0]!.quote.length).toBeGreaterThan(10);
    // Fabricated participant stripped by the server.
    expect(theme.quotes[0]!.participantName).toBeNull();
    for (const t of report.themes) {
      for (const id of t.claimIds) expect(claimIds).toContain(id);
    }
    expect(report.painPoints.length).toBeGreaterThanOrEqual(1);
    // Free-tier praise vs paid-pricing complaint surfaces as a contradiction.
    expect(report.contradictions.length).toBe(1);
    // Gap observations recomputed from zero valid links (fake claimed 7).
    expect(report.gaps.length).toBe(1);
    expect(report.gaps[0]!.observations).toBe(0);

    // Snapshot round-trip.
    const list = await api()
      .get(`/api/v1/research/${sessionId}/customer-analysis`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.length).toBe(1);
    const fetched = await api()
      .get(`/api/v1/research/${sessionId}/customer-analysis/${generated.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(fetched.body.report.sampleSize.claims).toBe(2);
    await api()
      .get(`/api/v1/research/${sessionId}/customer-analysis/does-not-exist`)
      .set("Cookie", owner)
      .expect(404);

    // Authz.
    await api()
      .post(`/api/v1/research/${sessionId}/customer-analysis`)
      .set("Cookie", viewer)
      .send({ runId: null })
      .expect(403);
    await api()
      .get(`/api/v1/research/${sessionId}/customer-analysis`)
      .set("Cookie", viewer)
      .expect(200);
    await api()
      .get(`/api/v1/research/${sessionId}/customer-analysis`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/customer-analysis`)
      .set("Cookie", outsider)
      .send({ runId: null })
      .expect(404);
  }, 120000);

  it("Subphase 3.5.12: opportunity engine gates ungated ideas, recomputes evidence strength and scores server-side, honors human-entered overrides, and enforces authz", async () => {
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
    const owner = await register(`opp-owner-${stamp}@example.com`, "Opportunity Owner");
    const viewerEmail = `opp-viewer-${stamp}@example.com`;
    const outsiderEmail = `opp-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Opportunity Viewer");
    await register(outsiderEmail, "Opportunity Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Opportunity WS ${stamp}` })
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
      .send({ name: "Opportunity Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "SMB tooling opportunities",
        question: "Which product opportunities does the evidence support?",
        capability: "PRODUCT_DISCOVERY",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // PRODUCT_DISCOVERY blueprint seeding.
    const planned = await api()
      .post(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .expect(201);
    const objectives = (planned.body.steps as Array<{ objective: string }>).map((s) => s.objective);
    expect(objectives).toContain("Rank opportunities with transparent scoring");
    expect(planned.body.coverageCriteria).toContain(
      "Scores computed server-side with input origins shown",
    );

    // No claims yet: refused.
    await api()
      .post(`/api/v1/research/${sessionId}/opportunity-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(400);

    const manual = await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({
        kind: "EXTERNAL_URL",
        url: "https://feedback.example/opportunities",
        title: "Market feedback notes",
        excerpt:
          "Paid pricing starts at twenty four dollars per user each month. A rival offers a free plan for teams of up to five people.",
        trust: "SECONDARY",
      })
      .expect(201);
    const extracted = await api()
      .post(`/api/v1/research/${sessionId}/sources/${manual.body.id}/extract-claims`)
      .set("Cookie", owner)
      .expect(201);
    const claimIds = (extracted.body.claims as Array<{ id: string }>).map((c) => c.id);
    expect(claimIds.length).toBe(2);

    const generated = await api()
      .post(`/api/v1/research/${sessionId}/opportunity-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201);
    expect(generated.body.kind).toBe("OPPORTUNITY");
    const report = generated.body.report as {
      opportunities: Array<{
        title: string;
        claimIds: string[];
        assumptions: Array<{ claimId: string | null }>;
        risks: string[];
        validationExperiments: Array<{ claimIds: string[] }>;
        evidenceStrength: { score: number; supportingClaims: number; contradictingClaims: number };
        scoreInputs: {
          framework: string;
          inputs: Array<{ key: string; value: number; origin: string }>;
        };
        score: number | null;
      }>;
      droppedCount: number;
    };
    // The fake proposes an ungated third opportunity with a fabricated claim: dropped server-side.
    expect(report.droppedCount).toBe(1);
    expect(report.opportunities.length).toBe(2);
    const [first, second] = report.opportunities;
    expect(first?.title).toBe("Fix pricing transparency");
    // RICE recomputed: 1000 x 2 x 0.50 / 1 = 1000 (fake claimed 9999).
    expect(first?.score).toBe(1000);
    // One UNVERIFIED claim -> weight 0.25 -> strength 25 (fake claimed score 98).
    expect(first?.evidenceStrength).toEqual({
      score: 25,
      supportingClaims: 1,
      contradictingClaims: 0,
    });
    expect(first?.scoreInputs.framework).toBe("RICE");
    expect(second?.title).toBe("Onboarding shortcut");
    // ICE recomputed: 3 x 80 x 2 = 480 (fake left score null).
    expect(second?.score).toBe(480);
    for (const opp of report.opportunities) {
      expect(opp.claimIds.length).toBeGreaterThanOrEqual(1);
      for (const id of opp.claimIds) expect(claimIds).toContain(id);
      expect(opp.assumptions.length).toBeGreaterThanOrEqual(1);
      expect(opp.risks.length).toBeGreaterThanOrEqual(1);
      expect(opp.validationExperiments.length).toBeGreaterThanOrEqual(1);
    }

    // Human-entered scores override AI-proposed inputs and re-rank.
    const overridden = await api()
      .post(`/api/v1/research/${sessionId}/opportunity-analysis`)
      .set("Cookie", owner)
      .send({
        runId: null,
        humanScores: [
          {
            title: "Fix pricing transparency",
            inputs: [
              { key: "reach", value: 10 },
              { key: "impact", value: 1 },
              { key: "confidence", value: 100 },
              { key: "effort", value: 2 },
            ],
          },
        ],
      })
      .expect(201);
    const overriddenReport = overridden.body.report as typeof report;
    const overriddenFirst = overriddenReport.opportunities.find(
      (o) => o.title === "Fix pricing transparency",
    );
    // Human RICE: 10 x 1 x 1.00 / 2 = 5, all origins HUMAN_ENTERED, now ranks last.
    expect(overriddenFirst?.score).toBe(5);
    expect(overriddenFirst?.scoreInputs.inputs.every((i) => i.origin === "HUMAN_ENTERED")).toBe(
      true,
    );
    expect(overriddenReport.opportunities[0]?.title).toBe("Onboarding shortcut");
    expect(overriddenReport.opportunities[1]?.title).toBe("Fix pricing transparency");
    expect(overriddenReport.droppedCount).toBe(1);

    // Snapshot round-trip.
    const list = await api()
      .get(`/api/v1/research/${sessionId}/opportunity-analysis`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.length).toBe(2);
    const fetched = await api()
      .get(`/api/v1/research/${sessionId}/opportunity-analysis/${generated.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(fetched.body.report.opportunities[0].score).toBe(1000);
    await api()
      .get(`/api/v1/research/${sessionId}/opportunity-analysis/does-not-exist`)
      .set("Cookie", owner)
      .expect(404);

    // Authz.
    await api()
      .post(`/api/v1/research/${sessionId}/opportunity-analysis`)
      .set("Cookie", viewer)
      .send({ runId: null })
      .expect(403);
    await api()
      .get(`/api/v1/research/${sessionId}/opportunity-analysis`)
      .set("Cookie", viewer)
      .expect(200);
    await api()
      .get(`/api/v1/research/${sessionId}/opportunity-analysis`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/opportunity-analysis`)
      .set("Cookie", outsider)
      .send({ runId: null })
      .expect(404);
  }, 120000);

  it("Subphase 3.5.13: technical engine filters fabricated claim links, forces benchmarks for unevidenced uncertainties, demotes unsupported workload facts, gates the recommendation, and enforces authz", async () => {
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
    const owner = await register(`tech-owner-${stamp}@example.com`, "Technical Owner");
    const viewerEmail = `tech-viewer-${stamp}@example.com`;
    const outsiderEmail = `tech-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Technical Viewer");
    await register(outsiderEmail, "Technical Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Technical WS ${stamp}` })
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
      .send({ name: "Technical Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "Primary datastore choice",
        question: "PostgreSQL or a graph database for our workload?",
        capability: "TECHNICAL",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // TECHNICAL blueprint seeding.
    const planned = await api()
      .post(`/api/v1/research/${sessionId}/plan`)
      .set("Cookie", owner)
      .expect(201);
    const objectives = (planned.body.steps as Array<{ objective: string }>).map((s) => s.objective);
    expect(objectives).toContain("Build the options comparison matrix");
    expect(objectives).toContain("Recommend benchmarks or proof-of-concept");
    expect(planned.body.coverageCriteria).toContain(
      "Uncertainties without evidence require benchmarks",
    );

    // No claims yet: refused.
    await api()
      .post(`/api/v1/research/${sessionId}/technical-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(400);

    const manual = await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({
        kind: "EXTERNAL_URL",
        url: "https://engineering.example/datastore",
        title: "Datastore evaluation notes",
        excerpt:
          "PostgreSQL is our relational store and supports strong indexing for the workload. A graph database supports relationship traversal but costs more to operate.",
        trust: "SECONDARY",
      })
      .expect(201);
    const extracted = await api()
      .post(`/api/v1/research/${sessionId}/sources/${manual.body.id}/extract-claims`)
      .set("Cookie", owner)
      .expect(201);
    const claimIds = (extracted.body.claims as Array<{ id: string }>).map((c) => c.id);
    expect(claimIds.length).toBe(2);

    const generated = await api()
      .post(`/api/v1/research/${sessionId}/technical-analysis`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201);
    expect(generated.body.kind).toBe("TECHNICAL");
    const report = generated.body.report as {
      workloadAssumptions: Array<{ statement: string; origin: string; claimId: string | null }>;
      options: Array<{
        name: string;
        criteria: Array<{ criterion: string; claimIds: string[] }>;
        costEstimates: Array<{ label: string; amount: number; currency: string }>;
      }>;
      uncertainties: Array<{ statement: string; requiresBenchmark: boolean; claimIds: string[] }>;
      benchmarks: Array<{ name: string; claimIds: string[] }>;
      recommendation: { optionName: string; claimIds: string[] } | null;
    };
    expect(report.options.map((o) => o.name)).toEqual(["PostgreSQL", "Graph database"]);
    // Fabricated criterion link filtered out server-side; grounded link kept.
    expect(report.options[0]?.criteria[0]?.claimIds.length).toBe(1);
    expect(claimIds).toContain(report.options[0]?.criteria[0]?.claimIds[0]);
    expect(report.options[0]?.criteria[1]?.claimIds).toEqual([]);
    // Cost estimates keep provenance fields, labeled estimates.
    expect(report.options[0]?.costEstimates[0]?.amount).toBe(250);
    expect(report.options[0]?.costEstimates[0]?.currency).toBe("USD");
    // Unevidenced uncertainty forced to require a benchmark; grounded one untouched.
    expect(report.uncertainties[0]?.requiresBenchmark).toBe(true);
    expect(report.uncertainties[0]?.claimIds).toEqual([]);
    expect(report.uncertainties[1]?.requiresBenchmark).toBe(false);
    expect(report.uncertainties[1]?.claimIds.length).toBe(1);
    // Claim-backed workload fact kept; fabricated one demoted to an assumption.
    expect(report.workloadAssumptions[0]?.origin).toBe("CLAIM");
    expect(claimIds).toContain(report.workloadAssumptions[0]?.claimId);
    expect(report.workloadAssumptions[1]?.origin).toBe("ASSUMPTION");
    expect(report.workloadAssumptions[1]?.claimId).toBeNull();
    // Benchmark links filtered to session claims.
    expect(report.benchmarks.length).toBe(1);
    expect(report.benchmarks[0]?.claimIds.length).toBe(1);
    expect(claimIds).toContain(report.benchmarks[0]?.claimIds[0]);
    // Recommendation names a compared option with valid claim support.
    expect(report.recommendation?.optionName).toBe("PostgreSQL");
    expect(report.recommendation?.claimIds.length).toBe(1);
    expect(claimIds).toContain(report.recommendation?.claimIds[0]);

    // Snapshot round-trip.
    const list = await api()
      .get(`/api/v1/research/${sessionId}/technical-analysis`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.length).toBe(1);
    const fetched = await api()
      .get(`/api/v1/research/${sessionId}/technical-analysis/${generated.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(fetched.body.report.recommendation.optionName).toBe("PostgreSQL");
    await api()
      .get(`/api/v1/research/${sessionId}/technical-analysis/does-not-exist`)
      .set("Cookie", owner)
      .expect(404);

    // Authz.
    await api()
      .post(`/api/v1/research/${sessionId}/technical-analysis`)
      .set("Cookie", viewer)
      .send({ runId: null })
      .expect(403);
    await api()
      .get(`/api/v1/research/${sessionId}/technical-analysis`)
      .set("Cookie", viewer)
      .expect(200);
    await api()
      .get(`/api/v1/research/${sessionId}/technical-analysis`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/technical-analysis`)
      .set("Cookie", outsider)
      .send({ runId: null })
      .expect(404);
  }, 120000);

  it("Subphase 3.5.14: verification deterministically re-checks citations/quotes against sources, aggregates finding outcomes, detects a broken quote after source mutation, and enforces authz", async () => {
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
    const owner = await register(`ver-owner-${stamp}@example.com`, "Verification Owner");
    const viewerEmail = `ver-viewer-${stamp}@example.com`;
    const outsiderEmail = `ver-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Verification Viewer");
    await register(outsiderEmail, "Verification Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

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
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "Pricing evidence check",
        question: "Is the pricing evidence sound?",
        capability: "MARKET",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    // Verification runs even with no evidence yet: empty scope, no errors.
    const emptyRun = await api()
      .post(`/api/v1/research/${sessionId}/verification`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201);
    expect(emptyRun.body.kind).toBe("VERIFICATION");
    expect(emptyRun.body.report.scope).toEqual({ claimsChecked: 0, findingsChecked: 0 });
    expect(emptyRun.body.report.counts.VERIFIED).toBe(0);

    const manual = await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({
        kind: "EXTERNAL_URL",
        url: "https://feedback.example/pricing",
        title: "Pricing feedback notes",
        excerpt:
          "Paid pricing starts at twenty four dollars per user each month. A rival offers a free plan for teams of up to five people.",
        trust: "SECONDARY",
      })
      .expect(201);
    const sourceId = manual.body.id as string;
    const extracted = await api()
      .post(`/api/v1/research/${sessionId}/sources/${sourceId}/extract-claims`)
      .set("Cookie", owner)
      .expect(201);
    const claimIds = (extracted.body.claims as Array<{ id: string }>).map((c) => c.id);
    expect(claimIds.length).toBe(2);

    const finding = await api()
      .post(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", owner)
      .send({
        statement: "Paid entry pricing is common while a free tier exists",
        status: "SUPPORTED",
        claimIds,
      })
      .expect(201);

    type VerificationBody = {
      id?: string;
      kind: string;
      report: {
        scope: { claimsChecked: number; findingsChecked: number };
        counts: Record<string, number>;
        results: Array<{
          subjectType: string;
          subjectId: string;
          status: string;
          checks: Array<{ kind: string; outcome: string; detail: string }>;
        }>;
      };
    };

    const cleanRun = (await api()
      .post(`/api/v1/research/${sessionId}/verification`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201)) as { body: VerificationBody };
    expect(cleanRun.body.report.scope).toEqual({ claimsChecked: 2, findingsChecked: 1 });
    expect(cleanRun.body.report.counts.VERIFIED).toBe(3);
    const findingResult = cleanRun.body.report.results.find(
      (r) => r.subjectType === "FINDING" && r.subjectId === finding.body.id,
    );
    expect(findingResult?.status).toBe("VERIFIED");
    for (const claimResult of cleanRun.body.report.results.filter(
      (r) => r.subjectType === "CLAIM",
    )) {
      expect(claimResult.status).toBe("VERIFIED");
      expect(claimResult.checks.map((c) => c.kind)).toEqual(
        expect.arrayContaining([
          "CITATION_EXISTS",
          "QUOTE_MATCH",
          "NUMERIC_MATCH",
          "FRESHNESS",
          "CONTRADICTION",
        ]),
      );
      expect(claimResult.checks.every((c) => c.outcome === "PASS")).toBe(true);
    }

    // Break the evidence: rewrite the source text so quotes no longer match.
    await prisma.researchSource.update({
      where: { id: sourceId },
      data: {
        excerpt:
          "Completely unrelated captured text about onboarding flows where silent failures are common for new teams.",
        snapshot: null,
      },
    });
    const brokenRun = (await api()
      .post(`/api/v1/research/${sessionId}/verification`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201)) as { body: VerificationBody };
    expect(brokenRun.body.report.counts.VERIFIED).toBe(0);
    expect(brokenRun.body.report.counts.UNSUPPORTED).toBe(3);
    const brokenFinding = brokenRun.body.report.results.find(
      (r) => r.subjectType === "FINDING" && r.subjectId === finding.body.id,
    );
    expect(brokenFinding?.status).toBe("UNSUPPORTED");
    const brokenClaim = brokenRun.body.report.results.find((r) => r.subjectType === "CLAIM");
    const quoteCheck = brokenClaim?.checks.find((c) => c.kind === "QUOTE_MATCH");
    expect(quoteCheck?.outcome).toBe("FAIL");

    // Snapshot round-trip.
    const list = await api()
      .get(`/api/v1/research/${sessionId}/verification`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.length).toBe(3);
    const fetched = await api()
      .get(`/api/v1/research/${sessionId}/verification/${cleanRun.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(fetched.body.report.counts.VERIFIED).toBe(3);
    await api()
      .get(`/api/v1/research/${sessionId}/verification/does-not-exist`)
      .set("Cookie", owner)
      .expect(404);

    // Authz.
    await api()
      .post(`/api/v1/research/${sessionId}/verification`)
      .set("Cookie", viewer)
      .send({ runId: null })
      .expect(403);
    await api().get(`/api/v1/research/${sessionId}/verification`).set("Cookie", viewer).expect(200);
    await api()
      .get(`/api/v1/research/${sessionId}/verification`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/verification`)
      .set("Cookie", outsider)
      .send({ runId: null })
      .expect(404);
  }, 120000);

  it("Subphase 3.5.15: critic names the seeded overclaim (selection bias, overgeneralization, unsupported assumption, missing competitor), drops fabricated gateway challenges, never approves, and enforces authz", async () => {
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
    const owner = await register(`crit-owner-${stamp}@example.com`, "Critic Owner");
    const viewerEmail = `crit-viewer-${stamp}@example.com`;
    const outsiderEmail = `crit-outsider-${stamp}@example.com`;
    await register(viewerEmail, "Critic Viewer");
    await register(outsiderEmail, "Critic Outsider");
    const viewer = await signIn(viewerEmail);
    const outsider = await signIn(outsiderEmail);

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Critic WS ${stamp}` })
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
      .send({ name: "Critic Project", status: "ACTIVE" })
      .expect(201);
    const projectId = proj.body.id as string;

    const created = await api()
      .post(`/api/v1/projects/${projectId}/research`)
      .set("Cookie", owner)
      .send({
        title: "Billing preference study",
        question: "Do buyers prefer annual billing?",
        capability: "MARKET",
      })
      .expect(201);
    const sessionId = created.body.id as string;

    type CriticBody = {
      kind: string;
      report: {
        coverage: {
          claimsExamined: number;
          findingsExamined: number;
          analysesExamined: number;
          unsupportedShare: number;
          smallSample: boolean;
        };
        challenges: Array<{
          kind: string;
          targetType: string;
          targetId: string | null;
          severity: string;
          evidenceClaimIds: string[];
        }>;
        summary: string;
      };
    };

    // Empty session: critic still runs deterministically and never approves.
    const emptyRun = (await api()
      .post(`/api/v1/research/${sessionId}/critic`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201)) as { body: CriticBody };
    expect(emptyRun.body.kind).toBe("CRITIC");
    expect(emptyRun.body.report.coverage.claimsExamined).toBe(0);
    expect(emptyRun.body.report.coverage.smallSample).toBe(true);
    const emptyKinds = emptyRun.body.report.challenges.map((c) => c.kind);
    expect(emptyKinds).toContain("SELECTION_BIAS");
    expect(emptyKinds).toContain("MISSING_COMPETITOR");
    expect(emptyRun.body.report.summary).toContain("not an approval");

    const manual = await api()
      .post(`/api/v1/research/${sessionId}/sources`)
      .set("Cookie", owner)
      .send({
        kind: "EXTERNAL_URL",
        url: "https://feedback.example/billing",
        title: "Billing feedback notes",
        excerpt:
          "Paid pricing starts at twenty four dollars per user each month. A rival offers a free plan for teams of up to five people.",
        trust: "SECONDARY",
      })
      .expect(201);
    const extracted = await api()
      .post(`/api/v1/research/${sessionId}/sources/${manual.body.id}/extract-claims`)
      .set("Cookie", owner)
      .expect(201);
    const claimIds = (extracted.body.claims as Array<{ id: string }>).map((c) => c.id);
    expect(claimIds.length).toBe(2);

    // The seeded overclaim: a market-wide SUPPORTED finding on two UNVERIFIED claims.
    const finding = await api()
      .post(`/api/v1/research/${sessionId}/findings`)
      .set("Cookie", owner)
      .send({
        statement: "The whole market prefers annual billing",
        status: "SUPPORTED",
        claimIds,
      })
      .expect(201);

    const generated = (await api()
      .post(`/api/v1/research/${sessionId}/critic`)
      .set("Cookie", owner)
      .send({ runId: null })
      .expect(201)) as { body: CriticBody & { id: string } };
    const report = generated.body.report;
    expect(report.coverage.claimsExamined).toBe(2);
    expect(report.coverage.findingsExamined).toBe(1);
    expect(report.coverage.unsupportedShare).toBe(1);
    expect(report.coverage.smallSample).toBe(true);
    const kinds = report.challenges.map((c) => c.kind);
    expect(kinds).toContain("SELECTION_BIAS");
    expect(kinds).toContain("MISSING_COMPETITOR");
    // Grounded gateway phrasing survives; fabricated gateway challenges do not.
    expect(kinds).toContain("ALTERNATIVE_EXPLANATION");
    expect(report.challenges.some((c) => c.targetId === "finding-fabricated")).toBe(false);
    expect(report.challenges.some((c) => c.evidenceClaimIds.includes("claim-fabricated"))).toBe(
      false,
    );
    const unsupported = report.challenges.find(
      (c) => c.kind === "UNSUPPORTED_ASSUMPTION" && c.targetId === finding.body.id,
    );
    expect(unsupported).toBeTruthy();
    expect(unsupported?.severity).toBe("HIGH");
    expect(unsupported?.evidenceClaimIds.sort()).toEqual([...claimIds].sort());
    const over = report.challenges.find(
      (c) => c.kind === "OVERGENERALIZATION" && c.targetId === finding.body.id,
    );
    expect(over).toBeTruthy();
    for (const challenge of report.challenges) {
      for (const claimId of challenge.evidenceClaimIds) expect(claimIds).toContain(claimId);
    }
    expect(report.summary).toContain("challenge");

    // Snapshot round-trip.
    const list = await api()
      .get(`/api/v1/research/${sessionId}/critic`)
      .set("Cookie", owner)
      .expect(200);
    expect(list.body.length).toBe(2);
    const fetched = await api()
      .get(`/api/v1/research/${sessionId}/critic/${generated.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(fetched.body.report.coverage.claimsExamined).toBe(2);
    await api()
      .get(`/api/v1/research/${sessionId}/critic/does-not-exist`)
      .set("Cookie", owner)
      .expect(404);

    // Authz.
    await api()
      .post(`/api/v1/research/${sessionId}/critic`)
      .set("Cookie", viewer)
      .send({ runId: null })
      .expect(403);
    await api().get(`/api/v1/research/${sessionId}/critic`).set("Cookie", viewer).expect(200);
    await api().get(`/api/v1/research/${sessionId}/critic`).set("Cookie", outsider).expect(404);
    await api()
      .post(`/api/v1/research/${sessionId}/critic`)
      .set("Cookie", outsider)
      .send({ runId: null })
      .expect(404);
  }, 120000);
});
