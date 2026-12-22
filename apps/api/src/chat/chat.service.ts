import {
  BadRequestException,
  Inject,
  Injectable,
  HttpException,
  HttpStatus,
  MessageEvent,
  NotFoundException,
} from "@nestjs/common";
import { Observable } from "rxjs";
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
  type ChatContextSummaryDto,
  type ChatMemoryDiagnosticsDto,
  type ConversationMemoryDto,
  type DeleteConversationMemoryDto,
  type ChatMessageDto,
  type ChatStreamCancelDto,
  type ChatStreamEventDto,
  type ChatStreamEventType,
  type ContextHistoryMessage,
  type ContextSourceDto,
  type InspectContextRequestInput,
  type ProviderFallback,
  type SendChatRequestInput,
  type SendChatResponse,
  type UsageCost,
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
import { ConversationMemoryService } from "./conversation-memory.service.js";

/**
 * Phase 3.2.1: unified chat architecture. Phase 3.2.4: Ask hardened.
 * One endpoint, three modes. ASK is built here: context (2.5) -> model -> text + sources.
 * ASK executes no tools (read-only allowlist in tools.service.ts). It cannot
 * create or edit project records.
 * PLAN arrives in 3.2.5 and AGENT in 3.2.6. Both are rejected plainly until then.
 * No second agent engine: AGENT will reuse the Stage 2 AgentService unchanged.
 */

// 3.2.12: stored-history loads for memory layering cap at 1000 messages.

/** 3.2.13: stable AI_* code from a gateway BadRequestException, if any. */
function providerErrorCode(error: unknown): string | null {
  if (!(error instanceof BadRequestException)) return null;
  const res = error.getResponse();
  if (res && typeof res === "object" && typeof (res as { code?: unknown }).code === "string") {
    const code = (res as { code: string }).code;
    return code.startsWith("AI_") ? code : null;
  }
  return null;
}

