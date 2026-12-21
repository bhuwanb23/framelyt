import { Inject, Injectable } from "@nestjs/common";
import { clarifyOutputSchema, type ClarifyOutput } from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { IdeationService } from "./ideation.service.js";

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

/**
 * Stage 3.7 AI surfaces. Pattern inherited from 3.4/3.6 + the Ollama sweep:
 * exact pretty-printed shape block, bounded repair rounds (transport →
 * schema feedback), token cap, preview → approve → apply. Nothing here
 * persists without an explicit user action in the service layer.
 */
@Injectable()
export class IdeationAiService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(IdeationService) private readonly ideas: IdeationService,
  ) {}

  /** 3.7.4: clarifying questions preview for a raw idea. Not persisted. */
  async clarifyPreview(userId: string, ideaId: string): Promise<ClarifyOutput> {
    const detail = await this.ideas.getIdeaDetail(userId, ideaId);
    const idea = detail.idea;
    const systemPrompt =
      "You help founders sharpen a raw product idea before exploring it. " +
      "Ask questions that surface the real problem, audience, and constraints. " +
      "Never declare the idea good or bad.\n" +
      CLARIFY_SHAPE;
    const userPrompt = [
      "IDEATION_CLARIFY_JSON_REQUEST",
      `Idea title: ${idea.title}`,
      `Raw description: ${idea.rawDescription}`,
      idea.problemArea ? `Problem area: ${idea.problemArea}` : "",
      idea.targetAudience ? `Target audience: ${idea.targetAudience}` : "",
      idea.constraints.length > 0 ? `Known constraints: ${idea.constraints.join("; ")}` : "",
      "Return the JSON object only.",
    ]
      .filter(Boolean)
      .join("\n");

    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[ideation-clarify] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let data: unknown;
      try {
        const result = await this.ai.generateStructured({
          maxTokens: 2000,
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
          `Previous reply was not usable (${code}). Return ONLY one compact JSON object matching the shape exactly: arrays of strings for questions and assumptions.`,
        ];
        continue;
      }
      const parsed = clarifyOutputSchema.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      );
    }
    throw new Error("Clarify preview failed after repair rounds");
  }
}
