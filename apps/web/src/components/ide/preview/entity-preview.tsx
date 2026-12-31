"use client";

import type { JSX } from "react";
import type { ProductEntityDto } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";

/**
 * Read-only Product Brain entity preview (moved from editor-area).
 * Wave 5 (doc 22): token card + an "Edit in <Studio>" deep link to the
 * owning studio section (entity→studio map mirrors the explorer's
 * ENTITY_GROUPS). Editing still happens in the studio panels.
 */
const STUDIO_BY_TYPE: Record<string, string> = {
  SOURCE: "Research",
  INSIGHT: "Ideation",
  OPPORTUNITY: "Ideation",
  GOAL: "Strategy",
  PRODUCT: "Strategy",
  REQUIREMENT: "Requirements",
  ROADMAP: "Roadmaps",
  ROADMAP_ITEM: "Roadmaps",
  TASK: "Tasks",
  DECISION: "Decisions",
  METRIC: "Analytics",
};

export function EntityPreview({ entity }: { entity: ProductEntityDto }): JSX.Element {
  const ide = useIde();
  const studio = STUDIO_BY_TYPE[entity.type] ?? null;
  const entries = Object.entries(entity.payload);
  return (
    <div className="p-6">
      <div className="max-w-3xl rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-on-surface">{entity.title}</h2>
            <p className="mt-1 text-sm text-on-surface-variant">
              {entity.type} · Version {entity.version} · {entity.status}
              {entity.updatedAt ? ` · Updated ${entity.updatedAt.slice(0, 10)}` : ""}
            </p>
          </div>
          {studio ? (
            <button
              type="button"
              onClick={() => ide.openSection(`section:${studio}`)}
              className="shrink-0 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-label-sm text-on-surface shadow-sm hover:bg-surface-container"
            >
              Edit in {studio}
            </button>
          ) : null}
        </div>
        <p className="mt-3 text-sm text-on-surface-variant">
          {entity.status === "ARCHIVED"
            ? "This record is archived. Restore it from the explorer before editing."
            : studio
              ? `Read-only preview. Edit this record in the ${studio} studio.`
              : "Read-only preview. This record type has no dedicated studio yet."}
        </p>
        <dl className="mt-4">
          {entries.map(([key, value]) => (
            <div key={key} className="flex gap-2 border-t border-outline-variant py-2 text-sm">
              <dt className="w-36 shrink-0 font-medium text-on-surface-variant">{key}</dt>
              <dd className="min-w-0 whitespace-pre-wrap text-on-surface">
                {Array.isArray(value) ? value.join(", ") : String(value)}
              </dd>
            </div>
          ))}
        </dl>
        {entries.length === 0 ? (
          <p className="mt-4 border-t border-outline-variant pt-3 text-sm text-on-surface-variant">
            No detail fields on this record.
          </p>
        ) : null}
      </div>
    </div>
  );
}
