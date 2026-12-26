import { describe, expect, it } from "vitest";
import { buildSpeakerNotesPrompt } from "./presentations-notes-prompt.js";

describe("speaker notes prompt (3.13.15)", () => {
  const built = buildSpeakerNotesPrompt({
    deckTitle: "Q3 Review",
    audience: "Executives",
    durationMinutes: 5,
    slides: [
      {
        slideId: "slide-1",
        order: 0,
        elementLines: ["(TEXT) Patient can book appointments"],
        referenceLines: ["Reference: [req-1] (REQUIREMENT) captured v1"],
      },
    ],
  });

  it("puts the request marker last", () => {
    expect(built.userPrompt.trimEnd().endsWith("PRESENTATION_NOTES_JSON_REQUEST")).toBe(true);
  });

  it("delimits slide contents and anchors meta lines", () => {
    expect(built.userPrompt).toContain("<<<SLIDES");
    expect(built.userPrompt).toContain("Slide: slide-1");
    expect(built.userPrompt).toContain("durationMinutes=5");
    expect(built.userPrompt).toContain("Audience: Executives");
  });

  it("demands grounded notes in the shape", () => {
    expect(built.systemPrompt).toContain("do not invent facts");
    expect(built.systemPrompt).toContain("EXACTLY one entry per slide id");
  });
});
