"use client";

import { useState, type JSX } from "react";
import type { PresentationQualityFinding, PresentationQualityReport } from "@onesource/shared";
import { getPresentationQuality, runQualityReview } from "@/lib/api/presentations";

/**
 * Stage 3.13.16: quality panel.
 *
 * Runs the deterministic engine (and optionally the AI critique)
 * and lists findings grouped by severity. Clicking a finding with
 * a slide id jumps the editor to that slide.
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

const SEVERITY_ORDER = ["error", "warning", "info"] as const;
const SEVERITY_COLORS: Record<string, string> = {
  error: "var(--error)",
  warning: "#d97706",
  info: "var(--primary)",
};

interface QualityPanelProps {
  deckId: string;
  onSelectSlide: (slideId: string) => void;
}

export function QualityPanel({ deckId, onSelectSlide }: QualityPanelProps): JSX.Element {
  const [audience, setAudience] = useState("");
  const [report, setReport] = useState<PresentationQualityReport | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (withAi: boolean) => {
    setBusyLocal(true);
    setError(null);
    try {
      const next = withAi
        ? await runQualityReview(deckId, audience.trim() || undefined)
        : await getPresentationQuality(deckId);
      setReport(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const grouped = SEVERITY_ORDER.map((severity) => ({
    severity,
    items: (report?.findings ?? []).filter((f) => f.severity === severity),
  })).filter((group) => group.items.length > 0);

  return (
    <section aria-label="Presentation quality" className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        QUALITY
      </h3>
      <div className="flex gap-1">
        <button type="button" style={btnStyle} disabled={busyLocal} onClick={() => void run(false)}>
          Run quality check
        </button>
        <button type="button" style={btnStyle} disabled={busyLocal} onClick={() => void run(true)}>
          AI critique
        </button>
      </div>
      <label className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
        Audience (AI critique)
        <input
          aria-label="Quality audience"
          style={inputStyle}
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          placeholder="Executives"
        />
      </label>
      {error ? (
        <p className="text-xs" style={{ color: "var(--error)" }} role="alert">
          {error}
        </p>
      ) : null}
      {report ? (
        <div className="flex flex-col gap-2 text-xs">
          <p aria-label="Quality summary">
            {report.summary.errors} errors · {report.summary.warnings} warnings ·{" "}
            {report.summary.infos} info · {report.summary.slidesChecked} slides checked
          </p>
          {grouped.map((group) => (
            <div key={group.severity}>
              <p
                className="font-semibold capitalize"
                style={{ color: SEVERITY_COLORS[group.severity] }}
              >
                {group.severity}
              </p>
              <ul className="flex flex-col gap-1">
                {group.items.map((finding: PresentationQualityFinding) => (
                  <li key={finding.id}>
                    {finding.slideId ? (
                      <button
                        type="button"
                        className="text-left"
                        style={{ color: "inherit", cursor: "pointer" }}
                        onClick={() => finding.slideId && onSelectSlide(finding.slideId)}
                      >
                        <strong>{finding.code}</strong> {finding.message}
                      </button>
                    ) : (
                      <span>
                        <strong>{finding.code}</strong> {finding.message}
                      </span>
                    )}
                    <br />
                    <span style={{ color: "var(--on-surface-variant)" }}>{finding.suggestion}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {report.findings.length === 0 ? <p>No quality findings — deck looks clean.</p> : null}
        </div>
      ) : null}
    </section>
  );
}
