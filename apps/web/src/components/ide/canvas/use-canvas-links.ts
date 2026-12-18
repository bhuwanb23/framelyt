"use client";

import { useEffect, useState, type MutableRefObject } from "react";
import type { CanvasLinkDto } from "@onesource/shared";
import { getCanvasLinks } from "@/lib/api/canvas";

/**
 * 3.6.11/3.6.12: resolved Product Brain links for the studio.
 * Refetches on load and after each saved revision so stale/broken
 * state tracks entity changes without polling.
 */
export function useCanvasLinks(
  canvasId: string | null,
  loaded: boolean,
  revision: number,
): CanvasLinkDto[] {
  const [links, setLinks] = useState<CanvasLinkDto[]>([]);

  useEffect(() => {
    if (!loaded || !canvasId) return;
    let cancelled = false;
    getCanvasLinks(canvasId)
      .then((rows) => {
        if (!cancelled) setLinks(rows);
      })
      .catch(() => {
        if (!cancelled) setLinks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [loaded, canvasId, revision]);

  return links;
}
