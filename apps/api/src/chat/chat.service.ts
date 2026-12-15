import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  sendChatResponseSchema,
  type ChatMessageDto,
  type ContextHistoryMessage,
  type ContextSourceDto,
  type SendChatRequestInput,
  type SendChatResponse,
  type UncertaintyLevel,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ContextService } from "../context/context.service.js";
import { AiGatewayService } from "../ai/ai.service.js";

/**
 * Phase 3.2.1: unified chat architecture.
 * One endpoint, three modes. ASK is built here: context (2.5) -> model -> text + sources.
 * PLAN arrives in 3.2.5 and AGENT in 3.2.6. Both are rejected plainly until then.
 * No second agent engine: AGENT will reuse the Stage 2 AgentService unchanged.
 */

const HISTORY_LIMIT = 40;

function uncertaintyOf(value: string): UncertaintyLevel {
  if (value === "low" || value === "medium" || value === "high") return value;
  return "high";
}

function toMessageDto(row: {
  id: string;
  conversationId: string;
  role: string;
  mode: string;
  content: string;
  runId: string | null;
  sourcesJson: string;
  planJson: string | null;
  uncertainty: string;
  createdAt: Date;
}): ChatMessageDto {
  const sources = parseJsonSafe<ContextSourceDto[]>(row.sourcesJson, []);
  const plan = row.planJson ? parseJsonSafe<ChatMessageDto["plan"]>(row.planJson, null) : null;
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role === "assistant" ? "assistant" : "user",
    mode: row.mode === "PLAN" || row.mode === "AGENT" ? row.mode : "ASK",
    content: row.content,
    runId: row.runId,
    sources: Array.isArray(sources) ? sources : [],
    uncertainty: uncertaintyOf(row.uncertainty),
    plan: plan ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ContextService) private readonly context: ContextService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  async send(
    userId: string,
    projectId: string,
    input: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    // Access first: outsider 404, then member+ for sends (viewer 403).
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "send chat messages");

    // Mode routing. Only ASK exists in 3.2.1; refuse the rest plainly.
    if (input.mode === "PLAN") {
      throw new BadRequestException("Plan mode arrives in subphase 3.2.5. Use ASK for now.");
    }
    if (input.mode === "AGENT") {
      throw new BadRequestException("Agent mode arrives in subphase 3.2.6. Use ASK for now.");
    }

    // Resolve conversation. A foreign id must look like nothing exists (404).
    let conversation = input.conversationId
      ? await prisma.chatConversation.findUnique({ where: { id: input.conversationId } })
      : null;
    if (input.conversationId && (!conversation || conversation.projectId !== project.id)) {
      throw new NotFoundException("Conversation not found");
    }
    if (!conversation) {
      conversation = await prisma.chatConversation.create({
        data: {
          projectId: project.id,
          workspaceId: project.workspaceId,
          title: input.prompt.slice(0, 80),
          createdBy: userId,
        },
      });
    }

    // History: stored turns win when continuing a conversation.
    let history: ContextHistoryMessage[] = input.history ?? [];
    if (input.conversationId) {
      const rows = await prisma.chatMessage.findMany({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: "asc" },
        take: HISTORY_LIMIT,
        select: { role: true, content: true },
      });
      if (rows.length > 0) {
        history = rows.map((row) => ({
          role: row.role === "assistant" ? "assistant" : "user",
          content: row.content,
        }));
      }
    }

    // AI Context Engine (2.5), reused as-is. It writes its own context.built audit row.
    const built = await this.context.buildContext(userId, project.id, {
      prompt: input.prompt,
      selectedEntityIds: input.selectedEntityIds,
      selectedArtifactId: input.selectedArtifactId,
      history,
    });
    const uncertainty = built.diagnostics.uncertaintyLevel;

    // Model Gateway, reused as-is. Test provider when no key is set.
    const generated = await this.ai.generate({
      messages: [
        { role: "system", content: built.systemPrompt },
        { role: "user", content: built.userPrompt },
      ],
    });

    // Persist both turns in one transaction. Sources and uncertainty ride on the assistant row.
    const result = await prisma.$transaction(async (tx) => {
      const userRow = await tx.chatMessage.create({
        data: {
          conversationId: conversation.id,
          role: "user",
          mode: "ASK",
          content: input.prompt,
          sourcesJson: "[]",
          uncertainty,
        },
      });
      const assistantRow = await tx.chatMessage.create({
        data: {
          conversationId: conversation.id,
          role: "assistant",
          mode: "ASK",
          content: generated.text,
          sourcesJson: JSON.stringify(built.sources),
          uncertainty,
        },
      });
      const updated = await tx.chatConversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date() },
      });
      await tx.auditEvent.create({
        data: {
          actorId: userId,
          action: "chat.sent",
          entity: "project",
          entityId: project.id,
          workspaceId: project.workspaceId,
          metadata: JSON.stringify({
            mode: "ASK",
            conversationId: conversation.id,
            uncertainty,
            provider: generated.provider,
            model: generated.model,
          }),
        },
      });
      return { userRow, assistantRow, updated };
    });

    const response: SendChatResponse = {
      conversation: {
        id: result.updated.id,
        projectId: result.updated.projectId,
        workspaceId: result.updated.workspaceId,
        title: result.updated.title,
        createdAt: result.updated.createdAt.toISOString(),
        updatedAt: result.updated.updatedAt.toISOString(),
      },
      userMessage: toMessageDto(result.userRow),
      assistantMessage: toMessageDto(result.assistantRow),
      provider: generated.provider,
      model: generated.model,
      usage: generated.usage,
    };
    // Validated response: the acceptance gate for this subphase.
    return sendChatResponseSchema.parse(response);
  }
}
