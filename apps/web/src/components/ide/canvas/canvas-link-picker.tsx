"use client";

import { useEffect, useState, type JSX } from "react";
import type {
  CanvasDocument,
  CanvasElement,
  CanvasLinkDto,
  ProductEntityDto,
} from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";

/**
 * 3.6.11: Product Brain link picker for the inspector. Links are
 * written through the studio store (document save validates them
 * server-side), LIVE links re-sync their snapshot on link/refresh,
 * PINNED links keep the referenced version. Broken/stale state comes
 * from the links resolver passed in by the studio.
 */

const LINKABLE_ENTITY_TYPES = new Set([
  "REQUIREMENT",
  "FEATURE",
  "DECISION",
  "INSIGHT",
  "OPPORTUNITY",
  "TASK",
  "MILESTONE",
  "METRIC",
  "RISK",
]);

export function CanvasLinkPicker({
  projectId,
  element,
  linkState,
  onChange,
}: {
  projectId: string;
  element: CanvasElement;
  linkState: CanvasLinkDto | null;
  onChange: (mutate: (doc: CanvasDocument) => void) => void;
}): JSX.Element {
  const [entities, setEntities] = useState<ProductEntityDto[]>([]);
  const [selectedEntityId, setSelectedEntityId] = useState("");
  const [mode, setMode] = useState<"LIVE" | "PINNED">("LIVE");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await apiFetch<ProductEntityDto[]>(
          `/projects/${projectId}/entities?status=ACTIVE`,
        );
        if (!cancelled) setEntities(rows);
      } catch {
        if (!cancelled) setError("Could not load Product Brain entities.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const applyLink = (entity: ProductEntityDto, nextMode: "LIVE" | "PINNED") => {
    onChange((doc) => {
      const target = doc.elements.find((el) => el.id === element.id);
      if (!target) return;
      target.productEntityId = entity.id;
      target.entityType = LINKABLE_ENTITY_TYPES.has(entity.type)
        ? (entity.type as typeof target.entityType)
        : undefined;
      target.linkMode = nextMode;
      target.referencedVersion = entity.version;
      target.lastSyncedVersion = entity.version;
      if (target.type === "product-card") {
        target.content.snapshot = {
          ...target.content.snapshot,
          title: entity.title,
          status: entity.status,
          version: entity.version,
        };
      }
    });
  };

  const link = () => {
    const entity = entities.find((e) => e.id === selectedEntityId);
    if (entity) applyLink(entity, mode);
  };

  const refresh = async () => {
    if (!element.productEntityId) return;
    try {
      const entity = await apiFetch<ProductEntityDto>(`/entities/${element.productEntityId}`);
      applyLink(entity, element.linkMode ?? "LIVE");
    } catch {
      setError("Could not refresh this link. The entity may have been removed.");
    }
  };

  const unlink = () => {
    onChange((doc) => {
      const target = doc.elements.find((el) => el.id === element.id);
      if (!target) return;
      target.productEntityId = null;
      target.entityType = undefined;
      target.linkMode = undefined;
      target.referencedVersion = undefined;
      target.lastSyncedVersion = undefined;
    });
  };

  return (
    <div className="mt-3 border-t pt-2" style={{ borderColor: "var(--border)" }}>
      <p className="text-xs font-semibold">Product Brain link</p>
      {element.productEntityId ? (
        <div className="mt-1 text-xs">
          {linkState?.broken ? (
            <p role="status" aria-label="Link broken" className="text-red-600">
              ⚠ Linked entity missing or archived (broken reference).
            </p>
          ) : linkState?.stale ? (
            <p role="status" aria-label="Link stale" style={{ color: "var(--muted)" }}>
              ⚠ Linked entity changed (v{linkState.entity?.version}) — refresh available.
            </p>
          ) : (
            <p role="status" aria-label="Link current" style={{ color: "var(--muted)" }}>
              Linked to “{linkState?.entity?.title ?? element.productEntityId}” (
              {element.linkMode ?? "LIVE"}
              {element.linkMode === "PINNED" && element.referencedVersion !== undefined
                ? ` v${element.referencedVersion}`
                : ""}
              ).
            </p>
          )}
          <div className="mt-1 flex gap-1">
            <button
              type="button"
              aria-label="Refresh link snapshot"
              onClick={() => void refresh()}
              className="rounded border px-2 py-0.5 text-xs"
              style={{ borderColor: "var(--border)" }}
            >
              Refresh
            </button>
            <button
              type="button"
              aria-label="Unlink entity"
              onClick={unlink}
              className="rounded border px-2 py-0.5 text-xs"
              style={{ borderColor: "var(--border)" }}
            >
              Unlink
            </button>
          </div>
        </div>
      ) : null}
      <label className="mt-2 block text-xs text-muted-foreground" htmlFor="link-entity-select">
        Link to entity
      </label>
      <select
        id="link-entity-select"
        aria-label="Product Brain entity"
        value={selectedEntityId}
        onChange={(event) => setSelectedEntityId(event.target.value)}
        className="mt-1 w-full rounded border px-2 py-1 text-xs"
        style={{ borderColor: "var(--border)" }}
      >
        <option value="">Select an entity…</option>
        {entities.map((entity) => (
          <option key={entity.id} value={entity.id}>
            {entity.type}: {entity.title} (v{entity.version})
          </option>
        ))}
      </select>
      <label className="mt-2 block text-xs text-muted-foreground" htmlFor="link-mode-select">
        Link behavior
      </label>
      <select
        id="link-mode-select"
        aria-label="Link mode"
        value={mode}
        onChange={(event) => setMode(event.target.value as "LIVE" | "PINNED")}
        className="mt-1 w-full rounded border px-2 py-1 text-xs"
        style={{ borderColor: "var(--border)" }}
      >
        <option value="LIVE">Live reference (tracks current version)</option>
        <option value="PINNED">Pinned reference (stays at this version)</option>
      </select>
      <button
        type="button"
        aria-label="Link entity"
        disabled={!selectedEntityId}
        onClick={link}
        className="mt-2 rounded border px-2 py-1 text-xs disabled:opacity-40"
        style={{ borderColor: "var(--border)" }}
      >
        Link
      </button>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
