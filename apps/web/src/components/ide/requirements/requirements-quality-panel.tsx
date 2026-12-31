"use client";

import { useEffect, useState } from "react";
import type { RequirementDto, RequirementQualityAnalysis } from "@onesource/shared";
import {
  listQualityAnalyses,
  resolveQualityFinding,
  runQualityAnalysis,
} from "@/lib/api/requirements";

interface Props {
  requirement: RequirementDto | null;
}

/**
 * Stage 3.8.9 quality intelligence: deterministic checks merged with AI
 * critique (findings are candidates, never verdicts). Resolution is tracked
 * per finding on the persisted analysis.
 */
export function RequirementsQualityPanel({ requirement }: Props) {
  const [analysis, setAnalysis] = useState<RequirementQualityAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reqId = requirement?.id;
  useEffect(() => {
    if (!reqId) {
      setAnalysis(null);
      return;
    }
    let cancelled = false;
    listQualityAnalyses(reqId)
      .then((rows) => {
        if (!cancelled) setAnalysis(rows[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setAnalysis(null);
      });
    return () => {
      cancelled = true;
    };
  }, [reqId]);

  async function run() {
    if (!requirement) return;
    setBusy(true);
    setError(null);
    try {
      setAnalysis(await runQualityAnalysis(requirement.id));
    } catch {
      setError("Quality analysis failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleFinding(findingId: string, resolved: boolean) {
    if (!requirement || !analysis) return;
    setError(null);
    try {
      setAnalysis(await resolveQualityFinding(requirement.id, analysis.id, findingId, resolved));
    } catch {
      setError("Could not update the finding. Try again.");
    }
  }

  return (
    <div aria-label="Quality analysis" className="flex flex-col gap-2 border-t pt-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">Quality analysis</h3>
        <button
          type="button"
          className="rounded border px-2.5 py-1 text-xs"
          disabled={busy || !requirement}
          onClick={() => void run()}
        >
          {busy ? "Analyzing…" : "Run quality analysis"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      ) : null}
      {!requirement ? (
        <p className="text-xs text-on-surface-variant">
          Select a requirement to analyze its quality.
        </p>
      ) : !analysis ? (
        <p className="text-xs text-on-surface-variant">
          No quality analysis yet for this requirement.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-on-surface-variant">
            {analysis.summary} ({analysis.deterministicCount} deterministic, {analysis.aiCount} AI
            findings)
          </p>
          <ul className="flex flex-col gap-1.5">
            {analysis.findings.map((f) => (
              <li key={f.id} className="rounded border px-2.5 py-1.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{f.title}</span>
                  <span className="text-xs text-on-surface-variant">
                    {f.dimension} · {f.severity} · {f.source}
                  </span>
                  <span className="text-xs">{f.status}</span>
                  {f.status === "OPEN" ? (
                    <button
                      type="button"
                      className="rounded border px-1.5 text-xs"
                      aria-label={`Resolve finding ${f.title}`}
                      onClick={() => void toggleFinding(f.id, true)}
                    >
                      Resolve
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="rounded border px-1.5 text-xs"
                      aria-label={`Reopen finding ${f.title}`}
                      onClick={() => void toggleFinding(f.id, false)}
                    >
                      Reopen
                    </button>
                  )}
                </div>
                <p className="text-xs text-on-surface-variant">{f.detail}</p>
                {f.suggestion ? <p className="text-xs">Suggestion: {f.suggestion}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
