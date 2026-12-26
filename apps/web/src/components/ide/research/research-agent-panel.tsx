"use client";

import type { JSX } from "react";
import type { ResearchSessionDetail } from "@onesource/shared";

// Split from research-workspace.tsx by the Validation & Refactor Sweep
// (S3b, doc 180): JSX moved verbatim; counts replace array props.
export interface ResearchAgentPanelProps {
  active: ResearchSessionDetail | null;
  sourceCount: number;
  findingCount: number;
  runCount: number;
  followUps: string[];
}

export function ResearchAgentPanel({
  active,
  sourceCount,
  findingCount,
  runCount,
  followUps,
}: ResearchAgentPanelProps): JSX.Element {
  return (
    <aside
      aria-label="Research agent"
      className="min-h-0 overflow-y-auto rounded border p-2 xl:col-auto"
      style={{ borderColor: "var(--border)" }}
    >
      <h3 className="text-xs font-semibold tracking-wide">RESEARCH AGENT</h3>
      {!active ? (
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          The research agent panel shows the active investigation, progress, and follow-up
          questions.
        </p>
      ) : (
        <div className="mt-1 space-y-2 text-xs">
          <div className="rounded border p-2" style={{ borderColor: "var(--border)" }}>
            <p className="font-medium">Active investigation</p>
            <p className="mt-1">{active.title}</p>
            <p className="mt-1" style={{ color: "var(--muted)" }}>
              Status: {active.status}
            </p>
            <p style={{ color: "var(--muted)" }}>
              Sources {sourceCount}/{active.limits.maxSources} · Findings {findingCount}/
              {active.limits.maxFindings} · Runs {runCount}
            </p>
          </div>
          <div className="rounded border p-2" style={{ borderColor: "var(--border)" }}>
            <p className="font-medium">Tool activity</p>
            <p className="mt-1" style={{ color: "var(--muted)" }}>
              Autonomous research execution arrives in 3.5.8. Plans name the registered tools each
              step needs.
            </p>
            {active.latestPlan ? (
              <ul className="mt-1 list-disc pl-4">
                {active.latestPlan.steps.map((step) => (
                  <li key={step.id}>
                    {step.objective} — {step.requiredTools.join(", ")}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="rounded border p-2" style={{ borderColor: "var(--border)" }}>
            <p className="font-medium">Follow-up questions (suggested)</p>
            {followUps.length === 0 ? (
              <p className="mt-1" style={{ color: "var(--muted)" }}>
                No open follow-ups yet. Missing scopes and unverified findings appear here.
              </p>
            ) : (
              <ul className="mt-1 list-disc pl-4">
                {followUps.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
