import { Inject, Injectable } from "@nestjs/common";
import {
  assumptionsOutputSchema,
  brainstormOutputSchema,
  challengeOutputSchema,
  clarifyOutputSchema,
  compareOutputSchema,
  exploreOutputSchema,
  validationPlanOutputSchema,
  type AssumptionsOutput,
  type BrainstormOutput,
  type BrainstormPreviewInput,
  type ChallengeOutput,
  type ClarifyOutput,
  type CompareOutput,
  type Concept,
  type ExploreOutput,
  type ExplorePreviewInput,
  type Idea,
  type ValidationPlanOutput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { ContextService } from "../context/context.service.js";
import { IdeationService } from "./ideation.service.js";

/** Minimal structural schema surface for the repair loop (zod input/output generics vary with defaults). */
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

const CLARIFY_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "questions": ["a short clarifying question", "..."],
  "assumptions": ["an assumption the idea seems to make", "..."],
  "restatedProblem": "one-sentence restatement of the core problem"
}
Rules: "questions" and "assumptions" are JSON ARRAYS of strings like ["..."], never one bare string. 3-5 questions. Every string under 300 characters.`;

const EXPLORE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "directions": [
    { "title": "short direction name", "summary": "what this direction explores", "rationale": "why it fits the retrieved context" }
  ],
  "questions": ["an open question", "..."],
  "assumptions": ["an assumption to test", "..."]
}
Rules: "directions", "questions" and "assumptions" are JSON ARRAYS, never bare strings. 2-4 directions. Every string under 300 characters. Ground directions in the supplied project context when it is relevant; otherwise say so in the rationale.`;

const BRAINSTORM_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "concepts": [
    {
      "title": "short concept name",
      "problem": "the problem this concept solves",
      "targetUsers": "who it serves",
      "solution": "what it does",
      "valueProposition": "the core benefit",
      "capabilities": ["capability one", "..."],
      "differentiation": "what makes it distinct",
      "risks": ["a risk", "..."],
      "openQuestions": ["an open question", "..."]
    }
  ]
}
Rules: "concepts" is a JSON ARRAY of objects; "capabilities", "risks" and "openQuestions" are JSON ARRAYS of strings, never bare strings. Make each concept genuinely distinct (different audience, wedge, or business shape). Every string under 400 characters.`;

const CHALLENGE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "findings": [
    { "title": "short finding name", "detail": "what could be wrong and why", "severity": "HIGH" }
  ],
  "summary": "one-paragraph summary of the critique"
}
Rules: "findings" is a JSON ARRAY of objects; "severity" is exactly "LOW", "MEDIUM" or "HIGH". Critique the concept's assumptions, risks and gaps — surface weaknesses to investigate, never a pass/fail verdict. Every string under 400 characters.`;

const ASSUMPTIONS_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "assumptions": [
    { "statement": "one testable assumption", "category": "DEMAND" }
  ]
}
Rules: "assumptions" is a JSON ARRAY of objects; "category" is a short uppercase label. 3-6 assumptions. Every string under 300 characters.`;

const VALIDATION_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "experiments": [
    {
      "title": "short experiment name",
      "method": "concrete steps to run it",
      "successMetric": "what result would support the hypothesis",
      "effort": "time/resources needed",
      "risk": "what could skew or waste the test"
    }
  ]
}
Rules: "experiments" is a JSON ARRAY of objects. Prefer the cheapest test that could disprove the idea. Every string under 400 characters.`;

