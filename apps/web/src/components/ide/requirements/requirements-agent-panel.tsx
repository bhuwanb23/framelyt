"use client";

import { useState } from "react";
import {
  REQUIREMENT_TOOL_NAMES,
  type AgentMode,
  type RequirementDto,
  type RequirementToolCall,
  type RequirementToolName,
  type RequirementToolResult,
} from "@onesource/shared";
import { runRequirementTool } from "@/lib/api/requirements";

const DEP_TYPES = [
  "DEPENDS_ON",
  "BLOCKS",
  "RELATES_TO",
  "CONFLICTS_WITH",
  "REFINES",
  "SUPERSEDES",
  "IMPLEMENTS",
] as const;
const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";

interface Props {
  projectId: string;
  siblings: RequirementDto[];
  onListChanged: () => void;
}

const NEEDS_REQ = new Set<string>([
  "requirement.read",
  "requirement.propose_update",
  "requirement.generate_criteria",
  "requirement.analyze_quality",
  "requirement.get_dependencies",
  "requirement.propose_relationship",
  "requirement.request_review",
]);

/**
 * Stage 3.8.14 agent-tools surface: pick a tool + Ask/Plan/Agent mode and
 * run it. Ask reads only, Plan returns proposals/previews, Agent applies
 * drafts (DRAFT targets only). Every call is audited server-side.
 */
export function RequirementsAgentPanel({ projectId, siblings, onListChanged }: Props) {
  const [tool, setTool] = useState<RequirementToolName>("requirement.search");
  const [mode, setMode] = useState<AgentMode>("ASK");
  const [requirementId, setRequirementId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [query, setQuery] = useState("");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [relType, setRelType] = useState<(typeof DEP_TYPES)[number]>("DEPENDS_ON");
  const [result, setResult] = useState<RequirementToolResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function buildCall(): RequirementToolCall | string {
    switch (tool) {
      case "requirement.search":
        return { tool, mode, input: query.trim() ? { query: query.trim() } : {} };
      case "requirement.read":
      case "requirement.generate_criteria":
      case "requirement.analyze_quality":
      case "requirement.get_dependencies":
        return requirementId
          ? { tool, mode, input: { requirementId } }
          : "Select a requirement first.";
      case "requirement.create_draft":
        return draftTitle.trim() && draftDescription.trim()
          ? {
              tool,
              mode,
              input: { title: draftTitle.trim(), description: draftDescription.trim() },
            }
          : "Draft title and description are required.";
      case "requirement.propose_update":
        return requirementId
          ? { tool, mode, input: { requirementId, title: draftTitle.trim() || undefined } }
          : "Select a requirement first.";
      case "requirement.propose_relationship":
        return requirementId && targetId
          ? { tool, mode, input: { requirementId, targetId, type: relType } }
          : "Select source and target requirements.";
      case "requirement.request_review":
        return requirementId
          ? { tool, mode, input: { requirementId } }
          : "Select a requirement first.";
      case "requirement.detect_duplicates":
      case "requirement.detect_conflicts":
        return { tool, mode, input: {} };
    }
  }

  async function run() {
    const call = buildCall();
    if (typeof call === "string") {
      setError(call);
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await runRequirementTool(projectId, call);
      setResult(r);
      if (r.applied) onListChanged();
    } catch {
      setError("Agent tool call failed — the mode policy may not allow this in the selected mode.");
    } finally {
      setBusy(false);
    }
  }

  const reqOptions = (value: string, set: (v: string) => void, id: string, label: string) => (
    <>
      <label className={labelCls} htmlFor={id}>
        {label}
      </label>
      <select id={id} className={inputCls} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">(select)</option>
        {siblings.map((r) => (
          <option key={r.id} value={r.id}>
            {r.key} {r.title}
          </option>
        ))}
      </select>
    </>
  );

  return (
    <div aria-label="Requirement agent tools" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Agent tools</h3>
      <p className="text-xs text-muted-foreground">
        ASK reads only · PLAN proposes · AGENT drafts (DRAFT requirements only). Every call is
        logged.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <label className={labelCls} htmlFor="req-agent-tool">
        Agent tool
      </label>
      <select
        id="req-agent-tool"
        className={inputCls}
        value={tool}
        onChange={(e) => setTool(e.target.value as RequirementToolName)}
      >
        {REQUIREMENT_TOOL_NAMES.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <label className={labelCls} htmlFor="req-agent-mode">
        Agent mode
      </label>
      <select
        id="req-agent-mode"
        className={inputCls}
        value={mode}
        onChange={(e) => setMode(e.target.value as AgentMode)}
      >
        <option value="ASK">ASK (read-only)</option>
        <option value="PLAN">PLAN (proposals)</option>
        <option value="AGENT">AGENT (drafts)</option>
      </select>
      {tool === "requirement.search" ? (
        <>
          <label className={labelCls} htmlFor="req-agent-query">
            Search query
          </label>
          <input
            id="req-agent-query"
            className={inputCls}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="booking"
          />
        </>
      ) : null}
      {NEEDS_REQ.has(tool)
        ? reqOptions(requirementId, setRequirementId, "req-agent-requirement", "Tool requirement")
        : null}
      {tool === "requirement.propose_relationship" ? (
        <>
          {reqOptions(targetId, setTargetId, "req-agent-target", "Tool target requirement")}
          <label className={labelCls} htmlFor="req-agent-reltype">
            Relationship type
          </label>
          <select
            id="req-agent-reltype"
            className={inputCls}
            value={relType}
            onChange={(e) => setRelType(e.target.value as (typeof DEP_TYPES)[number])}
          >
            {DEP_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </>
      ) : null}
      {tool === "requirement.create_draft" || tool === "requirement.propose_update" ? (
        <>
          <label className={labelCls} htmlFor="req-agent-draft-title">
            {tool === "requirement.create_draft" ? "Draft title" : "Proposed title"}
          </label>
          <input
            id="req-agent-draft-title"
            className={inputCls}
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
          />
        </>
      ) : null}
      {tool === "requirement.create_draft" ? (
        <>
          <label className={labelCls} htmlFor="req-agent-draft-desc">
            Draft description
          </label>
          <textarea
            id="req-agent-draft-desc"
            className={inputCls}
            rows={3}
            value={draftDescription}
            onChange={(e) => setDraftDescription(e.target.value)}
          />
        </>
      ) : null}
      <button
        type="button"
        className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
        disabled={busy}
        onClick={() => void run()}
      >
        {busy ? "Running…" : "Run agent tool"}
      </button>
      {result ? (
        <div aria-label="Agent tool result" className="flex flex-col gap-1">
          <p className="text-sm">
            <strong>{result.tool}</strong> · mode {result.mode} ·{" "}
            {result.applied ? "applied" : "proposal/preview (not applied)"}
          </p>
          <pre className="max-h-64 overflow-auto rounded border p-2 text-xs">
            {JSON.stringify(result.result, null, 2)}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
