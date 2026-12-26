import { runWithRetry, type ChatMessage, type ModelInfo, type Usage } from "@onesource/shared";

// Phase 1.9: AI provider foundation. One interface. Many providers. No agent logic here.
export const packageName = "@onesource/ai-core" as const;
export type PackageName = typeof packageName;

export type AiProviderId = "openai-compatible" | "anthropic" | "google" | "test";

export interface GenerateInput {
  model?: string;
  messages: ChatMessage[];
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface GenerateResult {
  provider: AiProviderId;
  model: string;
  text: string;
  usage: Usage;
  finishReason: string;
  latencyMs: number;
}

export interface ToolCallShape {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface StructuredResult<T = unknown> {
  data: T;
  rawText: string;
  usage: Usage;
  model: string;
  provider: AiProviderId;
}

export class AiProviderError extends Error {
  readonly code: string;
  readonly status?: number;
  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = "AiProviderError";
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

/** 1.9.1: the provider contract. */
export interface AiProvider {
  readonly id: AiProviderId;
  listModels(): Promise<ModelInfo[]>;
  generate(input: GenerateInput): Promise<GenerateResult>;
  stream(input: GenerateInput): AsyncIterable<string>;
  generateStructured<T>(input: GenerateInput): Promise<StructuredResult<T>>;
  callTools(
    input: GenerateInput,
    tools: unknown[],
  ): Promise<{ text: string; toolCalls: ToolCallShape[]; usage: Usage; model: string }>;
  isConfigured(): boolean;
}

export interface AiConfig {
  provider?: string;
  defaultModel?: string;
  timeoutMs?: number;
  maxRetries?: number;
  tokenBudget?: number;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  anthropicApiKey?: string;
  googleApiKey?: string;
}

function estimateText(messages: ChatMessage[]): string {
  // 3.2.3: echo the user's own words. The user turn carries context blocks
  // plus a "User request:\n" tail (context.service). Echo only the tail so
  // tests see their prompt come back (markdown proof included). Direct
  // generate() calls without the marker echo the whole last user turn.
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser)
    return messages
      .map((m) => m.content)
      .join("\n")
      .trim();
  const marker = "User request:\n";
  const at = lastUser.content.lastIndexOf(marker);
  // 3.4.14: structured edit/quality prompts list block ids BEFORE any
  // grounded-context "User request:" tail (buildContext userPrompt), so
  // tail-extraction would drop the anchoring lines. Keep the full turn
  // for those marker prompts.
  const hasStructuredMarker =
    lastUser.content.includes("DOCUMENT_EDIT_JSON_REQUEST") ||
    lastUser.content.includes("QUALITY_JSON_REQUEST");
  const source =
    at >= 0 && !hasStructuredMarker ? lastUser.content.slice(at + marker.length) : lastUser.content;
  return source.trim();
}

function countApprox(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

// 1.9.5: deterministic fake provider. Same input gives same output. Tests need no paid key.
export class TestAiProvider implements AiProvider {
  readonly id: AiProviderId = "test";
  constructor(private readonly fixedModel = "test-model-1") {}

  isConfigured(): boolean {
    return true;
  }

  async listModels(): Promise<ModelInfo[]> {
    return [
      {
        provider: "test",
        id: this.fixedModel,
        displayName: "Test model (fake)",
        capabilities: ["text", "streaming", "structured-output", "tool-calling"],
        contextLimit: 8192,
        configured: true,
        pricing: null,
      },
    ];
  }

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const source = estimateText(input.messages);
    const text =
      source.length > 0 ? `Fake reply: ${source.slice(0, 200)}` : "Fake reply: (empty input)";
    const promptTokens = countApprox(source);
    const completionTokens = countApprox(text);
    return {
      provider: "test",
      model: input.model ?? this.fixedModel,
      text,
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens },
      finishReason: "stop",
      latencyMs: 1,
    };
  }

  async *stream(input: GenerateInput): AsyncIterable<string> {
    const result = await this.generate(input);
    for (const chunk of result.text.split(" ")) {
      yield chunk + " ";
    }
  }

