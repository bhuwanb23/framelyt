import { describe, expect, it } from "vitest";
import { aiQualityOutputSchema, buildQualityReviewPrompt } from "./presentations-quality-prompt.js";

describe("quality review prompt (3.13.16)", () => {
  const built = buildQualityReviewPrompt({
    deckTitle: "Q3 Review",
    audience: "Executives",
    slides: [{ slideId: "s-1", order: 0, text: "Bookings increased 18% this quarter." }],
  });

  it("puts the request marker last", () => {
    expect(built.userPrompt.trimEnd().endsWith("PRESENTATION_QUALITY_JSON_REQUEST")).toBe(true);
  });

  it("delimits slide content and anchors ids", () => {
    expect(built.userPrompt).toContain("<<<CONTENT");
    expect(built.userPrompt).toContain("Slide: s-1 |");
    expect(built.userPrompt).toContain("Audience: Executives");
  });

  it("output schema is strict", () => {
    expect(
      aiQualityOutputSchema.parse({
        findings: [
          { slideId: "s-1", severity: "info", category: "CONTENT", message: "m", suggestion: "s" },
        ],
      }).findings,
    ).toHaveLength(1);
    expect(() =>
      aiQualityOutputSchema.parse({ findings: [{ slideId: "s-1", severity: "fatal" }] as never }),
    ).toThrow();
  });
});
