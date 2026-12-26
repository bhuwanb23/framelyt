import { describe, expect, it } from "vitest";
import {
  aiRefreshOutputSchema,
  buildRefreshProposalsPrompt,
} from "./presentations-living-prompt.js";

describe("living refresh prompt (3.13.17)", () => {
  const built = buildRefreshProposalsPrompt({
    deckTitle: "Q3 Review",
    staleSlides: [
      {
        slideId: "s-1",
        slideTitle: "Bookings",
        staleReferences: [
          {
            entityId: "req-1",
            entityType: "REQUIREMENT",
            capturedVersion: 1,
            currentVersion: 2,
            title: "Patient can book visits",
            digest: '{"title":"Patient can book visits"}',
          },
        ],
        elementsJson:
          '[{"id":"t1","kind":"TEXT","text":"old","x":0,"y":0,"width":100,"height":20}]',
      },
    ],
  });

  it("puts the request marker last", () => {
    expect(built.userPrompt.trimEnd().endsWith("PRESENTATION_REFRESH_JSON_REQUEST")).toBe(true);
  });

  it("delimits stale slides with anchors, versions and elements", () => {
    expect(built.userPrompt).toContain("<<<STALE_SLIDES");
    expect(built.userPrompt).toContain("Slide: s-1 | Bookings");
    expect(built.userPrompt).toContain("captured v1 -> current v2");
    expect(built.userPrompt).toContain("Current elements (JSON):");
  });

  it("output schema is strict and element-validated", () => {
    const ok = aiRefreshOutputSchema.parse({
      proposals: [
        {
          slideId: "s-1",
          reason: "source moved",
          elements: [{ id: "t1", kind: "TEXT", text: "new", x: 0, y: 0, width: 100, height: 20 }],
        },
      ],
    });
    expect(ok.proposals).toHaveLength(1);
    expect(() =>
      aiRefreshOutputSchema.parse({
        proposals: [{ slideId: "s-1", reason: "r", elements: [{ id: "x" }] }],
      }),
    ).toThrow();
    expect(() => aiRefreshOutputSchema.parse({ proposals: [], extra: true } as never)).toThrow();
  });
});
