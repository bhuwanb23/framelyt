import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  linkFindingRequestSchema,
  saveFindingsToBrainRequestSchema,
  type ImportOpportunitiesResponse,
  type LinkFindingRequestInput,
  type LinkFindingResponse,
  type SaveFindingsToBrainRequestInput,
  type SaveFindingsToBrainResponse,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { FindingBrainService } from "./brain/finding-brain.service.js";

/**
 * 3.5.17 routes: bulk save-to-brain, finding→requirement/decision links, and
 * opportunity import. The legacy single-save route stays on ResearchController
 * and delegates to the same service.
 */
@ApiTags("research")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ResearchBrainController {
  constructor(@Inject(FindingBrainService) private readonly brain: FindingBrainService) {}

  @Post("research/:id/findings/save-to-brain")
  @ApiOperation({
    summary: "3.5.17: save findings to Product Brain as DRAFT insights (deduped, with provenance)",
  })
  async saveFindings(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(saveFindingsToBrainRequestSchema))
    body: SaveFindingsToBrainRequestInput,
  ): Promise<SaveFindingsToBrainResponse> {
    return this.brain.saveFindingsToBrain(
      req.user?.id ?? "",
      id,
      body.findingIds,
      body.supersedesEntityId,
    );
  }

  @Post("research/:id/findings/:findingId/link")
  @ApiOperation({
    summary: "3.5.17: link a finding's insight to a requirement or decision (DERIVED_FROM)",
  })
  async linkFinding(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("findingId") findingId: string,
    @Body(new ZodValidationPipe(linkFindingRequestSchema))
    body: LinkFindingRequestInput,
  ): Promise<LinkFindingResponse> {
    return this.brain.linkFinding(req.user?.id ?? "", id, findingId, body);
  }

  @Post("research/:id/opportunities/import-to-brain")
  @ApiOperation({
    summary: "3.5.17: import latest opportunity analysis as DRAFT OPPORTUNITY entities",
  })
  async importOpportunities(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ImportOpportunitiesResponse> {
    return this.brain.importOpportunities(req.user?.id ?? "", id);
  }
}
