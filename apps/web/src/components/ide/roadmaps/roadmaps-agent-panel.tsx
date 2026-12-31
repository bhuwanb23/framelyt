"use client";

import { useState } from "react";
import type { RoadmapAgentPlannedCall, RoadmapAgentTool } from "@onesource/shared";
import { planRoadmapAgent, runRoadmapAgentTool } from "@/lib/api/roadmaps";

const TOOLS: RoadmapAgentTool[] = [
  "roadmap.read",
  "roadmap.create_draft",
  "roadmap.add_item",
  "roadmap.propose_update",
  "roadmap.analyze_dependencies",
  "roadmap.calculate_schedule",
  "roadmap.simulate",
  "roadmap.compare_scenarios",
  "roadmap.analyze_risks",
  "roadmap.request_review",
];

/**
 * Stage 3.9.15 agent panel: run registry tools directly with a JSON
 * input, or draft an unexecuted plan from a prompt and run its calls
 * one by one (each still goes through the server-side tool gate).
 */
export function RoadmapsAgentPanel(props: { roadmapId: string | null }) {
  const { roadmapId } = props;
  const [tool, setTool] = useState<RoadmapAgentTool>("roadmap.read");
  const [inputJson, setInputJson] = useState("{}");
  const [prompt, setPrompt] = useState("");
  const [calls, setCalls] = useState<RoadmapAgentPlannedCall[]>([]);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!roadmapId) return null;

  async function runCall(callTool: RoadmapAgentTool, callInput: Record<string, unknown>) {
    if (!roadmapId) return;
    setBusy(true);
    setError(null);
    try {
      const out = await runRoadmapAgentTool(roadmapId, { tool: callTool, input: callInput });
      setResult(JSON.stringify(out, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Agent tool failed");
    } finally {
      setBusy(false);
    }
  }

  async function runSelected() {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(inputJson) as Record<string, unknown>;
    } catch {
      setError("Tool input must be valid JSON");
      return;
    }
    await runCall(tool, parsed);
  }

  async function draftPlan() {
    if (!roadmapId || !prompt.trim()) return;
    setBusy(true);
    setError(null);
    setCalls([]);
    try {
      const plan = await planRoadmapAgent(roadmapId, { prompt: prompt.trim() });
      setCalls(plan.calls);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Plan drafting failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Roadmap agent"
      style={{
        borderTop: "1px solid var(--outline-variant)",
        padding: "12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h3 style={{ margin: 0, fontSize: 14 }}>Agent tools</h3>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12 }}>
          Tool{" "}
          <select
            aria-label="Agent tool"
            value={tool}
            onChange={(e) => setTool(e.target.value as RoadmapAgentTool)}
          >
            {TOOLS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: 12 }}>
          Input (JSON){" "}
          <textarea
            aria-label="Agent tool input"
            value={inputJson}
            onChange={(e) => setInputJson(e.target.value)}
            rows={3}
            cols={42}
          />
        </label>
        <button type="button" onClick={() => void runSelected()} disabled={busy}>
          {busy ? "Running…" : "Run tool"}
        </button>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12 }}>
          Plan prompt{" "}
          <input
            aria-label="Agent plan prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Replan after removing social login"
            size={44}
          />
        </label>
        <button type="button" onClick={() => void draftPlan()} disabled={busy || !prompt.trim()}>
          Draft plan
        </button>
      </div>

      {error ? (
        <p role="alert" style={{ color: "var(--danger, #c00)", margin: 0, fontSize: 12 }}>
          {error}
        </p>
      ) : null}

      {calls.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <strong style={{ fontSize: 12 }}>Drafted calls (not executed)</strong>
          {calls.map((call, index) => (
            <div
              key={index}
              style={{
                border: "1px solid var(--outline-variant)",
                borderRadius: 6,
                padding: "6px 10px",
                display: "flex",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <code style={{ fontSize: 12 }}>{call.tool}</code>
              <span style={{ fontSize: 12, color: "var(--on-surface-variant)" }}>
                {JSON.stringify(call.input)}
              </span>
              {call.rationale ? <span style={{ fontSize: 12 }}>{call.rationale}</span> : null}
              <button
                type="button"
                disabled={busy}
                onClick={() => void runCall(call.tool, call.input)}
              >
                Run call
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {result ? (
        <pre
          aria-label="Agent tool result"
          style={{
            margin: 0,
            fontSize: 11,
            border: "1px solid var(--outline-variant)",
            borderRadius: 6,
            padding: 8,
            maxHeight: 320,
            overflow: "auto",
            whiteSpace: "pre-wrap",
          }}
        >
          {result}
        </pre>
      ) : null}
    </section>
  );
}
