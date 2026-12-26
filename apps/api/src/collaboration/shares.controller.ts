import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createGuestAccessSchema,
  createShareLinkSchema,
  type CreateGuestAccessInput,
  type CreateShareLinkInput,
  type GuestAccessDto,
  type ShareLinkDto,
  type SharedResourceDto,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { SharesService } from "./shares.service.js";

// Stage 3.15.19: share-link + guest management (authenticated) and the
// public token preview (unauthenticated, access-logged).

@ApiTags("collaboration-sharing")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/shares")
@UseGuards(AuthGuard)
export class SharesController {
  constructor(@Inject(SharesService) private readonly shares: SharesService) {}

  @Post()
  @ApiOperation({ summary: "Create a read-only share link (token returned once)" })
  create(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(createShareLinkSchema)) body: CreateShareLinkInput,
  ): Promise<{ share: ShareLinkDto; token: string }> {
    return this.shares.createShareLink(req.user?.id ?? "", workspaceId, body);
  }

  @Get()
  @ApiOperation({ summary: "List share links in the workspace" })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
  ): Promise<ShareLinkDto[]> {
    return this.shares.listShareLinks(req.user?.id ?? "", workspaceId);
  }

  @Delete(":shareId")
  @ApiOperation({ summary: "Revoke a share link (stops working immediately)" })
  revoke(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("shareId") shareId: string,
  ): Promise<ShareLinkDto> {
    return this.shares.revokeShareLink(req.user?.id ?? "", workspaceId, shareId);
  }
}

@ApiTags("collaboration-guests")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/guests")
@UseGuards(AuthGuard)
export class GuestsController {
  constructor(@Inject(SharesService) private readonly shares: SharesService) {}

  @Post()
  @ApiOperation({ summary: "Grant a user resource-scoped guest access (READ|COMMENT)" })
  create(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(createGuestAccessSchema)) body: CreateGuestAccessInput,
  ): Promise<GuestAccessDto> {
    return this.shares.createGuestAccess(req.user?.id ?? "", workspaceId, body);
  }

  @Get()
  @ApiOperation({ summary: "List guest accesses in the workspace" })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
  ): Promise<GuestAccessDto[]> {
    return this.shares.listGuestAccesses(req.user?.id ?? "", workspaceId);
  }

  @Delete(":accessId")
  @ApiOperation({ summary: "Revoke a guest access (stops working immediately)" })
  revoke(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("accessId") accessId: string,
  ): Promise<GuestAccessDto> {
    return this.shares.revokeGuestAccess(req.user?.id ?? "", workspaceId, accessId);
  }
}

@ApiTags("shared-resources")
@Controller("share")
export class PublicShareController {
  constructor(@Inject(SharesService) private readonly shares: SharesService) {}

  @Get(":token")
  @ApiOperation({ summary: "Public read-only preview of a shared resource (access-logged)" })
  preview(
    @Req() req: { ip?: string; headers?: Record<string, string | string[] | undefined> },
    @Param("token") token: string,
  ): Promise<SharedResourceDto> {
    const ua = req.headers?.["user-agent"];
    return this.shares.previewByToken(token, {
      ip: req.ip,
      userAgent: Array.isArray(ua) ? ua[0] : ua,
    });
  }
}
