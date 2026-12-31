"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DecisionDto, DecisionEvidenceDto } from "@onesource/shared";
import {
  createDecisionEvidence,
  deleteDecisionEvidence,
  getDecisionProvenance,
  listDecisionEvidence,
} from "../../../lib/api/decisions";

/**
 * Stage 3.11.8 evidence & rationale panel: supporting/opposing/
 * context evidence CRUD-lite (add/list/remove), rationale
 * completeness read-out, and provenance trace summary. Resets on
 * selection change via prevIdRef (parent-reload race guard).
 */

const KINDS = [
  "RESEARCH",
  "CUSTOMER_FEEDBACK",
  "TECHNICAL_FINDING",
  "PRODUCT_METRIC",
  "ASSUMPTION",
  "OTHER",
] as const;
const STANCES = ["SUPPORTING", "OPPOSING", "CONTEXT"] as const;

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  background: "transparent",
  color: "inherit",
  fontSize: 14,
  width: "100%",
};

const sectionStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

export function DecisionsEvidencePanel({
  decision,
  onChanged,
}: {
  decision: DecisionDto | null;
  onChanged: () => Promise<void>;
}) {
  const [evidence, setEvidence] = useState<DecisionEvidenceDto[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [completeCount, setCompleteCount] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("RESEARCH");
  const [stance, setStance] = useState<(typeof STANCES)[number]>("SUPPORTING");
  const [summary, setSummary] = useState("");
  const [error, setError] = useState<string | null>(null);
  const prevIdRef = useRef<string | null>(null);

  const load = useCallback(async (id: string) => {
    try {
      const [rows, prov] = await Promise.all([listDecisionEvidence(id), getDecisionProvenance(id)]);
      setEvidence(rows);
      setMissing(prov.rationaleCompleteness.missingSections);
      setCompleteCount(prov.rationaleCompleteness.completeCount);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load evidence");
    }
  }, []);

  useEffect(() => {
    const id = decision?.id ?? null;
    if (prevIdRef.current !== id) {
      prevIdRef.current = id;
      setEvidence([]);
      setMissing([]);
      setCompleteCount(null);
      setTitle("");
      setSummary("");
      setError(null);
    }
    if (id) void load(id);
  }, [decision, load]);

  const add = async () => {
    if (!decision || !title.trim()) return;
    try {
      await createDecisionEvidence(decision.id, {
        title: title.trim(),
        kind,
        stance,
        summary: summary.trim() || undefined,
      });
      setTitle("");
      setSummary("");
      setError(null);
      await load(decision.id);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add evidence");
    }
  };

  const remove = async (evidenceId: string) => {
    if (!decision) return;
    try {
      await deleteDecisionEvidence(decision.id, evidenceId);
      await load(decision.id);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to remove evidence");
    }
  };

  if (!decision) return null;

  return (
    <section aria-label="Decision evidence" style={sectionStyle}>
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        Evidence &amp; rationale — {decision.decisionKey ?? decision.title}
      </h4>
      {completeCount !== null ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
          Rationale completeness: {completeCount}/6 sections
          {missing.length > 0 ? ` · missing: ${missing.join(", ")}` : " · complete"}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)", margin: 0 }}>
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1" style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {evidence.map((ev) => (
          <li key={ev.id} className="flex items-center gap-2">
            <span className="text-sm">
              [{ev.stance}] {ev.title}{" "}
              <span style={{ color: "var(--on-surface-variant)" }}>({ev.kind})</span>
              {ev.summary ? ` — ${ev.summary}` : ""}
            </span>
            <button
              type="button"
              aria-label={`Remove evidence ${ev.title}`}
              className="text-sm"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--error)",
                cursor: "pointer",
                padding: 0,
              }}
              onClick={() => void remove(ev.id)}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {evidence.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
          No evidence recorded yet.
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <input
          aria-label="Evidence title"
          style={inputStyle}
          placeholder="Evidence title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <select
          aria-label="Evidence kind"
          style={inputStyle}
          value={kind}
          onChange={(e) => setKind(e.target.value as (typeof KINDS)[number])}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <select
          aria-label="Evidence stance"
          style={inputStyle}
          value={stance}
          onChange={(e) => setStance(e.target.value as (typeof STANCES)[number])}
        >
          {STANCES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input
          aria-label="Evidence summary"
          style={inputStyle}
          placeholder="Summary (optional)"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
        <button
          type="button"
          disabled={!title.trim()}
          onClick={() => void add()}
          style={{
            ...inputStyle,
            width: "auto",
            alignSelf: "flex-start",
            cursor: "pointer",
            opacity: title.trim() ? 1 : 0.55,
          }}
        >
          Add evidence
        </button>
      </div>
    </section>
  );
}
