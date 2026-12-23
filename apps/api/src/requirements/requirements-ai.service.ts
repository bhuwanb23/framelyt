import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  dedupeVerdictOutputSchema,
  extractRequirementsOutputSchema,
  generateRequirementsOutputSchema,
  requirementQualityCritiqueOutputSchema,
  reviseRequirementOutputSchema,
  type ExtractPreviewInput,
  type GeneratePreviewInput,
  type ExtractRequirementsOutput,
  type GenerateRequirementsOutput,
  type RequirementDto,
  type RevisePreviewInput,
  type ReviseRequirementOutput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { RequirementsService } from "./requirements.service.js";
import {
  loadCanvasText,
  loadConceptText,
  loadDocumentText,
  loadIdeaText,
  loadResearchText,
} from "./requirements-sources.js";

/** Minimal structural schema surface for the repair loop (mirrors ideation-ai). */
interface StructuredSchema<T> {
  safeParse(data: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: Array<{ path: Array<string | number>; message: string }> };
      };
}

function providerErrorCode(error: unknown): string {
  return error !== null &&
    typeof error === "object" &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
    ? (error as { code: string }).code
    : "AI_PROVIDER_ERROR";
}

const EXTRACT_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "candidates": [
    {
      "title": "short requirement title",
      "description": "what the system must do, in one or two sentences",
      "reqType": "FUNCTIONAL",
      "priority": "MUST",
      "origin": "EXPLICIT",
      "rationale": "why this requirement exists",
      "sourceExcerpt": "the exact source phrase this came from",
      "openQuestions": ["an unresolved question this raises"]
    }
  ],
  "questions": ["a question the source leaves unresolved"]
}
Rules: "candidates" is a JSON ARRAY of objects; "reqType" is exactly one of BUSINESS, USER, FUNCTIONAL, NONFUNCTIONAL, TECHNICAL_CONSTRAINT, COMPLIANCE, INTEGRATION, DATA; "origin" is EXPLICIT (stated in source), INFERRED (implied by it) or SUGGESTED (your improvement); "priority" is MUST, SHOULD, COULD or WONT. Do not invent regulatory obligations or numeric performance targets the source does not state. Every string under 500 characters.`;

const GENERATE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "requirements": [
    {
      "title": "short requirement title",
      "description": "what the system must do",
      "reqType": "FUNCTIONAL",
      "priority": "MUST",
      "rationale": "why it exists, tied to the evidence",
      "acceptanceCriteria": [
        { "format": "GIVEN_WHEN_THEN", "text": "Given..., when..., then..." }
      ],
      "assumptions": ["an assumption this requirement rests on"]
    }
  ],
  "openQuestions": ["a decision the team still needs to make"]
}
Rules: "requirements" is a JSON ARRAY of objects; "reqType" is exactly one of BUSINESS, USER, FUNCTIONAL, NONFUNCTIONAL, TECHNICAL_CONSTRAINT, COMPLIANCE, INTEGRATION, DATA; "priority" is MUST, SHOULD, COULD or WONT; criteria "format" is GIVEN_WHEN_THEN or CHECKLIST. Generate a coherent MVP set: core functional requirements plus relevant nonfunctional and integration ones. Do NOT repeat the existing titles listed by the user. Do not invent numeric targets the context does not state. Every string under 500 characters.`;

const REVISE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "revisedTitle": "only when the action rewrites the title",
  "revisedDescription": "only when the action rewrites the description",
  "criteria": [
    { "format": "GIVEN_WHEN_THEN", "text": "testable completion condition" }
  ],
  "splitCandidates": [
    { "title": "part title", "description": "independent slice", "rationale": "why split here" }
  ],
  "assumptions": ["an assumption to verify"],
  "notes": ["one short explanation of what you changed and why"]
}
Rules: include ONLY the fields the requested action calls for (omit the others entirely). "criteria" and "splitCandidates" are JSON ARRAYS of objects; criteria "format" is GIVEN_WHEN_THEN or CHECKLIST. Never invent numeric targets the requirement does not state. Every string under 500 characters.`;

const QUALITY_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "findings": [
    {
      "dimension": "AMBIGUITY",
      "title": "short finding name",
      "detail": "what is weak and why it matters",
      "severity": "HIGH",
      "suggestion": "how a human could strengthen it (no invented numbers)"
    }
  ],
  "summary": "one-paragraph quality summary"
}
Rules: "findings" is a JSON ARRAY of objects; "dimension" is exactly one of CLARITY, COMPLETENESS, TESTABILITY, CONSISTENCY, FEASIBILITY, TRACEABILITY, ATOMICITY, SCOPE, AMBIGUITY; "severity" is LOW, MEDIUM or HIGH. Flag subjective terms (fast, easy, robust) as ambiguity without inventing replacement targets. Every string under 500 characters.`;

