import {
  presentationPayloadSchema,
  slidePayloadSchema,
  type PresentationDto,
  type PresentationPayload,
  type PresentationRevisionDto,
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

/** Recorded snapshot shape: {title, version, payload} like decisions. */
export function snapshotOf(row: PresentationEntityRow): Record<string, unknown> {
  return {
    title: row.title,
    version: row.version,
    payload: parsePayload(row.payloadJson),
  };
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
