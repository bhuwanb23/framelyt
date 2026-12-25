import { Controller, Get, Inject, Param, Patch, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import type { MentionDto, MemberSuggestionDto } from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { MentionsService } from "./mentions.service.js";

// Stage 3.15.12: mention suggestions + personal mention history,
// scoped to a workspace (outsiders get 404 via workspace access).

@ApiTags("collaboration-mentions")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/mentions")
@UseGuards(AuthGuard)
export class MentionsController {
  constructor(@Inject(MentionsService) private readonly mentions: MentionsService) {}

  @Get("suggestions")
  @ApiOperation({ summary: "Permission-aware member suggestions for @mentions" })
  suggestions(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Query("q") q: string,
  ): Promise<MemberSuggestionDto[]> {
    return this.mentions.suggestions(req.user?.id ?? "", workspaceId, q ?? "");
  }

  @Get()
  @ApiOperation({ summary: "My mention history in this workspace" })
  listMine(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Query("unreadOnly") unreadOnly: string,
  ): Promise<MentionDto[]> {
    return this.mentions.listMine(req.user?.id ?? "", workspaceId, unreadOnly === "true");
  }

  @Patch(":mentionId/read")
  @ApiOperation({ summary: "Mark one of my mentions read" })
  markRead(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("mentionId") mentionId: string,
  ): Promise<MentionDto> {
    return this.mentions.markRead(req.user?.id ?? "", workspaceId, mentionId);
  }
}
