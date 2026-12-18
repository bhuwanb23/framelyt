import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createResearchMonitorRequestSchema,
  updateResearchMonitorRequestSchema,
  type CheckResearchMonitorResponse,
  type CreateResearchMonitorRequestInput,
  type ResearchMonitorDto,
  type UpdateResearchMonitorRequestInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ResearchMonitorService } from "./monitoring/monitor.service.js";

/** 3.5.19 monitor routes. `:id` is the session id, `:monitorId` the monitor. */
@ApiTags("research")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ResearchMonitorsController {
  constructor(@Inject(ResearchMonitorService) private readonly monitors: ResearchMonitorService) {}

  @Post("research/:id/monitors")
  @ApiOperation({ summary: "3.5.19: create a bounded continuous monitor for this session" })
  async createMonitor(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createResearchMonitorRequestSchema))
    body: CreateResearchMonitorRequestInput,
  ): Promise<ResearchMonitorDto> {
    return this.monitors.createMonitor(req.user?.id ?? "", id, body);
  }

  @Get("research/:id/monitors")
  @ApiOperation({ summary: "3.5.19: list monitors for a session" })
  async listMonitors(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ResearchMonitorDto[]> {
    return this.monitors.listMonitors(req.user?.id ?? "", id);
  }

  @Patch("research/:id/monitors/:monitorId")
  @ApiOperation({ summary: "3.5.19: update a monitor (including pause/resume via enabled)" })
  async updateMonitor(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("monitorId") monitorId: string,
    @Body(new ZodValidationPipe(updateResearchMonitorRequestSchema))
    body: UpdateResearchMonitorRequestInput,
  ): Promise<ResearchMonitorDto> {
    return this.monitors.updateMonitor(req.user?.id ?? "", id, monitorId, body);
  }

  @Delete("research/:id/monitors/:monitorId")
  @ApiOperation({ summary: "3.5.19: delete a monitor" })
  async deleteMonitor(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("monitorId") monitorId: string,
  ): Promise<{ deleted: true }> {
    await this.monitors.deleteMonitor(req.user?.id ?? "", id, monitorId);
    return { deleted: true };
  }

  @Post("research/:id/monitors/:monitorId/check")
  @ApiOperation({ summary: "3.5.19: run one monitor check now (freshness vs captured sources)" })
  async checkMonitor(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("monitorId") monitorId: string,
  ): Promise<CheckResearchMonitorResponse> {
    return this.monitors.checkNow(req.user?.id ?? "", id, monitorId);
  }
}
