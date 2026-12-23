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
  attachRequirementEvidenceInputSchema,
  resolveFindingInputSchema,
  resolvePairInputSchema,
  type AttachRequirementEvidenceInput,
  type DedupeScan,
  type RequirementEvidenceItem,
  type RequirementQualityAnalysis,
  type ResolveFindingInput,
  type ResolvePairInput,
  type TraceabilityRow,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { DedupeService } from "./dedupe.service.js";
import { QualityService } from "./quality.service.js";
import { TraceabilityService } from "./traceability.service.js";

/**
 * Stage 3.8 Wave C intelligence routes: quality (3.8.9), duplicate/conflict
 * (3.8.10), evidence & traceability (3.8.12). All require auth (401) and
 * project access (outsider 404, viewer 403 on writes).
 */
@ApiTags("requirements")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class IntelligenceController {
  constructor(
    @Inject(QualityService) private readonly quality: QualityService,
    @Inject(DedupeService) private readonly dedupe: DedupeService,
    @Inject(TraceabilityService) private readonly traceability: TraceabilityService,
  ) {}

  @Post("requirements/:id/quality-analysis")
  @ApiOperation({ summary: "Run quality analysis on a requirement (member+)" })
  runQuality(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
  ): Promise<RequirementQualityAnalysis> {
    return this.quality.runQualityAnalysis(req.user?.id ?? "", entityId);
  }

  @Get("requirements/:id/quality-analyses")
  @ApiOperation({ summary: "List quality analyses for a requirement" })
  listQuality(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
  ): Promise<RequirementQualityAnalysis[]> {
    return this.quality.listQualityAnalyses(req.user?.id ?? "", entityId);
  }

  @Patch("requirements/:id/quality-analyses/:analysisId/findings/:findingId/resolve")
  @ApiOperation({ summary: "Resolve or reopen one quality finding (member+)" })
  resolveFinding(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Param("analysisId") analysisId: string,
    @Param("findingId") findingId: string,
    @Body(new ZodValidationPipe(resolveFindingInputSchema)) body: ResolveFindingInput,
  ): Promise<RequirementQualityAnalysis> {
    return this.quality.resolveFinding(
      req.user?.id ?? "",
      entityId,
      analysisId,
      findingId,
      body.resolved,
    );
  }

  @Post("projects/:id/requirements/dedupe-scan")
  @ApiOperation({ summary: "Run duplicate/conflict scan for a project (member+)" })
  runDedupe(@Req() req: AuthedRequest, @Param("id") projectId: string): Promise<DedupeScan> {
    return this.dedupe.runDedupeScan(req.user?.id ?? "", projectId);
  }

  @Get("projects/:id/requirements/dedupe")
  @ApiOperation({ summary: "Latest dedupe scan for a project" })
  latestDedupe(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<DedupeScan | null> {
    return this.dedupe.getLatestScan(req.user?.id ?? "", projectId);
  }

  @Patch("projects/:id/requirements/dedupe/:pairId/resolve")
  @ApiOperation({ summary: "Resolve one dedupe pair (member+; MERGED merges copy-forward)" })
  resolvePair(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("pairId") pairId: string,
    @Body(new ZodValidationPipe(resolvePairInputSchema)) body: ResolvePairInput,
  ): Promise<DedupeScan> {
    return this.dedupe.resolvePair(req.user?.id ?? "", projectId, pairId, body);
  }

  @Post("requirements/:id/evidence")
  @ApiOperation({ summary: "Attach evidence to a requirement (member+)" })
  attachEvidence(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Body(new ZodValidationPipe(attachRequirementEvidenceInputSchema))
    body: AttachRequirementEvidenceInput,
  ): Promise<RequirementEvidenceItem> {
    return this.traceability.attachEvidence(req.user?.id ?? "", entityId, body);
  }

  @Get("requirements/:id/evidence")
  @ApiOperation({ summary: "List evidence attached to a requirement" })
  listEvidence(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
  ): Promise<RequirementEvidenceItem[]> {
    return this.traceability.listEvidence(req.user?.id ?? "", entityId);
  }

  @Delete("requirements/:id/evidence/:refId")
  @ApiOperation({ summary: "Remove one evidence reference (member+)" })
  removeEvidence(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Param("refId") refId: string,
  ): Promise<RequirementEvidenceItem> {
    return this.traceability.removeEvidence(req.user?.id ?? "", entityId, refId);
  }

  @Get("projects/:id/requirements/traceability")
  @ApiOperation({ summary: "Traceability matrix for a project" })
  traceabilityMatrix(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<TraceabilityRow[]> {
    return this.traceability.getTraceabilityMatrix(req.user?.id ?? "", projectId);
  }
}
