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

  it("Phase 2.1: rename, roles, archive/restore, and stale update", async () => {
    const stamp = Date.now();
    const ownerEmail = `ws-owner-${stamp}@example.com`;
    const memberEmail = `ws-member-${stamp}@example.com`;
    const viewerEmail = `ws-viewer-${stamp}@example.com`;
    const outsiderEmail = `ws-outsider-${stamp}@example.com`;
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

    const ownerCookie = await register(ownerEmail, "WS Owner");
    await register(memberEmail, "WS Member");
    await register(viewerEmail, "WS Viewer");
    const outsiderCookie = await register(outsiderEmail, "WS Outsider");

    const ws = await request(app.getHttpServer())
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: "2.1 Workspace" })
      .expect(201);
    const workspaceId = ws.body.id as string;
    expect(ws.body.archivedAt).toBeNull();

    // Rename with the right stamp works; stale stamp gets 409.
    const renamed = await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}`)
      .set("Cookie", ownerCookie)
      .send({ name: "2.1 Renamed", expectedUpdatedAt: ws.body.updatedAt })
      .expect(200);
    expect(renamed.body.name).toBe("2.1 Renamed");
    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}`)
      .set("Cookie", ownerCookie)
      .send({ name: "Stale Write", expectedUpdatedAt: ws.body.updatedAt })
      .expect(409);

    // Add member and viewer. Outsider stays locked out with 404.
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}`)
      .set("Cookie", outsiderCookie)
      .expect(404);

    // Viewer can read but cannot create projects (403); owner can.
    const viewerSignIn = await request(app.getHttpServer())
      .post("/api/v1/auth/sign-in/email")
      .set("Origin", "http://localhost:4000")
      .send({ email: viewerEmail, password })
      .expect(200);
    const vSet = viewerSignIn.headers["set-cookie"];
    const viewerAuth = (Array.isArray(vSet) ? (vSet[0] ?? "") : (vSet ?? "")).split(";")[0] ?? "";
    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", viewerAuth)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", viewerAuth)
      .send({ name: "Viewer Project" })
      .expect(403);

    // Project lifecycle: create, archive, restore, edit blocked while archived.
    const project = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Lifecycle Project", status: "ACTIVE" })
      .expect(201);
    expect(project.body.status).toBe("ACTIVE");
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/archive`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201);
    const archivedList = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .expect(200);
    expect(archivedList.body.some((p: { id: string }) => p.id === project.body.id)).toBe(false);
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${project.body.id}`)
      .set("Cookie", ownerCookie)
      .send({ name: "Nope", expectedUpdatedAt: project.body.updatedAt })
      .expect(409);
    const restored = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/restore`)
      .set("Cookie", ownerCookie)
      .send({})
      .expect(201);
    expect(restored.body.status).toBe("ACTIVE");
    expect(restored.body.archivedAt).toBeNull();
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
