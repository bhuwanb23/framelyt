"use client";

import { useCallback, useEffect, useState } from "react";

/** 3.1.3: favorites are a browser preference only, kept in localStorage. */
const KEY_PREFIX = "framelyt-explorer-favorites:";

export type FavoriteRef = { kind: "artifact" | "entity"; id: string };

export function favoriteKey(ref: FavoriteRef): string {
  return `${ref.kind}:${ref.id}`;
}

export function useExplorerFavorites(projectId: string) {
  const [favorites, setFavorites] = useState<string[]>([]);

  useEffect(() => {
    if (!projectId) return;
    try {
      const raw = window.localStorage.getItem(KEY_PREFIX + projectId);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      setFavorites(Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : []);
    } catch {
      setFavorites([]);
    }
  }, [projectId]);

  const toggle = useCallback(
    (ref: FavoriteRef) => {
      if (!projectId) return;
      const key = favoriteKey(ref);
      setFavorites((prev) => {
        const next = prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key];
        try {
          window.localStorage.setItem(KEY_PREFIX + projectId, JSON.stringify(next));
        } catch {
          // Storage full or blocked. The in-memory list still works.
        }
        return next;
      });
    },
    [projectId],
  );

  const has = useCallback((ref: FavoriteRef) => favorites.includes(favoriteKey(ref)), [favorites]);

  return { favorites, has, toggle };
}
