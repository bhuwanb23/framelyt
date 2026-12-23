import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ConfigService } from "@nestjs/config";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { parseCorsOrigins } from "@onesource/config";
import { createLogger } from "@onesource/observability";
import { AppModule } from "./app.module";
import { ApiExceptionFilter } from "./common/api-exception.filter";
import {
  rateLimitMiddleware,
  requestIdMiddleware,
  secureHeadersMiddleware,
} from "./common/security.middleware";

async function bootstrap(): Promise<void> {
  // Phase 1.11: body limit. Nest 11 disables parsers only via config below;
  // we cap JSON size with the built-in Express adapter call after create.
  // bodyParser:false + explicit useBodyParser below: Nest's default 100kb parser
  // otherwise wins and the configured BODY_LIMIT never takes effect (3.10.23).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.setGlobalPrefix("api/v1", { exclude: [{ path: "auth", method: RequestMethod.ALL }] });

  const config = app.get(ConfigService);
  // 3.10.23: default raised 1mb -> 3mb so the 3.10.22 import payload cap
  // (2,000,000 chars of content) is reachable instead of dying at the parser.
  const bodyLimit = config.get<string>("BODY_LIMIT") ?? "3mb";
  // Stage 2 final check: the limit is now real. Oversize bodies fail before routing.
  app.useBodyParser("json", { limit: bodyLimit });
  app.useBodyParser("urlencoded", { limit: bodyLimit, extended: true });

  const origins = parseCorsOrigins(config.get<string>("CORS_ORIGINS") ?? "http://localhost:3000");
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || origins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed"), false);
      }
    },
    credentials: true,
    // 3.4.17: browsers hide Content-Disposition from cross-origin fetch
    // unless exposed; the web export download reads its filename.
    exposedHeaders: ["Content-Disposition"],
  });

  const windowMs = config.get<number>("RATE_LIMIT_WINDOW_MS") ?? 60000;
  const max = config.get<number>("RATE_LIMIT_MAX") ?? 300;
  const authMax = config.get<number>("AUTH_RATE_LIMIT_MAX") ?? 20;
  app.use(requestIdMiddleware());
  app.use(secureHeadersMiddleware());
  app.use(
    rateLimitMiddleware({
      windowMs,
      max,
      authMax,
      authPaths: ["/auth/sign-in", "/auth/sign-up", "/auth/signin", "/auth/signup"],
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle("Framelyt API")
    .setDescription("Framelyt PM backend API (Stage 1 foundation)")
    .setVersion("1.0")
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup("api/docs", app, document);

  const port = config.get<number>("API_PORT") ?? Number(process.env.API_PORT ?? 4000);
  const logger = createLogger(
    config.get<string>("OTEL_SERVICE_NAME") ?? "framelyt-api",
    config.get<string>("LOG_LEVEL") ?? "info",
  );
  await app.listen(port);
  logger.info({ port }, "Framelyt API listening");
}

void bootstrap();