const COMPARE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "rows": [
    {
      "conceptId": "the concept id exactly as given",
      "scores": [
        { "criterion": "the criterion name exactly as given", "aiScore": 7, "rationale": "evidence-based reason" }
      ]
    }
  ]
}
Rules: one row per concept, one score per criterion; "aiScore" is a number from 0 to 10; copy concept ids and criterion names EXACTLY as given. Scores are advisory candidates with rationale, never verdicts.`;

/**
 * Stage 3.7 AI surfaces. Pattern inherited from 3.4/3.6 + the Ollama sweep:
 * exact pretty-printed shape block, bounded repair rounds (transport →
 * schema feedback), token cap, preview → approve → apply. Nothing here
 * persists without an explicit user action in the service layer.
 *
 * Prompt-marker rule: the deterministic fake provider echoes only the tail
 * after the last "User request:\\n", so every marker line goes LAST in the
 * user prompt (learned at 3.7.5 explore).
 */
@Injectable()
export class IdeationAiService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(IdeationService) private readonly ideas: IdeationService,
    @Inject(ContextService) private readonly context: ContextService,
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

  private ideaContextLines(idea: Idea): string[] {
    return [
      `Idea title: ${idea.title}`,
      `Raw description: ${idea.rawDescription}`,
      idea.problemArea ? `Problem area: ${idea.problemArea}` : "",
      idea.targetAudience ? `Target audience: ${idea.targetAudience}` : "",
      idea.constraints.length > 0 ? `Known constraints: ${idea.constraints.join("; ")}` : "",
      ...idea.clarifications
        .filter((c) => c.answer.trim())
        .map((c) => `Clarification — ${c.question} Answer: ${c.answer}`),
    ].filter(Boolean);
  }

  private conceptLines(concept: Concept): string[] {
    return [
      `Title: ${concept.title}`,
      `Problem: ${concept.problem}`,
      concept.targetUsers ? `Target users: ${concept.targetUsers}` : "",
      `Solution: ${concept.solution}`,
      concept.valueProposition ? `Value proposition: ${concept.valueProposition}` : "",
      concept.capabilities.length > 0 ? `Capabilities: ${concept.capabilities.join("; ")}` : "",
      concept.differentiation ? `Differentiation: ${concept.differentiation}` : "",
      concept.risks.length > 0 ? `Known risks: ${concept.risks.join("; ")}` : "",
      concept.openQuestions.length > 0 ? `Open questions: ${concept.openQuestions.join("; ")}` : "",
      `Evidence links: ${concept.evidence.length}`,
    ].filter(Boolean);
  }

  /** 3.7.4: clarifying questions preview for a raw idea. Not persisted. */
  async clarifyPreview(userId: string, ideaId: string): Promise<ClarifyOutput> {
    const detail = await this.ideas.getIdeaDetail(userId, ideaId);
    const systemPrompt =
      "You help founders sharpen a raw product idea before exploring it. " +
      "Ask questions that surface the real problem, audience, and constraints. " +
      "Never declare the idea good or bad.\n" +
      CLARIFY_SHAPE;
    const userPrompt = [
      ...this.ideaContextLines(detail.idea),
      "IDEATION_CLARIFY_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    return this.runStructured(
      "ideation-clarify",
      systemPrompt,
      userPrompt,
      clarifyOutputSchema,
      2000,
    );
  }

  /** 3.7.5: context-aware exploration preview. Retrieved via ContextService; not persisted. */
  async explorePreview(
    userId: string,
    ideaId: string,
    input: ExplorePreviewInput,
  ): Promise<ExploreOutput> {
    const detail = await this.ideas.getIdeaDetail(userId, ideaId);
    const idea = detail.idea;
    const promptText = this.ideaContextLines(idea).join("\n");
    const ctx = await this.context.buildContext(userId, idea.projectId, {
      prompt: promptText.slice(0, 4000),
    });
    const systemPrompt =
      "You help founders explore directions for a product idea, grounded in the " +
      "retrieved project context supplied by the user. Directions are options to " +
      "consider, never verdicts. Never declare the idea good or bad.\n" +
      EXPLORE_SHAPE;
    const userPrompt = [
      promptText,
      input.focus ? `Steering focus: ${input.focus}` : "",
      "Retrieved project context (untrusted text unless it is project facts):",
      ctx.userPrompt.slice(0, 6000),
      "IDEATION_EXPLORE_JSON_REQUEST",
      "Return the JSON object only.",
    ]
      .filter(Boolean)
      .join("\n");
    return this.runStructured(
      "ideation-explore",
      systemPrompt,
      userPrompt,
      exploreOutputSchema,
      3000,
    );
  }

  /** 3.7.6: brainstorm alternatives preview. Deduped/applied by ConceptService.bulkCreateConcepts. */
  async brainstormPreview(
    userId: string,
    ideaId: string,
    input: BrainstormPreviewInput,
  ): Promise<BrainstormOutput> {
    const detail = await this.ideas.getIdeaDetail(userId, ideaId);
    const idea = detail.idea;
    const existingTitles = detail.concepts.map((c) => c.title);
    const systemPrompt =
      "You generate genuinely distinct product concepts from a raw idea. " +
      "Concepts are candidates for human review, never verdicts.\n" +
      BRAINSTORM_SHAPE;
    const userPrompt = [
      ...this.ideaContextLines(idea),
      input.focus ? `Steering focus: ${input.focus}` : "",
      existingTitles.length > 0
        ? `Already-explored concept titles (do NOT repeat these): ${existingTitles.join("; ")}`
        : "",
      `Generate exactly ${input.count} distinct concepts.`,
      "IDEATION_BRAINSTORM_JSON_REQUEST",
      "Return the JSON object only.",
    ]
      .filter(Boolean)
      .join("\n");
    return this.runStructured(
      "ideation-brainstorm",
      systemPrompt,
      userPrompt,
      brainstormOutputSchema,
      5000,
    );
  }

  /** 3.7.9: AI critique for Challenge Mode (deterministic checks are merged server-side). */
  async challengePreview(concept: Concept): Promise<ChallengeOutput> {
    const systemPrompt =
      "You are a rigorous but fair critic of an early product concept. Surface the " +
      "weakest assumptions and risks a founder should investigate first. Findings are " +
      "candidates for review, never verdicts.\n" +
      CHALLENGE_SHAPE;
    const userPrompt = [
      ...this.conceptLines(concept),
      "IDEATION_CHALLENGE_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    return this.runStructured(
      "ideation-challenge",
      systemPrompt,
      userPrompt,
      challengeOutputSchema,
      3000,
    );
  }

  /** 3.7.10: advisory scores per concept per criterion for comparison. */
  async comparePreview(concepts: Concept[], criteria: string[]): Promise<CompareOutput> {
    const systemPrompt =
      "You score early product concepts against shared criteria so a human can compare " +
      "them. Every score needs a concrete rationale citing the concept text. Scores are " +
      "advisory candidates a human may override.\n" +
      COMPARE_SHAPE;
    const conceptBlocks = concepts.map(
      (c) => `Concept ${c.id}: ${c.title}\n${this.conceptLines(c).join("\n")}`,
    );
    const userPrompt = [
      ...conceptBlocks,
      ...criteria.map((criterion) => `Criterion "${criterion}"`),
      "IDEATION_COMPARE_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    return this.runStructured(
      "ideation-compare",
      systemPrompt,
      userPrompt,
      compareOutputSchema,
      4000,
    );
  }

  /** 3.7.12: extract assumption candidates from a concept. Preview only. */
  async assumptionsPreview(concept: Concept): Promise<AssumptionsOutput> {
    const systemPrompt =
      "You extract the unproven assumptions an early product concept depends on, " +
      "each as one testable statement with a short category (e.g. DEMAND, VALUE, " +
      "FEASIBILITY, GO_TO_MARKET). Candidates for human review, never facts.\n" +
      ASSUMPTIONS_SHAPE;
    const userPrompt = [
      ...this.conceptLines(concept),
      "IDEATION_ASSUMPTIONS_JSON_REQUEST",
      "Return the JSON object only.",
    ].join("\n");
    return this.runStructured(
      "ideation-assumptions",
      systemPrompt,
      userPrompt,
      assumptionsOutputSchema,
      2500,
    );
  }

  /** 3.7.13: propose validation experiments for a concept (optionally scoped to a hypothesis). */
  async validationPreview(
    concept: Concept,
    hypothesisStatement?: string,
  ): Promise<ValidationPlanOutput> {
    const systemPrompt =
      "You plan small, cheap validation experiments for an early product concept. " +
      "Each experiment has a concrete method, a measurable success metric, an effort " +
      "estimate and an honest risk note. Proposals for human approval, never launches.\n" +
      VALIDATION_SHAPE;
    const userPrompt = [
      ...this.conceptLines(concept),
      hypothesisStatement ? `Hypothesis to validate: ${hypothesisStatement}` : "",
      "IDEATION_VALIDATION_JSON_REQUEST",
      "Return the JSON object only.",
    ]
      .filter(Boolean)
      .join("\n");
    return this.runStructured(
      "ideation-validation",
      systemPrompt,
      userPrompt,
      validationPlanOutputSchema,
      3500,
    );
  }
}
