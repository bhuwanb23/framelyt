// Shared harness for the split main.test.ts suites (Validation & Refactor
// Sweep S2; doc 180). The original single-file suite booted the Nest app in
// beforeAll and captured a session `cookie` in its 4th test, which 103 of the
// 106 its then read. Every sibling suite now boots through here instead and
// receives an equivalent pre-registered cookie, so moved `it` blocks stay
// byte-identical.
//
// Ordering constraint: @onesource/database constructs its PrismaClient at
// import time and Prisma resolves DATABASE_URL relative to the schema dir,
// so env defaults must be set BEFORE that module first evaluates. This
// module therefore has no static database/Nest imports: the assignments
// below run when this module evaluates (siblings import it first), and the
// app modules are pulled in via dynamic import inside bootMainTestApp().
process.env.DATABASE_URL ??= "file:./test.db";
process.env.BETTER_AUTH_SECRET ??= "test-secret-at-least-32-characters-long";

import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";

export interface MainTestHarness {
  app: NestExpressApplication;
  cookie: string;
}

export async function bootMainTestApp(): Promise<MainTestHarness> {
  const { Test } = await import("@nestjs/testing");
  const { AppModule } = await import("./app.module.js");
  const { ApiExceptionFilter } = await import("./common/api-exception.filter.js");
  const { rateLimitMiddleware, requestIdMiddleware, secureHeadersMiddleware } =
    await import("./common/security.middleware.js");

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
  // Stage 2 final check: same body limit as main.ts so tests prove it works.
  // 3.10.23: default raised to 3mb (import payload cap reachability).
  app.useBodyParser("json", { limit: process.env.BODY_LIMIT ?? "3mb" });
  app.useBodyParser("urlencoded", {
    limit: process.env.BODY_LIMIT ?? "3mb",
    extended: true,
  });
  app.setGlobalPrefix("api/v1", {
    exclude: [{ path: "auth", method: 0 }],
  });
  app.use(requestIdMiddleware());
  app.use(secureHeadersMiddleware());
  // 3.4.16 close: the 53-test suite now exceeds 1000 req/min from loopback
  // when warm, self-429ing late tests. Raise harness limits (production
  // limits live in main.ts; the 429 assertions in 3.2.14 exercise app-level
  // limiters, not this middleware).
  app.use(
    rateLimitMiddleware({ windowMs: 60000, max: 100000, authMax: 100000, authPaths: ["/auth/"] }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.init();

  // Pre-register the shared-cookie user (mirrors the original 4th test in
  // main.test.ts) so its reading the module-level `cookie` work verbatim.
  const signup = await request(app.getHttpServer())
    .post("/api/v1/auth/sign-up/email")
    .set("Origin", "http://localhost:4000")
    .send({
      name: "Integration User",
      email: `integration-${Date.now()}@example.com`,
      password: "TestPass123!",
    });
  const setCookie = signup.headers["set-cookie"];
  const raw = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
  return { app, cookie: raw.split(";")[0] ?? "" };
}
