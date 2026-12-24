import { describe, expect, it } from "vitest";
import { parseEntityPayload } from "./product-brain.js";
import {
  PRESENTATION_ENTITY_TYPES,
  PRESENTATION_STATUS_TRANSITIONS,
  PRESENTATION_TRANSITION_TARGETS,
  createPresentationInputSchema,
  generatePresentationInputSchema,
  findOutOfBoundsElementIds,
  isElementWithinSlide,
  presentationDtoSchema,
  presentationEventKindSchema,
  presentationListQuerySchema,
  presentationPayloadSchema,
  presentationStatusSchema,
  presentationTransitionInputSchema,
  reorderSlideIds,
  slideElementBaseSchema,
  slideElementKindSchema,
  slideElementSchema,
  slidePayloadSchema,
  slideReferenceSchema,
  updatePresentationInputSchema,
} from "./presentations.js";

describe("presentation core contracts (3.13.1)", () => {
  it("freezes entity types, statuses and events", () => {
    expect(PRESENTATION_ENTITY_TYPES).toEqual(["PRESENTATION", "SLIDE"]);
    expect(presentationStatusSchema.options).toEqual([
      "DRAFT",
      "IN_REVIEW",
      "APPROVED",
      "PUBLISHED",
      "ARCHIVED",
    ]);
    expect(presentationEventKindSchema.options).toContain("presentation.generated");
    expect(presentationEventKindSchema.options).toContain("presentation.reference.stale");
  });

  it("transition targets agree with the transition table", () => {
    for (const [action, target] of Object.entries(PRESENTATION_TRANSITION_TARGETS)) {
      expect(action.length).toBeGreaterThan(0);
      const sources = Object.entries(PRESENTATION_STATUS_TRANSITIONS).filter(([, targets]) =>
        targets.includes(target),
      );
      expect(sources.length).toBeGreaterThan(0);
    }
    expect(PRESENTATION_TRANSITION_TARGETS.submit).toBe("IN_REVIEW");
    expect(PRESENTATION_TRANSITION_TARGETS.reopen).toBe("DRAFT");
  });

  it("create/update inputs are strict and bounded", () => {
    const ok = createPresentationInputSchema.parse({
      title: "Q3 Executive Update",
      description: "Strategy and roadmap",
    });
    expect(ok.title).toBe("Q3 Executive Update");
    expect(() => createPresentationInputSchema.parse({ title: "X", surprise: 1 })).toThrow();
    expect(() =>
      updatePresentationInputSchema.parse({ title: "   ", expectedVersion: 1 }),
    ).toThrow();
    expect(
      updatePresentationInputSchema.parse({ description: null, expectedVersion: 3 }).description,
    ).toBeNull();
    expect(() => updatePresentationInputSchema.parse({ title: "No version" })).toThrow();
  });

  it("generate input bounds slide count and source ids", () => {
    const ok = generatePresentationInputSchema.parse({
      goal: "Explain MVP scope",
      audience: "Executives",
      slideCount: 12,
      sourceEntityIds: ["ent-1"],
    });
    expect(ok.slideCount).toBe(12);
    expect(() =>
      generatePresentationInputSchema.parse({
        goal: "g",
        audience: "a",
        slideCount: 41,
      }),
    ).toThrow();
  });

  it("transition + list query schemas validate", () => {
    expect(
      presentationTransitionInputSchema.parse({
        action: "submit",
        expectedVersion: 2,
      }).action,
    ).toBe("submit");
    expect(() => presentationTransitionInputSchema.parse({ action: "submit" })).toThrow();
    expect(presentationListQuerySchema.parse({ status: "DRAFT", limit: 50 }).limit).toBe(50);
  });

  it("element base geometry and references validate", () => {
    expect(slideElementKindSchema.options).toHaveLength(10);
    const el = slideElementBaseSchema.parse({
      id: "el-1",
      kind: "TEXT",
      x: 40,
      y: 80,
      width: 600,
      height: 90,
    });
    expect(el.kind).toBe("TEXT");
    expect(() =>
      slideElementBaseSchema.parse({
        id: "el-1",
        kind: "TEXT",
        x: -1,
        y: 80,
        width: 600,
        height: 90,
      }),
    ).toThrow();
    const ref = slideReferenceSchema.parse({
      entityId: "ent-9",
      entityType: "DECISION",
      capturedVersion: 4,
    });
    expect(ref.capturedVersion).toBe(4);
  });

  it("DTO schema round-trips a deck summary", () => {
    const dto = presentationDtoSchema.parse({
      id: "deck-1",
      projectId: "proj-1",
      title: "Launch",
      description: null,
      status: "DRAFT",
      themeId: null,
      slideIds: ["slide-1"],
      version: 1,
      createdAt: "2026-12-24T00:00:00.000Z",
      updatedAt: "2026-12-24T00:00:00.000Z",
    });
    expect(dto.slideIds).toEqual(["slide-1"]);
  });
});