// 3.2.5: Plan Mode prompt. The model returns JSON only. The server checks
// every field, tool name, dependency, and cycle before it stores the plan.
const PLAN_SYSTEM_PROMPT = [
  "You draft a read-only product plan in Framelyt.",
  "Return one JSON object only. No markdown fences, no extra text.",
  "Shape: { summary, assumptions: string[], risks: string[], steps: Step[] }.",
  "Each Step: { id, objective, dependencies: string[], requiredTools: string[], expectedOutput, risks: string[], completionCondition, effort: { estimate, uncertainty }, toolInput?: object }.",
  "Use 2 to 6 steps with ids step-1, step-2, and so on.",
  "dependencies lists earlier step ids that must finish first. Never depend on a later step or on itself.",
  "requiredTools may use only: workspace.read, project.read, product_entity.search, product_entity.read, artifact.read, knowledge.search, relationship.read, artifact.create_draft, artifact.update_draft, change.propose, workflow.submit_review, product_entity.create_draft, requirement.propose, evidence.link, research_summary.create_draft, task_candidates.propose, plan.create_draft.",
  "Write tools (artifact.create_draft, artifact.update_draft) are proposals only. They run later, and only after a person approves the plan.",
  "toolInput holds the arguments for the first tool in requiredTools when the plan runs: knowledge.search needs query; product_entity.search accepts type; artifact.create_draft needs type, title, content.",
  "artifact.create_draft toolInput.type must be exactly one of DOCUMENT, DIAGRAM, CANVAS, ROADMAP, PRESENTATION, REPORT, DATASET (use DOCUMENT for PRDs, specs, and text documents; never invent values like 'prd'). Its contentFormat, when supplied, must be TEXT, JSON, or MARKDOWN.",
  "toolInput MUST contain every required argument for the first tool, with concrete values copied from the supplied context. If a required value (such as an id) does not appear in the context, do NOT choose that tool for the step: pick a tool whose inputs you can fully supply yourself (knowledge.search with query, product_entity.search with type, artifact.create_draft with type/title/content).",
  "artifact.read needs toolInput.artifactId set to an artifact id that appears verbatim in the supplied context; never invent ids. product_entity.read needs toolInput.entityId the same way. When no ids are available, prefer knowledge.search and product_entity.search steps.",
  "workflow.submit_review needs toolInput.artifactId of a real artifact id from the context; never invent one for an artifact a step merely plans to create. When unsure, end the plan at the draft step instead of submitting.",
  "effort.estimate is plain text such as '10 minutes' or '1 hour'. effort.uncertainty is low, medium, or high.",
  "Keep every text field concise: objective under 200 characters, expectedOutput and completionCondition under 300, each assumption and risk one short sentence. Prefer 2-4 steps.",
  'Example (format and brevity only): {"summary":"Draft the PRD from research.","assumptions":["Research may be thin."],"risks":["Quotes may be missing."],"steps":[{"id":"step-1","objective":"Search existing customer research","dependencies":[],"requiredTools":["knowledge.search"],"toolInput":{"query":"customer research findings"},"expectedOutput":"Relevant sources with titles","risks":["No sources found"],"completionCondition":"At least one source collected","effort":{"estimate":"10 minutes","uncertainty":"low"}}]}',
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
  // 3.2.9: live generation registry. streamKey = assistant message id.
  // Controllers abort provider work; seq counters give monotonic event
  // numbers for the single in-process writer of each stream. Persisted
  // rows remain the source of truth for replay after any disconnect.
  private readonly streamControllers = new Map<string, AbortController>();
  private readonly streamSeqs = new Map<string, number>();

  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ContextService) private readonly context: ContextService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(AgentService) private readonly agents: AgentService,
    @Inject(ConversationMemoryService) private readonly memory: ConversationMemoryService,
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

  /**
   * Mirror of the executor's per-step toolInput requirements
   * (planStepsForAgent), as non-throwing issues for generation-time repair.
   * Real local models stochastically omit toolInput fields; one bounded
   * repair round at generation beats failing later at Run-with-Agent time.
   */
  private planStepInputIssues(plan: ChatPlan): string[] {
    const issues: string[] = [];
    for (const step of plan.steps) {
      const tool = step.requiredTools[0];
      if (!tool) continue;
      const input = step.toolInput ?? {};
      const needString = (field: string): void => {
        const value = input[field];
        if (typeof value !== "string" || value.trim().length === 0) {
          issues.push(`Step ${step.id} (${tool}) is missing toolInput.${field}.`);
        }
      };
      if (tool === "knowledge.search") needString("query");
      else if (tool === "product_entity.read") needString("entityId");
      else if (tool === "artifact.read") needString("artifactId");
      else if (tool === "artifact.create_draft") {
        needString("type");
        needString("title");
        needString("content");
        const ARTIFACT_TYPES = [
          "DOCUMENT",
          "DIAGRAM",
          "CANVAS",
          "ROADMAP",
          "PRESENTATION",
          "REPORT",
          "DATASET",
        ];
        if (typeof input.type === "string" && !ARTIFACT_TYPES.includes(input.type.trim())) {
          issues.push(
            `Step ${step.id} (artifact.create_draft) toolInput.type must be one of ${ARTIFACT_TYPES.join(", ")}; got ${JSON.stringify(input.type)}.`,
          );
        }
      } else if (tool === "artifact.update_draft") {
        needString("artifactId");
        if (typeof input.expectedVersion !== "number") {
          issues.push(
            `Step ${step.id} (artifact.update_draft) is missing toolInput.expectedVersion.`,
          );
        }
      }
    }
    return issues;
  }

  private async generateValidatedPlan(args: {
    provider?: string;
    model?: string;
    userPrompt: string;
  }): Promise<{
    plan: ChatPlan;
    structured: Awaited<ReturnType<AiGatewayService["generateStructured"]>>;
  }> {
    const messages: Array<{ role: "system" | "user"; content: string }> = [
      { role: "system", content: PLAN_SYSTEM_PROMPT },
      { role: "user", content: `${args.userPrompt}\n\nPLAN_JSON_REQUEST` },
    ];
    const run = (msgs: typeof messages) =>
      this.ai.generateStructured({ provider: args.provider, model: args.model, messages: msgs });
    let structured = await run(messages);
    const candidateOf = (s: typeof structured): unknown =>
      s.data ?? parseJsonSafe<unknown>(s.rawText, null);
    const collectIssues = (candidate: unknown): string[] => {
      const attempt = chatPlanSchema.safeParse(candidate);
      if (!attempt.success) {
        return attempt.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).slice(0, 12);
      }
      const issues = [...this.planStepInputIssues(attempt.data)];
      try {
        this.validatePlan(attempt.data);
      } catch (error) {
        issues.push(error instanceof Error ? error.message : "Plan validation failed.");
      }
      return issues;
    };
    let parsed = chatPlanSchema.safeParse(candidateOf(structured));
    let issues = collectIssues(candidateOf(structured));
    if (issues.length > 0) {
      console.warn(`[chat-plan] repair round: ${issues.join("; ").slice(0, 800)}`);
      structured = await run([
        ...messages,
        {
          role: "user",
          content: `Your previous plan JSON had problems: ${issues.join(" ")} Return a corrected plan JSON only, with complete toolInput for every step's first tool and concise fields. No prose.`,
        },
      ]);
      parsed = chatPlanSchema.safeParse(candidateOf(structured));
      issues = collectIssues(candidateOf(structured));
    }
    if (issues.length > 0) {
      console.warn(`[chat-plan] still invalid after repair: ${issues.join("; ").slice(0, 800)}`);
    }
    if (!parsed.success) {
      throw new BadRequestException("The model did not return a valid plan. Try again.");
    }
    this.validatePlan(parsed.data);
    return { plan: parsed.data, structured };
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

  /**
   * 3.2.9: shared send preparation for the buffered and streaming paths:
   * conversation resolution (foreign id 404, archived rejected), stored
   * history, and the 2.5 context build. Callers persist differently.
   */
  private async prepareSend(
    userId: string,
    project: { id: string; workspaceId: string },
    input: SendChatRequestInput,
  ) {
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

    let history: ContextHistoryMessage[] = input.history ?? [];
    let summaryText: string | undefined;
    let memoryDiagnostics: ChatMemoryDiagnosticsDto | undefined;
    if (input.conversationId) {
      // 3.2.12: load the full stored history and layer it (summary of older
      // turns + keyword-relevant older turns + recent window verbatim).
      // Below the compaction threshold this is exactly the old behavior.
      const rows = await prisma.chatMessage.findMany({
        where: { conversationId: conversation.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 1000,
        select: { id: true, role: true, content: true },
      });
      if (rows.length > 0) {
        const layered = await this.memory.prepareHistory(
          { id: conversation.id, projectId: project.id },
          rows,
          input.prompt,
        );
        history = layered.history;
        summaryText = layered.summaryText;
        memoryDiagnostics = layered.diagnostics;
      }
    }

    const built = await this.context.buildContext(userId, project.id, {
      prompt: input.prompt,
      selectedEntityIds: input.selectedEntityIds,
      selectedArtifactId: input.selectedArtifactId,
      selectedText: input.selectedText,
      conversationSummary: summaryText,
      tokenBudget: input.tokenBudget,
      history,
    });
    return {
      conversation,
      built,
      contextSummary: this.toContextSummary(built, memoryDiagnostics),
      uncertainty: built.diagnostics.uncertaintyLevel,
    };
  }

  /**
   * 3.2.9: idempotent replay lookup. A retried send with the same key
   * returns the original turn pair; keys from another project never match.
   */
  private async findIdempotentTurn(
    projectId: string,
    key: string | undefined,
  ): Promise<SendChatResponse | null> {
    if (!key) return null;
    const userRow = await prisma.chatMessage.findFirst({
      where: { idempotencyKey: key, role: "user", conversation: { projectId } },
      include: { conversation: true },
    });
    if (!userRow) return null;
    const assistantRow = await prisma.chatMessage.findFirst({
      where: {
        conversationId: userRow.conversationId,
        role: "assistant",
        createdAt: { gte: userRow.createdAt },
      },
      orderBy: { createdAt: "asc" },
    });
    if (!assistantRow) return null;
    const metadata = parseJsonSafe<Record<string, unknown>>(assistantRow.metadataJson, {});
    const total = await prisma.chatMessage.count({
      where: { conversationId: userRow.conversationId },
    });
    return sendChatResponseSchema.parse({
      conversation: toConversationDto(userRow.conversation, total),
      userMessage: toMessageDto(userRow),
      assistantMessage: toMessageDto(assistantRow),
      provider: typeof metadata.provider === "string" ? metadata.provider : "",
      model: typeof metadata.model === "string" ? metadata.model : "",
      usage:
        metadata.usage && typeof metadata.usage === "object" && !Array.isArray(metadata.usage)
          ? metadata.usage
          : { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      // 3.2.13: replaying a turn preserves its priced cost / fallback record.
      cost:
        metadata.cost && typeof metadata.cost === "object" && !Array.isArray(metadata.cost)
          ? (metadata.cost as UsageCost)
          : null,
      ...(metadata.fallbackFrom &&
      typeof metadata.fallbackFrom === "object" &&
      !Array.isArray(metadata.fallbackFrom)
        ? { fallbackFrom: metadata.fallbackFrom as ProviderFallback }
        : {}),
      context: this.contextSummaryFromMetadata(metadata, projectId),
    });
  }

  private contextSummaryFromMetadata(
    metadata: Record<string, unknown>,
    projectId: string,
  ): ChatContextSummaryDto {
    const raw = metadata.context;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      return raw as ChatContextSummaryDto;
    }
    return {
      projectId,
      builtAt: new Date().toISOString(),
      tokenBudget: 0,
      tokensUsed: 0,
      tokenEstimateMethod: "chars/4 estimate",
      sources: [],
      droppedRefs: [],
      droppedBlockCount: 0,
      truncatedBlockCount: 0,
      uncertainty: "high",
      matchedSourceCount: 0,
    };
  }

  /**
   * 3.2.13: a provider failure mid-turn persists both turns (user message +
   * recoverable failed assistant message) so history is never corrupted or
   * silently dropped. The caller rethrows the stable-coded error.
   */
  private async persistProviderFailure(args: {
    userId: string;
    project: { id: string; workspaceId: string };
    conversation: { id: string };
    input: SendChatRequestInput;
    errorCode: string;
    uncertainty: UncertaintyLevel;
    contextSummary: ChatContextSummaryDto;
    sources: ContextSourceDto[];
  }): Promise<void> {
    const info = this.ai.activeInfo();
    const provider = args.input.provider ?? info.provider;
    const model = args.input.model ?? info.model;
    const failureText =
      `The model provider could not complete this turn (${args.errorCode}). ` +
      `Your message is saved — use Regenerate to retry.`;
    await prisma.$transaction(async (tx) => {
      await tx.chatMessage.create({
        data: {
          conversationId: args.conversation.id,
          role: "user",
          mode: args.input.mode,
          content: args.input.prompt,
          sourcesJson: "[]",
          uncertainty: args.uncertainty,
          blocksJson: JSON.stringify([{ type: "text", text: args.input.prompt }]),
          metadataJson: JSON.stringify({ provider, model }),
          idempotencyKey: args.input.idempotencyKey ?? null,
        },
      });
      await tx.chatMessage.create({
        data: {
          conversationId: args.conversation.id,
          role: "assistant",
          mode: args.input.mode,
          content: failureText,
          sourcesJson: JSON.stringify(args.sources),
          uncertainty: args.uncertainty,
          blocksJson: JSON.stringify([{ type: "text", text: failureText }]),
          metadataJson: JSON.stringify({
            provider,
            model,
            uncertainty: args.uncertainty,
            usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
            cost: null,
            failed: true,
            errorCode: args.errorCode,
            context: args.contextSummary,
          }),
        },
      });
      await tx.chatConversation.update({
        where: { id: args.conversation.id },
        data: { updatedAt: new Date(), mode: args.input.mode },
      });
      await tx.auditEvent.create({
        data: {
          actorId: args.userId,
          action: "chat.provider_failed",
          entity: "project",
          entityId: args.project.id,
          workspaceId: args.project.workspaceId,
          metadata: JSON.stringify({
            mode: args.input.mode,
            conversationId: args.conversation.id,
            errorCode: args.errorCode,
            provider,
            model,
          }),
        },
      });
    });
  }

  /** 3.2.14: per-user chat send rate limit (fixed window, per-process).
   *  Env CHAT_RATE_PER_MIN (default 60, 0 disables). Reads are unaffected. */
  private readonly chatSendLog = new Map<string, number[]>();

  private assertChatRateLimit(userId: string): void {
    const limit = Number(process.env.CHAT_RATE_PER_MIN ?? 60);
    if (!Number.isFinite(limit) || limit <= 0) return;
    const now = Date.now();
    const windowStart = now - 60_000;
    const hits = (this.chatSendLog.get(userId) ?? []).filter((t) => t > windowStart);
    if (hits.length >= limit) {
      this.chatSendLog.set(userId, hits);
      throw new HttpException(
        {
          code: "RATE_LIMITED",
          message: `Chat rate limit reached (${limit}/min). Wait a moment and retry.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    hits.push(now);
    this.chatSendLog.set(userId, hits);
  }

  async send(
    userId: string,
    projectId: string,
    input: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    // Access first: outsider 404, then member+ for sends (viewer 403).
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "send chat messages");
    this.assertChatRateLimit(userId);

    // Mode routing. 3.2.5: ASK and PLAN are ready. AGENT arrives in 3.2.6.
    if (input.mode === "AGENT") {
      throw new BadRequestException(
        "Agent mode arrives in subphase 3.2.6. Use ASK or PLAN for now.",
      );
    }

    // 3.2.9: a retry with the same key returns the original pair.
    const existing = await this.findIdempotentTurn(project.id, input.idempotencyKey);
    if (existing) return existing;

    // 3.2.13: capability/config validation BEFORE any persistence. An
    // incompatible or unconfigured selection fails 400 with zero side effects.
    const resolved = await this.ai.assertCompatible({
      provider: input.provider,
      model: input.model,
      mode: input.mode,
    });
    const callProvider = resolved.provider;
    const callModel = resolved.model || undefined;

    const { conversation, built, contextSummary, uncertainty } = await this.prepareSend(
      userId,
      project,
      input,
    );

    // 3.2.5: ASK uses generate; PLAN uses structured JSON plan output.
    // 3.2.13: provider failures persist a recoverable failed turn (history
    // stays intact) and rethrow with the stable AI_* code.
    let provider = "";
    let model = "";
    let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    let assistantText = "";
    let plan: ChatPlan | null = null;
    let cost: UsageCost | null = null;
    let fallbackFrom: ProviderFallback | undefined;
    let latencyMs: number | undefined;
    try {
      if (input.mode === "PLAN") {
        const { plan: parsedPlan, structured } = await this.generateValidatedPlan({
          provider: callProvider,
          model: callModel,
          userPrompt: built.userPrompt,
        });
        plan = parsedPlan;
        provider = structured.provider;
        model = structured.model;
        usage = structured.usage;
        cost = structured.cost;
        fallbackFrom = structured.fallbackFrom;
        assistantText = plan.summary?.trim() || `Plan with ${plan.steps.length} steps.`;
      } else {
        const generated = await this.ai.generate({
          provider: callProvider,
          model: callModel,
          messages: [
            { role: "system", content: built.systemPrompt },
            { role: "user", content: built.userPrompt },
          ],
        });
        provider = generated.provider;
        model = generated.model;
        usage = generated.usage;
        cost = generated.cost ?? null;
        fallbackFrom = generated.fallbackFrom;
        latencyMs = generated.latencyMs;
        assistantText = generated.text;
      }
    } catch (error) {
      const errorCode = providerErrorCode(error);
      if (!errorCode) throw error;
      await this.persistProviderFailure({
        userId,
        project,
        conversation,
        input,
        errorCode,
        uncertainty,
        contextSummary,
        sources: built.sources,
      });
      throw error;
    }

    // Persist both turns in one transaction. Sources and uncertainty ride on the assistant row.
    // 3.2.5: PLAN never executes tools. Only the chat rows and audit change.
    let result: {
      userRow: Awaited<ReturnType<typeof prisma.chatMessage.create>>;
      assistantRow: Awaited<ReturnType<typeof prisma.chatMessage.create>>;
      updated: Awaited<ReturnType<typeof prisma.chatConversation.update>>;
    };
    try {
      result = await prisma.$transaction(async (tx) => {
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
            idempotencyKey: input.idempotencyKey ?? null,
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
              usage,
              // 3.2.13: priced cost (null = unknown, never estimated) and
              // fallback provenance when a fallback served this turn.
              cost,
              ...(latencyMs !== undefined ? { latencyMs } : {}),
              ...(fallbackFrom ? { fallbackFrom } : {}),
              // 3.2.7: the exact context snapshot used for this answer.
              context: contextSummary,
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
              tokensUsed: built.diagnostics.tokensUsed,
              droppedRefCount: built.diagnostics.droppedRefs.length,
              readOnly: input.mode === "ASK",
              ...(plan ? { planStatus: "PROPOSED", planStepCount: plan.steps.length } : {}),
              provider,
              model,
            }),
          },
        });
        return { userRow, assistantRow, updated };
      });
    } catch (error) {
      // 3.2.9: lost the concurrent same-key race; return the winner's pair.
      if ((error as { code?: unknown }).code === "P2002" && input.idempotencyKey) {
        const raced = await this.findIdempotentTurn(project.id, input.idempotencyKey);
        if (raced) return raced;
      }
      throw error;
    }

    const total = await prisma.chatMessage.count({ where: { conversationId: result.updated.id } });
    const response: SendChatResponse = {
      conversation: toConversationDto(result.updated, total),
      userMessage: toMessageDto(result.userRow),
      assistantMessage: toMessageDto(result.assistantRow),
      provider,
      model,
      usage,
      cost,
      ...(fallbackFrom ? { fallbackFrom } : {}),
      context: contextSummary,
    };
    // Validated response: the acceptance gate for 3.2.1.
    return sendChatResponseSchema.parse(response);
  }

  // ---- 3.2.9 streaming ----

  /** Persist one stream event with the next seq for its stream. */
  private async emitStreamEvent(
    streamKey: string,
    projectId: string,
    conversationId: string,
    messageId: string | null,
    type: ChatStreamEventType,
    payload: Record<string, unknown>,
  ): Promise<ChatStreamEventDto> {
    const seq = (this.streamSeqs.get(streamKey) ?? 0) + 1;
    this.streamSeqs.set(streamKey, seq);
    await prisma.chatStreamEvent.create({
      data: {
        streamKey,
        projectId,
        conversationId,
        messageId,
        seq,
        type,
        payloadJson: JSON.stringify(payload),
      },
    });
    return {
      seq,
      type,
      streamKey,
      projectId,
      conversationId,
      messageId,
      runId: typeof payload.runId === "string" ? payload.runId : null,
      ...(typeof payload.delta === "string" ? { delta: payload.delta } : {}),
      ...(typeof payload.text === "string" ? { text: payload.text } : {}),
      ...(typeof payload.tool === "string" ? { tool: payload.tool } : {}),
      ...(typeof payload.state === "string" ? { state: payload.state } : {}),
      ...(typeof payload.error === "string" ? { error: payload.error } : {}),
      ...(typeof payload.stagedApprovalId === "string"
        ? { stagedApprovalId: payload.stagedApprovalId }
        : {}),
    } as ChatStreamEventDto;
  }

  private streamDtoFromRow(row: {
    seq: number;
    type: string;
    streamKey: string;
    projectId: string;
    conversationId: string;
    messageId: string | null;
    runId: string | null;
    payloadJson: string;
  }): ChatStreamEventDto {
    const payload = parseJsonSafe<Record<string, unknown>>(row.payloadJson, {});
    return {
      seq: row.seq,
      type: row.type as ChatStreamEventType,
      streamKey: row.streamKey,
      projectId: row.projectId,
      conversationId: row.conversationId,
      messageId: row.messageId,
      runId: row.runId,
      ...(typeof payload.delta === "string" ? { delta: payload.delta } : {}),
      ...(typeof payload.text === "string" ? { text: payload.text } : {}),
      ...(typeof payload.tool === "string" ? { tool: payload.tool } : {}),
      ...(typeof payload.state === "string" ? { state: payload.state } : {}),
      ...(typeof payload.error === "string" ? { error: payload.error } : {}),
      ...(typeof payload.stagedApprovalId === "string"
        ? { stagedApprovalId: payload.stagedApprovalId }
        : {}),
      ...(payload.response ? { response: payload.response as SendChatResponse } : {}),
    } as ChatStreamEventDto;
  }

  /**
   * 3.2.9: start a streaming turn. Persists both rows immediately (the
   * assistant row is a placeholder with metadata.streaming), emits
   * message.started, and generates in the background. Clients follow via
   * streamEvents and can reconnect/replay at any time. Replaying the same
   * idempotencyKey returns the original pair instead of a second turn.
   */
  async startStream(
    userId: string,
    projectId: string,
    input: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "send chat messages");
    this.assertChatRateLimit(userId);
    if (input.mode === "AGENT") {
      throw new BadRequestException(
        "Agent mode arrives in subphase 3.2.6. Use ASK or PLAN for now.",
      );
    }
    const existing = await this.findIdempotentTurn(project.id, input.idempotencyKey);
    if (existing) return existing;

    // 3.2.13: streaming selection must be configured + streaming-capable
    // before any row is persisted.
    await this.ai.assertCompatible({
      provider: input.provider,
      model: input.model,
      mode: input.mode,
      streaming: true,
    });

    const { conversation, built, contextSummary, uncertainty } = await this.prepareSend(
      userId,
      project,
      input,
    );

    const controller = new AbortController();
    let userRow: Awaited<ReturnType<typeof prisma.chatMessage.create>>;
    let assistantRow: Awaited<ReturnType<typeof prisma.chatMessage.create>>;
    let updatedConversation: Awaited<ReturnType<typeof prisma.chatConversation.update>>;
    try {
      const created = await prisma.$transaction(async (tx) => {
        const u = await tx.chatMessage.create({
          data: {
            conversationId: conversation.id,
            role: "user",
            mode: input.mode,
            content: input.prompt,
            sourcesJson: "[]",
            uncertainty,
            blocksJson: JSON.stringify([{ type: "text", text: input.prompt }]),
            metadataJson: JSON.stringify({}),
            idempotencyKey: input.idempotencyKey ?? null,
          },
        });
        const a = await tx.chatMessage.create({
          data: {
            conversationId: conversation.id,
            role: "assistant",
            mode: input.mode,
            content: "",
            sourcesJson: JSON.stringify(built.sources),
            uncertainty,
            blocksJson: "[]",
            metadataJson: JSON.stringify({ streaming: true, provider: "", model: "" }),
          },
        });
        const updated = await tx.chatConversation.update({
          where: { id: conversation.id },
          data: { updatedAt: new Date(), mode: input.mode },
        });
        await tx.auditEvent.create({
          data: {
            actorId: userId,
            action: "chat.stream_started",
            entity: "project",
            entityId: project.id,
            workspaceId: project.workspaceId,
            metadata: JSON.stringify({
              mode: input.mode,
              conversationId: conversation.id,
              messageId: a.id,
            }),
          },
        });
        return { u, a, updated };
      });
      userRow = created.u;
      assistantRow = created.a;
      updatedConversation = created.updated;
    } catch (error) {
      if ((error as { code?: unknown }).code === "P2002" && input.idempotencyKey) {
        const raced = await this.findIdempotentTurn(project.id, input.idempotencyKey);
        if (raced) return raced;
      }
      throw error;
    }

    this.streamControllers.set(assistantRow.id, controller);
    this.streamSeqs.set(assistantRow.id, 0);
    await this.emitStreamEvent(
      assistantRow.id,
      project.id,
      conversation.id,
      assistantRow.id,
      "message.started",
      {},
    );

    void this.runGeneration({
      userId,
      workspaceId: project.workspaceId,
      projectId: project.id,
      conversationId: conversation.id,
      assistantMessageId: assistantRow.id,
      input,
      built,
      contextSummary,
      uncertainty,
      signal: controller.signal,
    });

    const total = await prisma.chatMessage.count({
      where: { conversationId: conversation.id },
    });
    return sendChatResponseSchema.parse({
      conversation: toConversationDto(updatedConversation, total),
      userMessage: toMessageDto(userRow),
      assistantMessage: toMessageDto(assistantRow),
      provider: "",
      model: "",
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      context: contextSummary,
    });
  }

  /** Background generation for one started stream. Never throws. */
  private async runGeneration(args: {
    userId: string;
    workspaceId: string;
    projectId: string;
    conversationId: string;
    assistantMessageId: string;
    input: SendChatRequestInput;
    built: Awaited<ReturnType<ContextService["buildContext"]>>;
    contextSummary: ChatContextSummaryDto;
    uncertainty: UncertaintyLevel;
    signal: AbortSignal;
  }): Promise<void> {
    const { assistantMessageId: mid, projectId, conversationId } = args;
    let buffer = "";
    let provider = "";
    let model = "";
    let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    let plan: ChatPlan | null = null;
    // 3.2.13: structured PLAN streams carry real usage/cost; ASK streams do
    // not report usage, so their cost stays null (unknown, not zero).
    let streamCost: UsageCost | null = null;
    let streamFallbackFrom: ProviderFallback | undefined;
    try {
      if (args.input.mode === "PLAN") {
        await this.emitStreamEvent(mid, projectId, conversationId, mid, "agent.status", {
          state: "planning",
        });
        const { plan: parsedPlan, structured } = await this.generateValidatedPlan({
          provider: args.input.provider,
          model: args.input.model,
          userPrompt: args.built.userPrompt,
        });
        if (args.signal.aborted) throw new Error("cancelled");
        plan = parsedPlan;
        provider = structured.provider;
        model = structured.model;
        usage = structured.usage;
        streamCost = structured.cost;
        streamFallbackFrom = structured.fallbackFrom;
        buffer = plan.summary?.trim() || `Plan with ${plan.steps.length} steps.`;
      } else {
        let lastPersistAt = 0;
        let lastPersistLen = 0;
        for await (const chunk of this.ai.streamGenerate({
          provider: args.input.provider,
          model: args.input.model,
          messages: [
            { role: "system", content: args.built.systemPrompt },
            { role: "user", content: args.built.userPrompt },
          ],
          signal: args.signal,
        })) {
          if (args.signal.aborted) throw new Error("cancelled");
          if (!provider) {
            const info = this.ai.activeInfo();
            provider = args.input.provider ?? info.provider;
            model = args.input.model ?? info.model;
          }
          buffer += chunk;
          await this.emitStreamEvent(mid, projectId, conversationId, mid, "message.delta", {
            delta: chunk,
            text: buffer,
          });
          const now = Date.now();
          if (buffer.length - lastPersistLen >= 200 || now - lastPersistAt >= 250) {
            lastPersistLen = buffer.length;
            lastPersistAt = now;
            await prisma.chatMessage.update({
              where: { id: mid },
              data: { content: buffer },
            });
          }
        }
        if (args.signal.aborted) throw new Error("cancelled");
      }

      const finalized = await prisma.$transaction(async (tx) => {
        const a = await tx.chatMessage.update({
          where: { id: mid },
          data: {
            content: buffer,
            sourcesJson: JSON.stringify(args.built.sources),
            uncertainty: args.uncertainty,
            planJson: plan ? JSON.stringify(plan) : null,
            planStatus: plan ? "PROPOSED" : null,
            blocksJson: JSON.stringify([{ type: "text", text: buffer }]),
            metadataJson: JSON.stringify({
              provider,
              model,
              uncertainty: args.uncertainty,
              usage,
              // 3.2.13: PLAN streams carry priced cost; ASK streams report
              // null (usage unmeasured) rather than a fabricated zero.
              cost: streamCost,
              ...(streamFallbackFrom ? { fallbackFrom: streamFallbackFrom } : {}),
              context: args.contextSummary,
              ...(plan ? { planStepCount: plan.steps.length } : {}),
            }),
          },
        });
        await tx.chatConversation.update({
          where: { id: conversationId },
          data: { updatedAt: new Date(), mode: args.input.mode },
        });
        await tx.auditEvent.create({
          data: {
            actorId: args.userId,
            action: "chat.sent",
            entity: "project",
            entityId: projectId,
            workspaceId: args.workspaceId,
            metadata: JSON.stringify({
              mode: args.input.mode,
              conversationId,
              messageId: mid,
              uncertainty: args.uncertainty,
              matchedSourceCount: args.built.diagnostics.matchedSourceCount ?? 0,
              tokensUsed: args.built.diagnostics.tokensUsed,
              droppedRefCount: args.built.diagnostics.droppedRefs.length,
              readOnly: args.input.mode === "ASK",
              streaming: true,
              ...(plan ? { planStatus: "PROPOSED", planStepCount: plan.steps.length } : {}),
              provider,
              model,
            }),
          },
        });
        return a;
      });

      const conversationRow = await prisma.chatConversation.findUniqueOrThrow({
        where: { id: conversationId },
      });
      const userRow = await prisma.chatMessage.findFirstOrThrow({
        where: { conversationId, role: "user", createdAt: { lte: finalized.createdAt } },
        orderBy: { createdAt: "desc" },
      });
      const total = await prisma.chatMessage.count({ where: { conversationId } });
      const response: SendChatResponse = {
        conversation: toConversationDto(conversationRow, total),
        userMessage: toMessageDto(userRow),
        assistantMessage: toMessageDto(finalized),
        provider,
        model,
        usage,
        context: args.contextSummary,
      };
      await this.emitStreamEvent(mid, projectId, conversationId, mid, "message.completed", {
        text: buffer,
        response,
      });
    } catch (error) {
      const cancelled =
        args.signal.aborted || (error instanceof Error && error.message === "cancelled");
      const message = error instanceof Error ? error.message : "Generation failed. Please retry.";
      const finalText = buffer || (cancelled ? "" : message);
      await prisma.chatMessage.update({
        where: { id: mid },
        data: {
          content: finalText,
          blocksJson: JSON.stringify([{ type: "text", text: finalText }]),
          metadataJson: JSON.stringify({
            provider,
            model,
            uncertainty: args.uncertainty,
            context: args.contextSummary,
            failed: true,
            cancelled,
            error: message,
          }),
        },
      });
      await this.emitStreamEvent(mid, projectId, conversationId, mid, "message.failed", {
        text: finalText,
        error: message,
        state: cancelled ? "cancelled" : "failed",
      }).catch(() => undefined);
    } finally {
      this.streamControllers.delete(mid);
    }
  }

  private async loadStreamMessage(userId: string, projectId: string, messageId: string) {
    const message = await prisma.chatMessage.findUnique({ where: { id: messageId } });
    if (!message || message.role !== "assistant") {
      throw new NotFoundException("Message not found");
    }
    const conversation = await prisma.chatConversation.findUnique({
      where: { id: message.conversationId },
    });
    if (!conversation || conversation.projectId !== projectId) {
      throw new NotFoundException("Message not found");
    }
    await this.authz.assertProjectAccess(userId, projectId);
    const metadata = parseJsonSafe<Record<string, unknown>>(message.metadataJson, {});
    return { message, conversation, metadata };
  }

  /** 3.2.9: cancel an in-flight generation. Terminal messages are a no-op. */
  async cancelStream(
    userId: string,
    projectId: string,
    messageId: string,
  ): Promise<ChatStreamCancelDto> {
    const { message, metadata } = await this.loadStreamMessage(userId, projectId, messageId);
    if (metadata.streaming !== true) {
      return {
        messageId,
        cancelled: false,
        state: metadata.failed === true ? "failed" : "completed",
      };
    }
    const controller = this.streamControllers.get(messageId);
    if (controller) {
      controller.abort();
      return { messageId, cancelled: true, state: "cancelling" };
    }
    // Orphaned by a restart: finalize honestly instead of hanging forever.
    await prisma.chatMessage.update({
      where: { id: messageId },
      data: {
        metadataJson: JSON.stringify({
          ...metadata,
          streaming: false,
          failed: true,
          cancelled: true,
          error: "Stream interrupted by a server restart.",
        }),
      },
    });
    await this.emitStreamEvent(
      messageId,
      projectId,
      message.conversationId,
      messageId,
      "message.failed",
      { error: "Stream interrupted by a server restart.", state: "cancelled" },
    ).catch(() => undefined);
    void userId;
    return { messageId, cancelled: true, state: "failed" };
  }

  /**
   * 3.2.9: replay + follow one message stream over SSE. Persisted chat
   * events replay first; agent-run events for an executed plan are then
   * bridged into the same envelope (tool.started/completed/failed,
   * agent.status, run.completed/failed, approval.required). The stream
   * closes when the message is terminal and any attached run is terminal.
   * `after` resumes after a sequence number without duplicates.
   */
  async streamEvents(
    userId: string,
    projectId: string,
    messageId: string,
    after = 0,
  ): Promise<Observable<MessageEvent>> {
    const loaded = await this.loadStreamMessage(userId, projectId, messageId);
    void loaded;
    return new Observable<MessageEvent>((subscriber) => {
      let stopped = false;
      let polling = false;
      let lastChatSeq = Math.max(0, after);
      let synthSeq = -1; // lazily set to lastChatSeq when bridging starts
      let lastAgentSeq = 0;
      let chatTerminal = false;
      let runTerminalEmitted = false;
      let approvalEmitted = false;
      const timer = setInterval(() => void poll(), 200);

      const nextSynthSeq = (): number => {
        if (synthSeq < 0) synthSeq = lastChatSeq;
        synthSeq += 1;
        return synthSeq;
      };

      const poll = async (): Promise<void> => {
        if (stopped || polling) return;
        polling = true;
        try {
          const { message, metadata } = await this.loadStreamMessage(userId, projectId, messageId);
          const rows = await prisma.chatStreamEvent.findMany({
            where: { streamKey: messageId, seq: { gt: lastChatSeq } },
            orderBy: { seq: "asc" },
          });
          for (const row of rows) {
            lastChatSeq = row.seq;
            if (row.type === "message.completed" || row.type === "message.failed") {
              chatTerminal = true;
            }
            subscriber.next({ data: this.streamDtoFromRow(row) });
          }
          if (!chatTerminal && rows.length === 0) {
            const seenTerminal = await prisma.chatStreamEvent.findFirst({
              where: {
                streamKey: messageId,
                type: { in: ["message.completed", "message.failed"] },
              },
            });
            if (seenTerminal) chatTerminal = true;
          }
          // Messages finished before streaming existed (or by a buffered
          // send) have no persisted events. Synthesize one terminal event
          // from the stored pair so replay always ends.
          if (
            !chatTerminal &&
            metadata.streaming !== true &&
            rows.length === 0 &&
            lastChatSeq === Math.max(0, after)
          ) {
            const conversationRow = await prisma.chatConversation.findUniqueOrThrow({
              where: { id: message.conversationId },
            });
            const userRow = await prisma.chatMessage.findFirst({
              where: {
                conversationId: message.conversationId,
                role: "user",
                createdAt: { lte: message.createdAt },
              },
              orderBy: { createdAt: "desc" },
            });
            const total = await prisma.chatMessage.count({
              where: { conversationId: message.conversationId },
            });
            const synthetic: ChatStreamEventDto = {
              seq: nextSynthSeq(),
              streamKey: messageId,
              projectId,
              conversationId: message.conversationId,
              messageId,
              runId: typeof metadata.executedRunId === "string" ? metadata.executedRunId : null,
              text: message.content,
              ...(metadata.failed === true
                ? {
                    error:
                      typeof metadata.error === "string" ? metadata.error : "Generation failed.",
                  }
                : {}),
              type: metadata.failed === true ? "message.failed" : "message.completed",
              ...(userRow
                ? {
                    response: {
                      conversation: toConversationDto(conversationRow, total),
                      userMessage: toMessageDto(userRow),
                      assistantMessage: toMessageDto(message),
                      provider: typeof metadata.provider === "string" ? metadata.provider : "",
                      model: typeof metadata.model === "string" ? metadata.model : "",
                      usage:
                        metadata.usage &&
                        typeof metadata.usage === "object" &&
                        !Array.isArray(metadata.usage)
                          ? (metadata.usage as SendChatResponse["usage"])
                          : { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
                      context: this.contextSummaryFromMetadata(metadata, projectId),
                    } satisfies SendChatResponse,
                  }
                : {}),
            };
            subscriber.next({ data: synthetic });
            chatTerminal = true;
          }
          if (rows.length > 0 && synthSeq >= 0 && synthSeq < lastChatSeq) {
            synthSeq = lastChatSeq;
          }

          // Orphan sweep: a streaming placeholder with no activity for ten
          // minutes (restart mid-generation) is finalized as failed.
          if (
            !chatTerminal &&
            metadata.streaming === true &&
            !this.streamControllers.has(messageId)
          ) {
            const last = await prisma.chatStreamEvent.findFirst({
              where: { streamKey: messageId },
              orderBy: { seq: "desc" },
            });
            const lastAt = last?.createdAt ?? message.createdAt;
            if (Date.now() - lastAt.getTime() > 10 * 60 * 1000) {
              await this.cancelStream(userId, projectId, messageId);
            }
          }

          const runId = typeof metadata.executedRunId === "string" ? metadata.executedRunId : null;
          let runState: string | null = null;
          if (runId) {
            const run = await prisma.agentRun.findUnique({ where: { id: runId } });
            runState = run?.state ?? null;
            const events = await prisma.agentEvent.findMany({
              where: { runId, seq: { gt: lastAgentSeq } },
              orderBy: { seq: "asc" },
            });
            for (const ev of events) {
              lastAgentSeq = ev.seq;
              const base = {
                seq: nextSynthSeq(),
                streamKey: messageId,
                projectId,
                conversationId: message.conversationId,
                messageId,
                runId,
              };
              if (ev.type === "TOOL_CALL") {
                subscriber.next({
                  data: {
                    ...base,
                    type: "tool.started",
                    tool: ev.tool ?? undefined,
                    text: ev.message,
                  } as ChatStreamEventDto,
                });
              } else if (ev.type === "TOOL_RESULT") {
                subscriber.next({
                  data: {
                    ...base,
                    type: ev.status === "ok" ? "tool.completed" : "tool.failed",
                    tool: ev.tool ?? undefined,
                    error: ev.status === "ok" ? undefined : ev.message,
                    text: ev.message,
                  } as ChatStreamEventDto,
                });
              } else {
                subscriber.next({
                  data: { ...base, type: "agent.status", state: ev.message } as ChatStreamEventDto,
                });
              }
            }
            if (run && ["COMPLETED", "FAILED", "CANCELLED"].includes(run.state)) {
              if (!runTerminalEmitted) {
                runTerminalEmitted = true;
                subscriber.next({
                  data: {
                    seq: nextSynthSeq(),
                    streamKey: messageId,
                    projectId,
                    conversationId: message.conversationId,
                    messageId,
                    runId,
                    type: run.state === "COMPLETED" ? "run.completed" : "run.failed",
                    state: run.state,
                    error: run.state === "COMPLETED" ? undefined : (run.error ?? run.state),
                  } as ChatStreamEventDto,
                });
              }
              const stagedId =
                typeof metadata.stagedApprovalId === "string" ? metadata.stagedApprovalId : null;
              if (stagedId && !approvalEmitted) {
                approvalEmitted = true;
                subscriber.next({
                  data: {
                    seq: nextSynthSeq(),
                    streamKey: messageId,
                    projectId,
                    conversationId: message.conversationId,
                    messageId,
                    runId,
                    type: "approval.required",
                    stagedApprovalId: stagedId,
                  } as ChatStreamEventDto,
                });
              }
            }
          }

          const runDone =
            !runId ||
            (runState !== null && ["COMPLETED", "FAILED", "CANCELLED"].includes(runState));
          if (chatTerminal && runDone) {
            stopped = true;
            clearInterval(timer);
            subscriber.complete();
          }
        } catch (error) {
          stopped = true;
          clearInterval(timer);
          subscriber.error(error);
        } finally {
          polling = false;
        }
      };

      void poll();
      return () => {
        stopped = true;
        clearInterval(timer);
      };
    });
  }

  // 3.2.7: one summary shape for send responses, stored metadata, and preview.
  private toContextSummary(
    built: Awaited<ReturnType<ContextService["buildContext"]>>,
    memory?: ChatMemoryDiagnosticsDto,
  ): ChatContextSummaryDto {
    return {
      projectId: built.projectId,
      builtAt: built.diagnostics.builtAt ?? new Date().toISOString(),
      tokenBudget: built.diagnostics.tokenBudget,
      tokensUsed: built.diagnostics.tokensUsed,
      tokenEstimateMethod: built.diagnostics.tokenEstimateMethod,
      sources: built.sources,
      droppedRefs: built.diagnostics.droppedRefs,
      droppedBlockCount: built.diagnostics.droppedBlockCount ?? 0,
      truncatedBlockCount: built.diagnostics.truncatedBlockCount,
      uncertainty: built.diagnostics.uncertaintyLevel,
      matchedSourceCount: built.diagnostics.matchedSourceCount ?? 0,
      ...(memory ? { memory } : {}),
    };
  }

  /**
   * 3.2.7: pre-send context inspection. Runs the same engine as a real send
   * but calls no model and persists no message. Any project member (viewer
   * included) may inspect; outsiders still get 404.
   */
  async previewContext(
    userId: string,
    projectId: string,
    input: InspectContextRequestInput,
  ): Promise<ChatContextSummaryDto> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const built = await this.context.buildContext(userId, project.id, {
      prompt: input.prompt,
      selectedEntityIds: input.selectedEntityIds,
      selectedArtifactId: input.selectedArtifactId,
      selectedText: input.selectedText,
      tokenBudget: input.tokenBudget,
      history: [],
    });
    return this.toContextSummary(built);
  }

  // ---- 3.2.2 conversation management ----

  // ---- 3.2.12 conversation memory endpoints ----

  async getConversationMemory(
    userId: string,
    conversationId: string,
  ): Promise<ConversationMemoryDto> {
    const { conversation } = await this.loadConversationForProject(userId, conversationId);
    const row = await this.memory.getMemory(conversation.id);
    return this.memory.toDto(conversation.id, conversation.projectId, row);
  }

  async refreshConversationMemory(
    userId: string,
    conversationId: string,
  ): Promise<ConversationMemoryDto> {
    const { conversation } = await this.loadConversationForProject(userId, conversationId);
    const rows = await prisma.chatMessage.findMany({
      where: { conversationId: conversation.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 1000,
      select: { id: true, role: true, content: true },
    });
    const row = await this.memory.refresh(
      { id: conversation.id, projectId: conversation.projectId },
      rows,
    );
    await prisma.auditEvent.create({
      data: {
        actorId: userId,
        action: "chat.memory_refreshed",
        entity: "chat_conversation",
        entityId: conversation.id,
        workspaceId: conversation.workspaceId,
        metadata: JSON.stringify({
          hasSummary: row !== null,
          coveredMessageCount: row?.coveredMessageCount ?? 0,
          method: row?.method ?? null,
        }),
      },
    });
    return this.memory.toDto(conversation.id, conversation.projectId, row);
  }

  async deleteConversationMemory(
    userId: string,
    conversationId: string,
  ): Promise<DeleteConversationMemoryDto> {
    const { conversation } = await this.loadConversationForProject(userId, conversationId);
    await this.memory.deleteMemory({ id: conversation.id, projectId: conversation.projectId });
    await prisma.auditEvent.create({
      data: {
        actorId: userId,
        action: "chat.memory_deleted",
        entity: "chat_conversation",
        entityId: conversation.id,
        workspaceId: conversation.workspaceId,
        metadata: JSON.stringify({ recentOnly: true }),
      },
    });
    return { deleted: true, conversationId: conversation.id };
  }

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
    // 3.2.14: idempotent execution. Re-executing an already-executed plan
    // returns the original run instead of repeating its side effects.
    if (typeof metadata.executedRunId === "string" && metadata.executedRunId) {
      return this.agents.getRun(userId, metadata.executedRunId);
    }
    const run = await this.agents.createRun(userId, conversation.projectId, {
      mode: "AGENT",
      prompt: plan.summary?.trim() || message.content,
      // Only an explicit, non-empty recorded model is forwarded (3.2.13
      // validation would otherwise reject legacy placeholder labels).
      model: typeof metadata.model === "string" && metadata.model ? metadata.model : undefined,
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
