import { z } from "zod";
import type { SlideReference } from "./core.js";
import { findOutOfBoundsElementIds, type ChartSlideElement, type SlideElement } from "./deck.js";
import { resolvePresentationTheme, type PresentationThemeTokens } from "./themes.js";

/**
 * Stage 3.13.16: presentation quality intelligence (pure engine).
 *
 * Deterministic content/visual/communication checks over the
 * canonical slide payloads. Every finding is actionable (message +
 * suggestion) and addressed to a slide/element so the studio can
 * jump straight to the defect. The AI critique pass (API layer)
 * adds narrative/audience judgement on top; this engine is the
 * exact, testable floor.
 */

export const presentationPresentationQualitySeveritySchema = z.enum(["error", "warning", "info"]);
export type PresentationQualitySeverity = z.infer<
  typeof presentationPresentationQualitySeveritySchema
>;

export const qualityCategorySchema = z.enum(["CONTENT", "VISUAL", "COMMUNICATION"]);
export type QualityCategory = z.infer<typeof qualityCategorySchema>;

export const presentationPresentationQualityFindingSchema = z
  .object({
    id: z.string().trim().min(1).max(300),
    severity: presentationPresentationQualitySeveritySchema,
    category: qualityCategorySchema,
    code: z.string().trim().min(1).max(64),
    slideId: z.string().trim().min(1).max(200).nullable(),
    elementId: z.string().trim().min(1).max(200).nullable(),
    message: z.string().trim().min(1).max(1000),
    suggestion: z.string().trim().min(1).max(1000),
  })
  .strict();
export type PresentationQualityFinding = z.infer<
  typeof presentationPresentationQualityFindingSchema
>;

export const presentationPresentationQualityReportSchema = z
  .object({
    findings: z.array(presentationPresentationQualityFindingSchema).max(1000),
    summary: z
      .object({
        errors: z.number().int().min(0),
        warnings: z.number().int().min(0),
        infos: z.number().int().min(0),
        slidesChecked: z.number().int().min(0),
      })
      .strict(),
  })
  .strict();
export type PresentationQualityReport = z.infer<typeof presentationPresentationQualityReportSchema>;

export interface QualitySlideInput {
  id: string;
  layoutId?: string | null;
  elements: SlideElement[];
  references?: Array<Pick<SlideReference, "entityId">>;
}

export interface QualityInput {
  slides: QualitySlideInput[];
  /** Resolved theme tokens for contrast checks (defaults to DEFAULT). */
  tokens?: PresentationThemeTokens;
}

const CLAIM_RE = /\d+\s*%|increased|improved|reduced|grew|growth|saved|boosted/i;
const NEXT_ACTION_RE = /next step|next action|we ask|decision needed|please approve|requested/i;
const TERMINOLOGY_PAIRS: Array<[string, string]> = [
  ["sign up", "signup"],
  ["road map", "roadmap"],
  ["e-mail", "email"],
  ["set-up", "setup"],
];

