import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  collectLinkedElements,
  computeLinkState,
  parseJsonSafe,
  type CanvasLinkDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { currentCanvasDocument, loadCanvasRow } from "./canvas-ai-mapper.js";

/**
 * 3.6.11: Product Brain link resolution. Reads the canvas document's
 * linked elements and resolves each against its ProductEntity
 * (project-scoped), computing broken/stale state with the shared
 * pure rules and attaching the entity's latest ChangeRecord summary
 * so 3.6.12 can explain *what* changed. Read-only; linking itself
 * happens through document saves (LINK_ENTITY / inspector edits),
 * existence-validated server-side on every save.
 */
@Injectable()
export class CanvasBrainService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async getLinks(userId: string, canvasId: string): Promise<CanvasLinkDto[]> {
    const { artifact } = await loadCanvasRow(this.authz, userId, canvasId, false);
    const document = await currentCanvasDocument(artifact);
    const linked = collectLinkedElements(document);
    if (linked.length === 0) return [];

    const entityIds = [...new Set(linked.map((el) => el.productEntityId!))];
    const entities = await prisma.productEntity.findMany({
      where: { id: { in: entityIds }, projectId: artifact.projectId },
    });
    const entityById = new Map(entities.map((e) => [e.id, e] as const));

    const changes = await prisma.changeRecord.findMany({
      where: { subject: "ENTITY", subjectId: { in: entityIds } },
      orderBy: { createdAt: "desc" },
    });
    const latestByEntity = new Map<string, (typeof changes)[number]>();
    for (const change of changes) {
      if (!latestByEntity.has(change.subjectId)) latestByEntity.set(change.subjectId, change);
    }

    return linked.map((el) => {
      const entity = el.productEntityId ? entityById.get(el.productEntityId) : undefined;
      const change = el.productEntityId ? latestByEntity.get(el.productEntityId) : undefined;
      return computeLinkState(
        el,
        entity
          ? {
              id: entity.id,
              type: entity.type,
              title: entity.title,
              status: entity.status,
              version: entity.version,
            }
          : null,
        change
          ? {
              versionFrom: change.versionFrom,
              versionTo: change.versionTo,
              fields: parseChangeFields(change.fieldsJson),
            }
          : null,
      );
    });
  }
}

function parseChangeFields(raw: string): string[] {
  const parsed = parseJsonSafe<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((f) => (typeof f === "string" ? f : JSON.stringify(f)))
    .filter((f) => f.length > 0)
    .slice(0, 20);
}
