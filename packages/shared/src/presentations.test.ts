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
  PRESENTATION_LAYOUTS,
  PRESENTATION_TEMPLATES,
  PRESENTATION_THEMES,
  applyLayout,
  createFromTemplateInputSchema,
  aiSlideEditInputSchema,
  applySlideEditOps,
  findUnknownOutlineEvidenceIds,
  flattenOutlineSlides,
  generateSlidesInputSchema,
  stampSlideReferences,
  validateGeneratedSlideElements,
  instantiatePresentationTemplate,
  narrativeOutlineInputSchema,
  applyRefreshInputSchema,
  createPresentationCommentInputSchema,
  diffPresentations,
  createPresentationShareInputSchema,
  escapeXml,
  presentationPublicBundleSchema,
  presentationShareDtoSchema,
  renderDeckSvg,
  renderSlideSvg,
  presentationCommentSchema,
  resolvePresentationCommentInputSchema,
  mergeSlidesInputSchema,
  parsePresentationSnapshot,
  presentationSnapshotV2Schema,
  presentationStaleReportSchema,
  restorePresentationInputSchema,
  refreshProposalsResultSchema,
  presentationOutlineSchema,
  presentationTemplateSchema,
  presentationThemeOverridesSchema,
  presentationThemeSchema,
  resolvePresentationTheme,
  themeCssVariables,
  getPresentationLayout,
  presentationLayoutSchema,
  slideVisualsResponseSchema,
  visualResolutionSchema,
  addSlideReferenceInputSchema,
  isSlideReferenceStale,
  removeSlideReferenceInputSchema,
  slideReferenceDtoSchema,
  slideReferencesResponseSchema,
  convertDocumentInputSchema,
  extractDocumentHeadings,
  extractProseMirrorText,
  SOURCE_KIND_DEFAULT_GOALS,
  SOURCE_KIND_ENTITY_TYPES,
  generateFromSourceInputSchema,
  presentationSourceKindSchema,
  estimateSlideNotesSeconds,
  estimateTextSeconds,
  findMissingNotesSlideIds,
  findUnknownNotesSlideIds,
  speakerNotesInputSchema,
  speakerNotesOutputSchema,
  contrastRatio,
  evaluatePresentationQuality,
  computeAlignmentSnap,
  isAllowedImageSrc,
  moveElementWithGroup,
  slideGroupMemberIds,
  snapToSlideGrid,
  type SlideElement,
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
      themeOverrides: null,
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

describe("presentation layouts (3.13.5)", () => {
  const text = (id: string, value: string, extra: Partial<SlideElement> = {}): SlideElement =>
    ({
      id,
      kind: "TEXT",
      text: value,
      x: 10,
      y: 10,
      width: 200,
      height: 60,
      ...extra,
    }) as SlideElement;
  const shape = (id: string): SlideElement =>
    ({
      id,
      kind: "SHAPE",
      shape: "RECT",
      fill: "#123456",
      x: 10,
      y: 10,
      width: 100,
      height: 80,
    }) as SlideElement;

  it("every built-in layout parses and fits the canvas", () => {
    expect(PRESENTATION_LAYOUTS.map((l) => l.id)).toEqual([
      "TITLE",
      "TITLE_CONTENT",
      "TWO_COLUMN",
      "AGENDA",
      "METRICS",
      "ROADMAP",
      "QUOTE",
      "CLOSING",
    ]);
    for (const layout of PRESENTATION_LAYOUTS) {
      expect(presentationLayoutSchema.parse(layout).id).toBe(layout.id);
      expect(layout.regions.some((r) => r.primary)).toBe(true);
      for (const r of layout.regions) {
        expect(r.x + r.width).toBeLessThanOrEqual(1280);
        expect(r.y + r.height).toBeLessThanOrEqual(720);
      }
    }
    expect(() => getPresentationLayout("NOPE" as never)).toThrow();
  });

  it("applyLayout moves the title candidate into the primary slot and preserves content", () => {
    const slide = {
      layoutId: null,
      elements: [
        text("body-1", "Body copy"),
        text("title-1", "Big title", { fontSize: 44 }),
        shape("shape-1"),
      ],
    };
    const out = applyLayout(slide, "TITLE_CONTENT");
    expect(out.layoutId).toBe("TITLE_CONTENT");
    const byId = new Map(out.elements.map((e) => [e.id, e]));
    const title = byId.get("title-1");
    expect(title?.kind).toBe("TEXT");
    expect(title?.y).toBeLessThan(100);
    expect(title?.x).toBeGreaterThanOrEqual(64);
    const body = byId.get("body-1");
    expect(body?.y).toBeGreaterThanOrEqual(190);
    expect((body as { text?: string })?.text).toBe("Body copy");
    // Shape has no media slot in TITLE_CONTENT: kept after slotted elements, in bounds.
    const shp = byId.get("shape-1");
    expect(shp).toBeTruthy();
    expect(findOutOfBoundsElementIds(out.elements)).toEqual([]);
    // Input not mutated.
    expect(slide.elements[1]?.x).toBe(10);
  });

  it("applyLayout fills empty text slots with deterministic placeholders", () => {
    const out = applyLayout(
      { layoutId: null, elements: [text("t-1", "Only title")] },
      "TWO_COLUMN",
    );
    const ids = out.elements.map((e) => e.id);
    expect(ids).toContain("layout-two_column-left");
    expect(ids).toContain("layout-two_column-right");
    const right = out.elements.find((e) => e.id === "layout-two_column-right");
    expect(right?.x).toBeGreaterThan(600);
    expect(findOutOfBoundsElementIds(out.elements)).toEqual([]);
  });

  it("applyLayout routes non-TEXT into metric/roadmap slots before text slots", () => {
    const metrics = applyLayout(
      { layoutId: null, elements: [text("t-1", "KPIs"), shape("m-1"), shape("m-2")] },
      "METRICS",
    );
    const m1 = metrics.elements.find((e) => e.id === "m-1");
    const m2 = metrics.elements.find((e) => e.id === "m-2");
    expect(m1?.x).toBeLessThan(200);
    expect(m2?.x).toBeGreaterThan(400);
    expect(findOutOfBoundsElementIds(metrics.elements)).toEqual([]);
  });

  it("applyLayout output parses as slide elements and clamps overflow", () => {
    const out = applyLayout(
      {
        layoutId: null,
        elements: [
          text("t-1", "Title"),
          text("t-2", "Extra 1"),
          text("t-3", "Extra 2"),
          text("t-4", "Overflow", { x: 1200, y: 700, width: 300, height: 100 }),
        ],
      },
      "TITLE",
    );
    for (const el of out.elements) expect(slideElementSchema.parse(el).id).toBe(el.id);
    expect(findOutOfBoundsElementIds(out.elements)).toEqual([]);
    expect(out.elements.map((e) => e.id)).toContain("t-4");
  });
});

