import { z } from "zod";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "./core.js";
import type { SlideElement } from "./deck.js";

/**
 * Stage 3.13.5: layout & composition engine.
 *
 * A layout is a named set of regions (slots) over the logical
 * 1280x720 canvas. `applyLayout` is a pure transform: it moves
 * existing elements into matching slots (title candidate first,
 * TEXT into text slots, other kinds into media/metric/roadmap
 * slots), preserves element content/styles, and fills empty
 * text slots with deterministic placeholders. Overflow elements
 * keep their (clamped) positions after the slotted ones.
 */

export const presentationLayoutIdSchema = z.enum([
  "TITLE",
  "TITLE_CONTENT",
  "TWO_COLUMN",
  "AGENDA",
  "METRICS",
  "ROADMAP",
  "QUOTE",
  "CLOSING",
]);

export type PresentationLayoutId = z.infer<typeof presentationLayoutIdSchema>;

export const presentationLayoutSlotRoleSchema = z.enum([
  "title",
  "body",
  "left",
  "right",
  "media",
  "metric",
  "roadmap",
  "quote",
  "attribution",
]);

export type PresentationLayoutSlotRole = z.infer<typeof presentationLayoutSlotRoleSchema>;

export const presentationLayoutRegionSchema = z
  .object({
    slotId: z.string().trim().min(1).max(60),
    role: presentationLayoutSlotRoleSchema,
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    /** Placeholder copy used when the slot has no element to place. */
    placeholder: z.string().trim().max(500).optional(),
    /** The slot the title candidate (largest/first TEXT) lands in. */
    primary: z.boolean().optional(),
  })
  .strict()
  .refine((r) => r.x + r.width <= SLIDE_WIDTH && r.y + r.height <= SLIDE_HEIGHT, {
    message: "Layout region must fit within the 1280x720 slide",
  });

export type PresentationLayoutRegion = z.infer<typeof presentationLayoutRegionSchema>;

export const presentationLayoutSchema = z
  .object({
    id: presentationLayoutIdSchema,
    label: z.string().trim().min(1).max(80),
    description: z.string().trim().max(300),
    regions: z.array(presentationLayoutRegionSchema).min(1).max(12),
  })
  .strict();

export type PresentationLayout = z.infer<typeof presentationLayoutSchema>;

const titleRegion = (slotId: string, placeholder: string): PresentationLayoutRegion => ({
  slotId,
  role: "title",
  primary: true,
  x: 64,
  y: 48,
  width: 1152,
  height: 110,
  placeholder,
});

export const PRESENTATION_LAYOUTS: PresentationLayout[] = [
  {
    id: "TITLE",
    label: "Title slide",
    description: "One centered title block.",
    regions: [
      {
        slotId: "title",
        role: "title",
        primary: true,
        x: 120,
        y: 250,
        width: 1040,
        height: 170,
        placeholder: "Presentation title",
      },
    ],
  },
  {
    id: "TITLE_CONTENT",
    label: "Title + content",
    description: "Title bar with one full-width content region.",
    regions: [
      titleRegion("title", "Slide title"),
      {
        slotId: "body",
        role: "body",
        x: 64,
        y: 190,
        width: 1152,
        height: 460,
        placeholder: "Content",
      },
    ],
  },
  {
    id: "TWO_COLUMN",
    label: "Two column",
    description: "Title with left and right text columns.",
    regions: [
      titleRegion("title", "Slide title"),
      {
        slotId: "left",
        role: "left",
        x: 64,
        y: 190,
        width: 560,
        height: 460,
        placeholder: "Left column",
      },
      {
        slotId: "right",
        role: "right",
        x: 656,
        y: 190,
        width: 560,
        height: 460,
        placeholder: "Right column",
      },
    ],
  },
  {
    id: "AGENDA",
    label: "Agenda",
    description: "Title with a centered agenda list region.",
    regions: [
      titleRegion("title", "Agenda"),
      {
        slotId: "body",
        role: "body",
        x: 160,
        y: 200,
        width: 960,
        height: 440,
        placeholder: "Agenda items",
      },
    ],
  },
  {
    id: "METRICS",
    label: "Metrics",
    description: "Title, three metric cards, and a takeaway strip.",
    regions: [
      titleRegion("title", "Metrics"),
      {
        slotId: "metric-1",
        role: "metric",
        x: 64,
        y: 200,
        width: 362,
        height: 260,
      },
      {
        slotId: "metric-2",
        role: "metric",
        x: 458,
        y: 200,
        width: 362,
        height: 260,
      },
      {
        slotId: "metric-3",
        role: "metric",
        x: 852,
        y: 200,
        width: 364,
        height: 260,
      },
      {
        slotId: "body",
        role: "body",
        x: 64,
        y: 490,
        width: 1152,
        height: 160,
        placeholder: "Key takeaway",
      },
    ],
  },
  {
    id: "ROADMAP",
    label: "Roadmap",
    description: "Title, roadmap strip, and a notes region.",
    regions: [
      titleRegion("title", "Roadmap"),
      {
        slotId: "roadmap",
        role: "roadmap",
        x: 64,
        y: 210,
        width: 1152,
        height: 300,
      },
      {
        slotId: "body",
        role: "body",
        x: 64,
        y: 540,
        width: 1152,
        height: 120,
        placeholder: "Notes",
      },
    ],
  },
  {
    id: "QUOTE",
    label: "Quote",
    description: "Large quote block with attribution.",
    regions: [
      {
        slotId: "quote",
        role: "quote",
        primary: true,
        x: 160,
        y: 180,
        width: 960,
        height: 300,
        placeholder: "Quote text",
      },
      {
        slotId: "attribution",
        role: "attribution",
        x: 160,
        y: 510,
        width: 960,
        height: 90,
        placeholder: "Attribution",
      },
    ],
  },
  {
    id: "CLOSING",
    label: "Closing",
    description: "Closing title with a next-steps region.",
    regions: [
      {
        slotId: "title",
        role: "title",
        primary: true,
        x: 120,
        y: 250,
        width: 1040,
        height: 150,
        placeholder: "Thank you",
      },
      {
        slotId: "body",
        role: "body",
        x: 220,
        y: 430,
        width: 840,
        height: 160,
        placeholder: "Next steps",
      },
    ],
  },
];

