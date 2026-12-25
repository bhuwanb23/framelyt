import { Controller, Get, Inject, Param, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { RealtimeService } from "./realtime.service.js";

// Stage 3.15.6: connection monitoring endpoint for the realtime gateway.

@ApiTags("collaboration-realtime")
@ApiBearerAuth()
@Controller("collaboration/realtime")
@UseGuards(AuthGuard)
export class RealtimeController {
  constructor(@Inject(RealtimeService) private readonly realtime: RealtimeService) {}

  @Get("stats")
  @ApiOperation({ summary: "Live realtime connection/room counts" })
  stats(): { connections: number; rooms: Record<string, number> } {
    return this.realtime.getStats();
  }

  @Get("presence/:artifactId")
  @ApiOperation({ summary: "Ephemeral presence snapshot for an artifact (member only)" })
  presence(@Req() req: AuthedRequest, @Param("artifactId") artifactId: string) {
    return this.realtime.getPresenceForArtifact(req.user?.id ?? "", artifactId);
  }
}
