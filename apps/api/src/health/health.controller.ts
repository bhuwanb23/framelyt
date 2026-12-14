import { Controller, Get } from "@nestjs/common";
import { ApiTags, ApiOperation } from "@nestjs/swagger";
import { prisma } from "@onesource/database";
import { getRedisStatus } from "../jobs/jobs.service";

@ApiTags("health")
@Controller("health")
export class HealthController {
  /** Liveness: the process is running. */
  @Get("live")
  @ApiOperation({ summary: "Liveness check" })
  live(): { status: string; timestamp: string } {
    return { status: "ok", timestamp: new Date().toISOString() };
  }

  /** Readiness: process plus database. */
  @Get("ready")
  @ApiOperation({ summary: "Readiness check" })
  async ready(): Promise<{ status: string; checks: Record<string, string>; timestamp: string }> {
    let db = "ok";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      db = "error";
    }
    return {
      status: db === "ok" ? "ok" : "degraded",
      checks: { api: "ok", database: db },
      timestamp: new Date().toISOString(),
    };
  }

  /** 1.12.5: diagnostics without secrets. Shows service states only. */
  @Get("diagnostics")
  @ApiOperation({ summary: "Service diagnostics (no secrets)" })
  async diagnostics(): Promise<{
    status: string;
    checks: Record<string, string>;
    queue: string;
    timestamp: string;
  }> {
    let db = "ok";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      db = "error";
    }
    const redis = await getRedisStatus().catch(() => "error" as const);
    return {
      status: db === "ok" ? "ok" : "degraded",
      checks: { api: "ok", database: db, redis },
      queue: redis === "ok" ? "bullmq" : "in-process fallback",
      timestamp: new Date().toISOString(),
    };
  }
}
