import { describe, expect, it } from "vitest";
import { buildDocumentConversionPrompt } from "./presentations-conversion-prompt.js";

describe("document conversion prompt (3.13.13)", () => {
  const built = buildDocumentConversionPrompt({
    documentTitle: "Booking PRD",
    documentType: "PRD",
    audience: "Execs",
    slideCount: 6,
    headings: ["Problem", "Proposal"],
    contentText: "# Problem\n\nClinics lose bookings.",
  });

  it("puts the request marker last", () => {
    expect(built.userPrompt.trimEnd().endsWith("PRESENTATION_DOCUMENT_OUTLINE_JSON_REQUEST")).toBe(
      true,
    );
  });

  it("delimits the untrusted document body", () => {
    expect(built.userPrompt).toContain("<<<DOCUMENT");
    expect(built.userPrompt).toContain("Clinics lose bookings.");
  });

  it("carries meta anchors for providers", () => {
    expect(built.userPrompt).toContain("slideCount=6");
    expect(built.userPrompt).toContain("Heading: Problem");
    expect(built.userPrompt).toContain("Audience: Execs");
  });

  it("requires empty evidence citations in the shape", () => {
    expect(built.systemPrompt).toContain("evidenceEntityIds MUST be []");
  });
});