describe("presentation themes (3.13.6)", () => {
  it("every built-in theme parses with hex colors and bounded metrics", () => {
    expect(PRESENTATION_THEMES.map((t) => t.id)).toEqual([
      "DEFAULT",
      "EXECUTIVE",
      "MINIMAL",
      "DARK",
    ]);
    for (const theme of PRESENTATION_THEMES) {
      expect(presentationThemeSchema.parse(theme).id).toBe(theme.id);
      expect(theme.tokens.background).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(theme.tokens.headingSize).toBeGreaterThanOrEqual(24);
    }
  });

  it("resolve falls back to DEFAULT for unknown/null ids and merges overrides", () => {
    expect(resolvePresentationTheme(null).id).toBe("DEFAULT");
    expect(resolvePresentationTheme("NOPE").id).toBe("DEFAULT");
    expect(resolvePresentationTheme(undefined).id).toBe("DEFAULT");
    const dark = resolvePresentationTheme("DARK");
    expect(dark.tokens.background).toBe("#0f172a");
    const branded = resolvePresentationTheme("EXECUTIVE", { accent: "#ff0000", radius: 2 });
    expect(branded.id).toBe("EXECUTIVE");
    expect(branded.tokens.accent).toBe("#ff0000");
    expect(branded.tokens.radius).toBe(2);
    // Untouched tokens still come from the base theme.
    expect(branded.tokens.background).toBe(
      PRESENTATION_THEMES.find((t) => t.id === "EXECUTIVE")?.tokens.background,
    );
    // Null overrides = base theme unchanged.
    expect(resolvePresentationTheme("MINIMAL", null).tokens.radius).toBe(0);
  });

  it("overrides schema is strict and hex-bounded", () => {
    expect(presentationThemeOverridesSchema.parse({ accent: "#abc" }).accent).toBe("#abc");
    expect(() => presentationThemeOverridesSchema.parse({ accent: "red" })).toThrow();
    expect(() => presentationThemeOverridesSchema.parse({ nope: 1 })).toThrow();
    expect(() => presentationThemeOverridesSchema.parse({ radius: 999 })).toThrow();
  });

  it("css variables map every token", () => {
    const vars = themeCssVariables(resolvePresentationTheme("DARK").tokens);
    expect(vars["--pres-bg"]).toBe("#0f172a");
    expect(vars["--pres-accent"]).toBe("#38bdf8");
    expect(vars["--pres-heading-size"]).toBe("44px");
    expect(vars["--pres-radius"]).toBe("10px");
    expect(Object.keys(vars)).toHaveLength(12);
  });

  it("deck payload + update input accept theme overrides", () => {
    const payload = presentationPayloadSchema.parse({
      lifecycleStatus: "DRAFT",
      slideIds: [],
      themeId: "DARK",
      themeOverrides: { accent: "#00ff00" },
    });
    expect(payload.themeOverrides?.accent).toBe("#00ff00");
    const dto = presentationDtoSchema.parse({
      id: "deck-1",
      projectId: "proj-1",
      title: "T",
      description: null,
      status: "DRAFT",
      themeId: "DARK",
      themeOverrides: { accent: "#00ff00" },
      slideIds: [],
      version: 1,
      createdAt: "2026-12-24T00:00:00.000Z",
      updatedAt: "2026-12-24T00:00:00.000Z",
    });
    expect(dto.themeOverrides?.accent).toBe("#00ff00");
  });
});

