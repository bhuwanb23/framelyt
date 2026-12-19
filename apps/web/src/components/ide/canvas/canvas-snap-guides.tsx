"use client";

import type { JSX } from "react";
import type { SnapGuide } from "@onesource/shared";

/**
 * 3.6.20 alignment-guide overlay shared by both viewports: magenta
 * world-space lines at the snapped coordinates, spanning the
 * document bounds. Rendered inside the viewport transform group.
 */

export function SnapGuideLines({
  guides,
  bounds,
}: {
  guides: SnapGuide[];
  bounds: { x: number; y: number; width: number; height: number };
}): JSX.Element | null {
  if (guides.length === 0) return null;
  const pad = 24;
  return (
    <g pointerEvents="none" aria-hidden="true">
      {guides.map((guide, index) =>
        guide.axis === "x" ? (
          <line
            key={`${guide.axis}-${guide.at}-${index}`}
            x1={guide.at}
            y1={bounds.y - pad}
            x2={guide.at}
            y2={bounds.y + bounds.height + pad}
            stroke="#db2777"
            strokeWidth={1}
            strokeDasharray="6 4"
          />
        ) : (
          <line
            key={`${guide.axis}-${guide.at}-${index}`}
            x1={bounds.x - pad}
            y1={guide.at}
            x2={bounds.x + bounds.width + pad}
            y2={guide.at}
            stroke="#db2777"
            strokeWidth={1}
            strokeDasharray="6 4"
          />
        ),
      )}
    </g>
  );
}
