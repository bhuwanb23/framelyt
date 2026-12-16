import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  updateConversationSchema,
  parseJsonSafe,
  sendChatResponseSchema,
  conversationDetailSchema,
  chatPlanSchema,
  toolNameSchema,
  type ChatConversationDto,
  type ChatPlan,
  type ChatPlanStatus,
  type ConversationDetail,
  type CreateConversationInput,
  type ChatMessageDto,
  type ContextHistoryMessage,
  type ContextSourceDto,
  type SendChatRequestInput,
  type SendChatResponse,
  type UncertaintyLevel,
  type UpdateConversationInput,
  type UpdatePlanRequestInput,
  type AgentStep,
  type AgentRunDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ContextService } from "../context/context.service.js";
import { AiGatewayService } from "../ai/ai.service.js";
import { AgentService } from "../agent/agent.service.js";

/**
 * Phase 3.2.1: unified chat architecture. Phase 3.2.4: Ask hardened.
 * One endpoint, three modes. ASK is built here: context (2.5) -> model -> text + sources.
 * ASK executes no tools (read-only allowlist in tools.service.ts). It cannot
 * create or edit project records.
 * PLAN arrives in 3.2.5 and AGENT in 3.2.6. Both are rejected plainly until then.
 * No second agent engine: AGENT will reuse the Stage 2 AgentService unchanged.
 */

const HISTORY_LIMIT = 40;

// 3.2.5: Plan Mode prompt. The model returns JSON only. The server checks
// every field, tool name, dependency, and cycle before it stores the plan.
const PLAN_SYSTEM_PROMPT = [
  "You draft a read-only product plan in Framelyt.",
  "Return one JSON object only. No markdown fences, no extra text.",
  "Shape: { summary, assumptions: string[], risks: string[], steps: Step[] }.",
  "Each Step: { id, objective, dependencies: string[], requiredTools: string[], expectedOutput, risks: string[], completionCondition, effort: { estimate, uncertainty }, toolInput?: object }.",
  "Use 2 to 6 steps with ids step-1, step-2, and so on.",
  "dependencies lists earlier step ids that must finish first. Never depend on a later step or on itself.",
  "requiredTools may use only: workspace.read, project.read, product_entity.search, product_entity.read, artifact.read, knowledge.search, artifact.create_draft, artifact.update_draft.",
  "Write tools (artifact.create_draft, artifact.update_draft) are proposals only. They run later, and only after a person approves the plan.",
  "toolInput holds the arguments for the first tool in requiredTools when the plan runs: knowledge.search needs query; product_entity.search accepts type; artifact.create_draft needs type, title, content.",
  "effort.estimate is plain text such as '10 minutes' or '1 hour'. effort.uncertainty is low, medium, or high.",
  "Use only the project facts and sources in the prompt. If a fact is missing, state it as an assumption or a risk. Internal workspace sources only. No web research.",
  "Nothing runs now. This plan is a proposal for a person to edit, approve, or discard.",
].join("\n");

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
  planStatus: string | null;
  uncertainty: string;
  blocksJson: string;
  toolCallsJson: string;
  metadataJson: string | null;
  createdAt: Date;
};

