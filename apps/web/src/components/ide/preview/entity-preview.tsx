"use client";

import type { JSX } from "react";
import type { ProductEntityDto } from "@onesource/shared";

/** 3.1.4: read-only Product Brain entity preview (moved from editor-area). */
export function EntityPreview({ entity }: { entity: ProductEntityDto }): JSX.Element {
  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold">{entity.title}</h2>
      <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
        {entity.type} · Version {entity.version} · {entity.status}
        {entity.updatedAt ? ` · Updated ${entity.updatedAt.slice(0, 10)}` : ""}
      </p>
      <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
        {entity.status === "ARCHIVED"
          ? "This record is archived. Restore it from the explorer. Full editing arrives with the Product Brain UI."
          : "Read-only preview. Full editing arrives with the Product Brain UI."}
      </p>
      <dl className="mt-4 space-y-2">
        {Object.entries(entity.payload).map(([key, value]) => (
          <div key={key} className="flex gap-2 text-sm">
            <dt className="w-36 shrink-0 font-medium">{key}</dt>
            <dd className="min-w-0 whitespace-pre-wrap">
              {Array.isArray(value) ? value.join(", ") : String(value)}
            </dd>
          </div>
        ))}
      </dl>
      {Object.keys(entity.payload).length === 0 ? (
        <p className="mt-4 text-sm" style={{ color: "var(--muted)" }}>
          No detail fields on this record.
        </p>
      ) : null}
    </div>
  );
}
