"use client";

import type { JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { openEntityInGraph, type OpenGraphIde } from "./open-in-graph";

/**
 * Stage 3.12.20: shared cross-studio entry point. Renders nothing when the
 * surface has no canonical entity id yet (drafts, unlinked elements).
 * `ide` may be passed by surfaces that already hold the context; otherwise
 * the button reads it directly (all studios render inside the IDE shell).
 */
export function OpenInGraphButton({
  entityId,
  from,
  label = "Show in graph",
  testId,
  ide: ideProp,
  className = "rounded-lg border border-outline-variant px-1.5 py-0.5 text-[11px] hover:bg-surface-container",
}: {
  entityId?: string | null;
  from: string;
  label?: string;
  testId?: string;
  ide?: OpenGraphIde;
  className?: string;
}): JSX.Element | null {
  const ctxIde = useIde();
  if (!entityId) return null;
  const ide = ideProp ?? ctxIde;
  return (
    <button
      type="button"
      data-testid={testId}
      className={className}
      style={{ borderColor: "var(--outline-variant)" }}
      aria-label={`${label} (from ${from})`}
      title={`${label} (from ${from})`}
      onClick={() => openEntityInGraph(ide, entityId, from)}
    >
      {label}
    </button>
  );
}
