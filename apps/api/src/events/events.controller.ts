import { Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import type { OutboxEventDto } from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { EventsService } from "./events.service.js";

@ApiTags("events")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class EventsController {
  constructor(@Inject(EventsService) private readonly events: EventsService) {}

  @Get("projects/:id/events")
  @ApiOperation({ summary: "List outbox events for a project (member only)" })
  list(@Req() req: AuthedRequest, @Param("id") id: string): Promise<OutboxEventDto[]> {
    return this.events.listForProject(req.user?.id ?? "", id);
  }

  @Get("events/failed")
  @ApiOperation({ summary: "List FAILED events for a workspace (member only)" })
  failed(
    @Req() req: AuthedRequest,
    @Query("workspaceId") workspaceId: string,
  ): Promise<OutboxEventDto[]> {
    return this.events.listFailed(req.user?.id ?? "", workspaceId ?? "");
  }

  @Get("events/diagnostics")
  @ApiOperation({ summary: "Outbox counts for a workspace (member only)" })
  diagnostics(@Req() req: AuthedRequest, @Query("workspaceId") workspaceId: string) {
    return this.events.diagnostics(req.user?.id ?? "", workspaceId ?? "");
  }

  @Post("events/dispatch")
  @ApiOperation({ summary: "Run one dispatch pass now" })
  dispatch() {
    return this.events.dispatchPending(20);
  }
}
