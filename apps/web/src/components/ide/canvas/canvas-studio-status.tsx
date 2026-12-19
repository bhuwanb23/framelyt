"use client";

import type { JSX } from "react";

/**
 * 3.6.8–3.6.12 (extracted from canvas-studio): the studio's status
 * strips — save notice, structured-diagram warnings, and the
 * stale/broken Brain-link bar with its Review affordance.
 */
export function CanvasStudioStatus({
  notice,
  warnings,
  staleCount,
  brokenCount,
  onReviewStale,
}: {
  notice: string | null;
  warnings: string[];
  staleCount: number;
  brokenCount: number;
  onReviewStale: () => void;
}): JSX.Element {
  return (
    <>
      {notice ? (
        <p
          className="border-b px-2 py-1 text-xs"
          role="status"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          {notice}
        </p>
      ) : null}
      {warnings.length > 0 ? (
        <div
          aria-label="Diagram warnings"
          className="border-b px-2 py-1 text-xs"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          ⚠ {warnings.length} diagram warning{warnings.length > 1 ? "s" : ""}: {warnings.join(" ")}
        </div>
      ) : null}
      {staleCount > 0 || brokenCount > 0 ? (
        <div
          aria-label="Stale links"
          className="border-b px-2 py-1 text-xs"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          ⚠ {staleCount} stale link{staleCount === 1 ? "" : "s"}
          {brokenCount > 0 ? `, ${brokenCount} broken` : ""} — linked Product Brain entities
          changed.{" "}
          <button
            type="button"
            aria-label="Review stale links"
            onClick={onReviewStale}
            className="rounded border px-1.5 py-0.5"
            style={{ borderColor: "var(--border)" }}
          >
            Review
          </button>
        </div>
      ) : null}
    </>
  );
}
