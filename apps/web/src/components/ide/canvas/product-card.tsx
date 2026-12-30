"use client";

import type { JSX } from "react";
import type { ProductCardEntityType, ProductCardSnapshot } from "@onesource/shared";
import { TextLines } from "./canvas-elements";

/**
 * 3.6.6: product-card renderer (extracted from canvas-elements).
 * Renders the SNAPSHOT captured at placement time (title, status,
 * priority, owner, linked count) with a per-type accent band and
 * status chip — live Product Brain sync arrives in 3.6.11, so these
 * fields are intentionally static copies, editable on the card.
 */
const ACCENTS: Record<ProductCardEntityType, string> = {
  REQUIREMENT: "var(--primary)",
  FEATURE: "#7c3aed",
  DECISION: "#b45309",
  INSIGHT: "#0e7490",
  OPPORTUNITY: "#15803d",
  TASK: "#be185d",
  MILESTONE: "#9333ea",
  METRIC: "#0369a1",
  RISK: "#b91c1c",
};

const STATUS_STYLES: Record<string, { fill: string; text: string }> = {
  DRAFT: { fill: "#e5e7eb", text: "#374151" },
  PROPOSED: { fill: "#dbeafe", text: "#1d4ed8" },
  APPROVED: { fill: "#dcfce7", text: "#166534" },
  DONE: { fill: "#dcfce7", text: "#166534" },
  IN_PROGRESS: { fill: "#fef9c3", text: "#854d0e" },
  BLOCKED: { fill: "#fee2e2", text: "#991b1b" },
  DEPRECATED: { fill: "#fee2e2", text: "#991b1b" },
};

export function componentLabel(entityType: ProductCardEntityType): string {
  return entityType.replace(/_/g, " ");
}

export function ProductCardBody({
  entityType,
  snapshot,
  width,
  height,
}: {
  entityType: ProductCardEntityType;
  snapshot: ProductCardSnapshot;
  width: number;
  height: number;
}): JSX.Element {
  const accent = ACCENTS[entityType];
  const statusStyle = snapshot.status
    ? (STATUS_STYLES[snapshot.status.toUpperCase().replace(/\s+/g, "_")] ?? {
        fill: "#e5e7eb",
        text: "#374151",
      })
    : null;
  const chipWidth = snapshot.status ? snapshot.status.length * 7 + 14 : 0;
  const hasEvidence = snapshot.version !== undefined || (snapshot.linkedCount ?? 0) > 0;

  return (
    <g pointerEvents="none">
      <rect
        width={width}
        height={height}
        rx={8}
        fill="var(--background)"
        stroke="var(--border)"
        strokeWidth={1.5}
      />
      <rect width={width} height={26} rx={8} fill={accent} opacity={0.16} />
      <rect x={0} y={18} width={width} height={8} fill={accent} opacity={0.16} />
      <text x={10} y={17} fontSize={11} fontWeight={700} fill={accent}>
        {componentLabel(entityType)}
      </text>
      <circle
        cx={width - 14}
        cy={13}
        r={5}
        fill={hasEvidence ? accent : "none"}
        stroke={accent}
        strokeWidth={1.5}
        aria-label={hasEvidence ? "Has evidence" : "No evidence yet"}
      />
      <TextLines
        text={snapshot.title}
        x={10}
        y={48}
        fontSize={14}
        maxChars={Math.max(8, Math.floor(width / 9.5))}
        fill="var(--foreground)"
      />
      {snapshot.owner ? (
        <text x={10} y={height - 42} fontSize={11} fill="var(--muted)">
          {snapshot.owner}
        </text>
      ) : null}
      <text x={10} y={height - 10} fontSize={11} fill="var(--muted)">
        {snapshot.priority ? `Priority ${snapshot.priority}` : ""}
      </text>
      {statusStyle && snapshot.status ? (
        <>
          <rect
            x={width - chipWidth - 10}
            y={height - 24}
            width={chipWidth}
            height={16}
            rx={8}
            fill={statusStyle.fill}
          />
          <text
            x={width - chipWidth / 2 - 10}
            y={height - 12}
            fontSize={10}
            fontWeight={600}
            fill={statusStyle.text}
            textAnchor="middle"
          >
            {snapshot.status}
          </text>
        </>
      ) : null}
      {snapshot.linkedCount !== undefined ? (
        <text x={width - 24} y={17} fontSize={10} fill="var(--muted)" textAnchor="end">
          {snapshot.linkedCount} linked
        </text>
      ) : null}
    </g>
  );
}
