import { z } from "zod";
import { slideElementSchema, type SlideElement } from "./deck.js";
import { applyLayout, presentationLayoutIdSchema, type PresentationLayoutId } from "./layouts.js";
import { presentationThemeIdSchema, type PresentationThemeId } from "./themes.js";

/**
 * Stage 3.13.7: presentation templates.
 *
 * A template is a deck skeleton: a theme plus an ordered list of
 * slides, each with a layout and role-ordered placeholder elements
 * (title TEXT first/largest, body TEXT, SHAPE for media slots).
 * Instantiation runs every slide through `applyLayout`, so
 * templates only author content — geometry comes from layouts.
 */

export const presentationTemplateIdSchema = z.enum([
  "PITCH",
  "EXECUTIVE_STATUS",
  "ROADMAP_REVIEW",
  "RETROSPECTIVE",
  "LAUNCH",
]);

export type PresentationTemplateId = z.infer<typeof presentationTemplateIdSchema>;

/** POST /projects/:id/presentations/from-template body (strict). */
export const createFromTemplateInputSchema = z
  .object({
    templateId: presentationTemplateIdSchema,
    title: z.string().trim().min(1).max(200),
  })
  .strict();

export type CreateFromTemplateInput = z.infer<typeof createFromTemplateInputSchema>;

export const presentationTemplateSlideSchema = z
  .object({
    layoutId: presentationLayoutIdSchema,
    speakerNotes: z.string().trim().max(10000).nullable().optional(),
    elements: z.array(slideElementSchema).min(1).max(200),
  })
  .strict();

export type PresentationTemplateSlide = z.infer<typeof presentationTemplateSlideSchema>;

export const presentationTemplateSchema = z
  .object({
    id: presentationTemplateIdSchema,
    label: z.string().trim().min(1).max(80),
    description: z.string().trim().max(300),
    themeId: presentationThemeIdSchema,
    slides: z.array(presentationTemplateSlideSchema).min(3).max(30),
  })
  .strict()
  .superRefine((template, ctx) => {
    template.slides.forEach((slide, index) => {
      const ids = slide.elements.map((el) => el.id);
      if (new Set(ids).size !== ids.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["slides", index, "elements"],
          message: "Element ids must be unique within a slide",
        });
      }
    });
  });

export type PresentationTemplate = z.infer<typeof presentationTemplateSchema>;

function textEl(id: string, text: string, fontSize?: number): SlideElement {
  return {
    id,
    kind: "TEXT",
    text,
    x: 0,
    y: 0,
    width: 100,
    height: 40,
    ...(fontSize ? { fontSize } : {}),
  } as SlideElement;
}

function shapeEl(id: string, fill = "#2563eb"): SlideElement {
  return {
    id,
    kind: "SHAPE",
    shape: "RECT",
    fill,
    x: 0,
    y: 0,
    width: 100,
    height: 80,
  } as SlideElement;
}

function slide(
  layoutId: PresentationLayoutId,
  elements: SlideElement[],
  speakerNotes?: string,
): PresentationTemplateSlide {
  return { layoutId, speakerNotes: speakerNotes ?? null, elements };
}

