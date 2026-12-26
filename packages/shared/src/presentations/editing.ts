import { z } from "zod";
import { idSchema } from "../schemas.js";
import { slideElementSchema, type SlideElement } from "./deck.js";
import {
  applyLayout,
  presentationLayoutIdSchema,
  type LayoutableSlide,
  type PresentationLayoutId,
} from "./layouts.js";
import { validateGeneratedSlideElements } from "./generation.js";
import { presentationThemeIdSchema, type PresentationThemeId } from "./themes.js";

/**
 * Stage 3.13.10: AI slide editing contracts + pure op engine.
 *
 * The model returns typed operations — never a raw payload
 * replacement. `applySlideEditOps` validates and applies the
 * whole op list against a working copy; any invalid op throws
 * and nothing is written (atomic apply, one version bump).
 * Optional scope restricts modifications to selected elements
 * (additions and slide-level layout/theme ops remain allowed).
 */

export const aiSlideEditOpSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("set-text"),
      elementId: idSchema,
      text: z.string().trim().min(1).max(5000),
    })
    .strict(),
  z
    .object({
      type: z.literal("add-element"),
      element: slideElementSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("remove-element"),
      elementId: idSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("move-element"),
      elementId: idSchema,
      x: z.number().int().min(0),
      y: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-layout"),
      layoutId: presentationLayoutIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("set-theme"),
      themeId: presentationThemeIdSchema,
    })
    .strict(),
]);

export type AiSlideEditOp = z.infer<typeof aiSlideEditOpSchema>;

export const aiSlideEditInputSchema = z
  .object({
    instruction: z.string().trim().min(1).max(2000),
    scopeElementIds: z.array(idSchema).max(50).optional(),
  })
  .strict();

export type AiSlideEditInput = z.infer<typeof aiSlideEditInputSchema>;

export const aiSlideEditOutputSchema = z
  .object({
    operations: z.array(aiSlideEditOpSchema).min(1).max(20),
    summary: z.string().trim().max(1000),
  })
  .strict();

export type AiSlideEditOutput = z.infer<typeof aiSlideEditOutputSchema>;

export const aiSlideEditPreviousSchema = z
  .object({
    layoutId: idSchema.nullable(),
    elements: z.array(slideElementSchema).max(200),
    deckThemeId: idSchema.nullable(),
  })
  .strict();

export type AiSlideEditPrevious = z.infer<typeof aiSlideEditPreviousSchema>;

export const aiSlideEditResultSchema = z
  .object({
    slideId: idSchema,
    slideVersion: z.number().int().min(1),
    deckVersion: z.number().int().min(1),
    deckThemeId: idSchema.nullable(),
    summary: z.string().trim().max(1000),
    appliedOps: z.array(aiSlideEditOpSchema).min(1).max(20),
    /** Pre-edit state for undo (restore via the normal slide/theme APIs). */
    previous: aiSlideEditPreviousSchema,
  })
  .strict();

export type AiSlideEditResult = z.infer<typeof aiSlideEditResultSchema>;

export interface AppliedSlideEdit {
  layoutId: string | null;
  elements: SlideElement[];
  /** Set when a set-theme op ran. */
  deckThemeId?: PresentationThemeId;
}

function assertInScope(
  opType: string,
  elementId: string,
  scope: ReadonlySet<string> | undefined,
): void {
  if (scope && scope.size > 0 && !scope.has(elementId)) {
    throw new Error(`${opType} targets element ${elementId} outside the selected scope`);
  }
}

/**
 * Apply typed edit ops atomically. Works on a copy: any invalid
 * op (unknown element, duplicate add, scope violation, non-TEXT
 * set-text, out-of-bounds result) throws and the caller's slide
 * is untouched. set-layout re-slots the working elements.
 */
export function applySlideEditOps(
  slide: LayoutableSlide & { layoutId?: string | null },
  operations: AiSlideEditOp[],
  scopeElementIds?: string[],
): AppliedSlideEdit {
  const scope = scopeElementIds?.length ? new Set(scopeElementIds) : undefined;
  let layoutId: string | null = slide.layoutId ?? null;
  let elements: SlideElement[] = slide.elements.map((el) => ({ ...el }));
  let deckThemeId: PresentationThemeId | undefined;

  const indexOf = (elementId: string): number => elements.findIndex((el) => el.id === elementId);

  for (const op of operations) {
    switch (op.type) {
      case "set-text": {
        assertInScope(op.type, op.elementId, scope);
        const at = indexOf(op.elementId);
        if (at < 0) throw new Error(`set-text targets unknown element ${op.elementId}`);
        const target = elements[at] as SlideElement;
        if (target.kind !== "TEXT") {
          throw new Error(`set-text targets non-TEXT element ${op.elementId} (${target.kind})`);
        }
        elements[at] = { ...target, text: op.text };
        break;
      }
      case "add-element": {
        if (indexOf(op.element.id) >= 0) {
          throw new Error(`add-element duplicates existing element id ${op.element.id}`);
        }
        elements.push({ ...op.element });
        break;
      }
      case "remove-element": {
        assertInScope(op.type, op.elementId, scope);
        const at = indexOf(op.elementId);
        if (at < 0) throw new Error(`remove-element targets unknown element ${op.elementId}`);
        elements.splice(at, 1);
        break;
      }
      case "move-element": {
        assertInScope(op.type, op.elementId, scope);
        const at = indexOf(op.elementId);
        if (at < 0) throw new Error(`move-element targets unknown element ${op.elementId}`);
        elements[at] = { ...elements[at], x: op.x, y: op.y } as SlideElement;
        break;
      }
      case "set-layout": {
        const applied = applyLayout({ layoutId, elements }, op.layoutId);
        layoutId = applied.layoutId;
        elements = applied.elements;
        break;
      }
      case "set-theme": {
        deckThemeId = op.themeId;
        break;
      }
    }
  }

  const validation = validateGeneratedSlideElements(elements);
  if (!validation.ok) {
    const parts: string[] = [];
    if (validation.outOfBoundsIds.length)
      parts.push(`out-of-bounds elements: ${validation.outOfBoundsIds.join(", ")}`);
    if (validation.duplicateIds.length)
      parts.push(`duplicate element ids: ${validation.duplicateIds.join(", ")}`);
    throw new Error(`AI edit rejected: ${parts.join("; ")}`);
  }

  const result: AppliedSlideEdit = { layoutId, elements };
  if (deckThemeId) result.deckThemeId = deckThemeId;
  return result;
}

export type { PresentationLayoutId };
