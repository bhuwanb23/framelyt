"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { PresentationStaleReport, RefreshProposal, SlideElement } from "@onesource/shared";
import {
  applyPresentationRefresh,
  getPresentationStale,
  requestRefreshProposals,
} from "@/lib/api/presentations";

/**
 * Stage 3.13.17: Living Presentations panel.
 *
 * Shows the stale sweep (slides whose evidence references moved
 * upstream), asks the AI for before/after refresh proposals, and
 * applies only the accepted ones. Proposals never apply
 * themselves — every write is a human decision here.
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

interface LivingPanelProps {
  deckId: string;
  onChanged: () => void;
}

function elementText(el: SlideElement): string {
  if (el.kind === "TEXT") return el.text;
  const title = (el as { title?: unknown }).title;
  return typeof title === "string" && title.trim() ? title : `[${el.kind}]`;
}

export function LivingPanel({ deckId, onChanged }: LivingPanelProps): JSX.Element {
  const [report, setReport] = useState<PresentationStaleReport | null>(null);
  const [proposals, setProposals] = useState<RefreshProposal[]>([]);
  const [acceptedIds, setAcceptedIds] = useState<Set<string>>(new Set());
  const [busyLocal, setBusyLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noticeLocal, setNoticeLocal] = useState<string | null>(null);

  const refreshStale = useCallback(async () => {
    try {
      setReport(await getPresentationStale(deckId));
    } catch {
      // Panel mounts before the deck may be readable; stay silent.
      setReport(null);
    }
  }, [deckId]);

  useEffect(() => {
    setProposals([]);
    setAcceptedIds(new Set());
    setNoticeLocal(null);
    void refreshStale();
  }, [refreshStale]);

  const propose = async () => {
    setBusyLocal(true);
    setError(null);
    setNoticeLocal(null);
    try {
      const result = await requestRefreshProposals(deckId);
      setProposals(result.proposals);
      setAcceptedIds(new Set(result.proposals.map((p) => p.slideId)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const applyAccepted = async () => {
    const accepted = proposals
      .filter((p) => acceptedIds.has(p.slideId))
      .map((p) => ({ slideId: p.slideId, elements: p.after, before: p.before }));
    if (accepted.length === 0) return;
    setBusyLocal(true);
    setError(null);
    try {
      const result = await applyPresentationRefresh(deckId, { accepted });
      setProposals([]);
      setAcceptedIds(new Set());
      setNoticeLocal(`Applied refresh to ${result.appliedSlideIds.length} slide(s).`);
      onChanged();
      await refreshStale();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const toggle = (slideId: string) => {
    setAcceptedIds((prev) => {
      const next = new Set(prev);
      if (next.has(slideId)) next.delete(slideId);
      else next.add(slideId);
      return next;
    });
  };

  const staleCount = report?.staleSlideCount ?? 0;

  return (
    <section aria-label="Living presentations" className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        LIVING PRESENTATION
      </h3>
      {report ? (
        staleCount > 0 ? (
          <p className="text-xs" role="status">
            {staleCount} slide{staleCount === 1 ? "" : "s"} out of date — a cited source changed
            since this deck captured it.
          </p>
        ) : (
          <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            All cited sources are current.
          </p>
        )
      ) : null}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal}
          onClick={() => void refreshStale()}
        >
          Check for stale slides
        </button>
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal || staleCount === 0}
          onClick={() => void propose()}
        >
          Propose refreshes
        </button>
      </div>

      {proposals.map((proposal) => (
        <div key={proposal.slideId} className="flex flex-col gap-1 text-xs">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={`Accept refresh for slide ${proposal.slideId}`}
              checked={acceptedIds.has(proposal.slideId)}
              onChange={() => toggle(proposal.slideId)}
            />
            <span className="font-medium">{proposal.reason}</span>
          </label>
          <ul className="pl-6" style={{ color: "var(--on-surface-variant)" }}>
            {proposal.staleReferences.map((ref) => (
              <li key={ref.entityId}>
                {ref.title ?? ref.entityId}: captured v{ref.capturedVersion ?? "?"} → current v
                {ref.currentVersion ?? "?"}
              </li>
            ))}
          </ul>
          <div className="pl-6">
            <p style={{ color: "#b91c1c" }}>
              <span className="font-medium">Before:</span>{" "}
              {proposal.before.map(elementText).join(" · ") || "(empty)"}
            </p>
            <p style={{ color: "#15803d" }}>
              <span className="font-medium">After:</span>{" "}
              {proposal.after.map(elementText).join(" · ") || "(empty)"}
            </p>
          </div>
        </div>
      ))}

      {proposals.length > 0 ? (
        <div>
          <button
            type="button"
            style={btnStyle}
            disabled={busyLocal || acceptedIds.size === 0}
            onClick={() => void applyAccepted()}
          >
            Apply accepted refreshes
          </button>
        </div>
      ) : null}

      {noticeLocal ? (
        <p className="text-xs" role="status" style={{ color: "#15803d" }}>
          {noticeLocal}
        </p>
      ) : null}
      {error ? (
        <p className="text-xs" role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
