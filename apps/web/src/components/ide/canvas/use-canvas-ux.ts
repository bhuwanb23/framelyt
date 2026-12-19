"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { elementLabel, type CanvasDocument } from "@onesource/shared";

/**
 * 3.6.20 lean UX helpers (extracted from canvas-studio):
 * search-in-canvas match cycling and the `framelyt:canvas-action`
 * command-palette event bridge (3.6.5 save-event pattern, extended
 * to lifecycle dialogs, quick-add, and layout commands).
 */

export interface CanvasActionDetail {
  action: string;
  artifactId?: string;
  layout?: string;
}

export function useCanvasSearch(
  document: CanvasDocument,
  searchText: string,
  onSelect: (ids: string[]) => void,
): { matchCount: number; next: () => void } {
  const query = searchText.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!query) return [] as string[];
    return document.elements
      .filter((el) => elementLabel(el).toLowerCase().includes(query))
      .map((el) => el.id);
  }, [document, query]);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
  }, [query]);
  const next = useCallback(() => {
    if (matches.length === 0) return;
    const current = index % matches.length;
    const id = matches[current];
    if (id) onSelect([id]);
    setIndex(current + 1);
  }, [matches, index, onSelect]);
  return { matchCount: matches.length, next };
}

export function useCanvasActionEvents(
  artifactId: string,
  actions: Record<string, (detail: CanvasActionDetail) => void>,
): void {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<CanvasActionDetail>).detail;
      if (!detail?.action) return;
      if (detail.artifactId && detail.artifactId !== artifactId) return;
      actionsRef.current[detail.action]?.(detail);
    };
    window.addEventListener("framelyt:canvas-action", handler);
    return () => window.removeEventListener("framelyt:canvas-action", handler);
  }, [artifactId]);
}
