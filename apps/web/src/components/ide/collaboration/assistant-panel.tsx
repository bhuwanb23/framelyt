"use client";

import { useState, type JSX } from "react";
import type { AssistantSummary, AssistantSummaryKind } from "@onesource/shared";
import {
  cancelSharedAgentRun,
  listSharedAgentRuns,
  summarizeCollaboration,
  takeoverAgentRun,
} from "@/lib/api/collaboration";
import type { SharedAgentRunDto } from "@onesource/shared";

// Stage 3.15.17–3.15.18: deterministic assistant presets + shared
// agent run visibility/takeover. Summaries are read-only projections
// of recorded data; nothing here can approve or fabricate outcomes.

const PRESETS: { kind: AssistantSummaryKind; label: string }[] = [
  { kind: "discussion", label: "Summarize discussion" },
  { kind: "unresolved", label: "Unresolved questions" },
  { kind: "pending-approvals", label: "Pending approvals" },
  { kind: "changes", label: "Changes (7d)" },
  { kind: "handoff", label: "Handoff notes" },
];

export function AssistantPanel({ workspaceId }: { workspaceId: string }): JSX.Element {
  const [summary, setSummary] = useState<AssistantSummary | null>(null);
  const [runs, setRuns] = useState<SharedAgentRunDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(kind: AssistantSummaryKind): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      setSummary(await summarizeCollaboration(workspaceId, { kind }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Summary failed");
    } finally {
      setBusy(false);
    }
  }

  async function loadRuns(): Promise<void> {
    setError(null);
    try {
      setRuns(await listSharedAgentRuns(workspaceId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load agent runs");
    }
  }

  async function act(runId: string, action: "takeover" | "cancel"): Promise<void> {
    setError(null);
    try {
      if (action === "takeover") await takeoverAgentRun(workspaceId, runId);
      else await cancelSharedAgentRun(workspaceId, runId);
      await loadRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  }

  return (
    <div data-testid="assistant-panel" className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">
        {PRESETS.map((p) => (
          <button
            key={p.kind}
            type="button"
            data-testid="assistant-preset"
            data-kind={p.kind}
            className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs"
            disabled={busy || !workspaceId}
            onClick={() => void run(p.kind)}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          data-testid="agent-runs-load"
          className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs"
          disabled={!workspaceId}
          onClick={() => void loadRuns()}
        >
          Agent runs
        </button>
      </div>
      {error ? (
        <p data-testid="assistant-error" className="text-xs text-error">
          {error}
        </p>
      ) : null}
      {summary ? (
        <div
          data-testid="assistant-summary"
          data-kind={summary.kind}
          className="flex flex-col gap-2 text-xs"
        >
          {summary.sections.map((section) => (
            <div key={section.title}>
              <p className="font-medium">{section.title}</p>
              {section.items.length === 0 ? (
                <p style={{ color: "var(--on-surface-variant)" }}>Nothing recorded.</p>
              ) : (
                <ul className="list-none">
                  {section.items.map((item, i) => (
                    <li key={i} data-testid="assistant-summary-item">
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      ) : null}
      {runs.length > 0 ? (
        <ul data-testid="agent-runs-list" className="flex flex-col gap-1 text-xs">
          {runs.map((run) => (
            <li
              key={run.id}
              data-testid="agent-run-item"
              data-run-id={run.id}
              data-state={run.state}
              className="rounded-lg border border-outline-variant p-2"
              style={{ borderColor: "var(--outline-variant)" }}
            >
              <div>
                <span className="font-medium">{run.state}</span> · {run.modelName} · by{" "}
                {run.authorizingUserName ?? run.authorizingUserId.slice(0, 8)}
              </div>
              <p style={{ color: "var(--on-surface-variant)" }}>{run.prompt.slice(0, 120)}</p>
              {run.takenOverAt ? <p data-testid="agent-run-taken-over">Taken over</p> : null}
              <div className="mt-1 flex gap-1">
                <button
                  type="button"
                  data-testid="agent-run-takeover"
                  className="rounded-lg border border-outline-variant px-2 py-0.5"
                  onClick={() => void act(run.id, "takeover")}
                >
                  Take over
                </button>
                <button
                  type="button"
                  data-testid="agent-run-cancel"
                  className="rounded-lg border border-outline-variant px-2 py-0.5"
                  onClick={() => void act(run.id, "cancel")}
                >
                  Cancel
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
