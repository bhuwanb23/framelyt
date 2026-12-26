import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  acceptInvitationSchema,
  createInvitationSchema,
  type AcceptInvitationInput,
  type CreateInvitationInput,
  type InvitationDto,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import {
  InvitationsService,
  type AcceptInvitationResult,
  type CreateInvitationResult,
} from "./invitations.service.js";

// Stage 3.15.4: Invitations & Onboarding.
// Management routes live under the workspace; accept/decline/preview are
// token-based so onboarding works before membership exists (auth still
// required — the invited email must match the signed-in user).

@ApiTags("collaboration-invitations")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/invitations")
@UseGuards(AuthGuard)
export class InvitationsController {
  constructor(
    @Inject(InvitationsService)
    private readonly invitations: InvitationsService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Create an invitation (member.invite required)" })
  create(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(createInvitationSchema))
    body: CreateInvitationInput,
  ): Promise<CreateInvitationResult> {
    return this.invitations.createInvitation(req.user?.id ?? "", workspaceId, body);
  }

  @Get()
  @ApiOperation({ summary: "List invitations in a workspace" })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
  ): Promise<InvitationDto[]> {
    return this.invitations.listInvitations(req.user?.id ?? "", workspaceId);
  }

  @Post(":invitationId/resend")
  @ApiOperation({ summary: "Resend: rotates token and extends expiry" })
  resend(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("invitationId") invitationId: string,
  ): Promise<CreateInvitationResult> {
    return this.invitations.resendInvitation(req.user?.id ?? "", workspaceId, invitationId);
  }

  @Post(":invitationId/revoke")
  @ApiOperation({ summary: "Revoke a pending invitation" })
  revoke(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("invitationId") invitationId: string,
  ): Promise<InvitationDto> {
    return this.invitations.revokeInvitation(req.user?.id ?? "", workspaceId, invitationId);
  }
}

@ApiTags("collaboration-invitations")
@ApiBearerAuth()
@Controller("invitations")
@UseGuards(AuthGuard)
export class InvitationAcceptController {
  constructor(
    @Inject(InvitationsService)
    private readonly invitations: InvitationsService,
  ) {}

  @Get("preview")
  @ApiOperation({ summary: "Sanitized invitation preview by token (no consume)" })
  preview(@Query("token") token: string) {
    return this.invitations.previewInvitation(token ?? "");
  }

  @Post("accept")
  @ApiOperation({ summary: "Accept an invitation by token (single-use)" })
  accept(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(acceptInvitationSchema))
    body: AcceptInvitationInput,
  ): Promise<AcceptInvitationResult> {
    return this.invitations.acceptInvitation(req.user?.id ?? "", body.token);
  }

  @Post("decline")
  @ApiOperation({ summary: "Decline an invitation by token" })
  decline(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(acceptInvitationSchema))
    body: AcceptInvitationInput,
  ): Promise<InvitationDto> {
    return this.invitations.declineInvitation(req.user?.id ?? "", body.token);
  }
}