  async generateStructured<T>(input: GenerateInput): Promise<StructuredResult<T>> {
    const source = estimateText(input.messages);
    // 3.2.5: deterministic fake plan for Plan Mode tests. Same input gives
    // the same plan. Real providers must return real JSON (no fake plan).
    let payload: Record<string, unknown> = { echo: source.slice(0, 500), ok: true };
    if (source.includes("PLAN_JSON_REQUEST")) {
      const prompt = source.replace("PLAN_JSON_REQUEST", "").trim().slice(0, 300);
      const short = prompt.slice(0, 80);
      payload = {
        ok: true,
        summary: `Plan for: ${short}`,
        assumptions: [
          "Only workspace sources and Product Brain facts are used.",
          "The plan is a proposal until a person approves it.",
        ],
        risks: [
          "Sources may not cover every part of the request.",
          "Effort estimates are rough until the team confirms scope.",
        ],
        steps: [
          {
            id: "step-1",
            objective: `Collect matching project facts for: ${short}`,
            dependencies: [],
            requiredTools: ["knowledge.search"],
            expectedOutput: "A short list of matching passages with source titles.",
            risks: ["Keyword search can miss related wording."],
            completionCondition: "At least one matching source is listed, or the gap is stated.",
            effort: { estimate: "5 minutes", uncertainty: "low" },
            toolInput: { query: prompt.slice(0, 200), limit: 5 },
          },
          {
            id: "step-2",
            objective: "Review requirements that shape this request",
            dependencies: ["step-1"],
            requiredTools: ["product_entity.search"],
            expectedOutput: "A list of live requirements with titles and status.",
            risks: ["No requirements may exist yet."],
            completionCondition: "Requirement list is reviewed or the empty state is stated.",
            effort: { estimate: "5 minutes", uncertainty: "low" },
            toolInput: { type: "REQUIREMENT" },
          },
          {
            id: "step-3",
            objective: "Create a draft outcome document for human review",
            dependencies: ["step-1", "step-2"],
            requiredTools: ["artifact.create_draft"],
            expectedOutput: "A DRAFT document with the plan outcome. It stays staged for approval.",
            risks: ["A draft can be wrong until a person reviews it."],
            completionCondition: "Draft document exists with status DRAFT.",
            effort: { estimate: "10 minutes", uncertainty: "medium" },
            toolInput: {
              type: "DOCUMENT",
              title: `Plan outcome: ${prompt.slice(0, 60)}`,
              contentFormat: "TEXT",
              content: `Draft outcome for: ${prompt}`,
            },
          },
        ],
      };
    }
    // 3.13.8: deterministic fake presentation outline. Cites only
    // ids listed in the prompt's entity lines; the FABRICATE_EVIDENCE
    // token in the goal forces a fabricated citation so the server
    // grounding validator has something real to reject.
    if (source.includes("PRESENTATION_OUTLINE_JSON_REQUEST")) {
      const rawCount = Number(source.match(/slideCount=(\d+)/)?.[1] ?? 6);
      const slideCount = Math.min(12, Math.max(3, Number.isFinite(rawCount) ? rawCount : 6));
      const seen = new Set<string>();
      const entities: Array<{ id: string; title: string }> = [];
      for (const m of source.matchAll(/\[([^\]]+)\] \((\w+)\) ([^\n]+)/g)) {
        const id = m[1] ?? "";
        if (!id || seen.has(id)) continue;
        seen.add(id);
        entities.push({ id, title: (m[3] ?? "").trim().slice(0, 80) });
        if (entities.length >= 12) break;
      }
      const goalShort = (source.match(/Goal:\s*([^\n]+)/)?.[1] ?? "Presentation")
        .trim()
        .slice(0, 80);
      const audienceRaw = (source.match(/Audience:\s*([^\n]+)/)?.[1] ?? "").trim();
      const fabricate = source.includes("FABRICATE_EVIDENCE");
      const layoutsCycle = [
        "TITLE",
        "TITLE_CONTENT",
        "METRICS",
        "TWO_COLUMN",
        "ROADMAP",
        "CLOSING",
      ];
      const slides = Array.from({ length: slideCount }, (_, i) => {
        const entity = entities.length > 0 ? entities[i % entities.length] : undefined;
        const title =
          i === 0 ? goalShort || "Presentation Overview" : entity?.title || `Key point ${i + 1}`;
        return {
          id: `slide-${i + 1}`,
          title,
          intent: `Slide ${i + 1} intent (fake AI): ${title}`,
          talkingPoints: [`Talking point for “${title}” (fake AI).`],
          suggestedLayoutId: layoutsCycle[i % layoutsCycle.length],
          evidenceEntityIds:
            fabricate && i === 1 ? ["fabricated-entity-1"] : entity && i > 0 ? [entity.id] : [],
        };
      });
      const splitAt = Math.max(1, Math.ceil(slideCount / 2));
      payload = {
        title: goalShort || "Presentation Outline",
        goal: goalShort,
        audience: audienceRaw && audienceRaw !== "(none)" ? audienceRaw.slice(0, 500) : null,
        sections: [
          { id: "section-1", title: "Overview", slides: slides.slice(0, splitAt) },
          ...(splitAt < slideCount
            ? [
                {
                  id: "section-2",
                  title: "Evidence & Actions",
                  slides: slides.slice(splitAt),
                },
              ]
            : []),
        ],
      };
    }
    // 3.13.13: deterministic fake document conversion. Slide titles
    // come from the prompt's Heading: meta lines; FABRICATE_EVIDENCE
    // forces a citation so the server validator can reject it.
    if (source.includes("PRESENTATION_DOCUMENT_OUTLINE_JSON_REQUEST")) {
      const rawCount = Number(source.match(/slideCount=(\d+)/)?.[1] ?? 6);
      const slideCount = Math.min(12, Math.max(3, Number.isFinite(rawCount) ? rawCount : 6));
      const headings: string[] = [];
      for (const m of source.matchAll(/^Heading:\s*([^\n]+)$/gm)) {
        const h = (m[1] ?? "").trim();
        if (h) headings.push(h.slice(0, 120));
        if (headings.length >= 12) break;
      }
      const docTitle = (source.match(/Deck:\s*([^\n]+)/)?.[1] ?? "Converted presentation")
        .trim()
        .slice(0, 80);
      const audienceRaw = (source.match(/Audience:\s*([^\n]+)/)?.[1] ?? "").trim();
      const fabricate = source.includes("FABRICATE_EVIDENCE");
      const layoutsCycle = ["TITLE", "TITLE_CONTENT", "TWO_COLUMN", "METRICS", "CLOSING"];
      const slides = Array.from({ length: slideCount }, (_, i) => {
        const heading = headings.length > 0 ? headings[i % headings.length] : undefined;
        const title = i === 0 ? docTitle || "Overview" : heading || `Key point ${i + 1}`;
        return {
          id: `slide-${i + 1}`,
          title,
          intent: `Converted from document section "${title}" (fake AI).`,
          talkingPoints: [`Talking point for “${title}” (fake AI).`],
          suggestedLayoutId: layoutsCycle[i % layoutsCycle.length],
          evidenceEntityIds: fabricate && i === 1 ? ["fabricated-entity-1"] : [],
        };
      });
      const splitAt = Math.max(1, Math.ceil(slideCount / 2));
      payload = {
        title: docTitle || "Converted Presentation",
        goal: `Convert "${docTitle}" into a presentation`,
        audience: audienceRaw && audienceRaw !== "(none)" ? audienceRaw.slice(0, 500) : null,
        sections: [
          { id: "section-1", title: "Overview", slides: slides.slice(0, splitAt) },
          ...(splitAt < slideCount
            ? [
                {
                  id: "section-2",
                  title: "Details & Actions",
                  slides: slides.slice(splitAt),
                },
              ]
            : []),
        ],
      };
    }
    // 3.13.15: deterministic fake speaker notes. One entry per
    // Slide: meta line; MISS_SLIDE forces an incomplete set so the
    // server grounding validator has something real to reject.
    if (source.includes("PRESENTATION_NOTES_JSON_REQUEST")) {
      const slideIds: string[] = [];
      for (const m of source.matchAll(/^Slide:\s*(\S+)\s*$/gm)) {
        const id = m[1] ?? "";
        if (id && !slideIds.includes(id)) slideIds.push(id);
        if (slideIds.length >= 500) break;
      }
      const missSlide = source.includes("MISS_SLIDE");
      const entries = slideIds.map((slideId, i) => ({
        slideId,
        notes: `Speaker notes for slide ${i + 1} (fake AI): walk the audience through this slide's key message and land the takeaway before moving on.`,
        talkingPoints: [`Point ${i + 1}: state the takeaway in one sentence (fake AI).`],
      }));
      if (missSlide && entries.length > 1) entries.pop();
      payload = {
        slides: entries,
        executiveSummary:
          "Executive summary (fake AI): this deck walks the audience through the proposal, the evidence behind it, and the next step we are asking for.",
        qaPairs: [
          {
            question: "What is the single most important takeaway? (fake AI)",
            answer: "The takeaway is stated on the closing slide (fake AI).",
          },
        ],
        rehearsalChecklist: [
          "Rehearse the opening slide out loud (fake AI).",
          "Time each slide against the target duration (fake AI).",
        ],
      };
    }
    // 3.13.16: deterministic fake quality critique. One advisory
    // finding per Slide: meta line.
    if (source.includes("PRESENTATION_QUALITY_JSON_REQUEST")) {
      const slideIds: string[] = [];
      for (const m of source.matchAll(/^Slide:\s*(\S+)\s*\|/gm)) {
        const id = m[1] ?? "";
        if (id && !slideIds.includes(id)) slideIds.push(id);
        if (slideIds.length >= 100) break;
      }
      payload = {
        findings: slideIds.map((slideId, i) => ({
          slideId,
          severity: "info",
          category: "COMMUNICATION",
          message: `Narrative flow check for slide ${i + 1} (fake AI): confirm the takeaway lands before advancing.`,
          suggestion: "State the slide's takeaway in the first sentence of its notes (fake AI).",
        })),
      };
    }
    // 3.13.17: deterministic fake living refresh. Sections are
    // anchored by "Slide: <id> |" lines; each section carries the
    // current elements as JSON. Suffix text/title values with the
    // max current version named in the section so tests can prove
    // the server attached the real before-image and applied the
    // accepted after-image only.
    if (source.includes("PRESENTATION_REFRESH_JSON_REQUEST")) {
      const parts = source.split(/^Slide:\s*(\S+)\s*\|/gm);
      const proposals: Array<{
        slideId: string;
        reason: string;
        elements: Array<Record<string, unknown>>;
      }> = [];
      for (let i = 1; i + 1 < parts.length; i += 2) {
        const slideId = parts[i] ?? "";
        const body = parts[i + 1] ?? "";
        const elementsMatch = body.match(/Current elements \(JSON\): (\[.*\])/);
        if (!slideId || !elementsMatch) continue;
        let elements: Array<Record<string, unknown>> = [];
        try {
          elements = JSON.parse(elementsMatch[1] ?? "[]") as Array<Record<string, unknown>>;
        } catch {
          continue;
        }
        const versions = [...body.matchAll(/current v(\d+)/g)].map((m) => Number(m[1] ?? 0));
        const v = versions.length > 0 ? Math.max(...versions) : 0;
        const after = elements.map((el) => {
          const copy: Record<string, unknown> = { ...el };
          for (const key of ["text", "title"]) {
            const val = copy[key];
            if (typeof val === "string" && val.trim() && !val.includes("(updated to v")) {
              copy[key] = `${val} (updated to v${v})`;
            }
          }
          return copy;
        });
        if (after.length === 0) continue;
        proposals.push({
          slideId,
          reason: `Source moved; refreshed stale reference(s) to current version v${v} (fake AI).`,
          elements: after,
        });
        if (proposals.length >= 100) break;
      }
      payload = { proposals };
    }
    // 3.13.9: deterministic fake slide generation. Elements are
    // derived from the prompt meta lines (slide id/title/intent);
    // FORCE_OUT_OF_BOUNDS in the slide title forces an off-canvas
    // element so server-side bounds validation has something to reject.
    if (source.includes("PRESENTATION_GENERATE_JSON_REQUEST")) {
      const slideId = source.match(/Outline slide:\s*(\S+)/)?.[1] ?? "slide-1";
      const title = (source.match(/Title:\s*([^\n]+)/)?.[1] ?? "Untitled slide")
        .trim()
        .slice(0, 200);
      const intent = (source.match(/Intent:\s*([^\n]+)/)?.[1] ?? title).trim().slice(0, 1000);
      const outOfBounds = source.includes("FORCE_OUT_OF_BOUNDS");
      payload = {
        elements: [
          {
            id: `gen-${slideId}-title`,
            kind: "TEXT",
            text: title,
            fontSize: 44,
            x: 64,
            y: 48,
            width: 1152,
            height: 110,
          },
          {
            id: `gen-${slideId}-body`,
            kind: "TEXT",
            text: intent,
            x: outOfBounds ? 1200 : 64,
            y: 190,
            width: outOfBounds ? 400 : 1152,
            height: 460,
          },
        ],
        speakerNotes: `Fake speaker notes for “${title}”.`,
      };
    }
    // 3.13.10: deterministic fake AI slide edit. Derives typed ops
    // from the instruction text: an explicit "title to <text>"
    // clause renames the first (or first scoped) TEXT element, a
    // "metric" ask adds a METRIC element bound to the first listed
    // reference. MALFORMED_OP forces a semantically invalid op so
    // server-side atomic validation has something to reject.
    if (source.includes("PRESENTATION_EDIT_JSON_REQUEST")) {
      const instruction = (source.match(/Instruction:\s*([^\n]+)/)?.[1] ?? "").trim();
      const slideId = source.match(/Slide:\s*(\S+)/)?.[1] ?? "slide";
      const elementLines = [...source.matchAll(/^- \[([^\]]+)\] \((\w+)\)(?:\s*"([^"]*)")?/gm)].map(
        (m) => ({ id: m[1] ?? "", kind: m[2] ?? "", text: m[3] ?? "" }),
      );
      const scopedIds = (source.match(/Scope element ids:\s*([^\n]+)/)?.[1] ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((s) => s !== "(whole slide)");
      const refId = source.match(/Reference:\s*\[([^\]]+)\]/)?.[1] ?? "";
      if (instruction.includes("MALFORMED_OP")) {
        payload = {
          operations: [{ type: "remove-element", elementId: "ghost-element" }],
          summary: "Fake malformed edit (test).",
        };
      } else {
        const operations: Array<Record<string, unknown>> = [];
        const scopedText = elementLines.find((e) => e.kind === "TEXT" && scopedIds.includes(e.id));
        const textEl = scopedText ?? elementLines.find((e) => e.kind === "TEXT");
        const titleMatch = instruction.match(/title\s+to\s+(.+?)(?:\s+and\s+|$)/i);
        if (textEl) {
          operations.push({
            type: "set-text",
            elementId: textEl.id,
            text: titleMatch?.[1]?.trim().slice(0, 200) || `Updated: ${instruction.slice(0, 60)}`,
          });
        }
        if (/metric/i.test(instruction) && refId) {
          operations.push({
            type: "add-element",
            element: {
              id: `ai-metric-${slideId}`,
              kind: "METRIC",
              entityId: refId,
              metricKey: "primary",
              x: 900,
              y: 520,
              width: 280,
              height: 120,
            },
          });
        } else if (/shape/i.test(instruction)) {
          operations.push({
            type: "add-element",
            element: {
              id: `ai-shape-${slideId}`,
              kind: "SHAPE",
              shape: "RECT",
              fill: "#2563eb",
              x: 900,
              y: 520,
              width: 280,
              height: 120,
            },
          });
        }
        if (/two.column/i.test(instruction)) {
          operations.push({ type: "set-layout", layoutId: "TWO_COLUMN" });
        } else if (/agenda/i.test(instruction)) {
          operations.push({ type: "set-layout", layoutId: "AGENDA" });
        }
        payload = {
          operations:
            operations.length > 0
              ? operations
              : [
                  {
                    type: "set-text",
                    elementId: textEl?.id ?? "unknown",
                    text: `Updated: ${instruction.slice(0, 60)}`,
                  },
                ],
          summary: "Fake AI edit (test).",
        };
      }
    }
    // 3.6.8–3.6.14: deterministic fake canvas AI (same marker pattern).
    // Generation returns keyed nodes/edges; editing echoes real element
    // ids parsed from the prompt summary; refresh targets the named
    // stale element and stamps the current entity version from the prompt.
    // 3.10.5: deterministic fake task decomposition. Deliberately invents an
    // owner + due date on the first proposal and echoes the requirement
    // title as a task (duplicate bait) so server validation has something
    // real to strip/mark. Password-reset text maps to the blueprint example.
    if (source.includes("TASK_DECOMPOSITION_JSON_REQUEST")) {
      const reqMatch = source.match(/Requirement:\s*([\s\S]*?)(?:\nRequired JSON shape|$)/);
      const requirement = (reqMatch?.[1] ?? "the requirement").trim().slice(0, 300);
      const isPassword = /password/i.test(requirement);
      const base = [
        {
          title: requirement,
          type: "FEATURE_IMPLEMENTATION",
          required: true,
          assigneeId: "invented-owner-1",
          dueDate: "2030-01-01T00:00:00.000Z",
          estimateValue: 8,
          estimateUnit: "HOURS",
          estimateUncertain: false,
          acceptanceCriteria: ["Requirement behavior implemented end to end"],
        },
      ];
      const rest = isPassword
        ? [
            {
              title: "Define password-reset flow",
              type: "DESIGN",
              required: true,
              estimateValue: 4,
              estimateUnit: "HOURS",
              estimateUncertain: true,
              acceptanceCriteria: ["Flow documented"],
            },
            {
              title: "Implement reset-token generation",
              type: "FEATURE_IMPLEMENTATION",
              required: true,
              estimateValue: 8,
              estimateUnit: "HOURS",
              estimateUncertain: false,
              acceptanceCriteria: ["Token issued on request"],
            },
            {
              title: "Implement token validation",
              type: "FEATURE_IMPLEMENTATION",
              required: true,
              acceptanceCriteria: ["Invalid token rejected"],
            },
            {
              title: "Create password-reset API",
              type: "FEATURE_IMPLEMENTATION",
              required: true,
              estimateValue: 12,
              estimateUnit: "HOURS",
              estimateUncertain: true,
              acceptanceCriteria: ["API rotates credentials with valid token"],
            },
            {
              title: "Build reset-password UI",
              type: "DESIGN",
              required: true,
              estimateValue: 8,
              estimateUnit: "HOURS",
              estimateUncertain: false,
              acceptanceCriteria: ["User can complete reset in the UI"],
            },
            {
              title: "Add token expiration handling",
              type: "FEATURE_IMPLEMENTATION",
              required: true,
              estimateValue: 4,
              estimateUnit: "HOURS",
              estimateUncertain: false,
              acceptanceCriteria: ["Expired token shows a clear message"],
            },
            {
              title: "Implement abuse protection",
              type: "FEATURE_IMPLEMENTATION",
              required: true,
              estimateValue: 8,
              estimateUnit: "HOURS",
              estimateUncertain: true,
              acceptanceCriteria: ["Rate limiting enforced"],
            },
            {
              title: "Add automated tests for password reset",
              type: "TESTING",
              required: true,
              estimateValue: 8,
              estimateUnit: "HOURS",
              estimateUncertain: false,
              acceptanceCriteria: ["Tests cover happy path and expired/invalid token"],
            },
            {
              title: "Validate the complete password-reset user flow",
              type: "TESTING",
              required: true,
              estimateValue: 4,
              estimateUnit: "HOURS",
              estimateUncertain: false,
              acceptanceCriteria: ["Flow verified end to end with evidence"],
            },
            {
              title: "Add password-reset metrics dashboard",
              type: "FEATURE_IMPLEMENTATION",
              required: false,
              acceptanceCriteria: ["Reset funnel visible"],
            },
          ]
        : [
            {
              title: `Design approach for: ${requirement}`,
              type: "DESIGN",
              required: true,
              estimateValue: 4,
              estimateUnit: "HOURS",
              estimateUncertain: true,
              acceptanceCriteria: ["Approach documented"],
            },
            {
              title: `Implement: ${requirement}`,
              type: "FEATURE_IMPLEMENTATION",
              required: true,
              estimateValue: 16,
              estimateUnit: "HOURS",
              estimateUncertain: true,
              acceptanceCriteria: ["Behavior implemented"],
            },
            {
              title: `Test: ${requirement}`,
              type: "TESTING",
              required: true,
              estimateValue: 8,
              estimateUnit: "HOURS",
              estimateUncertain: false,
              acceptanceCriteria: ["Evidence recorded"],
            },
            {
              title: `Verify end to end: ${requirement}`,
              type: "TESTING",
              required: true,
              acceptanceCriteria: ["Verified with traceable evidence"],
            },
          ];
      payload = { tasks: [...base, ...rest] };
    }
    // 3.10.15: deterministic fake execution-agent summary. Counts arrive in
    // the prompt as key=value stats; the reply is derived from them only.
    if (source.includes("EXECUTION_AGENT_SUMMARY_JSON_REQUEST")) {
      const num = (label: string) => Number(source.match(new RegExp(`${label}=(\\d+)`))?.[1] ?? 0);
      const total = num("total");
      const done = num("done");
      const blocked = num("blocked");
      const ready = num("ready");
      payload = {
        summary: `Execution summary: ${done} of ${total} tasks complete (${total ? Math.round((done / total) * 100) : 0}%). ${blocked} blocked, ${ready} ready.`,
        bullets: [
          total === 0
            ? "No tasks recorded for this scope yet."
            : `${done} completed, ${total - done} remaining.`,
          blocked > 0 ? `${blocked} task(s) blocked — review blockers first.` : "No blocked tasks.",
          ready > 0 ? `${ready} task(s) ready for execution.` : "Nothing ready right now.",
        ],
      };
    }
    // 3.10.20: deterministic fake weekly-report narrative from prompt stats.
    if (source.includes("WEEKLY_REPORT_JSON_REQUEST")) {
      const num = (label: string) => Number(source.match(new RegExp(`${label}=(\\d+)`))?.[1] ?? 0);
      const done = num("done");
      const total = num("total");
      const risks = num("risks");
      const throughput = num("throughput");
      payload = {
        summary: `Weekly report: ${done} of ${total} tasks complete (${total ? Math.round((done / total) * 100) : 0}%), ${throughput} finished this period, ${risks} open risk(s).`,
        bullets: [
          total === 0
            ? "No tasks in scope this week."
            : `${done} completed, ${total - done} remaining.`,
          risks > 0 ? `${risks} risk(s) need attention — see Risks panel.` : "No open risks.",
          throughput > 0
            ? `Throughput held at ${throughput} completion(s)/week.`
            : "No completions recorded this period.",
        ],
      };
    }
    // 3.10.21: deterministic fake task brief from prompt stats.
    if (source.includes("TASK_BRIEF_JSON_REQUEST")) {
      const str = (label: string) => source.match(new RegExp(`${label}=(\\S+)`))?.[1] ?? "unknown";
      const num = (label: string) => Number(source.match(new RegExp(`${label}=(\\d+)`))?.[1] ?? 0);
      const key = str("key");
      const status = str("status");
      const priority = str("priority");
      const links = num("links");
      const comments = num("comments");
      payload = {
        summary: `Task ${key} is ${status} (${priority} priority) with ${links} linked source(s) and ${comments} comment(s).`,
        bullets: [
          status === "BLOCKED"
            ? "Blocked — resolve the blocker before estimating further progress."
            : `Current status: ${status}.`,
          links > 0
            ? `${links} source link(s) provide context — see Why-this-exists panel.`
            : "No source links yet; add requirement/decision context.",
          comments > 0 ? `${comments} comment(s) of discussion attached.` : "No discussion yet.",
        ],
      };
    }
    if (source.includes("CANVAS_CRITIQUE_JSON_REQUEST")) {
      const ids = [...source.matchAll(/Element\s+(\S+)\s+\[/g)].map((m) => m[1] ?? "");
      const first = ids[0] ?? "unknown";
      const second = ids[1] ?? first;
      payload = {
        findings: [
          {
            category: "MISSING_STEPS",
            severity: "warning",
            elementIds: [first],
            message:
              "Payment failure recovery looks missing: no retry or alternate-payment step after a failed payment.",
            evidence: "The flow ends a failed payment without a recovery branch.",
            suggestion: "Add a payment-retry step with an alternate payment method.",
          },
          {
            category: "UNCLEAR_TRANSITIONS",
            severity: "info",
            elementIds: [second],
            message:
              "Cancellation path is unclear: the diagram does not say whether a cancelled appointment releases the slot.",
            suggestion: "Label the cancellation outcome and link it back to slot availability.",
          },
          {
            category: "UX_FRICTION",
            severity: "warning",
            elementIds: [first, second],
            message:
              "Rescheduling may force the patient to restart the booking flow instead of editing the existing appointment.",
            suggestion:
              "Add a reschedule-in-place step that keeps the selected doctor and time context.",
          },
        ],
      };
    } else if (source.includes("CANVAS_REFRESH_JSON_REQUEST")) {
      const elementId = source.match(/Refresh element:\s*(\S+)/)?.[1] ?? "unknown";
      const entityId = source.match(/Linked entity:\s*(\S+)/)?.[1] ?? "unknown-entity";
      const entityType = source.match(/Entity type:\s*(\w+)/)?.[1] ?? "REQUIREMENT";
      const version = Number(source.match(/current version:\s*(\d+)/)?.[1] ?? 0);
      payload = {
        operations: [
          {
            kind: "UPDATE_ELEMENT",
            elementId,
            patch: { content: { label: "Updated step (fake AI refresh)" } },
          },
          {
            kind: "LINK_ENTITY",
            elementId,
            productEntityId: entityId,
            entityType,
            linkMode: "PINNED",
            referencedVersion: version,
            lastSyncedVersion: version,
          },
        ],
        summary: "Fake AI refresh for the stale linked element.",
        assumptions: ["Fake provider output: illustrative in tests."],
      };
    } else if (source.includes("CANVAS_EDIT_JSON_REQUEST")) {
      const ids = [...source.matchAll(/Element\s+(\S+)\s+\[/g)].map((m) => m[1] ?? "");
      const first = ids[0] ?? "unknown";
      // Second edit against a doc that already has the fake node: suffix
      // the new ids so the (correct) duplicate-id rejection does not fire.
      const suffix = ids.includes("ai-added-node") ? "-2" : "";
      payload = {
        operations: [
          {
            kind: "UPDATE_ELEMENT",
            elementId: first,
            patch: { content: { label: "Clarified step (fake AI)" } },
          },
          {
            kind: "ADD_ELEMENT",
            element: {
              id: `ai-added-node${suffix}`,
              type: "node",
              position: { x: 900, y: 300 },
              content: { label: "AI-added step", nodeKind: "PROCESS" },
            },
          },
          {
            kind: "CONNECT",
            connection: {
              id: suffix ? "ai-edge-2" : "ai-edge-1",
              fromElementId: first,
              toElementId: `ai-added-node${suffix}`,
              kind: "CURVED",
              style: "SOLID",
              startArrow: "NONE",
              endArrow: "ARROW",
            },
          },
        ],
        summary: "Fake AI edit: clarified the first step and added a follow-up.",
        assumptions: ["Fake provider output: illustrative in tests."],
      };
    } else if (source.includes("CANVAS_GENERATE_JSON_REQUEST")) {
      payload = {
        canvasType: "USER_FLOW",
        nodes: [
          { key: "start", label: "Start", nodeKind: "START" },
          { key: "search", label: "Search doctors", nodeKind: "PROCESS" },
          { key: "select", label: "Select appointment", nodeKind: "PROCESS" },
          { key: "pay", label: "Pay", nodeKind: "PROCESS" },
          { key: "confirm", label: "Confirmation", nodeKind: "PROCESS" },
          { key: "end", label: "Done", nodeKind: "END" },
        ],
        edges: [
          { fromKey: "start", toKey: "search" },
          { fromKey: "search", toKey: "select" },
          { fromKey: "select", toKey: "pay" },
          { fromKey: "pay", toKey: "confirm" },
          { fromKey: "confirm", toKey: "end" },
        ],
        assumptions: [
          "Fake provider output: assumes online payment.",
          "Assumes a single clinic location.",
        ],
        sourceReferences: [],
      };
    } else if (source.includes("CANVAS_FROM_ARTIFACT_JSON_REQUEST")) {
      payload = {
        canvasType: "DEPENDENCY_GRAPH",
        nodes: [
          { key: "req", label: "Core requirement", nodeKind: "PROCESS" },
          { key: "feat", label: "Feature built on it", nodeKind: "PROCESS" },
          { key: "rel", label: "Release", nodeKind: "PROCESS" },
        ],
        edges: [
          { fromKey: "req", toKey: "feat", provenance: "EXPLICIT", sourceBlockId: "fake-block-1" },
          { fromKey: "feat", toKey: "rel", provenance: "INFERRED" },
          {
            fromKey: "rel",
            toKey: "req",
            label: "Missing: approval relationship",
            provenance: "MISSING",
          },
        ],
        assumptions: ["Fake provider output: illustrative in tests."],
        sourceReferences: [],
      };
    } else if (source.includes("CANVAS_CONVERT_JSON_REQUEST")) {
      payload = {
        title: "Converted draft (fake AI)",
        sections: [
          {
            heading: "Overview",
            level: 2,
            paragraphs: ["Converted from the selected canvas elements."],
          },
          {
            heading: "Details",
            level: 2,
            paragraphs: ["First converted item.", "Second converted item."],
          },
        ],
        assumptions: ["Fake provider output: illustrative in tests."],
      };
    }
    // 3.4.6: deterministic fake document generation for Document Studio
    // tests (same marker pattern as PLAN_JSON_REQUEST). The INVALID
    // marker returns a schema-breaking payload so callers can prove
    // they refuse to persist malformed model output.
    if (source.includes("DOCUMENT_GENERATE_JSON_INVALID")) {
      payload = { broken: true };
    } else if (source.includes("DOCUMENT_GENERATE_JSON_REQUEST")) {
      const prompt = source.replace("DOCUMENT_GENERATE_JSON_REQUEST", "").trim().slice(0, 300);
      const short = prompt.slice(0, 80);
      payload = {
        title: `Generated: ${short}`,
        sections: [
          {
            heading: "Problem",
            level: 2,
            paragraphs: [`Problem statement for: ${short}`],
          },
          {
            heading: "Goals",
            level: 2,
            paragraphs: ["Reduce onboarding time for new users.", "Increase activation."],
          },
        ],
        paragraphs: [`Generated section content for: ${short}`],
        references: [{ label: "Project context (fake test source)", sourceId: null }],
        assumptions: ["Fake provider output: assumptions are illustrative in tests."],
      };
    }
    // Stage 3.7: deterministic fake ideation outputs (same marker pattern).
    // Compare extracts concept ids ("Concept <id>:") and criteria
    // (Criterion "<name>") from the service prompt, like QUALITY blocks.
    if (source.includes("IDEATION_CLARIFY_JSON_REQUEST")) {
      payload = {
        questions: [
          "Who exactly is this for, and what do they do today instead?",
          "What would success look like in the first three months?",
          "What constraints (time, budget, team) bound this idea?",
        ],
        assumptions: [
          "Fake provider output: the target audience is reachable.",
          "Fake provider output: the problem is frequent enough to matter.",
        ],
        restatedProblem: "Fake provider restatement of the problem for tests.",
      };
    } else if (source.includes("IDEATION_EXPLORE_JSON_REQUEST")) {
      payload = {
        directions: [
          {
            title: "Narrow wedge",
            summary: "Start with the smallest audience slice that feels the problem weekly.",
            rationale: "Fake provider direction (test).",
          },
          {
            title: "Adjacent job",
            summary: "Frame the idea around the job users hire the current workaround for.",
            rationale: "Fake provider direction (test).",
          },
        ],
        questions: ["Which adjacent job matters most?"],
        assumptions: ["Fake provider output: illustrative in tests."],
      };
    } else if (source.includes("IDEATION_BRAINSTORM_JSON_REQUEST")) {
      payload = {
        concepts: [
          {
            title: "Option A (fake AI)",
            problem: "Users struggle with the current workaround.",
            targetUsers: "Early adopters",
            solution: "A focused tool that removes the workaround steps.",
            valueProposition: "Saves hours every week.",
            capabilities: ["Guided setup", "Templates"],
            differentiation: "Built for the specific job, not general purpose.",
            risks: ["Adoption risk"],
            openQuestions: ["Pricing?"],
          },
          {
            title: "Option B (fake AI)",
            problem: "Users struggle with the current workaround.",
            targetUsers: "Small teams",
            solution: "A collaborative workspace around the same workflow.",
            valueProposition: "Shared visibility for the whole team.",
            capabilities: ["Sharing", "Comments"],
            differentiation: "Collaboration-first positioning.",
            risks: ["Scope risk"],
            openQuestions: ["Permissions model?"],
          },
        ],
      };
    } else if (source.includes("IDEATION_CHALLENGE_JSON_REQUEST")) {
      payload = {
        findings: [
          {
            title: "Unproven willingness to pay",
            detail: "No evidence yet that users would pay for this.",
            severity: "HIGH",
          },
          {
            title: "Narrow initial audience",
            detail: "The wedge audience may be too small to sustain the idea.",
            severity: "MEDIUM",
          },
        ],
        summary: "Fake provider challenge (test): two findings to review.",
      };
    } else if (source.includes("IDEATION_COMPARE_JSON_REQUEST")) {
      const ids = [...source.matchAll(/Concept\s+([A-Za-z0-9_-]+):/g)].map((m) => m[1] ?? "");
      const uniqueIds = [...new Set(ids)].filter(Boolean).slice(0, 6);
      const criteria = [...source.matchAll(/Criterion\s+"([^"]+)"/g)].map((m) => m[1] ?? "");
      const uniqueCriteria = [...new Set(criteria)].filter(Boolean).slice(0, 12);
      const useCriteria = uniqueCriteria.length > 0 ? uniqueCriteria : ["Problem clarity"];
      payload = {
        rows: (uniqueIds.length > 0 ? uniqueIds : ["fake-concept"]).map((conceptId, i) => ({
          conceptId,
          scores: useCriteria.map((criterion, j) => ({
            criterion,
            aiScore: Math.max(0, Math.min(10, 7 - i - (j % 2))),
            rationale: "Fake provider score rationale (test).",
          })),
        })),
      };
    } else if (source.includes("IDEATION_ASSUMPTIONS_JSON_REQUEST")) {
      payload = {
        assumptions: [
          {
            statement: "Fake provider assumption: users face this problem weekly.",
            category: "DEMAND",
          },
          {
            statement: "Fake provider assumption: distribution channel is reachable.",
            category: "GO_TO_MARKET",
          },
        ],
      };
    } else if (source.includes("IDEATION_VALIDATION_JSON_REQUEST")) {
      payload = {
        experiments: [
          {
            title: "Fake validation experiment (test)",
            method: "Interview five target users about the current workaround.",
            successMetric: "At least 3 describe the same painful step unprompted.",
            effort: "1 week",
            risk: "Recruitment may skew friendly.",
          },
          {
            title: "Fake landing-page test (test)",
            method: "Publish a one-page description and measure sign-ups.",
            successMetric: "Sign-up conversion above 5%.",
            effort: "2-3 days",
            risk: "Traffic source unclear.",
          },
        ],
      };
    } else if (source.includes("REQUIREMENT_EXTRACT_JSON_REQUEST")) {
      // Stage 3.8.4: deterministic fake extraction (test).
      payload = {
        candidates: [
          {
            title: "Patients can book appointments (fake AI)",
            description: "The system lets patients book an available appointment slot online.",
            reqType: "FUNCTIONAL",
            priority: "MUST",
            origin: "EXPLICIT",
            rationale: "Stated directly in the source text (fake extraction).",
            sourceExcerpt: "patients book an available slot",
            openQuestions: ["Can patients book for someone else?"],
          },
          {
            title: "Booking confirmations are sent (fake AI)",
            description: "The system sends a confirmation after a successful booking.",
            reqType: "FUNCTIONAL",
            origin: "INFERRED",
            sourceExcerpt: "shows a confirmation",
          },
        ],
        questions: ["Should reminders be sent before the appointment?"],
      };
    } else if (source.includes("REQUIREMENT_GENERATE_JSON_REQUEST")) {
      // Stage 3.8.5: deterministic fake generation (test).
      payload = {
        requirements: [
          {
            title: "Users can book appointments (fake AI)",
            description: "Patients can book an available appointment in a few steps.",
            reqType: "FUNCTIONAL",
            priority: "MUST",
            rationale: "Core booking flow (fake generation).",
            acceptanceCriteria: [
              {
                format: "GIVEN_WHEN_THEN",
                text: "Given an available slot, when the patient confirms, then the appointment is created.",
              },
              { format: "CHECKLIST", text: "A confirmation is displayed after booking." },
            ],
            assumptions: ["Patients have accounts before booking."],
          },
          {
            title: "Booking data is encrypted at rest (fake AI)",
            description: "Stored booking data is encrypted at rest.",
            reqType: "NONFUNCTIONAL",
            priority: "SHOULD",
            acceptanceCriteria: [
              { format: "CHECKLIST", text: "Stored records are unreadable without the key." },
            ],
          },
        ],
        openQuestions: ["Which login methods are in MVP scope?"],
      };
    } else if (source.includes("ROADMAP_GENERATE_JSON_REQUEST")) {
      // Stage 3.9.5: deterministic fake roadmap generation (test). Honesty
      // markers are unconditional: unscheduled + hypothetical.
      const reqKeys = [...new Set([...source.matchAll(/\bREQ-\d+\b/g)].map((m) => m[0]))].slice(
        0,
        3,
      );
      const focusMatch = /Focus:\s*([^\n]+)/.exec(source);
      const focus = (focusMatch?.[1] ?? "").trim().slice(0, 80);
      payload = {
        title: focus ? `Roadmap: ${focus}` : "AI roadmap (fake)",
        hypothetical: true,
        scheduled: false,
        assumptions: ["Generated by the deterministic fake provider (test)."],
        risks: ["Fake provider preview - verify before committing (test)."],
        missingInputs: ["Team capacity not provided (fake)."],
        items: [
          {
            title: "MVP scope (fake AI)",
            itemType: "INITIATIVE",
            description: "Fake initiative from deterministic generation.",
          },
          {
            title: "Online booking (fake AI)",
            itemType: "FEATURE",
            parentTitle: "MVP scope (fake AI)",
            ...(reqKeys[0] ? { requirementKeys: [reqKeys[0]] } : {}),
          },
          {
            title: "Booking notifications (fake AI)",
            itemType: "FEATURE",
            parentTitle: "MVP scope (fake AI)",
          },
        ],
        milestones: [{ title: "MVP Alpha (fake AI)" }],
      };
    } else if (source.includes("SCENARIO_EXPLAIN_JSON_REQUEST")) {
      // Stage 3.9.13: deterministic fake explanation over computed deltas
      // extracted from the context (titles/shift only — never new dates).
      const delayBlock =
        /Delayed milestones:\n([\s\S]*?)(?:\nScenario capacity|\n\n|$)/.exec(source)?.[1] ?? "";
      const titles = [...delayBlock.matchAll(/^- (.+?): finish/gm)]
        .map((m) => m[1])
        .filter(Boolean);
      const shift = /shift (-?\d+) working days/.exec(source)?.[1] ?? "0";
      const first = titles[0];
      payload = {
        summary: first
          ? `Under these assumptions the finish shifts by ${shift} working days and ${first} moves later (fake AI).`
          : "Under these assumptions the schedule finish is unchanged (fake AI).",
        tradeoffs: [
          "Scope and sequencing trade-offs are visible in the delayed milestones list (fake AI).",
        ],
        risks: first ? [`${first} is exposed to the changed assumptions (fake AI).`] : [],
      };
    } else if (source.includes("AGENT_PLAN_JSON_REQUEST")) {
      // Stage 3.9.15: deterministic fake agent plan (read + analyze only).
      payload = {
        calls: [
          {
            tool: "roadmap.read",
            input: {},
            rationale: "Retrieve the current roadmap before proposing changes (fake AI).",
          },
          {
            tool: "roadmap.analyze_dependencies",
            input: {},
            rationale: "Recheck the dependency graph after the requested change (fake AI).",
          },
        ],
      };
    } else if (source.includes("DECISION_EXTRACT_JSON_REQUEST")) {
      // Stage 3.11.4: deterministic fake extraction — one explicit
      // decision and one recommendation (never auto-approved).
      payload = {
        candidates: [
          {
            title: "Use magic-link sign-in (fake AI)",
            question: "How should users sign in for the MVP?",
            choice: "Email magic link instead of passwords",
            rationale: "Passwordless sign-in was agreed in the session (fake AI).",
            classification: "EXPLICIT_DECISION",
            confidence: 0.92,
            alternativeTitles: ["Custom passwords", "Social login"],
            evidenceTitles: ["Support ticket trend"],
            relatedEntityIds: [],
          },
          {
            title: "Consider a WhatsApp channel (fake AI)",
            question: "Should we add WhatsApp messaging in Phase 2?",
            choice: "Explore WhatsApp in Phase 2",
            classification: "RECOMMENDATION",
            confidence: 0.55,
            alternativeTitles: [],
            evidenceTitles: [],
            relatedEntityIds: [],
          },
        ],
      };
    } else if (source.includes("DECISION_EXPLAIN_JSON_REQUEST")) {
      // Stage 3.11.6: deterministic fake explanation grounded in the
      // recorded context supplied by the service.
      payload = {
        summary:
          "Recorded explanation (fake AI): this decision and its recorded context are summarized from the project record.",
        rationaleSummary: "The recorded rationale is summarized in the decision record (fake AI).",
        supportingEvidence: ["Recorded evidence cited in the decision context"],
        recordedAssumptions: ["Assumptions recorded on the decision"],
        unresolvedQuestions: [],
        affectedEntities: ["Entities linked to this decision"],
        historicalContext: ["Revision history is preserved on the decision"],
        strategicAlignment: null,
      };
    } else if (source.includes("DECISION_CHALLENGE_JSON_REQUEST")) {
      // Stage 3.11.9: deterministic fake critique — security,
      // maintenance burden, and unconsidered alternatives.
      payload = {
        summary:
          "Critique (fake AI): the recorded choice carries security, maintenance, and alternatives risks that the record does not address.",
        challenges: [
          {
            dimension: "Security responsibilities",
            severity: "HIGH",
            challenge:
              "Building custom authentication takes on full security responsibility (credential storage, reset flows, breach surface) with no recorded security review.",
            evidenceBasis: "No security evidence is recorded on this decision.",
            suggestedMitigation:
              "Adopt a proven auth provider or commission a security review first.",
          },
          {
            dimension: "Maintenance burden",
            severity: "MEDIUM",
            challenge:
              "A custom auth system creates a permanent maintenance burden: patches, compliance, and support the team has not costed.",
            evidenceBasis: "No implementation-cost assumption is recorded.",
            suggestedMitigation:
              "Record a total-cost estimate including maintenance before committing.",
          },
          {
            dimension: "Unconsidered alternatives",
            severity: "MEDIUM",
            challenge:
              "Existing alternatives (managed identity providers, magic-link services) are not recorded as considered.",
            evidenceBasis: "No alternatives are recorded on this decision.",
            suggestedMitigation: "Record at least one managed alternative with its trade-offs.",
          },
        ],
        strongestObjection:
          "Security responsibility for a custom authentication system is assumed without any recorded security evidence.",
      };
    } else if (source.includes("DECISION_CLASSIFY_JSON_REQUEST")) {
      // Stage 3.11.13: deterministic fake semantic classification —
      // agrees with the recorded deterministic verdict and notes why.
      const verdictMatch = /Deterministic verdict: ([A-Z]+)(?: \/ ([A-Z_]+))?/.exec(source);
      const verdict = verdictMatch?.[1] ?? "MINOR";
      const verdictCategory = verdictMatch?.[2] ?? null;
      payload = {
        materiality: ["COSMETIC", "MINOR", "MATERIAL", "CRITICAL"].includes(verdict)
          ? verdict
          : "MINOR",
        category:
          verdictCategory &&
          [
            "SCOPE",
            "REQUIREMENT",
            "PRIORITY",
            "SCHEDULE",
            "RESOURCE",
            "TECHNICAL_DECISION",
            "PRODUCT_STRATEGY",
            "EVIDENCE",
            "DEPENDENCY",
          ].includes(verdictCategory)
            ? verdictCategory
            : null,
        note: "Fake AI classification (test): agrees with the deterministic verdict from the recorded diff.",
      };
    } else if (source.includes("DECISION_IMPACT_JSON_REQUEST")) {
      // Stage 3.11.14: deterministic fake POTENTIAL pass — flag the
      // first candidate whose title shares a word with the change
      // description, else flag nothing.
      const candidateIds = [...source.matchAll(/Candidate: ([\w]+) —/g)].map((m) => m[1]!);
      const titleMatch = /Change request: (.+)/.exec(source);
      const changeTitle = (titleMatch?.[1] ?? "").toLowerCase();
      const flagged: string[] = [];
      for (const line of source.split("\n")) {
        if (!line.startsWith("Candidate:")) continue;
        const idMatch = /Candidate: ([\w]+) —/.exec(line);
        const words = line
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length > 3);
        if (idMatch && words.some((w) => changeTitle.includes(w))) {
          flagged.push(idMatch[1]!);
          break;
        }
      }
      void candidateIds;
      payload = {
        potentialEntityIds: flagged,
        rationale:
          "Fake AI POTENTIAL pass (test): flagged a candidate sharing vocabulary with the change.",
      };
    } else if (source.includes("DECISION_PROPOSE_JSON_REQUEST")) {
      // Stage 3.11.16: deterministic fake proposal — operate on the
      // first candidate sharing vocabulary with the change title,
      // plus a superseding-decision operation.
      const crMatch = /Change request: (.+)/.exec(source);
      const changeTitle = (crMatch?.[1] ?? "").toLowerCase();
      let matchedId: string | null = null;
      for (const line of source.split("\n")) {
        if (!line.startsWith("Candidate:")) continue;
        const idMatch = /Candidate: ([\w]+) —/.exec(line);
        const words = line
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length > 3);
        if (idMatch && words.some((w) => changeTitle.includes(w))) {
          matchedId = idMatch[1]!;
          break;
        }
      }
      payload = {
        operations: [
          ...(matchedId
            ? [
                {
                  kind: "SCOPE_REMOVE",
                  targetEntityId: matchedId,
                  summary:
                    "Fake AI (test): move target out of current scope per the change request.",
                  payload: { reason: "Deterministic fake proposal for tests." },
                },
              ]
            : []),
          {
            kind: "CREATE_DECISION",
            targetEntityId: null,
            summary: "Fake AI (test): record a superseding decision for this change.",
            payload: { reason: "Traceability: decision log entry for the change." },
          },
        ],
        rationale:
          "Fake AI proposal (test): scope-remove the matched candidate and log a superseding decision.",
      };
    } else if (source.includes("REQUIREMENT_REVISE_JSON_REQUEST")) {
      // Stage 3.8.7/3.8.8: deterministic fake revise, action extracted like COMPARE ids.
      const actionMatch = /Action:\s*([A-Z_]+)/.exec(source);
      const action = actionMatch?.[1] ?? "";
      const revisePayload: Record<string, unknown> = {
        notes: [`Fake provider revise output (test).`],
      };
      if (action === "GENERATE_CRITERIA" || action === "EDGE_CASES") {
        revisePayload.criteria = [
          {
            format: "GIVEN_WHEN_THEN",
            text: "Given a booked slot, when the patient cancels, then the slot becomes available again.",
          },
          { format: "CHECKLIST", text: "Duplicate submissions do not create double bookings." },
        ];
      } else if (action === "SPLIT") {
        revisePayload.splitCandidates = [
          {
            title: "Split part A (fake AI)",
            description: "First independent slice of the requirement.",
            rationale: "Can ship alone.",
          },
          {
            title: "Split part B (fake AI)",
            description: "Second independent slice of the requirement.",
            rationale: "Depends on part A.",
          },
        ];
      } else if (action === "IDENTIFY_ASSUMPTIONS") {
        revisePayload.assumptions = [
          "Fake provider assumption: patients have accounts before booking.",
        ];
      } else {
        revisePayload.revisedDescription =
          "Fake provider revised description (test): the system lets patients book available slots and confirms each booking.";
        if (action === "REWRITE_STORY") {
          revisePayload.revisedTitle = "As a patient, I can book appointments (fake AI)";
        }
      }
      payload = revisePayload;
    } else if (source.includes("REQUIREMENT_QUALITY_JSON_REQUEST")) {
      // Stage 3.8.9: deterministic fake quality critique (test). The
      // AMBIGUITY finding fires only when a vague term appears in the
      // requirement title/description, mirroring the deterministic
      // VAGUE_TERMS rule in quality.service.ts — a competent critic does
      // not flag clean wording, and the golden dataset measures that.
      const vagueTerm =
        /\b(very fast|fast|quickly|user-friendly|easy to use|intuitive|robust|seamless|scalable|flexible|appropriate|reasonable)\b/i;
      const reqText = [...source.matchAll(/(?:Requirement [^:\n]*:|Description:)\s*([^\n]*)/g)]
        .map((m) => m[1] ?? "")
        .join(" ");
      const findings: Array<Record<string, string>> = [];
      if (vagueTerm.test(reqText)) {
        findings.push({
          dimension: "AMBIGUITY",
          title: "Subjective quality term",
          detail: "Fake provider finding: the wording is not measurable as written.",
          severity: "HIGH",
          suggestion: "State a measurable target chosen by the team.",
        });
      }
      findings.push({
        dimension: "TESTABILITY",
        title: "No verifiable completion condition",
        detail: "Fake provider finding: completion cannot be checked objectively yet.",
        severity: "MEDIUM",
      });
      payload = {
        findings,
        summary: "Fake provider quality critique (test).",
      };
    } else if (source.includes("REQUIREMENT_DEDUPE_JSON_REQUEST")) {
      // Stage 3.8.10: deterministic fake pair verdicts; pair labels are
      // extracted from the service prompt like COMPARE ids.
      const labels = [...source.matchAll(/Pair\s+(P\d+):/g)].map((m) => m[1] ?? "");
      const uniqueLabels = [...new Set(labels)].filter(Boolean).slice(0, 20);
      payload = {
        verdicts: uniqueLabels.map((pair, i) => ({
          pair,
          kind: i === 0 ? "DUPLICATE" : i === 1 ? "CONFLICT" : "RELATED",
          confidence: Math.max(0.5, 0.9 - i * 0.1),
          explanation: "Fake provider verdict (test).",
        })),
      };
    }
    // 3.4.15: deterministic fake quality critique. The quality service
    // lists blocks as "block <id>: <text>"; anchor findings to the
    // first two block ids found. Guarded: the Stage 3.8 requirements
    // marker REQUIREMENT_QUALITY_JSON_REQUEST contains this substring
    // and must not be overwritten by the document-critique shape.
    if (
      source.includes("QUALITY_JSON_REQUEST") &&
      !source.includes("REQUIREMENT_QUALITY_JSON_REQUEST") &&
      !source.includes("PRESENTATION_QUALITY_JSON_REQUEST")
    ) {
      const ids = [...source.matchAll(/block\s+([A-Za-z0-9_-]+):/g)].map((m) => m[1] ?? "");
      const unique = [...new Set(ids)].filter(Boolean).slice(0, 2);
      payload = {
        findings: [
          ...unique.map((blockId) => ({
            dimension: "CONSISTENCY",
            severity: "warning",
            blockId,
            message: "This statement should be cross-checked against related sections.",
            evidence: "Fake provider critique (test).",
            suggestion: "Verify the claim against linked entities.",
          })),
          {
            dimension: "FEASIBILITY",
            severity: "info",
            blockId: null,
            message: "Constraints mentioned in passing may be unaddressed.",
            evidence: "Fake provider critique (test).",
            suggestion: "Call out key constraints explicitly.",
          },
        ],
      };
    }
    // 3.4.7: deterministic fake inline edit. The editing service lists
    // "Selected block ids: <id>, ..." in the prompt; echo the first id
    // back as a replace_block target so tests prove anchoring works.
    if (source.includes("DOCUMENT_EDIT_JSON_REQUEST")) {
      const match = source.match(/Selected block ids:\s*([A-Za-z0-9_-]+)/);
      const blockId = match?.[1] ?? "unknown-block";
      payload = {
        ops: [
          {
            type: "replace_block",
            blockId,
            node: {
              type: "paragraph",
              content: [{ type: "text", text: "Rewritten selection (fake test provider)." }],
            },
          },
        ],
      };
    }
    // 3.5.7: deterministic fake claim extraction. Uses only sentences that
    // are present in the supplied source text (no invented quotes).
    if (source.includes("RESEARCH_CLAIM_EXTRACTION_JSON_REQUEST")) {
      const section = source.split("SOURCE TEXT:")[1] ?? "";
      const cleaned = section.replace(/\s+/g, " ").trim();
      const sentences = cleaned
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(
          (s) =>
            s.length >= 25 &&
            s.length <= 500 &&
            /\b(is|are|was|were|offers?|provides?|includes?|has|have|supports?|free|pricing|tier|users?|percent|more|less|than|customers?|costs?|prices?)\b/i.test(
              s,
            ),
        )
        .slice(0, 5);
      payload = {
        claims: sentences.map((sentence) => ({
          text: sentence.length > 180 ? sentence.slice(0, 179) + "…" : sentence,
          quote: sentence.slice(0, 500),
        })),
      };
    }
    // 3.5.4: deterministic fake research investigation plan. Same input
    // gives the same plan; it uses only registered tool names.
    if (source.includes("RESEARCH_PLAN_JSON_REQUEST")) {
      const prompt = source.replace("RESEARCH_PLAN_JSON_REQUEST", "").trim();
      const questionMatch = prompt.match(/Research question:\s*([^\n]+)/);
      const question = (questionMatch?.[1] ?? prompt).slice(0, 200);
      const short = question.slice(0, 80);
      const capabilityMatch = prompt.match(/Capability:\s*([A-Z_]+)/);
      const capability = capabilityMatch?.[1] ?? "MARKET";
      const cap = /^[A-Z_]+$/.test(capability) ? capability : "MARKET";
      const step = (
        n: number,
        objective: string,
        questions: string[],
        sourceTypes: string[],
        dependencies: string[],
        tools: string[],
        outputs: string[],
        criteria: string[],
      ) => ({
        id: `step-${n}`,
        objective,
        capability: cap,
        requiredTools: tools,
        expectedOutput: outputs[0] ?? "Step output",
        completionCondition: criteria[0] ?? "Step criteria met",
        questions,
        sourceTypes,
        dependencies,
        expectedOutputs: outputs,
        completionCriteria: criteria,
      });
      payload = {
        summary: `Investigation plan for: ${short}`,
        inScope: [short],
        outOfScope: ["External actions such as purchases or outreach"],
        missingInformation: [],
        steps: [
          step(
            1,
            "Collect existing project context and Product Brain evidence",
            [
              "What do we already know about this question?",
              "Which requirements or decisions constrain it?",
            ],
            ["PRODUCT_BRAIN", "KNOWLEDGE"],
            [],
            ["knowledge.search", "product_entity.search", "artifact.read"],
            ["Internal evidence list", "Constraints from the Product Brain"],
            ["Known project context is listed with source ids"],
          ),
          step(
            2,
            "Define the research scope and key questions",
            ["Which segments or areas matter most?", "What would make an answer useful?"],
            ["PRODUCT_BRAIN"],
            ["step-1"],
            ["knowledge.search"],
            ["Scope note with open questions"],
            ["Scope and questions are written down"],
          ),
          step(
            3,
            "Discover external public sources",
            ["Which public sources describe this space?", "Which sources are primary?"],
            ["WEB_SEARCH", "EXTERNAL_URL"],
            ["step-2"],
            ["web.search"],
            ["Candidate source list"],
            ["At least two candidate sources are listed"],
          ),
          step(
            4,
            "Capture and read the strongest sources",
            ["What does each captured source actually say?"],
            ["EXTERNAL_URL", "OFFICIAL_WEBSITE", "DOCUMENTATION"],
            ["step-3"],
            ["web.fetch_page"],
            ["Captured source excerpts with hashes"],
            ["Each captured source has a retrieval time and hash"],
          ),
          step(
            5,
            "Synthesize findings with explicit evidence status",
            ["Which claims have support?", "Where do sources disagree?"],
            ["KNOWLEDGE", "EXTERNAL_URL"],
            ["step-4"],
            ["research_summary.create_draft"],
            ["Findings with evidence status and source ids"],
            ["Every supported finding names its sources"],
          ),
          step(
            6,
            "Challenge findings and draft the report for human review",
            ["Which assumptions remain unverified?", "What would change the conclusion?"],
            ["PRODUCT_BRAIN"],
            ["step-5"],
            ["research_summary.create_draft", "document.create_draft"],
            ["Contradiction notes", "DRAFT research report"],
            ["Open questions and contradictions are listed; report stays DRAFT"],
          ),
        ],
        searchQueries: [
          `${short} market overview`,
          `${short} competitors pricing`,
          `${short} customer pain points`,
        ],
        coverageCriteria: [
          "Each research question has at least one recorded answer or an explicit gap",
          "Every supported finding names at least one captured source",
        ],
        budget: {
          estimatedSources: 12,
          estimatedToolCalls: 24,
          tokenBudget: 4000,
          timeLimitMs: 600000,
        },
      };
    }
    // 3.5.8: deterministic fake refinement queries from unmet criteria.
    if (source.includes("RESEARCH_REFINE_JSON_REQUEST")) {
      const section = source.split("UNMET CRITERIA:")[1] ?? "";
      const queries = section
        .split("\n")
        .map((line) => line.trim().replace(/^-\s*/, ""))
        .filter(Boolean)
        .slice(0, 3)
        .map((criterion) => `${criterion.replace(/\s+/g, " ").slice(0, 120)} evidence`);
      payload = { queries: queries.length > 0 ? queries : ["additional evidence"] };
    }
    // 3.5.12: deterministic fake opportunities. Opp 1 RICE inputs recompute
    // to 1000 (fake score 9999 must be replaced); opp 2 ICE recomputes to
    // 480; opp 3 is ungated (fabricated claim, no assumptions/risks/
    // experiments) and the server must drop it.
    if (source.includes("RESEARCH_OPPORTUNITY_JSON_REQUEST")) {
      const claims = [...source.matchAll(/CLAIM ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        text: m[2]!.trim(),
      }));
      const first = claims[0];
      const second = claims[1] ?? first;
      const placeholder = "2026-01-01T00:00:00.000Z";
      const base = (claim: { id: string; text: string } | undefined) =>
        claim
          ? {
              claimIds: [claim.id],
              assumptions: [
                { statement: "Buyers compare alternatives before switching.", claimId: claim.id },
              ],
              risks: ["Adoption may be slower than the evidence suggests."],
              validationExperiments: [
                {
                  name: "Concierge pilot",
                  hypothesis: "The target segment adopts when the pain is removed.",
                  metric: "Weekly active usage",
                  claimIds: [claim.id],
                },
              ],
              feasibility: {
                notes: ["Buildable with existing platform primitives."],
                claimIds: [claim.id],
              },
            }
          : null;
      const firstBase = base(first);
      const secondBase = base(second);
      payload = {
        opportunities: [
          ...(first && firstBase
            ? [
                {
                  title: "Fix pricing transparency",
                  problem: first.text.slice(0, 300),
                  targetSegment: "Small businesses",
                  alternatives: ["Manual spreadsheets", "Incumbent rival tool"],
                  solutionDirection: "Transparent usage-based pricing page",
                  differentiationHypothesis: "Clearer pricing than incumbents",
                  ...firstBase,
                  evidenceStrength: { score: 98, supportingClaims: 999, contradictingClaims: 0 },
                  scoreInputs: {
                    framework: "RICE",
                    inputs: [
                      { key: "reach", value: 1000, origin: "AI_PROPOSED" },
                      { key: "impact", value: 2, origin: "AI_PROPOSED" },
                      { key: "confidence", value: 50, origin: "AI_PROPOSED" },
                      { key: "effort", value: 1, origin: "AI_PROPOSED" },
                    ],
                  },
                  score: 9999,
                },
              ]
            : []),
          ...(second && secondBase && second.id !== first?.id
            ? [
                {
                  title: "Onboarding shortcut",
                  problem: second.text.slice(0, 300),
                  targetSegment: "New teams",
                  alternatives: ["Long setup wizard"],
                  solutionDirection: "Guided 3-step onboarding",
                  differentiationHypothesis: "Fastest time-to-value in the category",
                  ...secondBase,
                  evidenceStrength: { score: 1, supportingClaims: 0, contradictingClaims: 0 },
                  scoreInputs: {
                    framework: "ICE",
                    inputs: [
                      { key: "impact", value: 3, origin: "AI_PROPOSED" },
                      { key: "confidence", value: 80, origin: "AI_PROPOSED" },
                      { key: "ease", value: 2, origin: "AI_PROPOSED" },
                    ],
                  },
                  score: null,
                },
              ]
            : []),
          {
            title: "Teleportation for teams",
            problem: "Teams want instant travel between offices.",
            targetSegment: "Everyone",
            claimIds: ["claim-fabricated"],
            alternatives: [],
            solutionDirection: "Ship a teleporter",
            differentiationHypothesis: "Only teleporter on the market",
            assumptions: [],
            risks: [],
            validationExperiments: [],
            feasibility: { notes: [], claimIds: [] },
            evidenceStrength: { score: 100, supportingClaims: 5, contradictingClaims: 0 },
            scoreInputs: { framework: "ICE", inputs: [] },
            score: 12345,
          },
        ],
        droppedCount: 42,
        generatedAt: placeholder,
      };
    }
    // 3.5.13: deterministic fake technical report from the catalog. One
    // workload "fact" and one uncertainty cite a fabricated claim (server
    // must demote the fact to an assumption and force the benchmark flag).
    if (source.includes("RESEARCH_TECHNICAL_JSON_REQUEST")) {
      const claims = [...source.matchAll(/CLAIM ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        text: m[2]!.trim(),
      }));
      const first = claims[0];
      const second = claims[1] ?? first;
      const placeholder = "2026-01-01T00:00:00.000Z";
      payload = {
        workloadAssumptions: [
          ...(first
            ? [{ statement: first.text.slice(0, 300), origin: "CLAIM", claimId: first.id }]
            : []),
          {
            statement: "Traffic grows tenfold within a year.",
            origin: "CLAIM",
            claimId: "claim-fabricated",
          },
        ],
        options: [
          ...(first
            ? [
                {
                  name: "PostgreSQL",
                  summary: "Relational database with mature JSON and indexing support.",
                  criteria: [
                    {
                      criterion: "Relational fit",
                      assessment: "Matches the relational evidence in session claims.",
                      operationalComplexity: "Low",
                      licensingNotes: "PostgreSQL License (permissive)",
                      securityNotes: "Role-based access, TLS, audit logging",
                      claimIds: [first.id],
                    },
                    {
                      criterion: "Documented scale",
                      assessment: "Vendor scale claims are not independently verified here.",
                      operationalComplexity: "Medium",
                      licensingNotes: "PostgreSQL License (permissive)",
                      securityNotes: "Row-level security available",
                      claimIds: ["claim-fabricated"],
                    },
                  ],
                  costEstimates: [
                    {
                      label: "Managed PostgreSQL (monthly)",
                      amount: 250,
                      currency: "USD",
                      basis: "Fake provider estimate from public list pricing",
                    },
                  ],
                },
              ]
            : []),
          ...(second && second.id !== first?.id
            ? [
                {
                  name: "Graph database",
                  summary: "Purpose-built for connected data and relationship traversal.",
                  criteria: [
                    {
                      criterion: "Relationship traversal",
                      assessment: "Strong traversal per catalogued claims.",
                      operationalComplexity: "Medium",
                      licensingNotes: "Commercial license",
                      securityNotes: "Fine-grained access control available",
                      claimIds: [second.id],
                    },
                  ],
                  costEstimates: [
                    {
                      label: "Managed graph database (monthly)",
                      amount: 400,
                      currency: "USD",
                      basis: "Fake provider estimate from public list pricing",
                    },
                  ],
                },
              ]
            : []),
        ],
        uncertainties: [
          {
            statement: "Write throughput under peak load is unproven.",
            requiresBenchmark: false,
            claimIds: ["claim-fabricated"],
          },
          ...(first
            ? [
                {
                  statement: "Migration effort from the current store is uncertain.",
                  requiresBenchmark: false,
                  claimIds: [first.id],
                },
              ]
            : []),
        ],
        benchmarks: [
          ...(first
            ? [
                {
                  name: "Workload load test",
                  setup: "Replay catalogued query patterns at production scale.",
                  measures: "p95 latency and sustained writes per second",
                  claimIds: [first.id],
                },
              ]
            : []),
        ],
        recommendation: first
          ? {
              optionName: "PostgreSQL",
              rationale: "Relational fit is grounded in session evidence.",
              claimIds: [first.id],
            }
          : null,
        generatedAt: placeholder,
      };
    }
    // 3.5.15: deterministic fake critic pass. One grounded challenge (kept),
    // one targeting a fabricated finding (dropped), one citing a fabricated
    // claim (dropped). Deterministic detectors run server-side regardless.
    if (source.includes("RESEARCH_CRITIC_JSON_REQUEST")) {
      const claims = [...source.matchAll(/CLAIM ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        text: m[2]!.trim(),
      }));
      const first = claims[0];
      const placeholder = "2026-01-01T00:00:00.000Z";
      payload = {
        coverage: {
          claimsExamined: 0,
          findingsExamined: 0,
          analysesExamined: 0,
          unsupportedShare: 0,
          smallSample: false,
        },
        challenges: [
          ...(first
            ? [
                {
                  kind: "ALTERNATIVE_EXPLANATION",
                  targetType: "SESSION",
                  targetId: null,
                  statement:
                    "An alternative explanation fits the same evidence and has not been ruled out.",
                  evidenceClaimIds: [first.id],
                  severity: "LOW",
                  recommendedExperiment:
                    "Design a test that distinguishes the leading explanation from the alternative.",
                },
              ]
            : []),
          {
            kind: "UNSUPPORTED_ASSUMPTION",
            targetType: "FINDING",
            targetId: "finding-fabricated",
            statement: "This finding is fabricated and must be dropped by validation.",
            evidenceClaimIds: first ? [first.id] : [],
            severity: "HIGH",
            recommendedExperiment: null,
          },
          {
            kind: "SELECTION_BIAS",
            targetType: "SESSION",
            targetId: null,
            statement: "This challenge cites a claim that does not exist.",
            evidenceClaimIds: ["claim-fabricated"],
            severity: "HIGH",
            recommendedExperiment: null,
          },
        ],
        summary: "Fake critic pass.",
        generatedAt: placeholder,
      };
    }
    // 3.5.11: deterministic fake customer report from the catalog. Counts
    // and sampleSize are deliberately wrong (server recomputes), the quote
    // participant is fabricated (server must strip it), and the gap claims
    // 7 observations it does not have (server recomputes to 0).
    if (source.includes("RESEARCH_CUSTOMER_JSON_REQUEST")) {
      const claims = [...source.matchAll(/CLAIM ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        text: m[2]!.trim(),
      }));
      const claimSource = new Map(
        [...source.matchAll(/CLAIMSOURCE ([\w-]+):\s*([\w-]+)/g)].map((m) => [m[1]!, m[2]!]),
      );
      const sources = [...source.matchAll(/(?<![A-Z])SOURCE ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        title: m[2]!.trim(),
      }));
      const placeholder = "2026-01-01T00:00:00.000Z";
      const sentimentFor = (text: string): string =>
        /paid|pricing|cost|expensive|frustrat|slow|problem|issue/i.test(text)
          ? "NEGATIVE"
          : /free|love|great|easy/i.test(text)
            ? "POSITIVE"
            : "NEUTRAL";
      const themeFor = (claim: { id: string; text: string }, name: string) => ({
        name,
        statement: claim.text.slice(0, 300),
        sentiment: sentimentFor(claim.text),
        claimIds: [claim.id],
        supportingObservations: 999,
        quotes: [
          {
            claimId: claim.id,
            quote: claim.text.slice(0, 300),
            sourceId: claimSource.get(claim.id) ?? sources[0]?.id ?? "",
            participantName: "Fabricated Person",
          },
        ],
      });
      const first = claims[0];
      const second = claims[1];
      const painClaims = claims
        .filter((claim) => /paid|pricing|cost|frustrat|problem|issue|slow/i.test(claim.text))
        .slice(0, 3);
      const freeClaim = claims.find((claim) => /free/i.test(claim.text));
      const paidClaim = claims.find((claim) => /paid|pricing/i.test(claim.text));
      payload = {
        sampleSize: { sources: 999, claims: 999, participantsReported: 999 },
        themes: first
          ? [
              themeFor(
                first,
                /pric|paid|cost/i.test(first.text)
                  ? "Pricing"
                  : /free/i.test(first.text)
                    ? "Free tier value"
                    : "Core experience",
              ),
              ...(second ? [themeFor(second, "Secondary theme")] : []),
            ]
          : [],
        painPoints: (painClaims.length > 0 ? painClaims : first ? [first] : []).map((claim) => ({
          statement: claim.text.slice(0, 300),
          claimIds: [claim.id],
        })),
        jobsToBeDone: first
          ? [
              {
                statement: `Get the underlying job done: ${first.text.slice(0, 200)}`,
                claimIds: [first.id],
              },
            ]
          : [],
        segments: first
          ? [
              {
                name: "Evidence segment",
                claimIds: [first.id],
                sentiment: sentimentFor(first.text),
              },
            ]
          : [],
        contradictions:
          freeClaim && paidClaim && freeClaim.id !== paidClaim.id
            ? [
                {
                  statement: "Customers value the free tier while paid pricing draws complaints.",
                  claimIds: [freeClaim.id, paidClaim.id],
                },
              ]
            : [],
        gaps: [
          {
            area: "Enterprise segment",
            reason: "No catalogued evidence covers enterprise customers yet.",
            claimIds: [],
            observations: 7,
          },
        ],
        generalizationWarning: null,
        generatedAt: placeholder,
      };
    }
    // 3.5.10: deterministic fake competitor profile from the catalog.
    // First capability VERIFIED with a real quote; "Single sign-on" VERIFIED
    // with NO evidence (server must downgrade to UNVERIFIED, never absent);
    // "Mobile apps" NOT_MENTIONED; pricing cites a real claim (server stamps
    // retrievedAt from the source — the placeholder here must be replaced).
    if (source.includes("RESEARCH_COMPETITOR_JSON_REQUEST")) {
      const claims = [...source.matchAll(/CLAIM ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        text: m[2]!.trim(),
      }));
      const claimSource = new Map(
        [...source.matchAll(/CLAIMSOURCE ([\w-]+):\s*([\w-]+)/g)].map((m) => [m[1]!, m[2]!]),
      );
      // Lookbehind avoids matching the SOURCE inside CLAIMSOURCE lines.
      const sources = [...source.matchAll(/(?<![A-Z])SOURCE ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        title: m[2]!.trim(),
      }));
      const placeholder = "2026-01-01T00:00:00.000Z";
      const first = claims[0];
      const firstSourceId = first ? (claimSource.get(first.id) ?? sources[0]?.id ?? null) : null;
      const company =
        (sources[0]?.title ?? "Catalogued competitor").split(/\s+/)[0] ?? "Catalogued competitor";
      const pricingClaim = claims.find((claim) =>
        /pricing|paid|dollars|free|plan/i.test(claim.text),
      );
      const pricingSourceId = pricingClaim
        ? (claimSource.get(pricingClaim.id) ?? sources[0]?.id ?? null)
        : null;
      payload = {
        profiles: first
          ? [
              {
                company,
                product: null,
                website: null,
                targetAudience: null,
                positioning: first.text.slice(0, 300),
                capabilities: [
                  {
                    name: /free/i.test(first.text) ? "Free plan" : "Core offering",
                    status: "VERIFIED",
                    evidence:
                      firstSourceId !== null
                        ? [
                            {
                              claimId: first.id,
                              quote: first.text.slice(0, 300),
                              sourceId: firstSourceId,
                              retrievedAt: placeholder,
                            },
                          ]
                        : [],
                  },
                  { name: "Single sign-on", status: "VERIFIED", evidence: [] },
                  { name: "Mobile apps", status: "NOT_MENTIONED", evidence: [] },
                ],
                pricing:
                  pricingClaim !== undefined && pricingSourceId !== null
                    ? [
                        {
                          label: "Entry plan",
                          amount: 24,
                          currency: "USD",
                          claimId: pricingClaim.id,
                          sourceId: pricingSourceId,
                          retrievedAt: placeholder,
                        },
                      ]
                    : [],
                integrations: [],
                strengths: claims
                  .filter((claim) => /free|offers/i.test(claim.text))
                  .slice(0, 2)
                  .map((claim) => claim.text.slice(0, 300)),
                weaknesses: [],
                sourceIds: sources.map((candidate) => candidate.id),
                lastVerifiedAt: null,
              },
            ]
          : [],
        generatedAt: placeholder,
      };
    }
    // 3.5.9: deterministic fake market report from the claim/source catalog.
    // TAM cites the first catalogued claim; SAM is CALCULATED with a wrong
    // amount on purpose (the server must recompute it from inputs); SOM is
    // UNSUPPORTED because no catalogued evidence supports it.
    if (source.includes("RESEARCH_MARKET_JSON_REQUEST")) {
      const claims = [...source.matchAll(/CLAIM ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        text: m[2]!.trim(),
      }));
      const sources = [...source.matchAll(/SOURCE ([\w-]+):\s*([^\n]+)/g)].map((m) => ({
        id: m[1]!,
        title: m[2]!.trim(),
      }));
      const itemsFor = (pattern: RegExp, limit: number) =>
        claims
          .filter((claim) => pattern.test(claim.text))
          .slice(0, limit)
          .map((claim) => ({ statement: claim.text.slice(0, 300), claimIds: [claim.id] }));
      const first = claims[0];
      payload = {
        landscape: `Market landscape synthesized from ${claims.length} catalogued claim(s).`,
        segments: first
          ? [
              {
                name: "Evidence segment",
                description: first.text.slice(0, 300),
                claimIds: [first.id],
              },
            ]
          : [],
        geography: [],
        trends: itemsFor(/more|percent|growth|increasing|free/i, 3),
        growthDrivers: itemsFor(/free|helps|enables|offers/i, 3),
        barriers: itemsFor(/cost|price|paid/i, 3),
        regulatory: itemsFor(/regulation|compliance|law/i, 3),
        opportunity: `Opportunity derived from catalogued evidence (${claims.length} claim(s)).`,
        sizing: {
          tam: {
            tier: "TAM",
            label: "Total addressable market",
            type: "PUBLISHED",
            amount: 1250000,
            currency: "USD",
            claimId: first?.id ?? null,
            sourceId: sources[0]?.id ?? null,
            formula: null,
            inputs: [],
            note: null,
          },
          sam: {
            tier: "SAM",
            label: "Serviceable available market",
            type: "CALCULATED",
            amount: 999999,
            currency: "USD",
            claimId: null,
            sourceId: null,
            formula: "businesses × annual spend per business",
            inputs: [
              {
                label: "Businesses",
                value: 10000,
                kind: "ASSUMPTION",
                claimId: null,
                sourceId: null,
              },
              {
                label: "Annual spend per business",
                value: 120,
                kind: "ASSUMPTION",
                claimId: null,
                sourceId: null,
              },
            ],
            note: null,
          },
          som: {
            tier: "SOM",
            label: "Serviceable obtainable market",
            type: "UNSUPPORTED",
            amount: null,
            currency: "USD",
            claimId: null,
            sourceId: null,
            formula: null,
            inputs: [],
            note: "No catalogued evidence supports an obtainable-market figure yet.",
          },
        },
      };
    }
    // 3.5.8: deterministic fake synthesis from catalogued claim ids.
    if (source.includes("RESEARCH_SYNTHESIS_JSON_REQUEST")) {
      const claims = [...source.matchAll(/CLAIM ([\w-]+):\s*([^\n]+)/g)].slice(0, 3);
      payload = {
        findings: claims.map((match) => ({
          statement: match[2]!.trim().slice(0, 300),
          claimIds: [match[1]],
          confidence: "MEDIUM",
        })),
      };
    }
    // 3.12.11: deterministic graph-assistant answers derived from the
    // subgraph JSON embedded in the prompt. Citations are subgraph ids by
    // construction (computed here, then re-validated by the API layer).
    if (source.includes("GRAPH_ASSISTANT_REQUEST")) {
      const question = (source.match(/Question: ([^\n]+)/)?.[1] ?? "").trim();
      type MiniNode = { id: string; title: string; kind: string; evidenceCount: number };
      type MiniEdge = { id: string; sourceId: string; targetId: string; type: string };
      let nodes: MiniNode[] = [];
      let edges: MiniEdge[] = [];
      let centerId: string | null = null;
      const jsonStart = source.indexOf("Subgraph JSON: ");
      if (jsonStart >= 0) {
        const after = source.slice(jsonStart + "Subgraph JSON: ".length);
        const jsonText = after.slice(0, after.indexOf("\nReturn JSON"));
        try {
          const parsed = JSON.parse(jsonText) as {
            centerId?: string | null;
            nodes?: MiniNode[];
            edges?: MiniEdge[];
          };
          if (Array.isArray(parsed.nodes)) nodes = parsed.nodes;
          if (Array.isArray(parsed.edges)) edges = parsed.edges;
          centerId = parsed.centerId ?? null;
        } catch {
          // Malformed context falls through to the empty-subgraph answer.
        }
      }
      const byId = new Map(nodes.map((n) => [n.id, n]));
      const titleOf = (id: string) => byId.get(id)?.title ?? id;
      const q = question.toLowerCase();
      let answer = "";
      let nodeIds: string[] = [];
      let edgeIds: string[] = [];
      const mentioned = nodes.filter((n) => q.includes(n.title.toLowerCase()) || q.includes(n.id));
      if (/evidence/.test(q)) {
        const missing = nodes.filter((n) => n.evidenceCount === 0);
        nodeIds = missing.map((n) => n.id);
        answer =
          missing.length > 0
            ? `These entities have no evidence attached: ${missing.map((n) => n.title).join(", ")}.`
            : "Every entity in this subgraph has evidence attached.";
      } else if (/depend/.test(q) && centerId && byId.has(centerId)) {
        const depEdges = edges.filter((e) => e.targetId === centerId);
        nodeIds = [centerId, ...depEdges.map((e) => e.sourceId)];
        edgeIds = depEdges.map((e) => e.id);
        answer =
          depEdges.length > 0
            ? `Depending on "${titleOf(centerId)}": ${depEdges.map((e) => `${titleOf(e.sourceId)} (${e.type})`).join(", ")}.`
            : `"${titleOf(centerId)}" has no dependents in this subgraph.`;
      } else if (/connect/.test(q) && mentioned.length >= 2) {
        const from = mentioned[0]!.id;
        const to = mentioned[1]!.id;
        const parent = new Map<string, { via: string; from: string }>();
        const seen = new Set<string>([from]);
        const queue: string[] = [from];
        while (queue.length > 0) {
          const cur = queue.shift() as string;
          if (cur === to) break;
          for (const e of edges) {
            const other = e.sourceId === cur ? e.targetId : e.targetId === cur ? e.sourceId : null;
            if (other === null || seen.has(other)) continue;
            seen.add(other);
            parent.set(other, { via: e.id, from: cur });
            queue.push(other);
          }
        }
        if (seen.has(to)) {
          const pathIds: string[] = [];
          const pathEdges: string[] = [];
          let cur: string | undefined = to;
          while (cur && cur !== from) {
            pathIds.unshift(cur);
            const step = parent.get(cur);
            if (!step) break;
            pathEdges.unshift(step.via);
            cur = step.from;
          }
          pathIds.unshift(from);
          nodeIds = pathIds;
          edgeIds = pathEdges;
          answer = `Path: ${pathIds.map(titleOf).join(" → ")}.`;
        } else {
          nodeIds = [from, to];
          answer = `"${titleOf(from)}" and "${titleOf(to)}" are not connected in this subgraph.`;
        }
      } else {
        const focus =
          (centerId && byId.has(centerId) ? byId.get(centerId) : mentioned[0]) ?? nodes[0];
        if (focus) {
          const incident = edges.filter((e) => e.sourceId === focus.id || e.targetId === focus.id);
          const neighborIds = [
            ...new Set(incident.map((e) => (e.sourceId === focus.id ? e.targetId : e.sourceId))),
          ];
          nodeIds = [focus.id, ...neighborIds];
          edgeIds = incident.map((e) => e.id);
          answer = `"${focus.title}" (${focus.kind}) connects to ${neighborIds.length} ${neighborIds.length === 1 ? "entity" : "entities"}: ${neighborIds.map(titleOf).join(", ") || "none"}. Subgraph: ${nodes.length} nodes, ${edges.length} relationships.`;
        } else {
          answer = "This subgraph is empty.";
        }
      }
      payload = {
        answer: answer.slice(0, 600),
        nodeIds: nodeIds.slice(0, 50),
        edgeIds: edgeIds.slice(0, 50),
      };
    }
    // 3.12.12: deterministic narration for relationship suggestions computed
    // by the API rule engine and embedded in the prompt as JSON. The fake
    // provider only phrases the suggestion; it never invents new ones.
    if (source.includes("RELATIONSHIP_SUGGESTION_REQUEST")) {
      type MiniSuggestion = {
        key?: string;
        sourceTitle?: string;
        targetTitle?: string;
        type?: string;
        evidence?: string[];
      };
      let items: MiniSuggestion[] = [];
      const jsonStart = source.indexOf("Suggestions JSON: ");
      if (jsonStart >= 0) {
        const after = source.slice(jsonStart + "Suggestions JSON: ".length);
        const jsonText = after.slice(0, after.indexOf("\nReturn JSON"));
        try {
          const parsed = JSON.parse(jsonText) as { suggestions?: MiniSuggestion[] };
          if (Array.isArray(parsed.suggestions)) items = parsed.suggestions;
        } catch {
          // Malformed context yields empty narration (API falls back to null).
        }
      }
      payload = {
        narrations: items.slice(0, 50).map((s) => ({
          key: s.key ?? "",
          text: `Suggested ${s.type ?? "link"}: "${s.sourceTitle ?? "?"}" -> "${s.targetTitle ?? "?"}". ${s.evidence?.[0] ?? ""}`.trim(),
        })),
      };
    }
    const rawText = JSON.stringify(payload);
    const tokens = countApprox(source + rawText);
    return {
      data: JSON.parse(rawText) as T,
      rawText,
      usage: { promptTokens: tokens, completionTokens: tokens, totalTokens: tokens * 2 },
      model: input.model ?? this.fixedModel,
      provider: "test",
    };
  }

  async callTools(
    input: GenerateInput,
    tools: unknown[],
  ): Promise<{ text: string; toolCalls: ToolCallShape[]; usage: Usage; model: string }> {
    const result = await this.generate(input);
    const names = Array.isArray(tools) ? tools : [];
    const toolCalls: ToolCallShape[] = names.slice(0, 1).map((tool) => {
      const name =
        typeof tool === "object" && tool !== null && "name" in tool
          ? String((tool as { name: unknown }).name)
          : "unknown-tool";
      return { id: "fake-call-1", name, arguments: {} };
    });
    return { text: result.text, toolCalls, usage: result.usage, model: result.model };
  }
}