describe("presentation templates (3.13.7)", () => {
  it("every built-in template parses with a valid theme and >=3 slides", () => {
    expect(PRESENTATION_TEMPLATES.map((t) => t.id)).toEqual([
      "PITCH",
      "EXECUTIVE_STATUS",
      "ROADMAP_REVIEW",
      "RETROSPECTIVE",
      "LAUNCH",
    ]);
    for (const template of PRESENTATION_TEMPLATES) {
      expect(presentationTemplateSchema.parse(template).id).toBe(template.id);
      expect(template.slides.length).toBeGreaterThanOrEqual(3);
      expect(["DEFAULT", "EXECUTIVE", "MINIMAL", "DARK"]).toContain(template.themeId);
    }
  });

  it("every template instantiates to valid, in-bounds slides with layoutIds", () => {
    for (const template of PRESENTATION_TEMPLATES) {
      const instantiated = instantiatePresentationTemplate(template.id);
      expect(instantiated.templateId).toBe(template.id);
      expect(instantiated.themeId).toBe(template.themeId);
      expect(instantiated.slides).toHaveLength(template.slides.length);
      for (const [index, s] of instantiated.slides.entries()) {
        const parsed = slidePayloadSchema.parse({
          presentationId: "deck-1",
          order: index,
          layoutId: s.layoutId,
          elements: s.elements,
          speakerNotes: s.speakerNotes,
        });
        expect(parsed.layoutId).toBe(s.layoutId);
        expect(findOutOfBoundsElementIds(parsed.elements)).toEqual([]);
        const ids = parsed.elements.map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });

  it("pitch template has the six-beat investor arc", () => {
    const pitch = instantiatePresentationTemplate("PITCH");
    expect(pitch.slides.map((s) => s.layoutId)).toEqual([
      "TITLE",
      "TITLE_CONTENT",
      "TITLE_CONTENT",
      "METRICS",
      "TITLE_CONTENT",
      "CLOSING",
    ]);
    const first = pitch.slides[0];
    expect(
      first?.elements.some((e) => e.kind === "TEXT" && e.text.includes("Investor Pitch")),
    ).toBe(true);
  });

  it("from-template input is strict and enum-bounded", () => {
    expect(
      createFromTemplateInputSchema.parse({ templateId: "LAUNCH", title: "Go" }).templateId,
    ).toBe("LAUNCH");
    expect(() =>
      createFromTemplateInputSchema.parse({ templateId: "NOPE", title: "Go" }),
    ).toThrow();
    expect(() =>
      createFromTemplateInputSchema.parse({ templateId: "PITCH", title: "   " }),
    ).toThrow();
    expect(() =>
      createFromTemplateInputSchema.parse({ templateId: "PITCH", title: "Go", extra: 1 }),
    ).toThrow();
  });
});

describe("presentation narrative outline (3.13.8)", () => {
  const outline = {
    title: "Q3 Review",
    goal: "Review the quarter for leadership",
    audience: "Exec team",
    sections: [
      {
        id: "section-1",
        title: "Overview",
        slides: [
          {
            id: "slide-1",
            title: "Opening",
            intent: "Frame the quarter",
            talkingPoints: ["Headline number"],
            suggestedLayoutId: "TITLE",
            evidenceEntityIds: [],
          },
        ],
      },
      {
        id: "section-2",
        title: "Evidence",
        slides: [
          {
            id: "slide-2",
            title: "Booking requirement",
            intent: "Ground the roadmap in demand",
            talkingPoints: ["REQ-001 scope"],
            suggestedLayoutId: "TITLE_CONTENT",
            evidenceEntityIds: ["req-1"],
          },
        ],
      },
    ],
    sourceEntityIds: ["req-1"],
  };

  it("outline schema parses and flattens slides in order", () => {
    const parsed = presentationOutlineSchema.parse(outline);
    expect(flattenOutlineSlides(parsed).map((s) => s.id)).toEqual(["slide-1", "slide-2"]);
  });

  it("grounding validator passes known ids and flags fabricated ones", () => {
    const parsed = presentationOutlineSchema.parse(outline);
    expect(findUnknownOutlineEvidenceIds(parsed, ["req-1"])).toEqual([]);
    expect(findUnknownOutlineEvidenceIds(parsed, [])).toEqual(["req-1"]);
    const evidenceSection = outline.sections[1] as (typeof outline.sections)[number];
    const evidenceSlide = evidenceSection.slides[0] as (typeof evidenceSection.slides)[number];
    const fabricated = presentationOutlineSchema.parse({
      ...outline,
      sections: [
        {
          ...evidenceSection,
          slides: [{ ...evidenceSlide, evidenceEntityIds: ["req-1", "fabricated-9"] }],
        },
      ],
    });
    expect(findUnknownOutlineEvidenceIds(fabricated, ["req-1"])).toEqual(["fabricated-9"]);
  });

  it("narrative input is strict and bounded", () => {
    expect(
      narrativeOutlineInputSchema.parse({ goal: "A sufficiently long goal", slideCount: 8 })
        .slideCount,
    ).toBe(8);
    expect(() => narrativeOutlineInputSchema.parse({ goal: "short" })).toThrow();
    expect(() =>
      narrativeOutlineInputSchema.parse({ goal: "A sufficiently long goal", slideCount: 99 }),
    ).toThrow();
    expect(() =>
      narrativeOutlineInputSchema.parse({ goal: "A sufficiently long goal", nope: true }),
    ).toThrow();
    expect(() =>
      narrativeOutlineInputSchema.parse({
        goal: "A sufficiently long goal",
        decisionIds: Array.from({ length: 11 }, (_, i) => `d-${i}`),
      }),
    ).toThrow();
  });
});

describe("presentation slide generation (3.13.9)", () => {
  const el = (id: string, extra: Partial<SlideElement> = {}): SlideElement =>
    ({
      id,
      kind: "TEXT",
      text: id,
      x: 10,
      y: 10,
      width: 200,
      height: 60,
      ...extra,
    }) as SlideElement;

  it("validator passes in-bounds unique elements", () => {
    const result = validateGeneratedSlideElements([el("a"), el("b", { x: 1000, width: 200 })]);
    expect(result.ok).toBe(true);
    expect(result.outOfBoundsIds).toEqual([]);
    expect(result.duplicateIds).toEqual([]);
  });

  it("validator rejects out-of-bounds and duplicate-id elements", () => {
    const oob = validateGeneratedSlideElements([el("a", { x: 1200, width: 400 })]);
    expect(oob.ok).toBe(false);
    expect(oob.outOfBoundsIds).toEqual(["a"]);
    const dup = validateGeneratedSlideElements([el("a"), el("a")]);
    expect(dup.ok).toBe(false);
    expect(dup.duplicateIds).toEqual(["a"]);
  });

  it("reference stamping captures versions and reports unknown ids", () => {
    const known = new Map([["req-1", { id: "req-1", type: "REQUIREMENT", version: 3 }]]);
    const { references, unknownIds } = stampSlideReferences(["req-1", "ghost-9"], known);
    expect(references).toEqual([
      { entityId: "req-1", entityType: "REQUIREMENT", capturedVersion: 3 },
    ]);
    expect(unknownIds).toEqual(["ghost-9"]);
  });

  it("generation input schema is strict and scope-checked", () => {
    const outline = {
      title: "T",
      goal: "G",
      audience: null,
      sections: [
        {
          id: "section-1",
          title: "S",
          slides: [
            {
              id: "slide-1",
              title: "One",
              intent: "I",
              talkingPoints: [],
              evidenceEntityIds: [],
            },
          ],
        },
      ],
    };
    expect(generateSlidesInputSchema.parse({ outline }).outline.title).toBe("T");
    expect(
      generateSlidesInputSchema.parse({ outline, sectionId: "section-1", generationKey: "k1" })
        .generationKey,
    ).toBe("k1");
    expect(() => generateSlidesInputSchema.parse({ outline, nope: true })).toThrow();
    expect(() =>
      generateSlidesInputSchema.parse({ outline, sectionId: "section-1", slideIds: [] }),
    ).toThrow();
  });
});

describe("presentation AI editing ops (3.13.10)", () => {
  const baseSlide = () => ({
    layoutId: null as string | null,
    elements: [
      { id: "t-1", kind: "TEXT", text: "Old title", x: 10, y: 10, width: 600, height: 90 },
      {
        id: "s-1",
        kind: "SHAPE",
        shape: "RECT",
        fill: "#111111",
        x: 10,
        y: 200,
        width: 200,
        height: 100,
      },
    ] as SlideElement[],
  });

  it("applies set-text + add-element without mutating the input", () => {
    const slide = baseSlide();
    const out = applySlideEditOps(slide, [
      { type: "set-text", elementId: "t-1", text: "New title" },
      {
        type: "add-element",
        element: {
          id: "m-1",
          kind: "METRIC",
          entityId: "req-1",
          metricKey: "primary",
          x: 900,
          y: 520,
          width: 280,
          height: 120,
        } as SlideElement,
      },
    ]);
    expect(out.elements).toHaveLength(3);
    expect((out.elements.find((e) => e.id === "t-1") as { text?: string })?.text).toBe("New title");
    expect((slide.elements[0] as { text?: string }).text).toBe("Old title");
  });

  it("rejects unknown elements, non-TEXT set-text, duplicates, and OOB moves atomically", () => {
    const slide = baseSlide();
    expect(() =>
      applySlideEditOps(slide, [{ type: "remove-element", elementId: "ghost" }]),
    ).toThrow(/unknown element/);
    expect(() =>
      applySlideEditOps(slide, [{ type: "set-text", elementId: "s-1", text: "nope" }]),
    ).toThrow(/non-TEXT/);
    expect(() =>
      applySlideEditOps(slide, [
        {
          type: "add-element",
          element: {
            id: "t-1",
            kind: "TEXT",
            text: "dup",
            x: 0,
            y: 0,
            width: 10,
            height: 10,
          } as SlideElement,
        },
      ]),
    ).toThrow(/duplicates/);
    expect(() =>
      applySlideEditOps(slide, [{ type: "move-element", elementId: "t-1", x: 1200, y: 10 }]),
    ).toThrow(/out-of-bounds/);
    // A valid op followed by an invalid one applies nothing (input intact).
    expect(() =>
      applySlideEditOps(slide, [
        { type: "set-text", elementId: "t-1", text: "Changed" },
        { type: "remove-element", elementId: "ghost" },
      ]),
    ).toThrow();
    expect((slide.elements[0] as { text?: string }).text).toBe("Old title");
  });

  it("enforces selection scope for modifications but allows additions", () => {
    const slide = baseSlide();
    expect(() =>
      applySlideEditOps(slide, [{ type: "set-text", elementId: "t-1", text: "X" }], ["s-1"]),
    ).toThrow(/outside the selected scope/);
    const out = applySlideEditOps(
      slide,
      [
        { type: "move-element", elementId: "s-1", x: 50, y: 60 },
        {
          type: "add-element",
          element: {
            id: "t-2",
            kind: "TEXT",
            text: "added",
            x: 0,
            y: 400,
            width: 200,
            height: 50,
          } as SlideElement,
        },
      ],
      ["s-1"],
    );
    expect(out.elements).toHaveLength(3);
  });

  it("set-layout re-slots elements; set-theme reports deck theme", () => {
    const slide = baseSlide();
    const laid = applySlideEditOps(slide, [{ type: "set-layout", layoutId: "TITLE_CONTENT" }]);
    expect(laid.layoutId).toBe("TITLE_CONTENT");
    const title = laid.elements.find((e) => e.id === "t-1");
    expect(title?.y).toBeLessThan(160);
    const themed = applySlideEditOps(slide, [{ type: "set-theme", themeId: "DARK" }]);
    expect(themed.deckThemeId).toBe("DARK");
  });

  it("edit input schema is strict", () => {
    expect(aiSlideEditInputSchema.parse({ instruction: "make it pop" }).instruction).toBe(
      "make it pop",
    );
    expect(() => aiSlideEditInputSchema.parse({ instruction: "   " })).toThrow();
    expect(() => aiSlideEditInputSchema.parse({ instruction: "x", nope: true })).toThrow();
  });
});

describe("visual bindings (3.13.11)", () => {
  const base = { id: "el-1", x: 10, y: 10, width: 400, height: 200 };

  it("bound kinds parse with their binding fields", () => {
    expect(
      slideElementSchema.parse({ ...base, kind: "ROADMAP", roadmapId: "rm-1", title: "Plan" }).kind,
    ).toBe("ROADMAP");
    expect(
      slideElementSchema.parse({
        ...base,
        kind: "METRIC",
        entityId: "req-1",
        metricKey: "version",
        label: "Req version",
      }).kind,
    ).toBe("METRIC");
    expect(
      slideElementSchema.parse({
        ...base,
        kind: "PRODUCT_REFERENCE",
        entityId: "dec-1",
        entityType: "DECISION",
      }).kind,
    ).toBe("PRODUCT_REFERENCE");
  });

  it("incomplete bindings are rejected", () => {
    expect(() =>
      slideElementSchema.parse({ ...base, kind: "METRIC", entityId: "req-1" }),
    ).toThrow();
    expect(() => slideElementSchema.parse({ ...base, kind: "ROADMAP" })).toThrow();
    expect(() =>
      slideElementSchema.parse({ ...base, kind: "PRODUCT_REFERENCE", entityId: "dec-1" }),
    ).toThrow();
  });

  it("chart data must align labels and values; diagram needs nodes", () => {
    const chart = slideElementSchema.parse({
      ...base,
      kind: "CHART",
      chartType: "BAR",
      data: { labels: ["Q1", "Q2"], values: [3, 7] },
    });
    expect(chart.kind).toBe("CHART");
    expect(() =>
      slideElementSchema.parse({
        ...base,
        kind: "CHART",
        chartType: "BAR",
        data: { labels: ["Q1"], values: [3, 7] },
      }),
    ).toThrow();
    expect(() =>
      slideElementSchema.parse({ ...base, kind: "DIAGRAM", nodes: [], edges: [] }),
    ).toThrow();
    const diagram = slideElementSchema.parse({
      ...base,
      kind: "DIAGRAM",
      nodes: [
        { id: "a", label: "Start" },
        { id: "b", label: "Ship" },
      ],
      edges: [{ from: "a", to: "b" }],
    });
    expect(diagram.kind).toBe("DIAGRAM");
  });

  it("visual resolution response is strict and bounded", () => {
    const parsed = slideVisualsResponseSchema.parse({
      visuals: [
        {
          elementId: "el-1",
          kind: "ROADMAP",
          status: "ok",
          title: "2026 Plan",
          items: [{ label: "Launch beta", status: "IN_PROGRESS" }],
        },
        { elementId: "el-2", kind: "METRIC", status: "missing" },
      ],
    });
    expect(parsed.visuals).toHaveLength(2);
    expect(() =>
      visualResolutionSchema.parse({ elementId: "el-3", kind: "CHART", status: "ok" }),
    ).toThrow();
    expect(() =>
      visualResolutionSchema.parse({
        elementId: "el-3",
        kind: "METRIC",
        status: "ok",
        bogus: true,
      }),
    ).toThrow();
  });
});

describe("evidence references (3.13.12)", () => {
  it("reference DTO resolves title, live version and staleness", () => {
    const dto = slideReferenceDtoSchema.parse({
      entityId: "req-1",
      entityType: "REQUIREMENT",
      capturedVersion: 2,
      title: "Book appointments",
      currentVersion: 2,
      stale: false,
    });
    expect(dto.stale).toBe(false);
    const unresolvable = slideReferencesResponseSchema.parse({
      references: [
        {
          entityId: "gone-1",
          entityType: "DECISION",
          capturedVersion: 1,
          title: null,
          currentVersion: null,
          stale: false,
        },
      ],
    });
    expect(unresolvable.references).toHaveLength(1);
  });

  it("freshness rule: stale only when live version moved past capture", () => {
    expect(isSlideReferenceStale(2, 2)).toBe(false);
    expect(isSlideReferenceStale(2, 3)).toBe(true);
    expect(isSlideReferenceStale(undefined, 3)).toBe(true);
    expect(isSlideReferenceStale(null, 3)).toBe(true);
    expect(isSlideReferenceStale(2, null)).toBe(false);
    expect(isSlideReferenceStale(2, undefined)).toBe(false);
  });

  it("add/remove inputs are strict and version-checked", () => {
    expect(
      addSlideReferenceInputSchema.parse({ entityId: "req-1", expectedVersion: 1 }).entityId,
    ).toBe("req-1");
    expect(() =>
      addSlideReferenceInputSchema.parse({ entityId: "req-1", expectedVersion: 1, nope: true }),
    ).toThrow();
    expect(() => addSlideReferenceInputSchema.parse({ entityId: "req-1" })).toThrow();
    expect(() =>
      removeSlideReferenceInputSchema.parse({ entityId: "req-1", expectedVersion: 0 }),
    ).toThrow();
  });
});

describe("document conversion (3.13.13)", () => {
  const doc = JSON.stringify({
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 1, id: "h1" },
        content: [{ type: "text", text: "Problem" }],
      },
      {
        type: "paragraph",
        attrs: { id: "p1" },
        content: [{ type: "text", text: "Clinics lose bookings to phone tag." }],
      },
      {
        type: "heading",
        attrs: { level: 1, id: "h2" },
        content: [{ type: "text", text: "Proposal" }],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Online booking in under a minute." }],
              },
            ],
          },
        ],
      },
    ],
  });

  it("extracts headings and plain text from ProseMirror JSON", () => {
    expect(extractDocumentHeadings(doc)).toEqual(["Problem", "Proposal"]);
    const text = extractProseMirrorText(doc);
    expect(text).toContain("# Problem");
    expect(text).toContain("Clinics lose bookings");
    expect(text).toContain("Online booking");
  });

  it("tolerates malformed content", () => {
    expect(extractProseMirrorText("not json")).toBe("");
    expect(extractDocumentHeadings("{}")).toEqual([]);
  });

  it("conversion input is strict", () => {
    expect(convertDocumentInputSchema.parse({ documentId: "doc-1" }).documentId).toBe("doc-1");
    expect(() =>
      convertDocumentInputSchema.parse({ documentId: "doc-1", slideCount: 99 }),
    ).toThrow();
    expect(() => convertDocumentInputSchema.parse({ documentId: "doc-1", nope: true })).toThrow();
  });
});

