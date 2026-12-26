import { Controller, Get, Inject, Param, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import type { TeamDashboard } from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { DashboardsService } from "./dashboards.service.js";

// Stage 3.15.20: team dashboard summary endpoint.

@ApiTags("collaboration-dashboards")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/dashboards")
@UseGuards(AuthGuard)
export class DashboardsController {
  constructor(@Inject(DashboardsService) private readonly dashboards: DashboardsService) {}

  @Get("summary")
  @ApiOperation({ summary: "Team dashboard bundle (my tasks, reviews, blockers, activity)" })
  summary(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
  ): Promise<TeamDashboard> {
    return this.dashboards.summary(req.user?.id ?? "", workspaceId);
  }
}