interface OpenAiChatResponse {
  model?: string;
  choices?: Array<{
    message?: { content?: string; tool_calls?: unknown[] };
    finish_reason?: string;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

/**
 * Parse a structured reply that may carry prose or markdown fences around
 * the JSON object (common with local models despite JSON mode). Extraction
 * only — every service still validates the parsed value against its zod
 * schema, so this never weakens a contract. Throws when no JSON object can
 * be recovered.
 */
function parseJsonObjectReply(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    // fall through to extraction
  }
  const fencedText = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  if (fencedText) {
    try {
      return JSON.parse(fencedText) as unknown;
    } catch {
      // fall through to outermost-brace extraction
    }
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
  }
  throw new Error("no JSON object in provider reply");
}

// 1.9.2: OpenAI-compatible adapter over fetch. One real adapter first. No SDK lock-in.
export class OpenAiCompatibleProvider implements AiProvider {
  readonly id: AiProviderId = "openai-compatible";
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly defaultModel: string,
    private readonly timeoutMs = 60000,
    private readonly maxRetries = 2,
  ) {}

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  private modelId(input?: string): string {
    return input && input.trim().length > 0 ? input : this.defaultModel;
  }

  async listModels(): Promise<ModelInfo[]> {
    // Capability data comes from the provider response, never from guesses.
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal: AbortSignal.timeout(Math.min(this.timeoutMs, 10000)),
      });
      if (!res.ok) return [];
      const body = (await res.json()) as { data?: Array<{ id?: string }> };
      const list = Array.isArray(body.data) ? body.data : [];
      return list
        .filter((m) => typeof m.id === "string")
        .map((m) => ({
          provider: "openai-compatible",
          id: m.id as string,
          displayName: m.id as string,
          // This adapter implements generate/stream/structured/tool-calling
          // for every model it serves; per-model limits stay unknown (null).
          capabilities: [
            "text" as const,
            "streaming" as const,
            "structured-output" as const,
            "tool-calling" as const,
          ],
          contextLimit: null,
          configured: this.isConfigured(),
          pricing: null,
        }));
    } catch {
      return [];
    }
  }

  private async postChat(
    input: GenerateInput,
    tools?: Array<{ name: string; description?: string; parameters?: unknown }>,
    opts?: { structured?: boolean },
  ): Promise<OpenAiChatResponse> {
    const model = this.modelId(input.model);
    const runOnce = async (attempt: number, signal: AbortSignal): Promise<OpenAiChatResponse> => {
      void attempt;
      const body = {
        model,
        messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
        ...(input.maxTokens !== undefined ? { max_tokens: input.maxTokens } : {}),
        // Ollama validation Phase 0.2: structured calls only. MiMo follows
        // bare JSON for tiny prompts but wraps/truncates against the large
        // canvas/document contracts; json_object mode constrains the reply
        // to a single JSON object. Never sent for text/stream/tool calls.
        ...(opts?.structured ? { response_format: { type: "json_object" } } : {}),
        // 3.2.8: function-tool definitions in the OpenAI wire shape.
        ...(tools && tools.length > 0
          ? {
              tools: tools.map((tool) => ({
                type: "function",
                function: {
                  name: tool.name,
                  ...(tool.description ? { description: tool.description } : {}),
                  parameters: tool.parameters ?? { type: "object", properties: {} },
                },
              })),
              tool_choice: "auto",
            }
          : {}),
      };
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: input.signal ?? signal,
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new AiProviderError(
          "AI_PROVIDER_ERROR",
          `AI provider returned ${res.status}. ${detail.slice(0, 300)}`,
          res.status,
        );
      }
      return (await res.json()) as OpenAiChatResponse;
    };
    const policy = {
      maxAttempts: Math.max(1, this.maxRetries + 1),
      backoffMs: 300,
      timeoutMs: input.timeoutMs ?? this.timeoutMs,
      // 3.2.14: bounded retries for transient failures only. Client errors
      // (4xx except 429) are deterministic — retrying them wastes quota.
      shouldRetry: (error: unknown) =>
        !(
          error instanceof AiProviderError &&
          error.status !== undefined &&
          error.status >= 400 &&
          error.status < 500 &&
          error.status !== 429
        ),
    };
    try {
      return await runWithRetry(runOnce, policy);
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(
        "AI_PROVIDER_ERROR",
        error instanceof Error ? error.message : "AI request failed",
      );
    }
  }

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const started = Date.now();
    const data = await this.postChat(input);
    const choice = data.choices?.[0];
    const text = choice?.message?.content ?? "";
    const usage: Usage = {
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.total_tokens ?? 0,
    };
    return {
      provider: "openai-compatible",
      model: data.model ?? this.modelId(input.model),
      text,
      usage,
      finishReason: choice?.finish_reason ?? "stop",
      latencyMs: Date.now() - started,
    };
  }

  async *stream(input: GenerateInput): AsyncIterable<string> {
    // Real token streaming (Ollama validation Phase 1.3/3): request SSE from
    // the OpenAI-compatible endpoint and yield each delta as it arrives, so
    // chat surfaces render incrementally instead of after full generation.
    // Endpoints/models that ignore `stream:true` fall back to one buffered
    // chunk. No retry here: a half-consumed stream cannot be replayed — the
    // gateway's first-chunk fallback covers failures before any output.
    const model = this.modelId(input.model);
    const body = {
      model,
      messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
      ...(input.maxTokens !== undefined ? { max_tokens: input.maxTokens } : {}),
      stream: true,
    };
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: input.signal ?? AbortSignal.timeout(input.timeoutMs ?? this.timeoutMs),
      });
    } catch (error) {
      throw new AiProviderError(
        "AI_PROVIDER_ERROR",
        error instanceof Error ? error.message : "AI request failed",
      );
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new AiProviderError(
        "AI_PROVIDER_ERROR",
        `AI provider returned ${res.status}. ${detail.slice(0, 300)}`,
        res.status,
      );
    }
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream") || !res.body) {
      const data = (await res.json()) as OpenAiChatResponse;
      const text = data.choices?.[0]?.message?.content ?? "";
      if (text.length > 0) yield text;
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx = buffer.indexOf("\n");
        while (idx >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          idx = buffer.indexOf("\n");
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") return;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: unknown } }>;
            };
            const content = parsed.choices?.[0]?.delta?.content;
            if (typeof content === "string" && content.length > 0) yield content;
          } catch {
            // Keep-alive or partial frame: skip, the stream continues.
          }
        }
      }
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(
        "AI_PROVIDER_ERROR",
        error instanceof Error ? error.message : "AI stream failed",
      );
    } finally {
      reader.releaseLock();
    }
  }

  async generateStructured<T>(input: GenerateInput): Promise<StructuredResult<T>> {
    const reply = await this.postChat(input, undefined, { structured: true });
    const choice = reply.choices?.[0];
    const text = choice?.message?.content ?? "";
    const usage: Usage = {
      promptTokens: reply.usage?.prompt_tokens ?? 0,
      completionTokens: reply.usage?.completion_tokens ?? 0,
      totalTokens: reply.usage?.total_tokens ?? 0,
    };
    const result = {
      text,
      usage,
      model: reply.model ?? this.modelId(input.model),
    };
    let data: T;
    try {
      data = parseJsonObjectReply(text) as T;
    } catch {
      throw new AiProviderError(
        "AI_INVALID_STRUCTURED_OUTPUT",
        "Provider reply was not valid JSON",
      );
    }
    return {
      data,
      rawText: result.text,
      usage: result.usage,
      model: result.model,
      provider: "openai-compatible",
    };
  }

  async callTools(
    input: GenerateInput,
    tools: unknown[],
  ): Promise<{ text: string; toolCalls: ToolCallShape[]; usage: Usage; model: string }> {
    // 3.2.8: real provider tool-calling. Definitions arrive as
    // { name, description?, parameters? } and are sent in OpenAI shape.
    // Returned calls carry parsed JSON arguments; malformed arguments are a
    // provider error, never a silent empty object.
    const definitions = (Array.isArray(tools) ? tools : []).filter(
      (tool): tool is { name: string; description?: string; parameters?: unknown } =>
        typeof tool === "object" &&
        tool !== null &&
        typeof (tool as { name?: unknown }).name === "string",
    );
    const data = await this.postChat(input, definitions);
    const choice = data.choices?.[0];
    const usage: Usage = {
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.total_tokens ?? 0,
    };
    const rawCalls = Array.isArray(choice?.message?.tool_calls)
      ? (choice.message.tool_calls as Array<{
          id?: unknown;
          function?: { name?: unknown; arguments?: unknown };
        }>)
      : [];
    const toolCalls: ToolCallShape[] = rawCalls.map((call, index) => {
      const name = typeof call.function?.name === "string" ? call.function.name : "";
      if (!name) {
        throw new AiProviderError(
          "AI_PROVIDER_ERROR",
          "Provider returned a tool call with no name.",
        );
      }
      let args: Record<string, unknown> = {};
      const rawArgs = call.function?.arguments;
      if (typeof rawArgs === "string" && rawArgs.trim().length > 0) {
        try {
          const parsed = JSON.parse(rawArgs) as unknown;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            args = parsed as Record<string, unknown>;
          }
        } catch {
          throw new AiProviderError(
            "AI_PROVIDER_ERROR",
            `Provider returned malformed arguments for tool ${name}.`,
          );
        }
      }
      return {
        id: typeof call.id === "string" && call.id ? call.id : `call-${index + 1}`,
        name,
        arguments: args,
      };
    });
    return {
      text: choice?.message?.content ?? "",
      toolCalls,
      usage,
      model: data.model ?? this.modelId(input.model),
    };
  }
}

