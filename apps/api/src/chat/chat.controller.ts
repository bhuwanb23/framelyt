import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createConversationSchema,
  sendChatRequestSchema,
  updateConversationSchema,
  updatePlanRequestSchema,
  type AgentRunDto,
  type ChatConversationDto,
  type ChatMessageDto,
  type ConversationDetail,
  type CreateConversationInput,
  type SendChatRequestInput,
  type SendChatResponse,
  type UpdateConversationInput,
  type UpdatePlanRequestInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ChatService } from "./chat.service.js";

function limitOf(raw?: string): number | undefined {
  if (!raw) return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? Math.floor(num) : undefined;
}

@ApiTags("chat")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  @Post("projects/:id/chat")
  @ApiOperation({ summary: "Send a chat message. ASK mode (member+) " })
  send(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(sendChatRequestSchema)) body: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    return this.chat.send(req.user?.id ?? "", id, body);
  }

  @Post("conversations")
  @ApiOperation({ summary: "Create an empty conversation in a project (member+) " })
  create(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(createConversationSchema)) body: CreateConversationInput,
  ): Promise<ChatConversationDto> {
    return this.chat.createConversation(req.user?.id ?? "", body);
  }

  @Get("projects/:id/conversations")
  @ApiOperation({ summary: "List conversations of a project, newest updated first " })
  list(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Query("limit") limit?: string,
    @Query("archived") archived?: string,
    @Query("q") q?: string,
  ): Promise<ChatConversationDto[]> {
    return this.chat.listConversations(req.user?.id ?? "", id, {
      limit: limitOf(limit),
      archived: archived === "true",
      q,
    });
  }

  @Get("conversations/:id")
  @ApiOperation({ summary: "Load one conversation with its messages (resume path) " })
  detail(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ConversationDetail> {
    return this.chat.getConversation(req.user?.id ?? "", id);
  }

  @Get("conversations/:id/messages")
  @ApiOperation({ summary: "List messages of a conversation, chronological " })
  messages(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Query("limit") limit?: string,
  ): Promise<ChatMessageDto[]> {
    return this.chat.listMessages(req.user?.id ?? "", id, { limit: limitOf(limit) });
  }

  @Post("conversations/:id/messages")
  @ApiOperation({
    summary: "Send a message to a conversation (same ASK handler as /projects/:id/chat) ",
  })
  sendToConversation(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(sendChatRequestSchema)) body: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    return this.chat.sendToConversation(req.user?.id ?? "", id, body);
  }

  // 3.2.5: Plan Mode actions. Edit, approve, or discard a stored plan.
  @Patch("messages/:id/plan")
  @ApiOperation({ summary: "Edit a stored plan. Sets status back to PROPOSED (member+) " })
  updatePlan(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updatePlanRequestSchema)) body: UpdatePlanRequestInput,
  ): Promise<ChatMessageDto> {
    return this.chat.updatePlan(req.user?.id ?? "", id, body);
  }

  @Post("messages/:id/plan/approve")
  @ApiOperation({ summary: "Approve a stored plan (member+) " })
  approvePlan(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ChatMessageDto> {
    return this.chat.approvePlan(req.user?.id ?? "", id);
  }

  @Post("messages/:id/plan/discard")
  @ApiOperation({ summary: "Discard a stored plan. Nothing runs (member+) " })
  discardPlan(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ChatMessageDto> {
    return this.chat.discardPlan(req.user?.id ?? "", id);
  }

  @Post("messages/:id/plan/execute")
  @ApiOperation({ summary: "Convert an approved plan into an Agent run (member+) " })
  executePlan(@Req() req: AuthedRequest, @Param("id") id: string): Promise<AgentRunDto> {
    return this.chat.executePlan(req.user?.id ?? "", id);
  }

  @Patch("conversations/:id")
  @ApiOperation({ summary: "Rename, archive, or restore a conversation (member+) " })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateConversationSchema)) body: UpdateConversationInput,
  ): Promise<ChatConversationDto> {
    return this.chat.updateConversation(req.user?.id ?? "", id, body);
  }

  @Delete("conversations/:id")
  @ApiOperation({ summary: "Delete a conversation and its messages (member+) " })
  remove(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<{ id: string; deleted: true }> {
    return this.chat.deleteConversation(req.user?.id ?? "", id);
  }
}
