"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ChallengeDecisionResult,
  CompareAlternativesOutput,
  DecisionChallengeMode,
  DecisionDto,
  ExplainDecisionResult,
} from "@onesource/shared";
import {
  challengeDecision,
  compareAlternatives,
  createChangeRequest,
  explainDecision,
} from "../../../lib/api/decisions";

/**
 * Stage 3.11.3 shell; 3.11.6 enables "Explain decision" (grounded
 * in the recorded rationale/evidence/history, explicit
 * not-recorded case). Challenge (3.11.9), compare (3.11.7), and
 * change proposal (3.11.12) buttons remain staged.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  background: "transparent",
  color: "inherit",
  fontSize: 14,
  textAlign: "left",
};

function ListBlock({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p
        className="text-xs font-semibold"
        style={{ color: "var(--on-surface-variant)", margin: "4px 0" }}
      >
        {title}
      </p>
      <ul style={{ margin: 0, paddingLeft: 16 }}>
        {items.map((item) => (
          <li key={item} className="text-sm">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DecisionsAssistantPanel({
  decision,
  projectId,
}: {
  decision: DecisionDto | null;
  projectId: string;
}) {
  const [analysis, setAnalysis] = useState<ExplainDecisionResult | null>(null);
  const [comparison, setComparison] = useState<CompareAlternativesOutput | null>(null);
  const [critique, setCritique] = useState<ChallengeDecisionResult | null>(null);
  const [challengeMode, setChallengeMode] = useState<DecisionChallengeMode>("CONSTRUCTIVE");
  const [changeDraft, setChangeDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prevIdRef = useRef<string | null>(null);

  useEffect(() => {
    const id = decision?.id ?? null;
    if (prevIdRef.current !== id) {
      prevIdRef.current = id;
      setAnalysis(null);
      setComparison(null);
      setCritique(null);
      setChangeDraft(null);
      setError(null);
      setBusy(false);
    }
  }, [decision]);

  const explain = async () => {
    if (!decision) return;
    setBusy(true);
    setError(null);
    try {
      setAnalysis(await explainDecision(decision.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to explain decision");
    } finally {
      setBusy(false);
    }
  };

  const compare = async () => {
    if (!decision) return;
    setBusy(true);
    setError(null);
    try {
      setComparison(await compareAlternatives(decision.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to compare alternatives");
    } finally {
      setBusy(false);
    }
  };

  const generateChange = async () => {
    if (!decision || !projectId) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createChangeRequest(projectId, {
        title: `Change from ${decision.decisionKey ?? decision.title}`,
        reason: `Draft generated from decision ${decision.decisionKey ?? decision.id} — refine scope and operations before submitting.`,
        initiatingDecisionId: decision.id,
      });
      setChangeDraft(
        `Draft ${created.changeKey ?? created.id} created: ${created.title} (see Change requests panel).`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate change proposal");
    } finally {
      setBusy(false);
    }
  };

  const challenge = async () => {
    if (!decision) return;
    setBusy(true);
    setError(null);
    try {
      setCritique(await challengeDecision(decision.id, { mode: challengeMode }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to challenge decision");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="AI Decision Assistant"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        minWidth: 220,
      }}
    >
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        AI Decision Assistant
      </h4>
      <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
        {decision
          ? "Explain is grounded in the recorded rationale, evidence, and history."
          : "Select a decision to unlock assistant actions."}
      </p>
      <button
        type="button"
        disabled={!decision || busy}
        onClick={() => void explain()}
        style={{ ...btnStyle, opacity: decision && !busy ? 1 : 0.55 }}
      >
        {busy ? "Explaining…" : "Explain decision"}
      </button>
      <button
        type="button"
        disabled={!decision || busy}
        onClick={() => void compare()}
        style={{ ...btnStyle, opacity: decision && !busy ? 1 : 0.55 }}
      >
        Compare alternatives
      </button>
      <select
        aria-label="Challenge mode"
        style={{ ...btnStyle, width: "100%" }}
        value={challengeMode}
        onChange={(e) => setChallengeMode(e.target.value as DecisionChallengeMode)}
      >
        <option value="CONSTRUCTIVE">Constructive review</option>
        <option value="ADVERSARIAL">Adversarial review</option>
        <option value="TECHNICAL">Technical review</option>
        <option value="CUSTOMER_VALUE">Customer-value review</option>
        <option value="BUSINESS_RISK">Business-risk review</option>
      </select>
      <button
        type="button"
        disabled={!decision || busy}
        onClick={() => void challenge()}
        style={{ ...btnStyle, opacity: decision && !busy ? 1 : 0.55 }}
      >
        Challenge assumptions
      </button>
      <button
        type="button"
        disabled={!decision || !projectId || busy}
        onClick={() => void generateChange()}
        style={{ ...btnStyle, opacity: decision && projectId && !busy ? 1 : 0.55 }}
      >
        Generate change proposal
      </button>
      {changeDraft ? (
        <p
          role="status"
          className="text-sm"
          style={{ color: "var(--on-surface-variant)", margin: 0 }}
        >
          {changeDraft}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)", margin: 0 }}>
          {error}
        </p>
      ) : null}
      {analysis ? (
        <div aria-label="Decision explanation" className="flex flex-col gap-2">
          <p className="text-sm" style={{ margin: 0 }}>
            {analysis.summary}
          </p>
          {analysis.rationaleRecorded ? (
            <ListBlock
              title="Recorded rationale"
              items={analysis.rationaleSummary ? [analysis.rationaleSummary] : []}
            />
          ) : (
            <p
              role="status"
              className="text-sm"
              style={{ color: "var(--on-surface-variant)", margin: 0 }}
            >
              Rationale was not recorded for this decision.
            </p>
          )}
          <ListBlock title="Supporting evidence" items={analysis.supportingEvidence} />
          <ListBlock title="Recorded assumptions" items={analysis.recordedAssumptions} />
          <ListBlock title="Unresolved questions" items={analysis.unresolvedQuestions} />
          <ListBlock title="Affected entities" items={analysis.affectedEntities} />
          <ListBlock title="Historical context" items={analysis.historicalContext} />
          {analysis.strategicAlignment ? (
            <ListBlock title="Strategic alignment" items={[analysis.strategicAlignment]} />
          ) : null}
        </div>
      ) : null}
      {comparison ? (
        <div aria-label="Alternative comparison" className="flex flex-col gap-2">
          <p
            className="text-xs font-semibold"
            style={{ color: "var(--on-surface-variant)", margin: 0 }}
          >
            Alternative trade-offs
          </p>
          <ul style={{ margin: 0, paddingLeft: 16 }}>
            {comparison.alternatives
              .slice()
              .sort(
                (a, b) =>
                  comparison.ranking.indexOf(a.alternativeId) -
                  comparison.ranking.indexOf(b.alternativeId),
              )
              .map((a) => (
                <li key={a.alternativeId} className="text-sm">
                  {a.title} — {a.weightedScore}/10
                  {a.sourceCounts.AI_ASSUMPTION > 0 ? " (includes AI assumptions)" : ""}
                </li>
              ))}
          </ul>
          <p className="text-sm" style={{ margin: 0 }}>
            {comparison.recommendationDraft}
          </p>
        </div>
      ) : null}
      {critique ? (
        <div aria-label="Decision critique" className="flex flex-col gap-2">
          <p
            className="text-xs font-semibold"
            style={{ color: "var(--on-surface-variant)", margin: 0 }}
          >
            Critique ({critique.mode})
          </p>
          <p className="text-sm" style={{ margin: 0 }}>
            {critique.summary}
          </p>
          <ul style={{ margin: 0, paddingLeft: 16 }}>
            {critique.challenges.map((c) => (
              <li key={`${c.dimension}-${c.challenge.slice(0, 24)}`} className="text-sm">
                [{c.severity}] {c.dimension}: {c.challenge}
                {c.suggestedMitigation ? ` (${c.suggestedMitigation})` : ""}
              </li>
            ))}
          </ul>
          {critique.strongestObjection ? (
            <ListBlock title="Strongest objection" items={[critique.strongestObjection]} />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