describe("cross-studio sources (3.13.14)", () => {
  it("every kind maps to a non-empty entity set without deck internals", () => {
    for (const kind of presentationSourceKindSchema.options) {
      const types = SOURCE_KIND_ENTITY_TYPES[kind];
      expect(types.length).toBeGreaterThan(0);
      expect(types).not.toContain("PRESENTATION");
      expect(types).not.toContain("SLIDE");
      expect(SOURCE_KIND_DEFAULT_GOALS[kind].length).toBeGreaterThanOrEqual(10);
    }
    expect(SOURCE_KIND_ENTITY_TYPES.ROADMAP).toContain("ROADMAP_ITEM");
    expect(SOURCE_KIND_ENTITY_TYPES.TASKS).toEqual(["TASK"]);
    expect(SOURCE_KIND_ENTITY_TYPES.DECISIONS).toEqual(["DECISION"]);
  });

  it("from-source input is strict; narrative accepts generic entityIds", () => {
    expect(
      generateFromSourceInputSchema.parse({ sourceKind: "GRAPH", sourceId: "req-1" }).sourceKind,
    ).toBe("GRAPH");
    expect(() => generateFromSourceInputSchema.parse({ sourceKind: "BLOG" as never })).toThrow();
    expect(
      narrativeOutlineInputSchema.parse({
        goal: "Quarterly review for the leadership team",
        entityIds: ["t-1", "i-1"],
      }).entityIds,
    ).toEqual(["t-1", "i-1"]);
  });
});