export const PRESENTATION_TEMPLATES: PresentationTemplate[] = [
  {
    id: "PITCH",
    label: "Investor pitch",
    description: "Problem, solution, traction, and the ask.",
    themeId: "EXECUTIVE",
    slides: [
      slide(
        "TITLE",
        [
          textEl("title", "Investor Pitch", 54),
          {
            ...textEl("subtitle", "[Company] — one-line value proposition"),
            x: 340,
            y: 440,
            width: 600,
            height: 60,
          },
        ],
        "Open with the one-line promise, then the story.",
      ),
      slide(
        "TITLE_CONTENT",
        [
          textEl("title", "The Problem", 44),
          textEl("body", "• Pain point one\n• Pain point two\n• Cost of inaction"),
        ],
        "Make the pain concrete with a customer quote or number.",
      ),
      slide(
        "TITLE_CONTENT",
        [
          textEl("title", "Our Solution", 44),
          textEl("body", "• What we built\n• Why it wins\n• Proof it works"),
        ],
        "Demo > description. Keep to three beats.",
      ),
      slide(
        "METRICS",
        [
          textEl("title", "Traction", 44),
          shapeEl("metric-1"),
          shapeEl("metric-2"),
          shapeEl("metric-3"),
          textEl("body", "Key takeaway: growth is compounding."),
        ],
        "Replace shapes with live metric elements in 3.13.11.",
      ),
      slide(
        "TITLE_CONTENT",
        [
          textEl("title", "The Ask", 44),
          textEl("body", "Raising [amount] to reach [milestone] in [timeframe]."),
        ],
        "State the amount, use of funds, and milestone crisply.",
      ),
      slide(
        "CLOSING",
        [textEl("title", "Thank you", 54), textEl("body", "Contact: [name] · [email]")],
        "Invite questions; leave contact details on screen.",
      ),
    ],
  },
  {
    id: "EXECUTIVE_STATUS",
    label: "Executive status",
    description: "Highlights, metrics, risks, and next steps.",
    themeId: "EXECUTIVE",
    slides: [
      slide(
        "TITLE",
        [textEl("title", "Executive Status Update", 48)],
        "Frame the period and the headline outcome.",
      ),
      slide("TITLE_CONTENT", [
        textEl("title", "Highlights", 44),
        textEl("body", "• Shipped: [release]\n• Won: [milestone]\n• Learned: [insight]"),
      ]),
      slide("METRICS", [
        textEl("title", "Key Metrics", 44),
        shapeEl("metric-1"),
        shapeEl("metric-2"),
        shapeEl("metric-3"),
        textEl("body", "Takeaway: [one-sentence interpretation]."),
      ]),
      slide(
        "TITLE_CONTENT",
        [
          textEl("title", "Risks & Decisions", 44),
          textEl("body", "• Risk: [risk] — mitigation [plan]\n• Decision needed: [decision]"),
        ],
        "Name owners and dates for every risk.",
      ),
      slide("CLOSING", [
        textEl("title", "Next Steps", 48),
        textEl("body", "• [Action] — [owner] — [date]"),
      ]),
    ],
  },
  {
    id: "ROADMAP_REVIEW",
    label: "Roadmap review",
    description: "Timeline, now/next focus, decisions needed.",
    themeId: "DEFAULT",
    slides: [
      slide(
        "TITLE",
        [textEl("title", "Roadmap Review", 52)],
        "Anchor on outcomes, not feature lists.",
      ),
      slide(
        "ROADMAP",
        [
          textEl("title", "Timeline", 44),
          shapeEl("bar-1"),
          shapeEl("bar-2"),
          shapeEl("bar-3"),
          textEl("body", "Milestones on track for [quarter]."),
        ],
        "Swap bars for live ROADMAP elements in 3.13.11.",
      ),
      slide("TWO_COLUMN", [
        textEl("title", "Focus", 44),
        textEl("left", "Now:\n• [current bet]"),
        textEl("right", "Next:\n• [upcoming bet]"),
      ]),
      slide("CLOSING", [
        textEl("title", "Decisions Needed", 48),
        textEl("body", "• [Decision] — needed by [date]"),
      ]),
    ],
  },
  {
    id: "RETROSPECTIVE",
    label: "Retrospective",
    description: "Went well, to improve, lessons, actions.",
    themeId: "MINIMAL",
    slides: [
      slide(
        "TITLE",
        [textEl("title", "Retrospective", 52)],
        "Set aside blame; keep evidence over opinions.",
      ),
      slide("TWO_COLUMN", [
        textEl("title", "What Happened", 44),
        textEl("left", "Went well:\n• [win]"),
        textEl("right", "To improve:\n• [friction]"),
      ]),
      slide("TITLE_CONTENT", [
        textEl("title", "Lessons Learned", 44),
        textEl("body", "• [lesson] — evidence: [example]"),
      ]),
      slide("CLOSING", [
        textEl("title", "Action Items", 48),
        textEl("body", "• [action] — [owner] — [date]"),
      ]),
    ],
  },
  {
    id: "LAUNCH",
    label: "Launch announcement",
    description: "What's new, availability, targets, call to action.",
    themeId: "DARK",
    slides: [
      slide(
        "TITLE",
        [
          textEl("title", "Launch Announcement", 52),
          {
            ...textEl("subtitle", "[Product] is here — [date]"),
            x: 340,
            y: 440,
            width: 600,
            height: 60,
          },
        ],
        "Lead with the customer outcome, not the feature list.",
      ),
      slide("TITLE_CONTENT", [
        textEl("title", "What's New", 44),
        textEl("body", "• [headliner]\n• [supporting improvement]\n• [polish item]"),
      ]),
      slide("TWO_COLUMN", [
        textEl("title", "Availability", 44),
        textEl("left", "Features:\n• [feature]"),
        textEl("right", "Rollout:\n• [date / channel]"),
      ]),
      slide("METRICS", [
        textEl("title", "Launch Targets", 44),
        shapeEl("metric-1"),
        shapeEl("metric-2"),
        shapeEl("metric-3"),
        textEl("body", "Target: [goal] by [date]."),
      ]),
      slide(
        "CLOSING",
        [textEl("title", "Get Started", 52), textEl("body", "[Link / CTA]")],
        "One clear call to action, repeated verbally.",
      ),
    ],
  },
];

const TEMPLATES_BY_ID = new Map(PRESENTATION_TEMPLATES.map((t) => [t.id, t]));

export function isPresentationTemplateId(value: unknown): value is PresentationTemplateId {
  return typeof value === "string" && TEMPLATES_BY_ID.has(value as PresentationTemplateId);
}

export function getPresentationTemplate(templateId: PresentationTemplateId): PresentationTemplate {
  const template = TEMPLATES_BY_ID.get(templateId);
  if (!template) throw new Error(`Unknown presentation template: ${templateId}`);
  return template;
}

export interface InstantiatedTemplateSlide {
  layoutId: PresentationLayoutId;
  speakerNotes: string | null;
  elements: SlideElement[];
}

export interface InstantiatedPresentationTemplate {
  templateId: PresentationTemplateId;
  themeId: PresentationThemeId;
  slides: InstantiatedTemplateSlide[];
}

/**
 * Instantiate a template: every slide runs through `applyLayout`
 * so elements land in their layout slots. Element ids are scoped
 * per slide, so template ids (title, body, metric-1, ...) carry
 * over unchanged.
 */
export function instantiatePresentationTemplate(
  templateId: PresentationTemplateId,
): InstantiatedPresentationTemplate {
  const template = getPresentationTemplate(templateId);
  return {
    templateId: template.id,
    themeId: template.themeId,
    slides: template.slides.map((s) => {
      const applied = applyLayout({ layoutId: s.layoutId, elements: s.elements }, s.layoutId);
      return {
        layoutId: s.layoutId,
        speakerNotes: s.speakerNotes ?? null,
        elements: applied.elements,
      };
    }),
  };
}
