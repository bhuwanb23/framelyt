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

  it("health live and ready work", async () => {
    await request(app.getHttpServer()).get("/api/v1/health/live").expect(200);
    const ready = await request(app.getHttpServer()).get("/api/v1/health/ready").expect(200);
    expect(ready.body.checks.database).toBe("ok");
  });

  it("diagnostics hides secrets", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/health/diagnostics").expect(200);
    expect(JSON.stringify(res.body)).not.toContain("BETTER_AUTH_SECRET");
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("rejects anonymous access", async () => {
    await request(app.getHttpServer()).get("/api/v1/ai/models").expect(401);
    await request(app.getHttpServer()).get("/api/v1/workspaces").expect(401);
  });

  it("registers, creates a workspace and a project, and blocks foreign reads", async () => {
    const email = `integration-${Date.now()}@example.com`;
    const signup = await request(app.getHttpServer())
      .post("/api/v1/auth/sign-up/email")
      .set("Origin", "http://localhost:4000")
      .send({ name: "Integration User", email, password: "TestPass123!" })
      .expect(200);
    const setCookie = signup.headers["set-cookie"];
    cookie = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
    expect(cookie).toBeTruthy();

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", cookie.split(";")[0] as string)
      .send({ name: "Integration Workspace" });
    if (ws.status !== 201) {
      console.log("DEBUG create ws", ws.status, JSON.stringify(ws.body), "cookie=", cookie);
    }
    expect(ws.status).toBe(201);
    expect(ws.body.id).toBeTruthy();

    const created = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${ws.body.id}/projects`)
      .set("Cookie", cookie.split(";")[0] as string)
      .send({ name: "Integration Project" })
      .expect(201);
    expect(created.body.id).toBeTruthy();

    const list = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${ws.body.id}/projects`)
      .set("Cookie", cookie.split(";")[0] as string)
      .expect(200);
    expect(list.body).toHaveLength(1);

    // A made-up workspace id reads as not found, never as empty success.
    await request(app.getHttpServer())
      .get("/api/v1/workspaces/does-not-exist/projects")
      .set("Cookie", cookie.split(";")[0] as string)
      .expect(404);
  });
});