describe("speaker notes (3.13.15)", () => {
  const output = speakerNotesOutputSchema.parse({
    slides: [
      { slideId: "s-1", notes: "Open with the problem.", talkingPoints: ["One takeaway."] },
      { slideId: "s-2", notes: "Evidence next." },
    ],
    executiveSummary: "Summary.",
    qaPairs: [{ question: "Why now?", answer: "Because churn." }],
    rehearsalChecklist: ["Time the opening."],
  });

  it("timing model converts words at 150wpm", () => {
    expect(estimateTextSeconds("")).toBe(0);
    expect(estimateTextSeconds(Array(150).fill("word").join(" "))).toBe(60);
    expect(
      estimateSlideNotesSeconds({ notes: "One two three", talkingPoints: ["four five"] }),
    ).toBe(2);
  });

  it("grounding helpers split unknown vs missing slide ids", () => {
    expect(findUnknownNotesSlideIds(output, ["s-1", "s-2"])).toEqual([]);
    expect(findMissingNotesSlideIds(output, ["s-1", "s-2"])).toEqual([]);
    expect(findUnknownNotesSlideIds(output, ["s-1"])).toEqual(["s-2"]);
    expect(findMissingNotesSlideIds(output, ["s-1", "s-2", "s-3"])).toEqual(["s-3"]);
  });

  it("input schema bounds duration and stays strict", () => {
    expect(speakerNotesInputSchema.parse({ durationMinutes: 5 }).durationMinutes).toBe(5);
    expect(() => speakerNotesInputSchema.parse({ durationMinutes: 0 })).toThrow();
    expect(() => speakerNotesInputSchema.parse({ durationMinutes: 999 })).toThrow();
    expect(() => speakerNotesInputSchema.parse({ nope: true })).toThrow();
  });
});

