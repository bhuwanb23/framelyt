"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { DeckSourceIndexEntry, SlideReferenceDto } from "@onesource/shared";
import {
  addSlideReference,
  getDeckSourceIndex,
  listSlideReferences,
  removeSlideReference,
} from "@/lib/api/presentations";

/**
 * Stage 3.13.12: slide evidence panel (inspector).
 *
 * Lists the selected slide's references resolved against live
 * Product Brain entities — title, captured/current versions, and a
 * stale badge when the source moved since capture — plus attach/
 * detach controls and the deck-level source index. Attach is
 * grounded server-side (unknown ids and type mismatches are
 * rejected); the panel surfaces those errors inline.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  width: "100%",
  background: "transparent",
  color: "inherit",
};

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

interface EvidencePanelProps {
  deckId: string;
  slideId: string;
  slideVersion: number;
  disabled?: boolean;
  /** Parent reloads deck/slides after a mutation (version checks). */
  onChanged: () => void;
}

export function EvidencePanel({
  deckId,
  slideId,
  slideVersion,
  disabled,
  onChanged,
}: EvidencePanelProps): JSX.Element {
  const [references, setReferences] = useState<SlideReferenceDto[]>([]);
  const [sources, setSources] = useState<DeckSourceIndexEntry[]>([]);
  const [entityIdInput, setEntityIdInput] = useState("");
  const [entityTypeInput, setEntityTypeInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [refs, index] = await Promise.all([
      listSlideReferences(deckId, slideId),
      getDeckSourceIndex(deckId),
    ]);
    setReferences(refs.references);
    setSources(index.sources);
  }, [deckId, slideId]);

  useEffect(() => {
    let cancelled = false;
    setReferences([]);
    load().catch((err: unknown) => {
      if (!cancelled) setError(errText(err));
    });
    return () => {
      cancelled = true;
    };
  }, [load, slideVersion]);

  const attach = async () => {
    const entityId = entityIdInput.trim();
    if (!entityId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await addSlideReference(deckId, slideId, {
        entityId,
        ...(entityTypeInput.trim() ? { entityType: entityTypeInput.trim() } : {}),
        expectedVersion: slideVersion,
      });
      setEntityIdInput("");
      setEntityTypeInput("");
      onChanged();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const detach = async (entityId: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await removeSlideReference(deckId, slideId, { entityId, expectedVersion: slideVersion });
      onChanged();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Slide evidence" className="flex flex-col gap-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        SLIDE EVIDENCE
      </h3>

      {references.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No evidence attached to this slide yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {references.map((ref) => (
            <li
              key={ref.entityId}
              className="flex items-start justify-between gap-2 rounded border p-2"
              style={{ borderColor: "var(--outline-variant)" }}
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-xs font-medium">{ref.title ?? ref.entityId}</span>
                <span className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
                  {ref.entityType} · captured v{ref.capturedVersion ?? "?"} · current v
                  {ref.currentVersion ?? "?"}
                </span>
                {ref.stale ? (
                  <span
                    data-testid="evidence-stale-badge"
                    className="text-[11px] font-semibold"
                    style={{ color: "#d97706" }}
                  >
                    stale — source changed since capture
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                style={btnStyle}
                disabled={disabled || busy}
                aria-label={`Remove evidence ${ref.entityId}`}
                onClick={() => void detach(ref.entityId)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-1">
        <label className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          Entity id
          <input
            aria-label="Evidence entity id"
            style={inputStyle}
            value={entityIdInput}
            onChange={(e) => setEntityIdInput(e.target.value)}
            placeholder="requirement / decision / roadmap id"
          />
        </label>
        <label className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          Entity type (optional)
          <input
            aria-label="Evidence entity type (optional)"
            style={inputStyle}
            value={entityTypeInput}
            onChange={(e) => setEntityTypeInput(e.target.value)}
            placeholder="REQUIREMENT"
          />
        </label>
        <button
          type="button"
          style={btnStyle}
          disabled={disabled || busy || !entityIdInput.trim()}
          onClick={() => void attach()}
        >
          Attach evidence
        </button>
      </div>

      {error ? (
        <p className="text-xs" style={{ color: "var(--error)" }} role="alert">
          {error}
        </p>
      ) : null}

      <h4
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        DECK SOURCES
      </h4>
      {sources.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No sources across this deck yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {sources.map((source) => (
            <li key={source.entityId} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate">{source.title ?? source.entityId}</span>
              <span style={{ color: "var(--on-surface-variant)" }}>
                {source.entityType} · on {source.slideIds.length} slide
                {source.slideIds.length === 1 ? "" : "s"}
                {source.stale ? " · stale" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
