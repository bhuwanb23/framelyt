import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  generateResearchReportRequestSchema,
  type GenerateResearchReportRequestInput,
  type ResearchReportDto,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ResearchReportService } from "./synthesis/report.service.js";

/**
 * 3.5.16: synthesis report routes. `:id` is the research session id.
 * Auth (401) and project access (outsider 404, viewer 403 on writes) are
 * enforced in the service, like every other research route.
 */
@ApiTags("research")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ResearchReportsController {
  constructor(@Inject(ResearchReportService) private readonly reports: ResearchReportService) {}

  @Post("research/:id/reports")
  @ApiOperation({ summary: "3.5.16: synthesize a report document from a completed investigation" })
  async generateReport(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateResearchReportRequestSchema))
    body: GenerateResearchReportRequestInput,
  ): Promise<ResearchReportDto> {
    return this.reports.generateReport(req.user?.id ?? "", id, body);
  }

  @Get("research/:id/reports")
  @ApiOperation({ summary: "3.5.16: list synthesis reports for a session" })
  async listReports(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ResearchReportDto[]> {
    return this.reports.listReports(req.user?.id ?? "", id);
  }

  @Get("research/:id/reports/:reportId")
  @ApiOperation({ summary: "3.5.16: read one synthesis report" })
  async getReport(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("reportId") reportId: string,
  ): Promise<ResearchReportDto> {
    return this.reports.getReport(req.user?.id ?? "", id, reportId);
  }
}