describe("quality engine (3.13.16)", () => {
  const text = (id: string, body: string, x = 64, y = 64, extra: Record<string, unknown> = {}) => ({
    id,
    kind: "TEXT" as const,
    text: body,
    x,
    y,
    width: 600,
    height: 80,
    ...extra,
  });

  it("contrast ratio: white on white fails, black on white passes", () => {
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 1);
    expect(contrastRatio("#000000", "#ffffff")!).toBeGreaterThan(15);
    expect(contrastRatio("not-a-color", "#ffffff")).toBeNull();
  });

  it("seeded defects are each detected with slide addressing", () => {
    const report = evaluatePresentationQuality({
      slides: [
        {
          id: "s-1",
          elements: [
            text("title-1", "Quarterly review of booking growth", 64, 48, { fontSize: 48 }),
            text("body-1", "Bookings increased 18% this quarter across all clinics.", 64, 160),
            // white-on-white low contrast
            text("ghost-1", "barely visible footnote text here", 64, 600, { color: "#ffffff" }),
            // out of bounds
            text("oob-1", "clipped at the edge", 1200, 48, { width: 400 }),
            // overlapping pair
            text("ov-a", "first overlapping block of text", 64, 300, { width: 500, height: 140 }),
            text("ov-b", "second overlapping block of text", 64, 340, { width: 500, height: 140 }),
          ],
          references: [],
        },
        {
          id: "s-2",
          elements: [text("dup-1", "Bookings increased 18% this quarter across all clinics.")],
          references: [],
        },
        { id: "s-3", elements: [], references: [] },
      ],
    });
    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain("LOW_CONTRAST");
    expect(codes).toContain("OUT_OF_BOUNDS");
    expect(codes).toContain("OVERLAP");
    expect(codes).toContain("UNSUPPORTED_CLAIM");
    expect(codes).toContain("EMPTY_SLIDE");
    expect(report.summary.errors).toBeGreaterThanOrEqual(2);
    expect(report.summary.slidesChecked).toBe(3);
    const claim = report.findings.find((f) => f.code === "UNSUPPORTED_CLAIM");
    expect(claim?.slideId).toBe("s-1");
  });

  it("duplicate detection flags the later slide only", () => {
    const shared = "the quick brown fox jumps over the lazy dog repeatedly today";
    const report = evaluatePresentationQuality({
      slides: [
        { id: "a-1", elements: [text("t-1", shared)], references: [{ entityId: "e-1" }] },
        { id: "a-2", elements: [text("t-2", shared)], references: [{ entityId: "e-1" }] },
      ],
    });
    const dups = report.findings.filter((f) => f.code === "DUPLICATE_SLIDE");
    expect(dups).toHaveLength(1);
    expect(dups[0]?.slideId).toBe("a-2");
  });

  it("clean deck yields only deck-level infos, no errors", () => {
    const report = evaluatePresentationQuality({
      slides: [
        {
          id: "c-1",
          layoutId: "TITLE",
          elements: [text("ct-1", "A clear title for the review", 64, 48, { fontSize: 48 })],
          references: [{ entityId: "e-1" }],
        },
        {
          id: "c-2",
          elements: [
            text("ct-2", "Evidence shows steady progress on the roadmap milestones this quarter."),
            text("ct-3", "Next step: approve the pilot for two clinics.", 64, 300),
          ],
          references: [{ entityId: "e-2" }],
        },
      ],
    });
    expect(report.summary.errors).toBe(0);
    expect(report.summary.warnings).toBe(0);
  });
});

describe("living presentations (3.13.17)", () => {
  const el = {
    id: "t-1",
    kind: "TEXT" as const,
    text: "old wording",
    x: 10,
    y: 10,
    width: 300,
    height: 40,
  };
  const staleRef = {
    entityId: "req-1",
    entityType: "REQUIREMENT",
    capturedVersion: 1,
    title: "Patient can book visits",
    currentVersion: 2,
    stale: true,
  };

  it("stale report parses and is strict", () => {
    const report = presentationStaleReportSchema.parse({
      presentationId: "deck-1",
      staleSlides: [{ slideId: "s-1", staleReferences: [staleRef] }],
      staleSlideCount: 1,
    });
    expect(report.staleSlideCount).toBe(1);
    expect(() =>
      presentationStaleReportSchema.parse({
        presentationId: "deck-1",
        staleSlides: [{ slideId: "s-1", staleReferences: [] }],
        staleSlideCount: 0,
      }),
    ).toThrow();
  });

  it("proposal carries server before-image and element-validated after", () => {
    const result = refreshProposalsResultSchema.parse({
      proposals: [
        {
          slideId: "s-1",
          reason: "source moved to v2",
          before: [el],
          after: [{ ...el, text: "new wording" }],
          staleReferences: [staleRef],
        },
      ],
    });
    expect(result.proposals[0]?.after[0]).toMatchObject({ text: "new wording" });
    expect(() =>
      refreshProposalsResultSchema.parse({
        proposals: [
          {
            slideId: "s-1",
            reason: "r",
            before: [el],
            after: [{ id: "x" }],
            staleReferences: [staleRef],
          },
        ],
      }),
    ).toThrow();
  });

  it("apply input requires before+after per slide and is strict", () => {
    const input = applyRefreshInputSchema.parse({
      accepted: [{ slideId: "s-1", elements: [{ ...el, text: "new" }], before: [el] }],
    });
    expect(input.accepted).toHaveLength(1);
    expect(() =>
      applyRefreshInputSchema.parse({ accepted: [{ slideId: "s-1", elements: [el] }] }),
    ).toThrow();
    expect(() => applyRefreshInputSchema.parse({ accepted: [] })).toThrow();
    expect(() =>
      applyRefreshInputSchema.parse({
        accepted: [{ slideId: "s-1", elements: [el], before: [el], force: true }],
      }),
    ).toThrow();
  });
});

