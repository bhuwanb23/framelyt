import { prisma } from "@onesource/database";
import {
  presentationPayloadSchema,
  presentationSnapshotV2Schema,
  slidePayloadSchema,
  type PresentationDto,
  type PresentationPayload,
  type PresentationRevisionDto,
  type PresentationSnapshotV2,
  type SlideElement,
  type SlideReference,
  type SlideSummaryDto,
} from "@onesource/shared";

/**
 * Stage 3.13.2 mappers: PRESENTATION/SLIDE ProductEntity rows to DTOs.
 * Rows are full ProductEntity rows (DTO mapping needs Date fields).
 */

export interface PresentationEntityRow {
  id: string;
  workspaceId: string;
  projectId: string;
  type: string;
  title: string;
  status: string;
  version: number;
  payloadJson: string;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Full slide content DTO (summary fields plus payload content). */
export interface PresentationSlideDto {
  id: string;
  presentationId: string;
  order: number;
  layoutId: string | null;
  elements: SlideElement[];
  speakerNotes: string | null;
  references: SlideReference[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PresentationRevisionRow {
  id: string;
  presentationId: string;
  version: number;
  changeReason: string | null;
  createdAt: Date;
}

export function parsePayload(payloadJson: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function presentationPayloadOf(row: PresentationEntityRow): PresentationPayload {
  return presentationPayloadSchema.parse(parsePayload(row.payloadJson));
}

export function slidePayloadOf(row: PresentationEntityRow) {
  return slidePayloadSchema.parse(parsePayload(row.payloadJson));
}

/**
 * Recorded snapshot shape (3.13.18, v2): full deck+slides capture
 * `{v:2, title, version, deck, slides:[{id, version, payload}]}`.
 * Legacy v1 rows (`{title, version, payload}`) stay readable via
 * `parsePresentationSnapshot` in shared.
 */
export async function snapshotOf(row: PresentationEntityRow): Promise<PresentationSnapshotV2> {
  const deck = presentationPayloadOf(row);
  const slideRows = (deck.slideIds.length > 0
    ? await prisma.productEntity.findMany({
        where: { id: { in: deck.slideIds }, type: "SLIDE" },
      })
    : []) as unknown as PresentationEntityRow[];
  const byId = new Map(slideRows.map((r) => [r.id, r]));
  const slides = deck.slideIds.flatMap((id) => {
    const slideRow = byId.get(id);
    return slideRow
      ? [{ id: slideRow.id, version: slideRow.version, payload: slidePayloadOf(slideRow) }]
      : [];
  });
  return presentationSnapshotV2Schema.parse({
    v: 2,
    title: row.title,
    version: row.version,
    deck,
    slides,
  });
}

export function toPresentationDto(row: PresentationEntityRow): PresentationDto {
  const payload = presentationPayloadOf(row);
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: payload.description ?? null,
    status: payload.lifecycleStatus,
    themeId: payload.themeId ?? null,
    themeOverrides: payload.themeOverrides ?? null,
    slideIds: payload.slideIds,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    branchGroupId: payload.branchGroupId ?? null,
    branchOfId: payload.branchOfId ?? null,
    branchName: payload.branchName ?? null,
    sourceDocumentId: payload.sourceDocumentId ?? null,
  };
}

export function toSlideSummaryDto(row: PresentationEntityRow): SlideSummaryDto {
  const payload = slidePayloadOf(row);
  const notes = payload.speakerNotes?.trim() ?? "";
  return {
    id: row.id,
    presentationId: payload.presentationId,
    order: payload.order,
    layoutId: payload.layoutId ?? null,
    elementCount: payload.elements.length,
    hasSpeakerNotes: notes.length > 0,
    referenceCount: payload.references?.length ?? 0,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPresentationSlideDto(row: PresentationEntityRow): PresentationSlideDto {
  const payload = slidePayloadOf(row);
  return {
    id: row.id,
    presentationId: payload.presentationId,
    order: payload.order,
    layoutId: payload.layoutId ?? null,
    elements: payload.elements,
    speakerNotes: payload.speakerNotes ?? null,
    references: payload.references ?? [],
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPresentationRevisionDto(row: PresentationRevisionRow): PresentationRevisionDto {
  return {
    id: row.id,
    presentationId: row.presentationId,
    version: row.version,
    summary: row.changeReason,
    createdAt: row.createdAt.toISOString(),
  };
}
