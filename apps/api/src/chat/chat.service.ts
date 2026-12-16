import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  updateConversationSchema,
  parseJsonSafe,
  sendChatResponseSchema,
  conversationDetailSchema,
  type ChatConversationDto,
  type ConversationDetail,
  type CreateConversationInput,
  type ChatMessageDto,
  type ContextHistoryMessage,
  type ContextSourceDto,
  type SendChatRequestInput,
  type SendChatResponse,
  type UncertaintyLevel,
  type UpdateConversationInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ContextService } from "../context/context.service.js";
import { AiGatewayService } from "../ai/ai.service.js";

/**
 * Phase 3.2.1: unified chat architecture. Phase 3.2.4: Ask hardened.
 * One endpoint, three modes. ASK is built here: context (2.5) -> model -> text + sources.
 * ASK executes no tools (read-only allowlist in tools.service.ts). It cannot
 * create or edit project records.
 * PLAN arrives in 3.2.5 and AGENT in 3.2.6. Both are rejected plainly until then.
 * No second agent engine: AGENT will reuse the Stage 2 AgentService unchanged.
 */

const HISTORY_LIMIT = 40;

function uncertaintyOf(value: string): UncertaintyLevel {
  if (value === "low" || value === "medium" || value === "high") return value;
  return "high";
}

type ChatMessageRow = {
  id: string;
  conversationId: string;
  role: string;
  mode: string;
  content: string;
  runId: string | null;
  sourcesJson: string;
  planJson: string | null;
  uncertainty: string;
  blocksJson: string;
  toolCallsJson: string;
  metadataJson: string | null;
  createdAt: Date;
};

