"use client";

import { useEffect, useRef, useState } from "react";
import type { DecisionDto, DecisionRevisionDto } from "@onesource/shared";
import { getDecisionHistory, updateDecision } from "../../../lib/api/decisions";

/**
 * Stage 3.11.3: Decision Workbench — detail view + version-checked
 * edit + revision history for the selected decision.
 */

const sectionStyle: React.CSSProperties = {
  border: "1px solid var(--border, #e4e4e7)",
  borderRadius: 8,
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 8,
  flex: 1,
};
const labelStyle: React.CSSProperties = { fontSize: 12, color: "var(--muted)" };
const inputStyle: React.CSSProperties = {
  border: "1px solid var(--border, #e4e4e7)",
  borderRadius: 6,
  padding: "4px 8px",
  width: "100%",
  background: "transparent",
  color: "inherit",
};
const btnStyle: React.CSSProperties = {
  border: "1px solid var(--border, #e4e4e7)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 13,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
  alignSelf: "flex-start",
};

export function DecisionsDetailPanel({
  decision,
  onChanged,
}: {
  decision: DecisionDto | null;
  onChanged: () => void | Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [choice, setChoice] = useState("");
  const [rationale, setRationale] = useState("");
  const [history, setHistory] = useState<DecisionRevisionDto[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const prevIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!decision) return;
    // Reset transient state only when switching decisions; a parent
    // reload after save must not erase the confirmation message.
    const isNewDecision = prevIdRef.current !== decision.id;
    prevIdRef.current = decision.id;
    setTitle(decision.title);
    setQuestion(decision.question);
    setChoice(decision.choice);
    setRationale(decision.rationale);
    if (isNewDecision) {
      setMessage(null);
      setError(null);
    }
    void (async () => {
      try {
        setHistory(await getDecisionHistory(decision.id));
      } catch {
        setHistory([]);
      }
    })();
  }, [decision]);

  if (!decision) {
    return (
      <section aria-label="Decision workbench" style={sectionStyle}>
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Select a decision from the explorer to inspect it here.
        </p>
      </section>
    );
  }

  const save = async () => {
    try {
      const updated = await updateDecision(decision.id, {
        title: title.trim() || undefined,
        question: question.trim() || undefined,
        choice: choice.trim() || undefined,
        rationale: rationale.trim() || undefined,
        expectedVersion: decision.version,
      });
      setMessage(`Saved "${updated.title}" (version ${updated.version})`);
      setError(null);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save decision");
      setMessage(null);
    }
  };

  return (
    <section aria-label="Decision workbench" style={sectionStyle}>
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        {decision.decisionKey ?? "—"} · {decision.title}
      </h4>
      <p className="text-sm" style={{ ...labelStyle, margin: 0 }}>
        {decision.status} · v{decision.version} · {decision.category ?? "uncategorized"}
        {decision.ownerId ? ` · owner ${decision.ownerId}` : ""}
      </p>
      {message ? (
        <p role="status" className="text-sm" style={{ color: "var(--muted)", margin: 0 }}>
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "#dc2626", margin: 0 }}>
          {error}
        </p>
      ) : null}

      <label style={labelStyle} htmlFor="dec-detail-title">
        Title
      </label>
      <input
        id="dec-detail-title"
        aria-label="Decision edit title"
        style={inputStyle}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <label style={labelStyle} htmlFor="dec-detail-question">
        Question
      </label>
      <textarea
        id="dec-detail-question"
        aria-label="Decision edit question"
        style={inputStyle}
        rows={2}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
      />
      <label style={labelStyle} htmlFor="dec-detail-choice">
        Choice
      </label>
      <textarea
        id="dec-detail-choice"
        aria-label="Decision edit choice"
        style={inputStyle}
        rows={2}
        value={choice}
        onChange={(e) => setChoice(e.target.value)}
      />
      <label style={labelStyle} htmlFor="dec-detail-rationale">
        Rationale
      </label>
      <textarea
        id="dec-detail-rationale"
        aria-label="Decision edit rationale"
        style={inputStyle}
        rows={3}
        value={rationale}
        onChange={(e) => setRationale(e.target.value)}
      />

      {decision.assumptions.length > 0 ? (
        <p className="text-sm" style={{ margin: 0 }}>
          <strong>Assumptions:</strong> {decision.assumptions.join("; ")}
        </p>
      ) : null}
      {decision.alternatives.length > 0 ? (
        <div>
          <p className="text-sm" style={{ margin: "0 0 4px" }}>
            <strong>Alternatives</strong>
          </p>
          <ul className="text-sm" style={{ margin: 0, paddingLeft: 18 }}>
            {decision.alternatives.map((a) => (
              <li key={a.id}>
                {a.title}
                {a.id === decision.selectedAlternativeId ? " (selected)" : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <button type="button" style={btnStyle} onClick={() => void save()}>
        Save decision
      </button>

      <h5 className="text-sm font-semibold" style={{ margin: "4px 0 0" }}>
        History
      </h5>
      {history.length === 0 ? (
        <p className="text-sm" style={{ ...labelStyle, margin: 0 }}>
          No revisions yet.
        </p>
      ) : (
        <ul className="text-sm" style={{ margin: 0, paddingLeft: 18 }}>
          {history.map((h) => (
            <li key={h.id}>
              v{h.version} · {h.changeReason ?? "revision"} ·{" "}
              {new Date(h.createdAt).toLocaleString()}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