describe("presentation versions & diff (3.13.18)", () => {
  const deckPayload = (slideIds: string[]) => ({
    lifecycleStatus: "DRAFT" as const,
    slideIds,
  });
  const slidePayload = (order: number, elements: unknown[]) => ({
    presentationId: "deck-1",
    order,
    elements: elements as never,
  });
  const txt = (id: string, text: string) => ({
    id,
    kind: "TEXT" as const,
    text,
    x: 10,
    y: 10,
    width: 300,
    height: 40,
  });

  it("parses v2 snapshots and tolerates legacy v1", () => {
    const v2 = parsePresentationSnapshot(
      JSON.stringify(
        presentationSnapshotV2Schema.parse({
          v: 2,
          title: "Deck",
          version: 3,
          deck: deckPayload(["s-1"]),
          slides: [{ id: "s-1", version: 1, payload: slidePayload(0, [txt("t-1", "hi")]) }],
        }),
      ),
    );
    expect(v2.format).toBe(2);
    expect(v2.slides).toHaveLength(1);

    const v1 = parsePresentationSnapshot(
      JSON.stringify({ title: "Old", version: 2, payload: deckPayload(["s-9"]) }),
    );
    expect(v1.format).toBe(1);
    expect(v1.slides).toBeNull();
    expect(v1.deck.slideIds).toEqual(["s-9"]);
  });

  it("diff reports deck, slide, and element changes", () => {
    const diff = diffPresentations({
      fromVersion: 1,
      toVersion: 2,
      incomplete: false,
      from: {
        title: "Deck",
        deck: deckPayload(["s-1", "s-2"]),
        slides: [
          { id: "s-1", payload: slidePayload(0, [txt("t-1", "alpha")]) as never },
          { id: "s-2", payload: slidePayload(1, [txt("t-2", "beta")]) as never },
        ],
      },
      to: {
        title: "Deck renamed",
        deck: deckPayload(["s-1", "s-3"]),
        slides: [
          {
            id: "s-1",
            payload: slidePayload(0, [txt("t-1", "alpha edited"), txt("t-9", "extra")]) as never,
          },
          { id: "s-3", payload: slidePayload(1, [txt("t-3", "gamma")]) as never },
        ],
      },
    });
    expect(diff.deckChanges).toContainEqual({ field: "title", from: "Deck", to: "Deck renamed" });
    expect(diff.addedSlideIds).toEqual(["s-3"]);
    expect(diff.removedSlideIds).toEqual(["s-2"]);
    expect(diff.changedSlides).toHaveLength(1);
    expect(diff.changedSlides[0]?.changedElementIds).toEqual(["t-1"]);
    expect(diff.changedSlides[0]?.addedElementIds).toEqual(["t-9"]);
  });

  it("restore/merge inputs are strict and grounded", () => {
    expect(restorePresentationInputSchema.parse({ version: 2, expectedVersion: 5 })).toEqual({
      version: 2,
      expectedVersion: 5,
    });
    expect(() => restorePresentationInputSchema.parse({ version: 2 })).toThrow();
    expect(() =>
      mergeSlidesInputSchema.parse({ fromVersion: 1, expectedVersion: 2, slideIds: [] }),
    ).toThrow();
    expect(() =>
      mergeSlidesInputSchema.parse({
        fromVersion: 1,
        expectedVersion: 2,
        slideIds: ["s-1"],
        force: true,
      }),
    ).toThrow();
  });
});

describe("presentation review comments (3.13.19)", () => {
  const comment = {
    id: "c-1",
    presentationId: "deck-1",
    slideId: "s-1",
    elementId: "t-1",
    authorId: "user-1",
    body: "Tighten this claim @reviewer",
    mentions: ["user-2"],
    parentId: null,
    resolvedAt: null,
    resolvedById: null,
    createdAt: "2026-12-26T00:00:00.000Z",
    updatedAt: "2026-12-26T00:00:00.000Z",
  };

  it("comment DTO parses with anchors, mentions and resolve state", () => {
    expect(presentationCommentSchema.parse(comment).mentions).toEqual(["user-2"]);
    expect(() => presentationCommentSchema.parse({ ...comment, parent: "x" })).toThrow();
  });

  it("create input anchors optionally and stays strict", () => {
    expect(
      createPresentationCommentInputSchema.parse({
        body: "hi",
        slideId: "s-1",
        elementId: "t-1",
      }).elementId,
    ).toBe("t-1");
    expect(
      createPresentationCommentInputSchema.parse({ body: "deck-level" }).slideId,
    ).toBeUndefined();
    expect(() => createPresentationCommentInputSchema.parse({ body: "" })).toThrow();
    expect(resolvePresentationCommentInputSchema.parse({ resolved: true })).toEqual({
      resolved: true,
    });
  });
});

describe("export SVG serializer (3.13.20)", () => {
  const tokens = resolvePresentationTheme().tokens;
  const txt = (id: string, text: string) => ({
    id,
    kind: "TEXT" as const,
    text,
    x: 10,
    y: 10,
    width: 600,
    height: 60,
  });

  it("escapes XML in text content", () => {
    expect(escapeXml(`a <b> & "c" 'd'`)).toBe("a &lt;b&gt; &amp; &quot;c&quot; &apos;d&apos;");
    const svg = renderSlideSvg({ elements: [txt("t-1", "Fish & Chips <Deluxe>")], tokens });
    expect(svg).toContain("Fish &amp; Chips &lt;Deluxe&gt;");
    expect(svg).not.toContain("<Deluxe>");
  });

  it("stacks slides with gaps and renders chart/table/labels", () => {
    const svg = renderDeckSvg({
      tokens,
      labels: new Map([["m-1", "Activation rate"]]),
      slides: [
        {
          elements: [
            txt("t-1", "Quarterly export"),
            {
              id: "c-1",
              kind: "CHART" as const,
              chartType: "BAR" as const,
              title: "Bookings",
              x: 10,
              y: 100,
              width: 400,
              height: 200,
              data: { labels: ["Q1"], values: [12] },
            },
            {
              id: "tb-1",
              kind: "TABLE" as const,
              headers: ["Region"],
              rows: [["North"]],
              x: 10,
              y: 320,
              width: 300,
              height: 80,
            },
            {
              id: "m-1-el",
              kind: "METRIC" as const,
              entityId: "m-1",
              metricKey: "activation",
              x: 10,
              y: 420,
              width: 300,
              height: 60,
            },
          ],
        },
        { elements: [txt("t-2", "Second slide")] },
      ],
    });
    expect(svg).toContain('height="1460"');
    expect(svg).toContain("Bookings");
    expect(svg).toContain("North");
    expect(svg).toContain("Activation rate");
    expect(svg).toContain("Second slide");
    expect(svg).toContain('transform="translate(0,740)"');
  });
});