const DEDUPE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "verdicts": [
    { "pair": "P1", "kind": "DUPLICATE", "confidence": 0.9, "explanation": "why these two collide or coincide" }
  ]
}
Rules: one verdict per pair label exactly as given (P1, P2, ...); "kind" is exactly DUPLICATE, CONFLICT or RELATED; "confidence" is a number from 0 to 1. DUPLICATE means the same behavior stated twice; CONFLICT means both cannot hold at once. Every string under 500 characters.`;

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Stage 3.8 AI surfaces (3.8.4 extract, 3.8.5 generate, 3.8.7/3.8.8 revise).
 * Inherited pattern: exact shape block, bounded repair rounds, token caps,
 * preview → approve → apply. Nothing persists here. Prompt-marker rule:
 * markers go LAST in the user prompt (fake provider echoes the tail).
 */
@Injectable()
export class RequirementsAiService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
  ) {}

  private async runStructured<T>(
    label: string,
    systemPrompt: string,
    userPrompt: string,
    schema: StructuredSchema<T>,
    maxTokens: number,
  ): Promise<T> {
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[${label}] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let data: unknown;
      try {
        const result = await this.ai.generateStructured({
          maxTokens,
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content:
                feedback.length > 0
                  ? `${userPrompt}\n\nYour previous reply was invalid:\n${feedback.join("\n")}\nReturn corrected JSON only.`
                  : userPrompt,
            },
          ],
        });
        data = result.data;
      } catch (error) {
        const code = providerErrorCode(error);
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${code}). Return ONLY one compact JSON object matching the shape exactly, with arrays where the shape shows arrays.`,
        ];
        continue;
      }
      const parsed = schema.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      );
    }
    throw new Error(`${label} failed after repair rounds`);
  }

  private async existingRequirements(projectId: string) {
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "REQUIREMENT" },
      select: { id: true, title: true, payloadJson: true },
      take: 500,
    });
    return rows.map((r) => {
      let key = "";
      try {
        const p = JSON.parse(r.payloadJson) as Record<string, unknown>;
        key = typeof p.key === "string" ? p.key : "";
      } catch {
        key = "";
      }
      return { id: r.id, title: r.title, key };
    });
  }

  /** 3.8.4: extract requirement candidates from a source. Preview only. */
  async extractPreview(
    userId: string,
    projectId: string,
    input: ExtractPreviewInput,
  ): Promise<ExtractRequirementsOutput> {
    await this.authz.assertProjectAccess(userId, projectId);
    let text: string;
    let location: string;
    switch (input.sourceKind) {
      case "NOTES":
        text = input.text ?? "";
        location = "Imported notes";
        break;
      case "DOCUMENT": {
        const loaded = await loadDocumentText(projectId, input.sourceId ?? "");
        text = loaded.text;
        location = loaded.location;
        break;
      }
      case "CANVAS": {
        const loaded = await loadCanvasText(projectId, input.sourceId ?? "");
        text = loaded.text;
        location = loaded.location;
        break;
      }
      case "CONCEPT": {
        const loaded = await loadConceptText(projectId, input.sourceId ?? "");
        text = loaded.text;
        location = loaded.location;
        break;
      }
      case "RESEARCH_SESSION": {
        const loaded = await loadResearchText(projectId, input.sourceId ?? "");
        text = loaded.text;
        location = loaded.location;
        break;
      }
    }
    const existing = await this.existingRequirements(projectId);
    const systemPrompt =
      "You extract product requirements from source text. Distinguish what is " +
      "explicitly stated from what you infer or suggest. Never fabricate obligations " +
      "the source does not support.\n" +
      EXTRACT_SHAPE;
    const userPrompt = [
      `Source (${location}):`,
      text.slice(0, 10000),
      existing.length > 0
        ? `Existing requirement titles in this project (flag nothing yourself; just extract): ${existing
            .map((e) => e.title)
            .slice(0, 60)
            .join("; ")}`
        : "",
      "REQUIREMENT_EXTRACT_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    const out = await this.runStructured(
      "requirements-extract",
      systemPrompt,
      userPrompt,
      extractRequirementsOutputSchema,
      5000,
    );
    const byTitle = new Map(existing.map((e) => [normalizeTitle(e.title), e.key]));
    return {
      ...out,
      candidates: out.candidates.map((c) => {
        const duplicateOfKey = byTitle.get(normalizeTitle(c.title));
        return duplicateOfKey ? { ...c, duplicateOfKey } : c;
      }),
    };
  }

  /** 3.8.5: generate MVP requirement candidates from focus + source context. */
  async generatePreview(
    userId: string,
    projectId: string,
    input: GeneratePreviewInput,
  ): Promise<GenerateRequirementsOutput> {
    await this.authz.assertProjectAccess(userId, projectId);
    let sourceText = "";
    switch (input.mode) {
      case "FEATURE_TEXT":
        break;
      case "IDEA":
        sourceText = (await loadIdeaText(projectId, input.sourceId ?? "")).text;
        break;
      case "CONCEPT":
        sourceText = (await loadConceptText(projectId, input.sourceId ?? "")).text;
        break;
      case "RESEARCH":
        sourceText = (await loadResearchText(projectId, input.sourceId ?? "")).text;
        break;
      case "PRD":
        sourceText = (await loadDocumentText(projectId, input.sourceId ?? "")).text;
        break;
      case "DIAGRAM":
        sourceText = (await loadCanvasText(projectId, input.sourceId ?? "")).text;
        break;
    }
    const existing = await this.existingRequirements(projectId);
    const systemPrompt =
      "You draft structured product requirements for an MVP. Mark inferred items " +
      "honestly, in assumptions and open questions; never invent regulatory " +
      "obligations or numeric performance targets the context does not state.\n" +
      GENERATE_SHAPE;
    const userPrompt = [
      `Focus: ${input.focus}`,
      sourceText ? `Source context:\n${sourceText.slice(0, 8000)}` : "",
      existing.length > 0
        ? `Existing requirement titles — do NOT repeat these:\n${existing
            .map((e) => `- ${e.title}`)
            .slice(0, 100)
            .join("\n")}`
        : "No existing requirements yet in this project.",
      "REQUIREMENT_GENERATE_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    return this.runStructured(
      "requirements-generate",
      systemPrompt,
      userPrompt,
      generateRequirementsOutputSchema,
      6000,
    );
  }

  /** 3.8.7/3.8.8: one editor action preview (clarify, criteria, split, ...). */
  async revisePreview(
    userId: string,
    entityId: string,
    input: RevisePreviewInput,
  ): Promise<ReviseRequirementOutput> {
    const req: RequirementDto = await this.requirements.getRequirement(userId, entityId);
    const systemPrompt =
      "You improve ONE product requirement according to the requested action. " +
      "Your reply is a proposal a human reviews; never invent numeric targets " +
      "the requirement does not state.\n" +
      REVISE_SHAPE;
    const userPrompt = [
      `Requirement ${req.key || ""}: ${req.title}`,
      `Type: ${req.reqType}; lifecycle: ${req.lifecycle}; priority: ${req.priority ?? "unspecified"}; scope: ${req.scope}`,
      `Description: ${req.description}`,
      req.rationale ? `Rationale: ${req.rationale}` : "",
      req.openQuestions.length ? `Open questions: ${req.openQuestions.join("; ")}` : "",
      req.acceptanceCriteria.length
        ? `Existing criteria:\n${req.acceptanceCriteria.map((c) => `- (${c.format}) ${c.text}`).join("\n")}`
        : "Existing criteria: none",
      `Action: ${input.action}`,
      "REQUIREMENT_REVISE_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    return this.runStructured(
      "requirements-revise",
      systemPrompt,
      userPrompt,
      reviseRequirementOutputSchema,
      3000,
    );
  }

  /** 3.8.9: AI quality critique (merged with deterministic checks by the caller). */
  async qualityPreview(
    req: RequirementDto,
  ): Promise<import("@onesource/shared").RequirementQualityCritiqueOutput> {
    const systemPrompt =
      "You critique ONE product requirement for quality: clarity, completeness, " +
      "testability, consistency, feasibility, traceability, atomicity, scope and " +
      "ambiguity. Findings are candidates for a human reviewer, never pass/fail " +
      "verdicts. Never invent numeric targets the requirement does not state.\n" +
      QUALITY_SHAPE;
    const userPrompt = [
      `Requirement ${req.key || ""}: ${req.title}`,
      `Type: ${req.reqType}; lifecycle: ${req.lifecycle}; priority: ${req.priority ?? "unspecified"}; scope: ${req.scope}`,
      `Description: ${req.description}`,
      req.rationale ? `Rationale: ${req.rationale}` : "Rationale: (none recorded)",
      req.targetUser ? `Target user: ${req.targetUser}` : "Target user: (not named)",
      req.verificationMethod
        ? `Verification method: ${req.verificationMethod}`
        : "Verification method: (none)",
      req.acceptanceCriteria.length
        ? `Acceptance criteria:\n${req.acceptanceCriteria.map((c) => `- (${c.format}) ${c.text}`).join("\n")}`
        : "Acceptance criteria: none",
      "REQUIREMENT_QUALITY_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    return this.runStructured(
      "requirements-quality",
      systemPrompt,
      userPrompt,
      requirementQualityCritiqueOutputSchema,
      3000,
    );
  }

  /** 3.8.10: AI verdicts for candidate duplicate/conflict pairs. */
  async dedupeCompare(
    pairs: Array<{ label: string; a: RequirementDto; b: RequirementDto }>,
  ): Promise<import("@onesource/shared").DedupeVerdictOutput> {
    const systemPrompt =
      "You compare pairs of product requirements and classify each pair: DUPLICATE " +
      "(same behavior stated twice), CONFLICT (statements that cannot both hold), or " +
      "RELATED (overlapping but compatible). Your verdicts are candidates for human " +
      "review, never final decisions.\n" +
      DEDUPE_SHAPE;
    const lines = pairs.flatMap((p) => [
      `Pair ${p.label}: ${p.a.key || "REQ-?"} "${p.a.title}" :: ${p.a.description}`,
      `vs ${p.b.key || "REQ-?"} "${p.b.title}" :: ${p.b.description}`,
    ]);
    const userPrompt = [
      ...lines,
      "REQUIREMENT_DEDUPE_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    return this.runStructured(
      "requirements-dedupe",
      systemPrompt,
      userPrompt,
      dedupeVerdictOutputSchema,
      4000,
    );
  }
}
