import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  approveApprovalSchema,
  createApprovalSchema,
  decisionNoteSchema,
  type ApprovalDto,
  type ApprovalHistoryEventDto,
  type ApproveApprovalInput,
  type CreateApprovalInput,
  type DecisionNoteInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ApprovalsService } from "./approvals.service.js";

@ApiTags("approvals")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ApprovalsController {
  constructor(@Inject(ApprovalsService) private readonly approvals: ApprovalsService) {}

  @Post("projects/:id/approvals")
  @ApiOperation({ summary: "Propose a change as DRAFT (member only)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createApprovalSchema)) body: CreateApprovalInput,
  ): Promise<ApprovalDto> {
    return this.approvals.createDraft(req.user?.id ?? "", id, body);
  }

  @Get("projects/:id/approvals")
  @ApiOperation({ summary: "List approval requests for a project (member only)" })
  list(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ApprovalDto[]> {
    return this.approvals.listForProject(req.user?.id ?? "", id);
  }

  @Get("approvals/:id")
  @ApiOperation({ summary: "Get one approval request with before/after preview (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ApprovalDto> {
    return this.approvals.getApproval(req.user?.id ?? "", id);
  }

  @Get("approvals/:id/history")
  @ApiOperation({ summary: "Audit-trail timeline for one approval request (member only)" })
  history(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ApprovalHistoryEventDto[]> {
    return this.approvals.approvalHistory(req.user?.id ?? "", id);
  }

  @Post("approvals/:id/submit")
  @ApiOperation({ summary: "Submit a DRAFT request for review" })
  submit(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ApprovalDto> {
    return this.approvals.submit(req.user?.id ?? "", id);
  }

  @Post("approvals/:id/approve")
  @ApiOperation({ summary: "Approve and apply a request (owner/admin only)" })
  approve(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(approveApprovalSchema)) body: ApproveApprovalInput,
  ): Promise<ApprovalDto> {
    return this.approvals.approve(req.user?.id ?? "", id, body);
  }

  @Post("approvals/:id/apply")
  @ApiOperation({ summary: "Retry applying an APPROVED request (owner/admin only)" })
  apply(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ApprovalDto> {
    return this.approvals.apply(req.user?.id ?? "", id);
  }

  @Post("approvals/:id/reject")
  @ApiOperation({ summary: "Reject a request (owner/admin only)" })
  reject(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(decisionNoteSchema)) body: DecisionNoteInput,
  ): Promise<ApprovalDto> {
    return this.approvals.reject(req.user?.id ?? "", id, body);
  }

  @Post("approvals/:id/request-revision")
  @ApiOperation({ summary: "Send a request back to DRAFT for revision (owner/admin only)" })
  requestRevision(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(decisionNoteSchema)) body: DecisionNoteInput,
  ): Promise<ApprovalDto> {
    return this.approvals.requestRevision(req.user?.id ?? "", id, body);
  }

  @Post("approvals/:id/cancel")
  @ApiOperation({ summary: "Cancel a request (requester only)" })
  cancel(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(decisionNoteSchema)) body: DecisionNoteInput,
  ): Promise<ApprovalDto> {
    return this.approvals.cancel(req.user?.id ?? "", id, body);
  }
}
