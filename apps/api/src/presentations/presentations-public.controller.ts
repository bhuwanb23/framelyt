import { Controller, Get, Inject, Param } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { PresentationPublicBundle } from "@onesource/shared";
import { PresentationsSharingService } from "./presentations-sharing.service.js";

/**
 * Stage 3.13.21: public read-only share view. Deliberately NO
 * auth guard — the unguessable token (looked up by SHA-256
 * hash) is the credential; invalid/revoked/expired tokens all
 * answer 404. Mirrors RoadmapsPublicController.
 */
@ApiTags("presentations-public")
@Controller()
export class PresentationsPublicController {
  constructor(
    @Inject(PresentationsSharingService)
    private readonly sharing: PresentationsSharingService,
  ) {}

  @Get("shared-presentations/:token")
  @ApiOperation({ summary: "Public read-only presentation bundle via share token (no auth)" })
  getPublicBundle(@Param("token") token: string): Promise<PresentationPublicBundle> {
    return this.sharing.getPublicBundle(token);
  }
}
