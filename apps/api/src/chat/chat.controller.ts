import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  MessageEvent,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Sse,
  UseGuards,
} from "@nestjs/common";
import type { Observable } from "rxjs";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createConversationSchema,
  inspectContextRequestSchema,
  sendChatRequestSchema,
  updateConversationSchema,
  updatePlanRequestSchema,
  type AgentRunDto,
  type ChatContextSummaryDto,
  type ChatConversationDto,
  type ChatStreamCancelDto,
  type ChatMessageDto,
  type ConversationDetail,
  type ConversationMemoryDto,
  type CreateConversationInput,
  type DeleteConversationMemoryDto,
  type InspectContextRequestInput,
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

  // 3.2.9: start a streaming turn. Returns the placeholder pair immediately;
  // generation continues in the background and is followed over SSE below.
  @Post("projects/:id/chat/stream")
  @ApiOperation({ summary: "Start a streaming chat turn (member+) " })
  startStream(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(sendChatRequestSchema)) body: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    return this.chat.startStream(req.user?.id ?? "", id, body);
  }

  // 3.2.9: replay + follow persisted stream events. ?after=<seq> resumes.
  @Sse("projects/:id/chat/messages/:messageId/stream")
  @ApiOperation({ summary: "Stream persisted chat events for one assistant message " })
  streamEvents(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("messageId") messageId: string,
    @Query("after") after?: string,
  ): Promise<Observable<MessageEvent>> {
    const seq =
      after !== undefined && Number.isFinite(Number(after)) ? Math.floor(Number(after)) : 0;
    return this.chat.streamEvents(req.user?.id ?? "", id, messageId, Math.max(0, seq));
  }

  // 3.2.9: cancel an in-flight generation (partial text is kept).
  @Post("projects/:id/chat/messages/:messageId/cancel")
  @ApiOperation({ summary: "Cancel a streaming chat turn (member+) " })
  cancelStream(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("messageId") messageId: string,
  ): Promise<ChatStreamCancelDto> {
    return this.chat.cancelStream(req.user?.id ?? "", id, messageId);
  }

  // 3.2.7: pre-send context inspection. No model call, nothing persisted.
  @Post("projects/:id/chat/context-preview")
  @ApiOperation({ summary: "Preview the context a send would use (project members) " })
  previewContext(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(inspectContextRequestSchema)) body: InspectContextRequestInput,
  ): Promise<ChatContextSummaryDto> {
    return this.chat.previewContext(req.user?.id ?? "", id, body);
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

  @Get("conversations/:id/memory")
  @ApiOperation({ summary: "Conversation memory diagnostics (3.2.12, member only)" })
  memory(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ConversationMemoryDto> {
    return this.chat.getConversationMemory(req.user?.id ?? "", id);
  }

  @Post("conversations/:id/memory/refresh")
  @ApiOperation({ summary: "Recompute the conversation summary from stored messages" })
  refreshMemory(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ConversationMemoryDto> {
    return this.chat.refreshConversationMemory(req.user?.id ?? "", id);
  }

  @Delete("conversations/:id/memory")
  @ApiOperation({ summary: "Delete conversation memory (recent-history-only context)" })
  deleteMemory(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<DeleteConversationMemoryDto> {
    return this.chat.deleteConversationMemory(req.user?.id ?? "", id);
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
