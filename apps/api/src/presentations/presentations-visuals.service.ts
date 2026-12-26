import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { SlideVisualsResponse, VisualResolution } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";

/**
 * Stage 3.13.11: live visual read-model.
 *
 * ROADMAP / METRIC / PRODUCT_REFERENCE elements carry only bindings;
 * this service resolves them against current same-project entities
 * at render time. Unresolvable bindings (deleted entity, wrong type,
 * or another project's id) report `missing` so the studio renders a
 * placeholder instead of crashing. Reads are viewer-level, matching
 * getSlide.
 */

function payloadRecord(payloadJson: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(payloadJson) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

@Injectable()
export class PresentationsVisualsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async getSlideVisuals(
    userId: string,
    deckId: string,
    slideId: string,
  ): Promise<SlideVisualsResponse> {
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    await this.authz.assertProjectAccess(userId, deckRow.projectId);

    const deckPayload = presentationPayloadOf(deckRow);
    if (!deckPayload.slideIds.includes(slideId)) {
      throw new NotFoundException("Slide not found in this presentation");
    }
    const slideRow = (await prisma.productEntity.findFirst({
      where: { id: slideId, type: "SLIDE" },
    })) as unknown as PresentationEntityRow | null;
    if (!slideRow) throw new NotFoundException("Slide not found");
    const slide = slidePayloadOf(slideRow);

    return { visuals: await this.resolveVisualsForSlide(deckRow.projectId, slide) };
  }

  /** Resolve every visual binding on a slide (also feeds the public share bundle). */
  async resolveVisualsForSlide(
    projectId: string,
    slide: ReturnType<typeof slidePayloadOf>,
  ): Promise<VisualResolution[]> {
    const visuals: VisualResolution[] = [];
    for (const element of slide.elements) {
      if (element.kind === "ROADMAP") {
        visuals.push(
          await this.resolveRoadmap(projectId, element.id, element.roadmapId, element.title),
        );
      } else if (element.kind === "METRIC") {
        visuals.push(
          await this.resolveMetric(
            projectId,
            element.id,
            element.entityId,
            element.metricKey,
            element.label,
          ),
        );
      } else if (element.kind === "PRODUCT_REFERENCE") {
        visuals.push(
          await this.resolveReference(
            projectId,
            element.id,
            element.entityId,
            element.entityType,
            element.label,
          ),
        );
      }
    }
    return visuals;
  }

  private async resolveRoadmap(
    projectId: string,
    elementId: string,
    roadmapId: string,
    titleHint: string | undefined,
  ): Promise<VisualResolution> {
    const roadmap = await prisma.productEntity.findFirst({
      where: { id: roadmapId, projectId, type: "ROADMAP" },
      select: { id: true, title: true },
    });
    if (!roadmap) return { elementId, kind: "ROADMAP", status: "missing" };

    const itemRows = await prisma.productEntity.findMany({
      where: { projectId, type: "ROADMAP_ITEM" },
      orderBy: { createdAt: "asc" },
      take: 500,
      select: { id: true, title: true, payloadJson: true },
    });
    const items = itemRows
      .filter((row) => payloadRecord(row.payloadJson).roadmapId === roadmapId)
      .slice(0, 24)
      .map((row) => {
        const payload = payloadRecord(row.payloadJson);
        const status =
          textOf(payload.planningStatus) ?? textOf(payload.status) ?? textOf(payload.itemType);
        return {
          label: textOf(payload.title) ?? row.title ?? row.id,
          ...(status ? { status } : {}),
        };
      });

    return {
      elementId,
      kind: "ROADMAP",
      status: "ok",
      title: titleHint ?? roadmap.title ?? roadmapId,
      items,
    };
  }

  private async resolveMetric(
    projectId: string,
    elementId: string,
    entityId: string,
    metricKey: string,
    labelHint: string | undefined,
  ): Promise<VisualResolution> {
    const row = await prisma.productEntity.findFirst({
      where: { id: entityId, projectId },
      select: { id: true, title: true, version: true, status: true, payloadJson: true },
    });
    if (!row) return { elementId, kind: "METRIC", status: "missing" };

    let value: string | undefined;
    if (metricKey === "version") {
      value = String(row.version);
    } else {
      const raw = payloadRecord(row.payloadJson)[metricKey];
      if (typeof raw === "number" || typeof raw === "boolean") {
        value = String(raw);
      } else if (typeof raw === "string" && raw.trim()) {
        value = raw.trim();
      } else if (metricKey === "status" && row.status) {
        value = row.status;
      }
    }
    return {
      elementId,
      kind: "METRIC",
      status: "ok",
      title: labelHint ?? row.title ?? metricKey,
      ...(value !== undefined ? { value } : {}),
    };
  }

  private async resolveReference(
    projectId: string,
    elementId: string,
    entityId: string,
    entityType: string,
    labelHint: string | undefined,
  ): Promise<VisualResolution> {
    const row = await prisma.productEntity.findFirst({
      where: { id: entityId, projectId },
      select: { id: true, type: true, title: true },
    });
    if (!row || row.type !== entityType) {
      return { elementId, kind: "PRODUCT_REFERENCE", status: "missing" };
    }
    return {
      elementId,
      kind: "PRODUCT_REFERENCE",
      status: "ok",
      title: labelHint ?? row.title ?? entityId,
    };
  }
}