const LAYOUTS_BY_ID = new Map(PRESENTATION_LAYOUTS.map((l) => [l.id, l]));

export function getPresentationLayout(layoutId: PresentationLayoutId): PresentationLayout {
  const layout = LAYOUTS_BY_ID.get(layoutId);
  if (!layout) throw new Error(`Unknown presentation layout: ${layoutId}`);
  return layout;
}

export function isPresentationLayoutId(value: string): value is PresentationLayoutId {
  return LAYOUTS_BY_ID.has(value as PresentationLayoutId);
}

export interface LayoutableSlide {
  layoutId?: string | null;
  elements: SlideElement[];
}

const TEXT_SLOT_ROLES: ReadonlySet<PresentationLayoutSlotRole> = new Set([
  "title",
  "body",
  "left",
  "right",
  "quote",
  "attribution",
]);

const MEDIA_SLOT_ROLES: ReadonlySet<PresentationLayoutSlotRole> = new Set([
  "media",
  "metric",
  "roadmap",
]);

const SLOT_INSET = 8;

function placeInSlot(element: SlideElement, region: PresentationLayoutRegion): SlideElement {
  return {
    ...element,
    x: region.x + SLOT_INSET,
    y: region.y + SLOT_INSET,
    width: Math.max(10, region.width - SLOT_INSET * 2),
    height: Math.max(10, region.height - SLOT_INSET * 2),
  };
}

function clampToSlide(element: SlideElement): SlideElement {
  const width = Math.min(element.width, SLIDE_WIDTH);
  const height = Math.min(element.height, SLIDE_HEIGHT);
  return {
    ...element,
    width,
    height,
    x: Math.max(0, Math.min(element.x, SLIDE_WIDTH - width)),
    y: Math.max(0, Math.min(element.y, SLIDE_HEIGHT - height)),
  };
}

function placeholderFor(
  layoutId: PresentationLayoutId,
  region: PresentationLayoutRegion,
): SlideElement {
  return placeInSlot(
    {
      id: `layout-${layoutId.toLowerCase()}-${region.slotId}`,
      kind: "TEXT",
      text: region.placeholder ?? region.slotId,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    },
    region,
  );
}

/**
 * Pure layout application. Existing element ids/content/styles are
 * preserved; only geometry changes. The title candidate is the TEXT
 * element with the largest fontSize (first wins ties), falling back
 * to the first TEXT element. Remaining TEXT flows into text slots,
 * other kinds into media/metric/roadmap slots; leftovers fill any
 * remaining slots in order, then keep clamped original positions.
 */
export function applyLayout<T extends LayoutableSlide>(
  slide: T,
  layoutId: PresentationLayoutId,
): Omit<T, "layoutId"> & { layoutId: PresentationLayoutId; elements: SlideElement[] } {
  const layout = getPresentationLayout(layoutId);
  const elements = [...slide.elements];

  let titleElement: SlideElement | undefined;
  let bestScore = -1;
  for (const el of elements) {
    if (el.kind !== "TEXT") continue;
    const score = el.fontSize ?? 0;
    if (score > bestScore) {
      bestScore = score;
      titleElement = el;
    }
  }
  if (!titleElement) titleElement = elements.find((el) => el.kind === "TEXT");

  const rest = elements.filter((el) => el !== titleElement);
  const textRest = rest.filter((el) => el.kind === "TEXT");
  const otherRest = rest.filter((el) => el.kind !== "TEXT");

  const assigned = new Map<string, SlideElement>();
  const primary = layout.regions.find((r) => r.primary) ?? layout.regions[0];
  if (primary && titleElement) assigned.set(primary.slotId, titleElement);

  for (const region of layout.regions) {
    if (assigned.has(region.slotId)) continue;
    if (MEDIA_SLOT_ROLES.has(region.role)) {
      const next = otherRest.shift();
      if (next) assigned.set(region.slotId, next);
    } else if (TEXT_SLOT_ROLES.has(region.role)) {
      const next = textRest.shift();
      if (next) assigned.set(region.slotId, next);
    }
  }
  for (const region of layout.regions) {
    if (assigned.has(region.slotId)) continue;
    const next = textRest.shift() ?? otherRest.shift();
    if (next) assigned.set(region.slotId, next);
  }

  const placed: SlideElement[] = [];
  for (const region of layout.regions) {
    const el = assigned.get(region.slotId);
    if (el) placed.push(placeInSlot(el, region));
    else if (TEXT_SLOT_ROLES.has(region.role)) {
      placed.push(placeholderFor(layoutId, region));
    }
  }
  for (const leftover of [...textRest, ...otherRest]) {
    placed.push(clampToSlide(leftover));
  }

  return { ...slide, layoutId, elements: placed };
}
