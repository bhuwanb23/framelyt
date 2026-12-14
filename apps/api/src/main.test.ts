import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "./app.module.js";
import { ApiExceptionFilter } from "./common/api-exception.filter.js";
import {
  rateLimitMiddleware,
  requestIdMiddleware,
  secureHeadersMiddleware,
} from "./common/security.middleware.js";

// 1.13.2 API integration tests. Uses a dedicated test database file.
// The test file sets DATABASE_URL before the app loads the schema defaults.
process.env.DATABASE_URL ??= "file:../../packages/database/prisma/test.db";
process.env.BETTER_AUTH_SECRET ??= "test-secret-at-least-32-characters-long";

describe("API integration", () => {
  let app: INestApplication;
  let cookie = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1", {
      exclude: [{ path: "auth", method: 0 }],
    });
    app.use(requestIdMiddleware());
    app.use(secureHeadersMiddleware());
    app.use(
      rateLimitMiddleware({ windowMs: 60000, max: 1000, authMax: 100, authPaths: ["/auth/"] }),
    );
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
  });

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
});
