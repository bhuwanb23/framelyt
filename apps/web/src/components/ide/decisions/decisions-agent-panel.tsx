"use client";

import { useState } from "react";
import {
  DECISIONS_AGENT_MODE_VALUES,
  DECISIONS_AGENT_TOOL_VALUES,
  type DecisionsAgentInvokeRequest,
  type DecisionsAgentMode,
  type DecisionsAgentTool,
} from "@onesource/shared";
import { invokeDecisionsAgent } from "../../../lib/api/decisions";

function buildInput(
  tool: DecisionsAgentTool,
  primary: string,
  secondary: string,
): Record<string, unknown> {
  switch (tool) {
    case "decision.search":
      return primary ? { query: primary } : {};
    case "decision.create_draft":
      return { title: primary, question: secondary || primary, choice: "TBD (agent draft)" };
    case "decision.propose_change":
      return { decisionId: primary, title: secondary || "Agent change proposal" };
    case "change.create_request":
      return { title: primary, reason: secondary || undefined };
    case "change.analyze_impact":
    case "change.generate_operations":
      return { changeRequestId: primary, ...(secondary ? { hint: secondary } : {}) };
    case "change.simulate":
      return { changeRequestId: primary };
    case "change.submit_review":
      return {
        changeRequestId: primary,
        expectedVersion: Number.parseInt(secondary || "1", 10),
      };
    case "change.get_status":
      return { changeRequestId: primary };
    default:
      return { decisionId: primary };
  }
}

export function DecisionsAgentPanel({ projectId }: { projectId: string }) {
  const [tool, setTool] = useState<DecisionsAgentTool>("decision.search");
  const [mode, setMode] = useState<DecisionsAgentMode>("ASK");
  const [primary, setPrimary] = useState("");
  const [secondary, setSecondary] = useState("");
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError("");
    setSummary("");
    try {
      const body: DecisionsAgentInvokeRequest = {
        tool,
        mode,
        input: buildInput(tool, primary.trim(), secondary.trim()),
      };
      const res = await invokeDecisionsAgent(projectId, body);
      setSummary(`${res.summary}${res.applied ? " (applied as draft/artifact)" : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Agent call failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Decisions agent" className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Decisions agent</h3>
        <p className="text-xs text-muted-foreground">
          Mode-gated tools for analysis and drafts. The agent can never approve or apply a change —
          governance stays human.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs">
          Tool
          <select
            aria-label="Agent tool"
            value={tool}
            onChange={(e) => setTool(e.target.value as DecisionsAgentTool)}
            className="rounded-md border px-2 py-1.5 text-sm"
          >
            {DECISIONS_AGENT_TOOL_VALUES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Mode
          <select
            aria-label="Agent mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as DecisionsAgentMode)}
            className="rounded-md border px-2 py-1.5 text-sm"
          >
            {DECISIONS_AGENT_MODE_VALUES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Main input
          <input
            aria-label="Agent main input"
            value={primary}
            onChange={(e) => setPrimary(e.target.value)}
            placeholder="query / decisionId / changeRequestId"
            className="w-64 rounded-md border px-2 py-1.5 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Secondary
          <input
            aria-label="Agent secondary input"
            value={secondary}
            onChange={(e) => setSecondary(e.target.value)}
            placeholder="optional text / expectedVersion"
            className="w-52 rounded-md border px-2 py-1.5 text-sm"
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
        >
          Run tool
        </button>
      </div>
      {summary ? <p className="text-sm">{summary}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </section>
  );
}
