"use client";

import { useState, type JSX } from "react";
import type { AnalyticsAgentAnswer, MetricDto } from "@onesource/shared";
import { askAnalyticsAgent } from "@/lib/api/analytics";

/**
 * Stage 3.14.17: AI analytics agent panel. Questions run
 * permission-scoped analytics tools server-side; the answer
 * shown is composed only from tool evidence (any LLM phrasing
 * must pass numeric grounding + causal-claim verification).
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function AgentPanel({ projectId, metric }: Props): JSX.Element {
  const [question, setQuestion] = useState("Why did activation change? Show the trend.");
  const [result, setResult] = useState<AnalyticsAgentAnswer | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleAsk(): Promise<void> {
    if (!question.trim()) return;
    setBusy(true);
    setError("");
    try {
      const outcome = await askAnalyticsAgent(projectId, {
        question: question.trim(),
        ...(metric ? { metricId: metric.id } : {}),
      });
      setResult(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Agent run failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="AI analytics agent" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Ask the analytics agent</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Answers are built from actual tool results over the selected metric — every number traces to
        evidence below. Correlations are reported as correlations, never as causes.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <label className={labelClass}>
        Question
        <input
          aria-label="Analytics question"
          className={inputClass}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Why did activation decrease last week?"
        />
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleAsk()}
        className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
      >
        Ask agent
      </button>

      {result ? (
        <div aria-label="Agent answer" className="flex flex-col gap-1 text-sm">
          <p>{result.answer}</p>
          <ul aria-label="Agent evidence">
            {result.evidence.map((e, i) => (
              <li key={`${e.tool}-${i}`}>
                <span className="font-medium">{e.tool}</span>: {e.summary}
              </li>
            ))}
          </ul>
          {result.limitations.map((l) => (
            <p key={l} className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              {l}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