describe("presentation deck model (3.13.2)", () => {
  const textEl = {
    id: "el-1",
    kind: "TEXT" as const,
    x: 40,
    y: 60,
    width: 800,
    height: 90,
    text: "Launch plan",
  };

  it("element union is discriminated and strict", () => {
    expect(slideElementSchema.parse(textEl).kind).toBe("TEXT");
    expect(() => slideElementSchema.parse({ ...textEl, kind: "VIDEO" })).toThrow();
    expect(() => slideElementSchema.parse({ ...textEl, bogus: 1 })).toThrow();
  });

  it("chart labels and values must align", () => {
    const base = {
      id: "c1",
      kind: "CHART" as const,
      x: 0,
      y: 0,
      width: 600,
      height: 300,
      chartType: "BAR" as const,
    };
    expect(slideElementSchema.parse({ ...base, data: { labels: ["Q1"], values: [3] } }).kind).toBe(
      "CHART",
    );
    expect(() =>
      slideElementSchema.parse({
        ...base,
        data: { labels: ["Q1", "Q2"], values: [3] },
      }),
    ).toThrow();
  });

  it("payload schemas parse through the entity registry", () => {
    const deck = parseEntityPayload("PRESENTATION", {
      lifecycleStatus: "DRAFT",
      slideIds: ["slide-1"],
    });
    expect(deck.lifecycleStatus).toBe("DRAFT");
    const slide = parseEntityPayload("SLIDE", {
      presentationId: "deck-1",
      order: 0,
      elements: [textEl],
      speakerNotes: "open strong",
      references: [{ entityId: "ent-1", entityType: "DECISION", capturedVersion: 2 }],
    });
    expect(Array.isArray(slide.elements)).toBe(true);
    expect(() =>
      parseEntityPayload("SLIDE", {
        presentationId: "deck-1",
        order: 0,
        elements: [{ ...textEl, nope: true }],
      }),
    ).toThrow();
    expect(
      presentationPayloadSchema.parse({ lifecycleStatus: "DRAFT", slideIds: [] }).slideIds,
    ).toEqual([]);
    expect(slidePayloadSchema.parse({ presentationId: "d", order: 0, elements: [] }).order).toBe(0);
  });

  it("bounds helpers flag off-canvas elements", () => {
    expect(isElementWithinSlide(textEl)).toBe(true);
    const wide = { ...textEl, id: "el-2", x: 1200, width: 200 };
    expect(isElementWithinSlide(wide)).toBe(false);
    expect(findOutOfBoundsElementIds([textEl, wide])).toEqual(["el-2"]);
  });

  it("reorder validates the full id set", () => {
    expect(reorderSlideIds(["a", "b", "c"], ["c", "a", "b"])).toEqual(["c", "a", "b"]);
    expect(reorderSlideIds(["a", "b"], ["a"])).toBeNull();
    expect(reorderSlideIds(["a", "b"], ["a", "a"])).toBeNull();
    expect(reorderSlideIds(["a", "b"], ["a", "z"])).toBeNull();
  });
});
