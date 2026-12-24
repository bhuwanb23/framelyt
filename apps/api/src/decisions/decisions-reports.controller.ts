import { Controller, Get, Inject, Param, Query, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { DecisionReport, PendingReviewItem } from "@onesource/shared";

interface HeaderWriter {
  setHeader(name: string, value: string): void;
}
type Response = HeaderWriter;
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { DecisionsReportsService } from "./decisions-reports.service.js";

/**
 * Stage 3.11.21 (part 2) report endpoints. JSON by default;
 * ?format=md returns a markdown download. Reports are export-only
 * artifacts derived from recorded state — never sent externally.
 */
@ApiTags("decisions-reports")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class DecisionsReportsController {
  constructor(@Inject(DecisionsReportsService) private readonly reports: DecisionsReportsService) {}

  private async respond(
    res: Response,
    report: Promise<DecisionReport>,
    format?: string,
  ): Promise<DecisionReport | string> {
    const dto = await report;
    if (format === "md") {
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="decision-report-${dto.kind.toLowerCase()}.md"`,
      );
      return this.reports.markdown(dto);
    }
    return dto;
  }

  @Get("decisions/:id/report/record")
  @ApiOperation({ summary: "Decision record report" })
  record(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param("id") decisionId: string,
    @Query("format") format?: string,
  ): Promise<DecisionReport | string> {
    return this.respond(res, this.reports.decisionRecord(req.user?.id ?? "", decisionId), format);
  }

  @Get("decisions/:id/report/comparison")
  @ApiOperation({ summary: "Alternatives comparison report" })
  comparison(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param("id") decisionId: string,
    @Query("format") format?: string,
  ): Promise<DecisionReport | string> {
    return this.respond(res, this.reports.comparison(req.user?.id ?? "", decisionId), format);
  }

  @Get("decisions/:id/report/history")
  @ApiOperation({ summary: "Decision history report" })
  history(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param("id") decisionId: string,
    @Query("format") format?: string,
  ): Promise<DecisionReport | string> {
    return this.respond(res, this.reports.history(req.user?.id ?? "", decisionId), format);
  }

  @Get("change-requests/:id/report/impact")
  @ApiOperation({ summary: "Frozen change-impact report" })
  impact(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param("id") crId: string,
    @Query("format") format?: string,
  ): Promise<DecisionReport | string> {
    return this.respond(res, this.reports.impact(req.user?.id ?? "", crId), format);
  }

  @Get("projects/:id/reports/scope-change")
  @ApiOperation({ summary: "Scope change summary from applied changes" })
  scopeChange(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param("id") projectId: string,
    @Query("format") format?: string,
  ): Promise<DecisionReport | string> {
    return this.respond(res, this.reports.scopeChange(req.user?.id ?? "", projectId), format);
  }

  @Get("projects/:id/reports/roadmap-impact")
  @ApiOperation({ summary: "Roadmap impact summary" })
  roadmapImpact(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param("id") projectId: string,
    @Query("format") format?: string,
  ): Promise<DecisionReport | string> {
    return this.respond(res, this.reports.roadmapImpact(req.user?.id ?? "", projectId), format);
  }

  @Get("projects/:id/reports/digest")
  @ApiOperation({ summary: "Decision digest for the last N days (default 7)" })
  digest(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param("id") projectId: string,
    @Query("days") days?: string,
    @Query("format") format?: string,
  ): Promise<DecisionReport | string> {
    const parsed = days !== undefined ? Number.parseInt(days, 10) : 7;
    return this.respond(
      res,
      this.reports.digest(req.user?.id ?? "", projectId, Number.isFinite(parsed) ? parsed : 7),
      format,
    );
  }

  @Get("projects/:id/decisions/pending-review")
  @ApiOperation({ summary: "Pending-review dashboard list" })
  pendingReview(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<PendingReviewItem[]> {
    return this.reports.pendingReview(req.user?.id ?? "", projectId);
  }
}