describe("presentation sharing (3.13.21)", () => {
  it("share inputs and DTOs are strict with status lifecycle", () => {
    expect(createPresentationShareInputSchema.parse({})).toEqual({});
    expect(createPresentationShareInputSchema.parse({ expiresInDays: 7 })).toEqual({
      expiresInDays: 7,
    });
    expect(() => createPresentationShareInputSchema.parse({ expiresInDays: -1 })).toThrow();
    const dto = presentationShareDtoSchema.parse({
      id: "share-1",
      presentationId: "deck-1",
      status: "ACTIVE",
      expiresAt: null,
      revokedAt: null,
      createdAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:00.000Z",
    });
    expect(dto.status).toBe("ACTIVE");
    expect(() => presentationShareDtoSchema.parse({ ...dto, token: "leak" })).toThrow();
  });

  it("public bundle carries deck facts and slides without notes fields", () => {
    const bundle = presentationPublicBundleSchema.parse({
      deck: {
        id: "deck-1",
        title: "Shared deck",
        status: "IN_REVIEW",
        themeId: null,
        themeOverrides: null,
      },
      slides: [
        {
          id: "s-1",
          order: 0,
          layoutId: null,
          elements: [
            { id: "t-1", kind: "TEXT", text: "Hello", x: 0, y: 0, width: 100, height: 20 },
          ],
          visuals: [],
        },
      ],
      generatedAt: "2026-12-26T00:00:00.000Z",
    });
    expect(bundle.slides).toHaveLength(1);
    expect(bundle.deck.title).toBe("Shared deck");
    expect(() =>
      presentationPublicBundleSchema.parse({
        ...bundle,
        slides: [{ ...bundle.slides[0], speakerNotes: "secret" }],
      }),
    ).toThrow();
  });
});

describe("advanced editor UX helpers (3.13.22)", () => {
  const textEl = (over: Partial<SlideElement> & { id: string }): SlideElement =>
    ({
      kind: "TEXT",
      x: 0,
      y: 0,
      width: 100,
      height: 40,
      text: over.id,
      ...over,
    }) as SlideElement;

  it("accepts groupId additively on the element base schema", () => {
    const parsed = slideElementBaseSchema.parse({
      id: "el-1",
      kind: "TEXT",
      x: 1,
      y: 2,
      width: 10,
      height: 10,
      groupId: "grp-1",
    });
    expect(parsed.groupId).toBe("grp-1");
    const ungrouped = slideElementBaseSchema.parse({
      id: "el-1",
      kind: "TEXT",
      x: 1,
      y: 2,
      width: 10,
      height: 10,
    });
    expect(ungrouped.groupId).toBeUndefined();
  });

  it("snaps coordinates to the 8px grid", () => {
    expect(snapToSlideGrid(13)).toBe(16);
    expect(snapToSlideGrid(11)).toBe(8);
    expect(snapToSlideGrid(0)).toBe(0);
    expect(snapToSlideGrid(100, 25)).toBe(100);
  });

  it("snaps to alignment lines and reports guides, else grid", () => {
    const target = { x: 103, y: 50, width: 100, height: 40 };
    const aligned = computeAlignmentSnap(target, [{ x: 100, y: 200, width: 80, height: 30 }]);
    expect(aligned.x).toBe(100);
    expect(aligned.guides).toContainEqual({ axis: "x", position: 100 });
    const free = computeAlignmentSnap({ x: 313, y: 207, width: 100, height: 40 }, []);
    expect(free.x).toBe(312);
    expect(free.y).toBe(208);
    expect(free.guides).toEqual([]);
    // Center-anchor alignment: target center near sibling center.
    const centered = computeAlignmentSnap({ x: 244, y: 0, width: 100, height: 40 }, [
      { x: 200, y: 300, width: 200, height: 20 },
    ]);
    expect(centered.x).toBe(250);
    expect(centered.guides).toContainEqual({ axis: "x", position: 300 });
  });

  it("moves groups together and lists members", () => {
    const els = [
      textEl({ id: "a", x: 10, y: 10, groupId: "g1" }),
      textEl({ id: "b", x: 110, y: 10, groupId: "g1" }),
      textEl({ id: "c", x: 10, y: 110 }),
    ];
    expect(slideGroupMemberIds(els, "a")).toEqual(["a", "b"]);
    expect(slideGroupMemberIds(els, "c")).toEqual(["c"]);
    expect(slideGroupMemberIds(els, "missing")).toEqual([]);
    const moved = moveElementWithGroup(els, "a", 30, 25);
    expect(moved.find((e) => e.id === "a")).toMatchObject({ x: 30, y: 25 });
    expect(moved.find((e) => e.id === "b")).toMatchObject({ x: 130, y: 25 });
    expect(moved.find((e) => e.id === "c")).toMatchObject({ x: 10, y: 110 });
    expect(moveElementWithGroup(els, "missing", 0, 0)).toBe(els);
  });

  it("restricts IMAGE src to http(s) URLs and image data URIs (3.13.23)", () => {
    expect(isAllowedImageSrc("https://cdn.example.com/a.png")).toBe(true);
    expect(isAllowedImageSrc("http://127.0.0.1:9000/img.jpg")).toBe(true);
    expect(isAllowedImageSrc("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isAllowedImageSrc("data:image/svg+xml;base64,PHN2Zz4=")).toBe(true);
    expect(isAllowedImageSrc("javascript:alert(1)")).toBe(false);
    expect(isAllowedImageSrc("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);
    expect(isAllowedImageSrc("data:image/png,<script>")).toBe(false);
    expect(isAllowedImageSrc("ftp://example.com/a.png")).toBe(false);
    expect(isAllowedImageSrc("//evil.example.com/a.png")).toBe(false);
    expect(isAllowedImageSrc("/local/a.png")).toBe(false);
    const imageEl = (src: string) =>
      slideElementSchema.parse({
        id: "img-1",
        kind: "IMAGE",
        x: 0,
        y: 0,
        width: 100,
        height: 80,
        src,
      });
    expect(imageEl("https://example.com/a.png").kind).toBe("IMAGE");
    expect(() => imageEl("javascript:alert(1)")).toThrow();
    expect(() => imageEl("data:text/html;base64,PHNjcmlwdD4=")).toThrow();
  });
});
