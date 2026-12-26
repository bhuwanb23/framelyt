import { z } from "zod";
import { idSchema } from "../schemas.js";
import {
  presentationPayloadSchema,
  slidePayloadSchema,
  type PresentationPayload,
  type SlidePayload,
} from "./deck.js";

/**
 * Stage 3.13.18: versioning, branches, and diffs.
 *
 * Revision snapshots v2 capture the full deck+slides state
 * (`{v:2, title, version, deck, slides:[{id, version, payload}]}`).
 * Legacy v1 snapshots (`{title, version, payload}` — deck payload
 * only, written before this wave) remain readable: restores from
 * them replace deck metadata only, and diffs against them are
 * deck-level with `incomplete: true`. `diffPresentations` is pure
 * so the endpoint, tests, and future merge tooling share one
 * definition of "what changed".
 */

const shortText = (max: number) => z.string().trim().min(1).max(max);
const versionNum = z.number().int().min(1);

/** One slide inside a v2 snapshot (row version + canonical payload). */
export const presentationSnapshotSlideSchema = z
  .object({
    id: idSchema,
    version: versionNum,
    payload: slidePayloadSchema,
  })
  .strict();
export type PresentationSnapshotSlide = z.infer<typeof presentationSnapshotSlideSchema>;

/** Full-fidelity revision snapshot (waves ≥3.13.18). */
export const presentationSnapshotV2Schema = z
  .object({
    v: z.literal(2),
    title: z.string().trim().max(500),
    version: versionNum,
    deck: presentationPayloadSchema,
    slides: z.array(presentationSnapshotSlideSchema).max(500),
  })
  .strict();
export type PresentationSnapshotV2 = z.infer<typeof presentationSnapshotV2Schema>;

/** Tolerant snapshot read: v2 full fidelity, v1 deck-only legacy. */
export interface ParsedPresentationSnapshot {
  format: 1 | 2;
  title: string;
  version: number;
  deck: PresentationPayload;
  /** Null for v1 snapshots (slides were not captured). */
  slides: PresentationSnapshotSlide[] | null;
}

export function parsePresentationSnapshot(snapshotJson: string): ParsedPresentationSnapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(snapshotJson) as unknown;
  } catch {
    throw new Error("Unrecognized presentation snapshot");
  }
  const record = raw as Record<string, unknown>;
  if (record.v === 2) {
    const parsed = presentationSnapshotV2Schema.parse(raw);
    return {
      format: 2,
      title: parsed.title,
      version: parsed.version,
      deck: parsed.deck,
      slides: parsed.slides,
    };
  }
  // v1 legacy shape: {title, version, payload}.
  const deck = presentationPayloadSchema.parse(record.payload);
  return {
    format: 1,
    title: typeof record.title === "string" ? record.title : "",
    version: typeof record.version === "number" ? record.version : 0,
    deck,
    slides: null,
  };
}

/** One side of a diff (built from a parsed snapshot server-side). */
export interface PresentationDiffSide {
  title: string;
  deck: PresentationPayload;
  slides: Array<{ id: string; payload: SlidePayload }>;
}

export const presentationDeckChangeSchema = z
  .object({
    field: shortText(64),
    from: z.string().max(2000).nullable(),
    to: z.string().max(2000).nullable(),
  })
  .strict();
export type PresentationDeckChange = z.infer<typeof presentationDeckChangeSchema>;

export const presentationChangedSlideSchema = z
  .object({
    slideId: idSchema,
    addedElementIds: z.array(z.string().trim().min(1).max(200)).max(200),
    removedElementIds: z.array(z.string().trim().min(1).max(200)).max(200),
    changedElementIds: z.array(z.string().trim().min(1).max(200)).max(200),
    layoutChanged: z.boolean(),
    notesChanged: z.boolean(),
    orderChanged: z.boolean(),
  })
  .strict();
export type PresentationChangedSlide = z.infer<typeof presentationChangedSlideSchema>;

export const presentationDiffSchema = z
  .object({
    fromVersion: versionNum,
    toVersion: versionNum,
    /** True when either side is a v1 deck-only snapshot. */
    incomplete: z.boolean(),
    deckChanges: z.array(presentationDeckChangeSchema).max(100),
    addedSlideIds: z.array(idSchema).max(500),
    removedSlideIds: z.array(idSchema).max(500),
    changedSlides: z.array(presentationChangedSlideSchema).max(500),
  })
  .strict();
export type PresentationDiff = z.infer<typeof presentationDiffSchema>;