function toMessageDto(row: ChatMessageRow): ChatMessageDto {
  const sources = parseJsonSafe<ContextSourceDto[]>(row.sourcesJson, []);
  const plan = row.planJson ? parseJsonSafe<ChatMessageDto["plan"]>(row.planJson, null) : null;
  const blocks = parseJsonSafe<Record<string, unknown>[]>(row.blocksJson, []);
  const toolCalls = parseJsonSafe<Record<string, unknown>[]>(row.toolCallsJson, []);
  const metadata = row.metadataJson
    ? parseJsonSafe<Record<string, unknown> | null>(row.metadataJson, null)
    : null;
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role === "assistant" ? "assistant" : row.role === "tool" ? "tool" : "user",
    mode: row.mode === "PLAN" || row.mode === "AGENT" ? row.mode : "ASK",
    content: row.content,
    runId: row.runId,
    sources: Array.isArray(sources) ? sources : [],
    uncertainty: uncertaintyOf(row.uncertainty),
    plan: plan ?? null,
    blocks: Array.isArray(blocks) ? blocks : [],
    toolCalls: Array.isArray(toolCalls) ? toolCalls : [],
    metadata: metadata ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

type ChatConversationRow = {
  id: string;
  projectId: string;
  workspaceId: string;
  title: string;
  mode: string;
  archivedAt: Date | null;
  parentId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toConversationDto(row: ChatConversationRow, messageCount: number): ChatConversationDto {
  return {
    id: row.id,
    projectId: row.projectId,
    workspaceId: row.workspaceId,
    title: row.title,
    mode: row.mode === "PLAN" || row.mode === "AGENT" ? row.mode : "ASK",
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    parentId: row.parentId ?? null,
    messageCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  role: true,
  mode: true,
  content: true,
  runId: true,
  sourcesJson: true,
  planJson: true,
  uncertainty: true,
  blocksJson: true,
  toolCallsJson: true,
  metadataJson: true,
  createdAt: true,
} as const;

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
    if (conversation?.archivedAt) {
      throw new BadRequestException("This conversation is archived. Restore it before sending.");
    }
    if (!conversation) {
      conversation = await prisma.chatConversation.create({
        data: {
          projectId: project.id,
          workspaceId: project.workspaceId,
          title: input.title ?? input.prompt.slice(0, 80),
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
          blocksJson: JSON.stringify([{ type: "text", text: input.prompt }]),
          metadataJson: JSON.stringify({ provider: generated.provider, model: generated.model }),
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
          blocksJson: JSON.stringify([{ type: "text", text: generated.text }]),
          metadataJson: JSON.stringify({
            provider: generated.provider,
            model: generated.model,
            uncertainty,
          }),
        },
      });
      const updated = await tx.chatConversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date(), mode: "ASK" },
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
            matchedSourceCount: built.diagnostics.matchedSourceCount ?? 0,
            readOnly: true,
            provider: generated.provider,
            model: generated.model,
          }),
        },
      });
      return { userRow, assistantRow, updated };
    });

    const total = await prisma.chatMessage.count({ where: { conversationId: result.updated.id } });
    const response: SendChatResponse = {
      conversation: toConversationDto(result.updated, total),
      userMessage: toMessageDto(result.userRow),
      assistantMessage: toMessageDto(result.assistantRow),
      provider: generated.provider,
      model: generated.model,
      usage: generated.usage,
    };
    // Validated response: the acceptance gate for 3.2.1.
    return sendChatResponseSchema.parse(response);
  }

  // ---- 3.2.2 conversation management ----

  private async loadConversationForProject(userId: string, conversationId: string) {
    const conversation = await prisma.chatConversation.findUnique({
      where: { id: conversationId },
    });
    if (!conversation) throw new NotFoundException("Conversation not found");
    const { role } = await this.authz.assertProjectAccess(userId, conversation.projectId);
    return { conversation, role };
  }

  private writeAudit(
    tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
    data: {
      actorId: string;
      action: string;
      entityId: string;
      workspaceId: string;
      metadata: Record<string, unknown>;
    },
  ): Promise<unknown> {
    return tx.auditEvent.create({
      data: {
        actorId: data.actorId,
        action: data.action,
        entity: "chat_conversation",
        entityId: data.entityId,
        workspaceId: data.workspaceId,
        metadata: JSON.stringify(data.metadata),
      },
    });
  }

  async createConversation(
    userId: string,
    input: CreateConversationInput,
  ): Promise<ChatConversationDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, input.projectId);
    this.authz.assertRole(role, "member", "create conversations");
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.chatConversation.create({
        data: {
          projectId: project.id,
          workspaceId: project.workspaceId,
          title: input.title ?? "New chat",
          createdBy: userId,
        },
      });
      await this.writeAudit(tx, {
        actorId: userId,
        action: "chat.conversation.created",
        entityId: row.id,
        workspaceId: project.workspaceId,
        metadata: { projectId: project.id },
      });
      return row;
    });
    return toConversationDto(created, 0);
  }

  async listConversations(
    userId: string,
    projectId: string,
    options: { limit?: number; archived?: boolean; q?: string },
  ): Promise<ChatConversationDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 20) || 20));
    const query = (options.q ?? "").trim();
    const where: Record<string, unknown> = { projectId };
    if (options.archived) {
      where.archivedAt = { not: null };
    } else {
      where.archivedAt = null;
    }
    if (query) {
      where.OR = [
        { title: { contains: query } },
        { messages: { some: { content: { contains: query } } } },
      ];
    }
    const rows = await prisma.chatConversation.findMany({
      where: where as never,
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      take: limit,
    });
    const counts = await prisma.chatMessage.groupBy({
      by: ["conversationId"],
      where: { conversationId: { in: rows.map((row) => row.id) } },
      _count: { _all: true },
    });
    const countById = new Map(counts.map((row) => [row.conversationId, row._count._all]));
    return rows.map((row) => toConversationDto(row, countById.get(row.id) ?? 0));
  }

  async getConversation(userId: string, conversationId: string): Promise<ConversationDetail> {
    const { conversation } = await this.loadConversationForProject(userId, conversationId);
    const rows = await prisma.chatMessage.findMany({
      where: { conversationId: conversation.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 200,
      select: MESSAGE_SELECT,
    });
    return conversationDetailSchema.parse({
      conversation: toConversationDto(conversation, rows.length),
      messages: rows.map(toMessageDto),
    });
  }

  async listMessages(
    userId: string,
    conversationId: string,
    options: { limit?: number },
  ): Promise<ChatMessageDto[]> {
    const { conversation } = await this.loadConversationForProject(userId, conversationId);
    const limit = Math.min(200, Math.max(1, Math.floor(options.limit ?? 200) || 200));
    const rows = await prisma.chatMessage.findMany({
      where: { conversationId: conversation.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit,
      select: MESSAGE_SELECT,
    });
    return rows.map(toMessageDto);
  }

  async updateConversation(
    userId: string,
    conversationId: string,
    input: UpdateConversationInput,
  ): Promise<ChatConversationDto> {
    const { conversation, role } = await this.loadConversationForProject(userId, conversationId);
    this.authz.assertRole(role, "member", "rename or archive conversations");
    const parsed = updateConversationSchema.parse(input);
    const data: { title?: string; archivedAt?: Date | null } = {};
    let action = "chat.conversation.renamed";
    if (parsed.title !== undefined) data.title = parsed.title;
    if (parsed.archived !== undefined) {
      data.archivedAt = parsed.archived ? new Date() : null;
      action = parsed.archived ? "chat.conversation.archived" : "chat.conversation.restored";
    }
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.chatConversation.update({ where: { id: conversation.id }, data });
      await this.writeAudit(tx, {
        actorId: userId,
        action,
        entityId: row.id,
        workspaceId: row.workspaceId,
        metadata: { projectId: row.projectId },
      });
      return row;
    });
    const count = await prisma.chatMessage.count({ where: { conversationId: updated.id } });
    return toConversationDto(updated, count);
  }

  async deleteConversation(
    userId: string,
    conversationId: string,
  ): Promise<{ id: string; deleted: true }> {
    const { conversation, role } = await this.loadConversationForProject(userId, conversationId);
    this.authz.assertRole(role, "member", "delete conversations");
    await prisma.$transaction(async (tx) => {
      await this.writeAudit(tx, {
        actorId: userId,
        action: "chat.conversation.deleted",
        entityId: conversation.id,
        workspaceId: conversation.workspaceId,
        metadata: { projectId: conversation.projectId },
      });
      await tx.chatConversation.delete({ where: { id: conversation.id } });
    });
    return { id: conversation.id, deleted: true };
  }

  /** POST /conversations/:id/messages. Same ASK handler as /projects/:id/chat. */
  async sendToConversation(
    userId: string,
    conversationId: string,
    input: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    const { conversation, role } = await this.loadConversationForProject(userId, conversationId);
    this.authz.assertRole(role, "member", "send chat messages");
    if (conversation.archivedAt) {
      throw new BadRequestException("This conversation is archived. Restore it before sending.");
    }
    return this.send(userId, conversation.projectId, { ...input, conversationId: conversation.id });
  }
}
