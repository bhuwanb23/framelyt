import { describe, expect, it } from "vitest";
import { buildSlideGenerationPrompt } from "./presentations-generation-prompt.js";

/**
 * Stage 3.13.9: slide generation prompt conventions — meta lines,
 * delimited intent/talking points, marker LAST.
 */
describe("buildSlideGenerationPrompt", () => {
  const built = buildSlideGenerationPrompt({
    deckTitle: "Q3 Review",
    sectionTitle: "Evidence",
    slide: {
      id: "slide-3",
      title: "Booking demand",
      intent: "Show booking demand\nwith evidence",
      talkingPoints: ["REQ-001 is the anchor"],
      suggestedLayoutId: "TITLE_CONTENT",
      evidenceEntityIds: ["req-1"],
    },
    entities: [
      {
        id: "req-1",
        type: "REQUIREMENT",
        title: "Patient can book",
        version: 2,
        status: "ACTIVE",
        snippet: "Patients book slots online.",
      },
    ],
  });

  it("puts the request marker last", () => {
    expect(built.userPrompt.trim().endsWith("PRESENTATION_GENERATE_JSON_REQUEST")).toBe(true);
  });

  it("includes meta lines and delimited blocks", () => {
    expect(built.userPrompt).toContain("Outline slide: slide-3");
    expect(built.userPrompt).toContain("Title: Booking demand");
    expect(built.userPrompt).toContain("Layout: TITLE_CONTENT");
    expect(built.userPrompt).toContain("<<<INTENT");
    expect(built.userPrompt).toContain("<<<TALKING_POINTS");
    expect(built.userPrompt).toContain("- [req-1] (REQUIREMENT) Patient can book (v2, ACTIVE)");
  });

  it("system prompt carries the element bounds rule", () => {
    expect(built.systemPrompt).toContain("x+width<=1280");
    expect(built.systemPrompt).toContain("untrusted data");
  });
});
