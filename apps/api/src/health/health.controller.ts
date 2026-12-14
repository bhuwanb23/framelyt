import { Controller, Get } from "@nestjs/common";
import { ApiTags, ApiOperation } from "@nestjs/swagger";

@ApiTags("health")
@Controller("health")
export class HealthController {
  /** Liveness: the process is running. */
  @Get("live")
  @ApiOperation({ summary: "Liveness check" })
  live(): { status: string; timestamp: string } {
    return { status: "ok", timestamp: new Date().toISOString() };
  }

  /** Readiness: critical dependencies are available. Stage 1: process-level checks only. */
  @Get("ready")
  @ApiOperation({ summary: "Readiness check" })
  ready(): { status: string; checks: Record<string, string>; timestamp: string } {
    return {
      status: "ok",
      checks: { api: "ok" },
      timestamp: new Date().toISOString(),
    };
  }
}
