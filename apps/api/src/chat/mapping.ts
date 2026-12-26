import { BadRequestException } from "@nestjs/common";
import {
  parseJsonSafe,
  type ChatConversationDto,
  type ChatPlanStatus,
  type ChatMessageDto,
  type ContextSourceDto,
  type UncertaintyLevel,
} from "@onesource/shared";

/** 3.2.13: stable AI_* code from a gateway BadRequestException, if any. */
export function providerErrorCode(error: unknown): string | null {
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

// 3.2.5: Plan Mode prompt. The model returns JSON only. The server checks
// every field, tool name, dependency, and cycle before it stores the plan.
export const PLAN_SYSTEM_PROMPT = [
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

export function uncertaintyOf(value: string): UncertaintyLevel {
  if (value === "low" || value === "medium" || value === "high") return value;
  return "high";
}

export type ChatMessageRow = {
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

export function toMessageDto(row: ChatMessageRow): ChatMessageDto {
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

export type ChatConversationRow = {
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

export function toConversationDto(
  row: ChatConversationRow,
  messageCount: number,
): ChatConversationDto {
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

export const MESSAGE_SELECT = {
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