function toMessageDto(row: ChatMessageRow): ChatMessageDto {
  const sources = parseJsonSafe<ContextSourceDto[]>(row.sourcesJson, []);
  const plan = row.planJson ? parseJsonSafe<ChatMessageDto["plan"]>(row.planJson, null) : null;
  const planStatus: ChatPlanStatus | null =
    row.planStatus === "PROPOSED" || row.planStatus === "APPROVED" || row.planStatus === "DISCARDED"
      ? row.planStatus
      : null;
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
    planStatus,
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
  planStatus: true,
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
    @Inject(AgentService) private readonly agents: AgentService,
  ) {}

  // 3.2.5: plan validation before storage. Plain messages for people.
  private validatePlan(plan: ChatPlan): void {
    if (plan.steps.length > 10) {
      throw new BadRequestException("A plan can have at most 10 steps.");
    }
    const ids = new Set<string>();
    for (const step of plan.steps) {
      if (ids.has(step.id)) {
        throw new BadRequestException(`Plan has a duplicate step id: ${step.id}`);
      }
      ids.add(step.id);
    }
    for (const step of plan.steps) {
      for (const dep of step.dependencies) {
        if (dep === step.id) {
          throw new BadRequestException(`Step ${step.id} cannot depend on itself.`);
        }
        if (!ids.has(dep)) {
          throw new BadRequestException(`Step ${step.id} depends on unknown step ${dep}.`);
        }
      }
      for (const tool of step.requiredTools) {
        if (!toolNameSchema.safeParse(tool).success) {
          throw new BadRequestException(`Step ${step.id} names an unknown tool: ${tool}`);
        }
      }
    }
    // Cycle check: dependencies must point backwards in a valid order.
    const state = new Map<string, 0 | 1 | 2>();
    const visit = (id: string): void => {
      const current = state.get(id) ?? 0;
      if (current === 1) {
        throw new BadRequestException("Plan steps have a dependency cycle.");
      }
      if (current === 2) return;
      state.set(id, 1);
      const step = plan.steps.find((item) => item.id === id);
      for (const dep of step?.dependencies ?? []) visit(dep);
      state.set(id, 2);
    };
    for (const step of plan.steps) visit(step.id);
  }

  private planStepsForAgent(plan: ChatPlan) {
    const steps: { tool: string; input: Record<string, unknown> }[] = [];
    for (const step of plan.steps) {
      const tool = step.requiredTools[0];
      if (!tool) continue;
      const input = step.toolInput ?? {};
      if (tool === "knowledge.search" && typeof input.query !== "string") {
        throw new BadRequestException(
          `Step ${step.id} needs toolInput.query to run knowledge.search.`,
        );
      }
      if (tool === "product_entity.read" && typeof input.entityId !== "string") {
        throw new BadRequestException(
          `Step ${step.id} needs toolInput.entityId to run product_entity.read.`,
        );
      }
      if (tool === "artifact.read" && typeof input.artifactId !== "string") {
        throw new BadRequestException(
          `Step ${step.id} needs toolInput.artifactId to run artifact.read.`,
        );
      }
      if (tool === "artifact.create_draft" && typeof input.title !== "string") {
        throw new BadRequestException(
          `Step ${step.id} needs toolInput.title to run artifact.create_draft.`,
        );
      }
      if (tool === "artifact.update_draft") {
        if (typeof input.artifactId !== "string" || typeof input.expectedVersion !== "number") {
          throw new BadRequestException(
            `Step ${step.id} needs toolInput.artifactId and toolInput.expectedVersion.`,
          );
        }
      }
      steps.push({ tool, input });
    }
    if (steps.length === 0) {
      throw new BadRequestException(
        "This plan has no executable tool steps. Add a step with a required tool.",
      );
    }
    return steps as AgentStep[];
  }

  async send(
    userId: string,
    projectId: string,
    input: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    // Access first: outsider 404, then member+ for sends (viewer 403).
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "send chat messages");

    // Mode routing. 3.2.5: ASK and PLAN are ready. AGENT arrives in 3.2.6.
    if (input.mode === "AGENT") {
      throw new BadRequestException(
        "Agent mode arrives in subphase 3.2.6. Use ASK or PLAN for now.",
      );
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

    // 3.2.5: ASK uses generate; PLAN uses structured JSON plan output.
    let provider = "";
    let model = "";
    let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    let assistantText = "";
    let plan: ChatPlan | null = null;
    if (input.mode === "PLAN") {
      const structured = await this.ai.generateStructured({
        messages: [
          { role: "system", content: PLAN_SYSTEM_PROMPT },
          { role: "user", content: `${built.userPrompt}\n\nPLAN_JSON_REQUEST` },
        ],
      });
      const candidate = structured.data ?? parseJsonSafe<unknown>(structured.rawText, null);
      const parsed = chatPlanSchema.safeParse(candidate);
      if (!parsed.success) {
        throw new BadRequestException("The model did not return a valid plan. Try again.");
      }
      this.validatePlan(parsed.data);
      plan = parsed.data;
      provider = structured.provider;
      model = structured.model;
      usage = structured.usage;
      assistantText = plan.summary?.trim() || `Plan with ${plan.steps.length} steps.`;
    } else {
      const generated = await this.ai.generate({
        messages: [
          { role: "system", content: built.systemPrompt },
          { role: "user", content: built.userPrompt },
        ],
      });
      provider = generated.provider;
      model = generated.model;
      usage = generated.usage;
      assistantText = generated.text;
    }

    // Persist both turns in one transaction. Sources and uncertainty ride on the assistant row.
    // 3.2.5: PLAN never executes tools. Only the chat rows and audit change.
    const result = await prisma.$transaction(async (tx) => {
      const userRow = await tx.chatMessage.create({
        data: {
          conversationId: conversation.id,
          role: "user",
          mode: input.mode,
          content: input.prompt,
          sourcesJson: "[]",
          uncertainty,
          blocksJson: JSON.stringify([{ type: "text", text: input.prompt }]),
          metadataJson: JSON.stringify({ provider, model }),
        },
      });
      const assistantRow = await tx.chatMessage.create({
        data: {
          conversationId: conversation.id,
          role: "assistant",
          mode: input.mode,
          content: assistantText,
          sourcesJson: JSON.stringify(built.sources),
          uncertainty,
          planJson: plan ? JSON.stringify(plan) : null,
          planStatus: plan ? "PROPOSED" : null,
          blocksJson: JSON.stringify([{ type: "text", text: assistantText }]),
          metadataJson: JSON.stringify({
            provider,
            model,
            uncertainty,
            ...(plan ? { planStepCount: plan.steps.length } : {}),
          }),
        },
      });
      const updated = await tx.chatConversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date(), mode: input.mode },
      });
      await tx.auditEvent.create({
        data: {
          actorId: userId,
          action: "chat.sent",
          entity: "project",
          entityId: project.id,
          workspaceId: project.workspaceId,
          metadata: JSON.stringify({
            mode: input.mode,
            conversationId: conversation.id,
            uncertainty,
            matchedSourceCount: built.diagnostics.matchedSourceCount ?? 0,
            readOnly: input.mode === "ASK",
            ...(plan ? { planStatus: "PROPOSED", planStepCount: plan.steps.length } : {}),
            provider,
            model,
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
      provider,
      model,
      usage,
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

  // ---- 3.2.5 Plan Mode: edit, approve, discard, convert to Agent ----

  private async loadPlanMessage(userId: string, messageId: string) {
    const message = await prisma.chatMessage.findUnique({ where: { id: messageId } });
    if (!message) throw new NotFoundException("Message not found");
    const conversation = await prisma.chatConversation.findUnique({
      where: { id: message.conversationId },
    });
    if (!conversation) throw new NotFoundException("Message not found");
    const { role } = await this.authz.assertProjectAccess(userId, conversation.projectId);
    this.authz.assertRole(role, "member", "edit or approve plans");
    if (!message.planJson) {
      throw new BadRequestException("This message has no plan.");
    }
    const plan = parseJsonSafe<ChatPlan | null>(message.planJson, null);
    if (!plan) throw new BadRequestException("This message has no plan.");
    return { message, conversation, plan };
  }

  async updatePlan(
    userId: string,
    messageId: string,
    input: UpdatePlanRequestInput,
  ): Promise<ChatMessageDto> {
    const { message, conversation } = await this.loadPlanMessage(userId, messageId);
    const parsed = chatPlanSchema.parse(input.plan);
    this.validatePlan(parsed);
    // Editing an approved plan sends it back to PROPOSED for a fresh approval.
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.chatMessage.update({
        where: { id: message.id },
        data: { planJson: JSON.stringify(parsed), planStatus: "PROPOSED" },
      });
      await tx.auditEvent.create({
        data: {
          actorId: userId,
          action: "chat.plan.edited",
          entity: "chat_message",
          entityId: message.id,
          workspaceId: conversation.workspaceId,
          metadata: JSON.stringify({ planStepCount: parsed.steps.length }),
        },
      });
      return row;
    });
    return toMessageDto(updated);
  }

  async approvePlan(userId: string, messageId: string): Promise<ChatMessageDto> {
    const { message, conversation, plan } = await this.loadPlanMessage(userId, messageId);
    if (message.planStatus === "DISCARDED") {
      throw new BadRequestException("This plan was discarded. Edit it to propose it again.");
    }
    this.validatePlan(plan);
    if (message.planStatus === "APPROVED") return toMessageDto(message);
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.chatMessage.update({
        where: { id: message.id },
        data: { planStatus: "APPROVED" },
      });
      await tx.auditEvent.create({
        data: {
          actorId: userId,
          action: "chat.plan.approved",
          entity: "chat_message",
          entityId: message.id,
          workspaceId: conversation.workspaceId,
          metadata: JSON.stringify({ planStepCount: plan.steps.length }),
        },
      });
      return row;
    });
    return toMessageDto(updated);
  }

  async discardPlan(userId: string, messageId: string): Promise<ChatMessageDto> {
    const { message, conversation, plan } = await this.loadPlanMessage(userId, messageId);
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.chatMessage.update({
        where: { id: message.id },
        data: { planStatus: "DISCARDED" },
      });
      await tx.auditEvent.create({
        data: {
          actorId: userId,
          action: "chat.plan.discarded",
          entity: "chat_message",
          entityId: message.id,
          workspaceId: conversation.workspaceId,
          metadata: JSON.stringify({ planStepCount: plan.steps.length }),
        },
      });
      return row;
    });
    return toMessageDto(updated);
  }

  /**
   * 3.2.6: convert an approved plan into an Agent run through the existing
   * runtime. The plan stays APPROVED. A second run needs a new plan edit or
   * a fresh plan, so one approval cannot fork into hidden runs.
   */
  async executePlan(userId: string, messageId: string): Promise<AgentRunDto> {
    const { message, conversation, plan } = await this.loadPlanMessage(userId, messageId);
    if (message.planStatus !== "APPROVED") {
      throw new BadRequestException("Approve the plan before running it.");
    }
    this.validatePlan(plan);
    const steps = this.planStepsForAgent(plan);
    const metadata = message.metadataJson
      ? parseJsonSafe<Record<string, unknown>>(message.metadataJson, {})
      : {};
    const run = await this.agents.createRun(userId, conversation.projectId, {
      mode: "AGENT",
      prompt: plan.summary?.trim() || message.content,
      model: typeof metadata.model === "string" ? metadata.model : "approved-plan",
      steps,
    });
    // 3.2.6: save the run result on the message so a reload shows the same
    // run bubble. The staged approval id lets the bubble link to human review.
    const resultSteps = ((run.result as { steps?: { output?: unknown }[] } | null)?.steps ??
      []) as {
      output?: unknown;
    }[];
    const staged = resultSteps.find((step) => {
      const output = step.output as { stagedChange?: { approvalRequired?: boolean } } | null;
      return Boolean(output?.stagedChange?.approvalRequired);
    });
    const stagedApprovalId = staged
      ? ((staged.output as { stagedChange: { id: string } }).stagedChange?.id ?? undefined)
      : undefined;
    const createdDraft = resultSteps.find((step) => {
      const output = step.output as { id?: unknown; status?: unknown } | null;
      return Boolean(output && typeof output.id === "string" && output.status === "DRAFT");
    });
    const stagedDraftId = createdDraft
      ? ((createdDraft.output as { id: string }).id ?? undefined)
      : undefined;
    await prisma.chatMessage.update({
      where: { id: message.id },
      data: {
        runId: run.id,
        metadataJson: JSON.stringify({
          ...metadata,
          executedRunId: run.id,
          executedRunState: run.state,
          toolCallCount: run.toolCallCount,
          ...(stagedApprovalId ? { stagedApprovalId } : {}),
          ...(stagedDraftId ? { stagedDraftId } : {}),
        }),
      },
    });
    // 3.2.6: keep the plan-to-run link in the audit log. A rerun adds a new
    // row; old rows stay as history.
    await prisma.auditEvent.create({
      data: {
        actorId: userId,
        action: "chat.agent.run_started",
        entity: "chat_message",
        entityId: message.id,
        workspaceId: conversation.workspaceId,
        metadata: JSON.stringify({
          conversationId: conversation.id,
          projectId: conversation.projectId,
          runId: run.id,
          planStepCount: plan.steps.length,
          writeSteps: plan.steps.filter((step) =>
            step.requiredTools.some(
              (tool) => tool === "artifact.create_draft" || tool === "artifact.update_draft",
            ),
          ).length,
        }),
      },
    });
    return run;
  }
}