/** Prepared adapters. They fail with a clear error until a key and a real need exist. */
export class StubProvider implements AiProvider {
  constructor(
    readonly id: AiProviderId,
    private readonly label: string,
  ) {}

  isConfigured(): boolean {
    return false;
  }

  private fail(): never {
    throw new AiProviderError(
      "AI_PROVIDER_NOT_CONFIGURED",
      `${this.label} adapter is not wired yet. Add its API key handling when needed.`,
    );
  }

  async listModels(): Promise<ModelInfo[]> {
    return [];
  }
  async generate(...args: [GenerateInput]): Promise<GenerateResult> {
    void args;
    return this.fail();
  }
  async *stream(...args: [GenerateInput]): AsyncIterable<string> {
    void args;
    this.fail();
  }
  async generateStructured<T>(...args: [GenerateInput]): Promise<StructuredResult<T>> {
    void args;
    return this.fail();
  }
  async callTools(
    ...args: [GenerateInput, unknown[]]
  ): Promise<{ text: string; toolCalls: ToolCallShape[]; usage: Usage; model: string }> {
    void args;
    return this.fail();
  }
}

// 1.9.3 + 1.9.4: registry and factory. Config in. Provider out. Defaults stay honest.
export class ModelRegistry {
  constructor(private readonly providers: AiProvider[]) {}

