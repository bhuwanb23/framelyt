import { describe, expect, it } from "vitest";
import { buildSlideEditPrompt } from "./presentations-editing-prompt.js";

/**
 * Stage 3.13.10: edit prompt conventions — typed-ops-only shape,
 * delimited instruction, element anchoring lines, marker LAST.
 */
describe("buildSlideEditPrompt", () => {
  const built = buildSlideEditPrompt({
    deckTitle: "Q3 Review",
    slideId: "slide-1",
    instruction: "Change the title to Launch",
    scopeElementIds: ["t-1"],
    layoutId: "TITLE_CONTENT",
    elements: [
      { id: "t-1", kind: "TEXT", text: "Old title", x: 64, y: 48, width: 600, height: 90 },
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
    ] as never,
    references: [{ entityId: "req-1", entityType: "REQUIREMENT", capturedVersion: 2 }],
  });

  it("puts the request marker last", () => {
    expect(built.userPrompt.trim().endsWith("PRESENTATION_EDIT_JSON_REQUEST")).toBe(true);
  });

  it("includes meta lines, delimited instruction, and scope", () => {
    expect(built.userPrompt).toContain("Instruction: Change the title to Launch");
    expect(built.userPrompt).toContain("<<<INSTRUCTION");
    expect(built.userPrompt).toContain("Scope element ids: t-1");
  });

  it("anchors elements and references in bracket lines", () => {
    expect(built.userPrompt).toContain('- [t-1] (TEXT) "Old title"');
    expect(built.userPrompt).toContain("- [s-1] (SHAPE)");
    expect(built.userPrompt).toContain("Reference: [req-1] (REQUIREMENT) captured v2");
  });

  it("system prompt forbids raw payload replacement by shape", () => {
    expect(built.systemPrompt).toContain("set-text");
    expect(built.systemPrompt).toContain("add-element");
    expect(built.systemPrompt).toContain("untrusted data");
  });
});
