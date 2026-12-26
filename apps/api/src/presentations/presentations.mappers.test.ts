import { describe, expect, it } from "vitest";
import {
  snapshotOf,
  toPresentationDto,
  toPresentationRevisionDto,
  toPresentationSlideDto,
  toSlideSummaryDto,
  type PresentationEntityRow,
} from "./presentations.mappers.js";

const now = new Date("2026-12-24T10:00:00.000Z");

function deckRow(overrides: Partial<PresentationEntityRow> = {}): PresentationEntityRow {
  return {
    id: "deck-1",
    workspaceId: "ws-1",
    projectId: "proj-1",
    type: "PRESENTATION",
    title: "Launch Deck",
    status: "ACTIVE",
    version: 3,
    payloadJson: JSON.stringify({
      description: "Q3 launch",
      lifecycleStatus: "IN_REVIEW",
      themeId: "theme-exec",
      slideIds: ["slide-1", "slide-2"],
    }),
    createdBy: "user-1",
    updatedBy: "user-1",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function slideRow(overrides: Partial<PresentationEntityRow> = {}): PresentationEntityRow {
  return {
    id: "slide-1",
    workspaceId: "ws-1",
    projectId: "proj-1",
    type: "SLIDE",
    title: "Launch Deck",
    status: "ACTIVE",
    version: 2,
    payloadJson: JSON.stringify({
      presentationId: "deck-1",
      order: 0,
      layoutId: "layout-title",
      elements: [{ id: "el-1", kind: "TEXT", x: 40, y: 60, width: 800, height: 90, text: "Hello" }],
      speakerNotes: "open strong",
      references: [{ entityId: "ent-1", entityType: "DECISION", capturedVersion: 4 }],
    }),
    createdBy: "user-1",
    updatedBy: "user-1",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("presentation mappers (3.13.2)", () => {
  it("maps deck payload lifecycle/theme/slides onto the DTO", () => {
    const dto = toPresentationDto(deckRow());
    expect(dto.status).toBe("IN_REVIEW");
    expect(dto.themeId).toBe("theme-exec");
    expect(dto.slideIds).toEqual(["slide-1", "slide-2"]);
    expect(dto.description).toBe("Q3 launch");
    expect(dto.version).toBe(3);
  });

  it("defaults optional deck fields to null", () => {
    const dto = toPresentationDto(
      deckRow({
        payloadJson: JSON.stringify({ lifecycleStatus: "DRAFT", slideIds: [] }),
      }),
    );
    expect(dto.description).toBeNull();
    expect(dto.themeId).toBeNull();
  });

  it("summarizes slide element/reference counts and notes", () => {
    const summary = toSlideSummaryDto(slideRow());
    expect(summary.elementCount).toBe(1);
    expect(summary.referenceCount).toBe(1);
    expect(summary.hasSpeakerNotes).toBe(true);
    expect(summary.layoutId).toBe("layout-title");
  });

  it("full slide DTO carries elements and references", () => {
    const dto = toPresentationSlideDto(slideRow());
    expect(dto.elements[0]?.kind).toBe("TEXT");
    expect(dto.references[0]?.capturedVersion).toBe(4);
    expect(dto.speakerNotes).toBe("open strong");
  });

  it("snapshotOf records the v2 title/version/deck capture (3.13.18)", async () => {
    const snap = await snapshotOf(deckRow());
    expect(snap.v).toBe(2);
    expect(snap.title).toBe("Launch Deck");
    expect(snap.version).toBe(3);
    expect(snap.deck.lifecycleStatus).toBe("IN_REVIEW");
    expect(Array.isArray(snap.slides)).toBe(true);
  });

  it("revision DTO nulls a missing change reason", () => {
    const dto = toPresentationRevisionDto({
      id: "rev-1",
      presentationId: "deck-1",
      version: 1,
      changeReason: null,
      createdAt: now,
    });
    expect(dto.summary).toBeNull();
    expect(dto.createdAt).toBe("2026-12-24T10:00:00.000Z");
  });
});