function valueDigest(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.slice(0, 2000);
  return JSON.stringify(value).slice(0, 2000);
}

/** Pure deck diff: deck-level changes + slide add/remove/change sets. */
export function diffPresentations(input: {
  fromVersion: number;
  toVersion: number;
  from: PresentationDiffSide;
  to: PresentationDiffSide;
  incomplete: boolean;
}): PresentationDiff {
  const deckChanges: PresentationDeckChange[] = [];
  if (input.from.title !== input.to.title) {
    deckChanges.push({ field: "title", from: input.from.title, to: input.to.title });
  }
  const deckKeys = new Set([...Object.keys(input.from.deck), ...Object.keys(input.to.deck)]);
  for (const key of [...deckKeys].sort()) {
    if (key === "slideIds" || key === "generationKeys") continue;
    const fromValue = (input.from.deck as Record<string, unknown>)[key];
    const toValue = (input.to.deck as Record<string, unknown>)[key];
    if (JSON.stringify(fromValue ?? null) !== JSON.stringify(toValue ?? null)) {
      deckChanges.push({
        field: key,
        from: valueDigest(fromValue),
        to: valueDigest(toValue),
      });
    }
  }

  const fromById = new Map(input.from.slides.map((s) => [s.id, s.payload]));
  const toById = new Map(input.to.slides.map((s) => [s.id, s.payload]));
  const addedSlideIds = input.to.slides.map((s) => s.id).filter((id) => !fromById.has(id));
  const removedSlideIds = input.from.slides.map((s) => s.id).filter((id) => !toById.has(id));

  const changedSlides: PresentationChangedSlide[] = [];
  for (const toSlide of input.to.slides) {
    const fromPayload = fromById.get(toSlide.id);
    if (!fromPayload) continue;
    const toPayload = toSlide.payload;
    if (JSON.stringify(fromPayload) === JSON.stringify(toPayload)) continue;
    const fromEls = new Map(fromPayload.elements.map((e) => [e.id, e]));
    const toEls = new Map(toPayload.elements.map((e) => [e.id, e]));
    changedSlides.push({
      slideId: toSlide.id,
      addedElementIds: [...toEls.keys()].filter((id) => !fromEls.has(id)),
      removedElementIds: [...fromEls.keys()].filter((id) => !toEls.has(id)),
      changedElementIds: [...toEls.keys()].filter(
        (id) =>
          fromEls.has(id) && JSON.stringify(fromEls.get(id)) !== JSON.stringify(toEls.get(id)),
      ),
      layoutChanged: (fromPayload.layoutId ?? null) !== (toPayload.layoutId ?? null),
      notesChanged: (fromPayload.speakerNotes ?? null) !== (toPayload.speakerNotes ?? null),
      orderChanged: fromPayload.order !== toPayload.order,
    });
  }

  return {
    fromVersion: input.fromVersion,
    toVersion: input.toVersion,
    incomplete: input.incomplete,
    deckChanges,
    addedSlideIds,
    removedSlideIds,
    changedSlides,
  };
}

/** PATCH /presentations/:id/history/:version — name (or clear) a version. */
export const nameRevisionInputSchema = z.object({ label: shortText(200).nullable() }).strict();
export type NameRevisionInput = z.infer<typeof nameRevisionInputSchema>;

/** POST /presentations/:id/restore — roll the deck back to a revision. */
export const restorePresentationInputSchema = z
  .object({ version: versionNum, expectedVersion: versionNum })
  .strict();
export type RestorePresentationInput = z.infer<typeof restorePresentationInputSchema>;

/** POST /presentations/:id/branches — clone-based branch. */
export const createPresentationBranchInputSchema = z.object({ name: shortText(200) }).strict();
export type CreatePresentationBranchInput = z.infer<typeof createPresentationBranchInputSchema>;

/** POST /presentations/:id/merge-slides — selective merge from a revision. */
export const mergeSlidesInputSchema = z
  .object({
    fromVersion: versionNum,
    expectedVersion: versionNum,
    slideIds: z.array(idSchema).min(1).max(500),
  })
  .strict();
export type MergeSlidesInput = z.infer<typeof mergeSlidesInputSchema>;

/** GET /presentations/:id/diff?fromVersion=&toVersion= */
export const presentationDiffQuerySchema = z
  .object({
    fromVersion: z.coerce.number().int().min(1),
    toVersion: z.coerce.number().int().min(1),
  })
  .strict();
export type PresentationDiffQuery = z.infer<typeof presentationDiffQuerySchema>;