function wordsOf(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function textOf(element: SlideElement): string {
  return element.kind === "TEXT" ? element.text : "";
}

function slideText(slide: QualitySlideInput): string {
  return slide.elements.map(textOf).filter(Boolean).join(" ");
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1] ?? "", 16);
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = channel((n >> 16) & 255);
  const g = channel((n >> 8) & 255);
  const b = channel(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number | null {
  const fg = luminance(foregroundHex);
  const bg = luminance(backgroundHex);
  if (fg === null || bg === null) return null;
  const [hi, lo] = fg >= bg ? [fg, bg] : [bg, fg];
  return (hi + 0.05) / (lo + 0.05);
}

function rectsOverlap(
  a: SlideElement,
  b: SlideElement,
): { overlapArea: number; smallerArea: number } {
  const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return {
    overlapArea: x * y,
    smallerArea: Math.min(a.width * a.height, b.width * b.height),
  };
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection++;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function chartFinding(element: ChartSlideElement): boolean {
  const values = element.data.values;
  if (values.length === 0) return true;
  if (values.length > 12) return true;
  return values.every((v) => v === 0);
}

export function evaluatePresentationQuality(input: QualityInput): PresentationQualityReport {
  const tokens = input.tokens ?? resolvePresentationTheme().tokens;
  const findings: PresentationQualityFinding[] = [];
  const add = (finding: Omit<PresentationQualityFinding, "id"> & { idSuffix?: string }) => {
    const { idSuffix, ...rest } = finding;
    findings.push({
      ...rest,
      id: `${finding.code}:${finding.slideId ?? "deck"}:${finding.elementId ?? "-"}:${idSuffix ?? ""}`,
    });
  };

  const deckText = input.slides.map(slideText).join(" ");
  let anyReferences = false;

  input.slides.forEach((slide, slideIndex) => {
    const references = slide.references ?? [];
    if (references.length > 0) anyReferences = true;
    const texts = slide.elements.filter((e) => e.kind === "TEXT") as Array<
      Extract<SlideElement, { kind: "TEXT" }>
    >;
    const totalWords = texts.reduce((sum, e) => sum + wordsOf(e.text), 0);

    if (slide.elements.length === 0 || totalWords === 0) {
      add({
        severity: "error",
        category: "CONTENT",
        code: "EMPTY_SLIDE",
        slideId: slide.id,
        elementId: null,
        message: `Slide ${slideIndex + 1} has no readable text content.`,
        suggestion: "Add a headline and supporting text, or remove the slide.",
      });
    } else if (totalWords < 4) {
      add({
        severity: "warning",
        category: "CONTENT",
        code: "THIN_SLIDE",
        slideId: slide.id,
        elementId: null,
        message: `Slide ${slideIndex + 1} carries only ${totalWords} word(s) of text.`,
        suggestion: "Expand the key message or merge this slide into a neighbour.",
      });
    }

    for (const element of texts) {
      if (element.text.length > 600 || wordsOf(element.text) > 120) {
        add({
          severity: "warning",
          category: "CONTENT",
          code: "EXCESSIVE_TEXT",
          slideId: slide.id,
          elementId: element.id,
          message: `Text element runs to ${wordsOf(element.text)} words — hard to read at presentation distance.`,
          suggestion: "Cut to the takeaway and move detail to speaker notes or an appendix slide.",
        });
      }
      if (element.color) {
        const ratio = contrastRatio(element.color, tokens.background);
        if (ratio !== null && ratio < 3) {
          add({
            severity: "warning",
            category: "VISUAL",
            code: "LOW_CONTRAST",
            slideId: slide.id,
            elementId: element.id,
            message: `Text colour ${element.color} contrasts ${ratio.toFixed(1)}:1 against the slide background.`,
            suggestion: "Darken the text colour or lighten the background to reach at least 3:1.",
          });
        }
      }
    }
    if (totalWords > 250) {
      add({
        severity: "warning",
        category: "CONTENT",
        code: "EXCESSIVE_TEXT",
        slideId: slide.id,
        elementId: null,
        message: `Slide ${slideIndex + 1} totals ${totalWords} words across its text elements.`,
        suggestion: "Split the content across two slides or trim to the essential message.",
      });
    }

    if (references.length === 0) {
      const claim = texts.find((e) => CLAIM_RE.test(e.text));
      if (claim) {
        add({
          severity: "warning",
          category: "CONTENT",
          code: "UNSUPPORTED_CLAIM",
          slideId: slide.id,
          elementId: claim.id,
          message: "Slide makes a quantitative claim without any linked evidence.",
          suggestion:
            "Attach the supporting requirement/decision/metric as slide evidence (Evidence panel).",
        });
      }
    }

    for (const elementId of findOutOfBoundsElementIds(slide.elements)) {
      add({
        severity: "error",
        category: "VISUAL",
        code: "OUT_OF_BOUNDS",
        slideId: slide.id,
        elementId,
        message: "Element extends outside the 1280×720 slide canvas and will clip.",
        suggestion: "Move or shrink the element so it fits fully inside the slide.",
      });
    }

    const visible = slide.elements.filter((e) => e.visible !== false);
    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        const a = visible[i]!;
        const b = visible[j]!;
        const { overlapArea, smallerArea } = rectsOverlap(a, b);
        if (smallerArea > 0 && overlapArea / smallerArea > 0.15) {
          add({
            severity: "warning",
            category: "VISUAL",
            code: "OVERLAP",
            slideId: slide.id,
            elementId: b.id,
            idSuffix: a.id,
            message: `Elements ${a.id} and ${b.id} overlap by more than 15% of the smaller one.`,
            suggestion: "Reposition one element so the content stays readable.",
          });
        }
      }
    }

    // Left-edge alignment drift (info): edges that almost align but miss by a few px.
    const lefts = visible.map((e) => e.x);
    for (const element of visible) {
      const nearMisses = lefts.filter(
        (x) => x !== element.x && Math.abs(x - element.x) >= 2 && Math.abs(x - element.x) <= 8,
      );
      if (nearMisses.length > 0) {
        add({
          severity: "info",
          category: "VISUAL",
          code: "MISALIGNED",
          slideId: slide.id,
          elementId: element.id,
          message: `Element left edge (${element.x}px) nearly aligns with another edge but is off by a few pixels.`,
          suggestion: "Snap the edge exactly onto its neighbour for a cleaner grid.",
        });
      }
    }

    for (const element of slide.elements) {
      if (element.kind === "CHART" && chartFinding(element)) {
        add({
          severity: "warning",
          category: "VISUAL",
          code: "CHART_UNREADABLE",
          slideId: slide.id,
          elementId: element.id,
          message: "Chart data is empty, all-zero, or too dense to read (over 12 points).",
          suggestion: "Reduce the series or fix the values so the chart communicates.",
        });
      }
      if (element.kind === "IMAGE" && !/^https?:\/\//i.test(element.src.trim())) {
        add({
          severity: "error",
          category: "VISUAL",
          code: "BROKEN_IMAGE",
          slideId: slide.id,
          elementId: element.id,
          message: "Image source is not a reachable http(s) URL.",
          suggestion: "Replace the image source with a hosted asset URL.",
        });
      }
    }
  });

  // Duplicate slides (later slide flagged).
  const tokenSets = input.slides.map(
    (s) =>
      new Set(
        slideText(s)
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length > 2),
      ),
  );
  for (let i = 1; i < input.slides.length; i++) {
    for (let j = 0; j < i; j++) {
      if (jaccard(tokenSets[i]!, tokenSets[j]!) >= 0.8 && tokenSets[i]!.size > 0) {
        add({
          severity: "warning",
          category: "CONTENT",
          code: "DUPLICATE_SLIDE",
          slideId: input.slides[i]!.id,
          elementId: null,
          idSuffix: input.slides[j]!.id,
          message: `Slide ${i + 1} substantially duplicates slide ${j + 1}.`,
          suggestion: "Merge the two slides or differentiate their messages.",
        });
        break;
      }
    }
  }

  // Communication checks (deck-level).
  const first = input.slides[0];
  if (first) {
    const hasTitle = first.elements.some((e) => e.kind === "TEXT" && (e.fontSize ?? 0) >= 36);
    if (!hasTitle) {
      add({
        severity: "warning",
        category: "COMMUNICATION",
        code: "MISSING_TITLE",
        slideId: first.id,
        elementId: null,
        message: "Opening slide has no large title text.",
        suggestion: "Give the first slide a clear title at heading size.",
      });
    }
  }
  if (input.slides.length > 0 && !NEXT_ACTION_RE.test(deckText)) {
    add({
      severity: "warning",
      category: "COMMUNICATION",
      code: "MISSING_NEXT_ACTION",
      slideId: null,
      elementId: null,
      message: "No slide states an explicit next action or ask.",
      suggestion: "Close with a concrete next step (e.g. “Next step: approve the pilot”).",
    });
  }
  if (!anyReferences && input.slides.length > 0) {
    add({
      severity: "info",
      category: "COMMUNICATION",
      code: "NO_REFERENCES",
      slideId: null,
      elementId: null,
      message: "No slide in this deck cites Product Brain evidence.",
      suggestion: "Attach key entities as slide evidence so claims stay verifiable.",
    });
  }
  for (const [variantA, variantB] of TERMINOLOGY_PAIRS) {
    const hasA = new RegExp(`\\b${slug(variantA).replace(/-/g, "[ -]")}\\b`, "i").test(deckText);
    const hasB = new RegExp(`\\b${slug(variantB).replace(/-/g, "[ -]")}\\b`, "i").test(deckText);
    if (hasA && hasB) {
      add({
        severity: "info",
        category: "COMMUNICATION",
        code: "TERMINOLOGY",
        slideId: null,
        elementId: null,
        idSuffix: slug(variantA),
        message: `Deck mixes terminology: “${variantA}” and “${variantB}”.`,
        suggestion: `Standardise on “${variantB}” throughout.`,
      });
    }
  }

  return {
    findings,
    summary: {
      errors: findings.filter((f) => f.severity === "error").length,
      warnings: findings.filter((f) => f.severity === "warning").length,
      infos: findings.filter((f) => f.severity === "info").length,
      slidesChecked: input.slides.length,
    },
  };
}
