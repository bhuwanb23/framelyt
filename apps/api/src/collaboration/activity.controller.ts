import { Controller, Get, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import type { ActivityEntry } from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ActivityService } from "./activity.service.js";

// Stage 3.15.16: activity feed routes (projection over AuditEvent).

@ApiTags("collaboration-activity")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/activity")
@UseGuards(AuthGuard)
export class ActivityController {
  constructor(@Inject(ActivityService) private readonly activity: ActivityService) {}

  @Get()
  @ApiOperation({ summary: "Workspace activity feed with actor/time/entity filters" })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Query("actorId") actorId?: string,
    @Query("since") since?: string,
    @Query("until") until?: string,
    @Query("entityId") entityId?: string,
    @Query("projectId") projectId?: string,
    @Query("limit") limit?: string,
    @Query("before") before?: string,
  ): Promise<ActivityEntry[]> {
    return this.activity.listActivity(req.user?.id ?? "", workspaceId, {
      actorId: actorId || undefined,
      since: since || undefined,
      until: until || undefined,
      entityId: entityId || undefined,
      projectId: projectId || undefined,
      limit: limit ? Number(limit) : undefined,
      before: before || undefined,
    });
  }

  @Get(":entryId")
  @ApiOperation({ summary: "Single activity entry (audit navigation)" })
  detail(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("entryId") entryId: string,
  ): Promise<ActivityEntry> {
    return this.activity.getEntry(req.user?.id ?? "", workspaceId, entryId);
  }
}
