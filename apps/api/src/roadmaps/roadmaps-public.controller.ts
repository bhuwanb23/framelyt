import { Controller, Get, Inject, Param } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { RoadmapPublicView } from "@onesource/shared";
import { RoadmapsExportService } from "./roadmaps-export.service.js";

/**
 * Stage 3.9.19: public read-only share view. Deliberately NO auth
 * guard — the unguessable token (looked up by SHA-256 hash) is the
 * credential; invalid/revoked/expired tokens all answer 404.
 */
@ApiTags("roadmaps-public")
@Controller()
export class RoadmapsPublicController {
  constructor(@Inject(RoadmapsExportService) private readonly exports: RoadmapsExportService) {}

  @Get("public/roadmaps/:token")
  @ApiOperation({ summary: "Public read-only roadmap view via share token (no auth)" })
  getPublicShare(@Param("token") token: string): Promise<RoadmapPublicView> {
    return this.exports.getPublicShare(token);
  }
}