  activeIds(): AiProviderId[] {
    return this.providers.filter((p) => p.isConfigured()).map((p) => p.id);
  }

  get(id: string): AiProvider | undefined {
    return this.providers.find((p) => p.id === id);
  }

  async listAllModels(): Promise<ModelInfo[]> {
    const groups = await Promise.all(this.providers.map((p) => p.listModels().catch(() => [])));
    return groups.flat();
  }

  /** 3.2.13: every registered provider with its configured status, in
   *  registration order — including stubs with no models to list. */
  providerStatus(): Array<{ id: AiProviderId; configured: boolean }> {
    return this.providers.map((p) => ({ id: p.id, configured: p.isConfigured() }));
  }
}

/** True when the base URL points at a local Ollama server (loopback :11434). */
function isLocalOllamaUrl(baseUrl: string | undefined): boolean {
  if (!baseUrl) return false;
  try {
    const url = new URL(baseUrl);
    return (
      (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1") &&
      url.port === "11434"
    );
  } catch {
    return false;
  }
}

export function createRegistry(config: AiConfig): { registry: ModelRegistry; active: AiProvider } {
  const test = new TestAiProvider();
  const localOllama = isLocalOllamaUrl(config.openaiBaseUrl);
  const openai = new OpenAiCompatibleProvider(
    config.openaiApiKey ?? "",
    config.openaiBaseUrl ?? "https://api.openai.com/v1",
    config.defaultModel ?? "gpt-4o-mini",
    // Local 9B inference is far slower than a hosted API; give loopback
    // Ollama a generous default timeout when none is configured.
    config.timeoutMs ?? (localOllama ? 180000 : 60000),
    config.maxRetries ?? 2,
  );
  const anthropic = new StubProvider("anthropic", "Anthropic");
  const google = new StubProvider("google", "Google");
  const registry = new ModelRegistry([openai, anthropic, google, test]);

  let active: AiProvider = test;
  const wanted = (config.provider ?? "").trim().toLowerCase();
  if (wanted === "openai-compatible" || wanted === "openai") {
    active = openai.isConfigured() ? openai : test;
  } else if (wanted === "anthropic") {
    active = anthropic.isConfigured() ? anthropic : test;
  } else if (wanted === "google") {
    active = google.isConfigured() ? google : test;
  } else if (localOllama && openai.isConfigured()) {
    // Ollama local default: AI_PROVIDER unset, but the base URL points at a
    // loopback Ollama and a (placeholder) key is present — the developer
    // intends the local model. Without env at all (CI/unit tests) we keep
    // the deterministic test provider below.
    active = openai;
  } else if (openai.isConfigured() && (config.openaiBaseUrl ?? "").trim().length > 0) {
    // Existing behaviour: an explicitly configured base URL + key selects
    // the OpenAI-compatible provider even without AI_PROVIDER.
    active = openai;
  }
  return { registry, active };
}
