import type { CanvasDocument } from "./connection.js";
import type { CanvasElement } from "./element.js";
import type { CanvasLinkDto } from "./ai.js";

/**
 * 3.6.11/3.6.12 link bookkeeping (pure). One rule set shared by the
 * links resolver (API), the studio stale badges (web), and tests:
 * LIVE links track `lastSyncedVersion`, PINNED links track
 * `referencedVersion`; a missing/archived entity is broken.
 */

export interface LinkableEntity {
  id: string;
  type: string;
  title: string;
  status: string;
  version: number;
}

export function collectLinkedElements(doc: CanvasDocument): CanvasElement[] {
  return doc.elements.filter((el) => el.productEntityId);
}

export function collectLinkedEntityIds(doc: CanvasDocument): string[] {
  const ids = new Set<string>();
  for (const el of doc.elements) {
    if (el.productEntityId) ids.add(el.productEntityId);
  }
  for (const conn of doc.connections) {
    if (conn.productEntityId) ids.add(conn.productEntityId);
  }
  return [...ids];
}

export function computeLinkState(
  el: CanvasElement,
  entity: LinkableEntity | null | undefined,
  latestChange?: CanvasLinkDto["latestChange"],
): CanvasLinkDto {
  const mode = el.linkMode ?? "LIVE";
  const referenced = el.referencedVersion ?? null;
  const lastSynced = el.lastSyncedVersion ?? null;
  const broken = !entity || entity.status === "ARCHIVED";
  const baseline = mode === "PINNED" ? referenced : lastSynced;
  const stale =
    !broken &&
    entity !== null &&
    entity !== undefined &&
    baseline !== null &&
    entity.version > baseline;
  return {
    elementId: el.id,
    entityType: el.entityType ?? entity?.type ?? null,
    linkMode: el.linkMode ?? null,
    referencedVersion: referenced,
    lastSyncedVersion: lastSynced,
    entity: broken
      ? null
      : {
          id: entity!.id,
          type: entity!.type,
          title: entity!.title,
          status: entity!.status,
          version: entity!.version,
        },
    broken,
    stale,
    latestChange: latestChange ?? null,
  };
}
