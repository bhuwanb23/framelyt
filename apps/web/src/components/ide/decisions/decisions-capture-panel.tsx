"use client";

import { useState } from "react";
import type { DecisionCaptureSource, ExtractedDecisionCandidate } from "@onesource/shared";
import { confirmDecisionCapture, extractDecisions } from "../../../lib/api/decisions";

/**
 * Stage 3.11.4: capture panel — pick a source, paste text, extract
 * candidates with classifications, then confirm selected ones into
 * decision drafts (recommendations are skipped server-side with
 * reasons, never silently promoted).
 */

const SOURCES: Array<{ value: DecisionCaptureSource; label: string }> = [
  { value: "MEETING_NOTES", label: "Meeting notes" },
  { value: "AI_CONVERSATION", label: "AI conversation" },
  { value: "PRD", label: "PRD" },
  { value: "RESEARCH_REPORT", label: "Research report" },
  { value: "REQUIREMENT_REVIEW", label: "Requirements review" },
  { value: "ROADMAP_PLANNING", label: "Roadmap planning" },
  { value: "SPRINT_REVIEW", label: "Sprint review" },
  { value: "CANVAS_DISCUSSION", label: "Canvas discussion" },
  { value: "MANUAL_INPUT", label: "Manual input" },
];

const sectionStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};
const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  width: "100%",
  background: "transparent",
  color: "inherit",
};
const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 13,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
  alignSelf: "flex-start",
};
const labelStyle: React.CSSProperties = { fontSize: 12, color: "var(--on-surface-variant)" };

export function DecisionsCapturePanel({
  projectId,
  onChanged,
}: {
  projectId: string | null;
  onChanged: () => void | Promise<void>;
}) {
  const [source, setSource] = useState<DecisionCaptureSource>("MEETING_NOTES");
  const [sourceText, setSourceText] = useState("");
  const [sourceRef, setSourceRef] = useState("");
  const [candidates, setCandidates] = useState<ExtractedDecisionCandidate[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  if (!projectId) return null;

  const extract = async () => {
    try {
      const out = await extractDecisions(projectId, {
        source,
        sourceText: sourceText.trim(),
        sourceRef: sourceRef.trim() || undefined,
      });
      setCandidates(out.candidates);
      setSelected(new Set(out.candidates.map((_, i) => i)));
      setResult(
        `Extracted ${out.candidates.length} candidate(s). Review classifications before confirming.`,
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Extraction failed");
      setResult("");
    }
  };

  const confirm = async () => {
    try {
      const chosen = candidates.filter((_, i) => selected.has(i));
      if (chosen.length === 0) {
        setResult("Select at least one candidate.");
        return;
      }
      const res = await confirmDecisionCapture(projectId, {
        source,
        sourceRef: sourceRef.trim() || undefined,
        candidates: chosen,
      });
      setResult(
        `Created ${res.created.length} decision draft(s); skipped ${res.skipped.length}.` +
          (res.skipped.length > 0
            ? ` Skipped: ${res.skipped.map((s) => `${s.title} (${s.classification})`).join("; ")}`
            : ""),
      );
      setError("");
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confirm failed");
    }
  };

  return (
    <section aria-label="Decision capture" style={sectionStyle}>
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        Capture decisions from source text
      </h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)", margin: 0 }}>
          {error}
        </p>
      ) : null}
      <label style={labelStyle} htmlFor="dec-capture-source">
        Source
      </label>
      <select
        id="dec-capture-source"
        aria-label="Capture source"
        style={inputStyle}
        value={source}
        onChange={(e) => setSource(e.target.value as DecisionCaptureSource)}
      >
        {SOURCES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <label style={labelStyle} htmlFor="dec-capture-ref">
        Source reference (optional)
      </label>
      <input
        id="dec-capture-ref"
        aria-label="Capture source reference"
        style={inputStyle}
        value={sourceRef}
        onChange={(e) => setSourceRef(e.target.value)}
        placeholder="e.g. CRM planning notes, 2026-01-05"
      />
      <label style={labelStyle} htmlFor="dec-capture-text">
        Source text
      </label>
      <textarea
        id="dec-capture-text"
        aria-label="Capture source text"
        style={inputStyle}
        rows={5}
        value={sourceText}
        onChange={(e) => setSourceText(e.target.value)}
        placeholder="Paste meeting notes, a PRD excerpt, or discussion text…"
      />
      <button type="button" style={btnStyle} onClick={() => void extract()}>
        Extract candidates
      </button>

      {candidates.length > 0 ? (
        <div className="flex flex-col gap-2">
          {candidates.map((c, i) => (
            <label
              key={`${c.title}-${i}`}
              className="text-sm flex gap-2"
              style={{ alignItems: "flex-start" }}
            >
              <input
                type="checkbox"
                aria-label={`Capture candidate ${c.title}`}
                checked={selected.has(i)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(i);
                  else next.delete(i);
                  setSelected(next);
                }}
              />
              <span>
                <strong>{c.title}</strong> · {c.classification}
                {c.confidence !== undefined ? ` · ${(c.confidence * 100).toFixed(0)}%` : ""}
                <br />
                <span style={labelStyle}>{c.choice}</span>
              </span>
            </label>
          ))}
          <button type="button" style={btnStyle} onClick={() => void confirm()}>
            Confirm selected candidates
          </button>
        </div>
      ) : null}
      {result ? (
        <p className="text-sm" style={{ ...labelStyle, margin: 0 }}>
          {result}
        </p>
      ) : null}
    </section>
  );
}
