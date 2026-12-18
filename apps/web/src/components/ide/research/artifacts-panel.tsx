"use client";

import { useState, type JSX } from "react";
import type { ResearchArtifactWorkflow } from "@onesource/shared";
import { createResearchArtifacts } from "@/lib/api/research-extensions";

/**
 * 3.5.20: research-to-artifact workflows panel (3.5.18 backend).
 * Every output is a staged draft carrying research lineage (session,
 * finding ids, source ids) into Document Studio / the artifact engine.
 */
const WORKFLOWS: Array<{ value: ResearchArtifactWorkflow; label: string }> = [
  { value: "MARKET_DOCUMENT", label: "Market findings → document" },
  { value: "COMPETITOR_MATRIX", label: "Competitor findings → comparison matrix" },
  { value: "OPPORTUNITY_MAP", label: "Customer findings → opportunity map" },
  { value: "PRODUCT_BRIEFS", label: "Top opportunities → draft product briefs" },
  { value: "TECHNICAL_PROPOSAL", label: "Technical findings → architecture proposal" },
  { value: "CANDIDATE_REQUIREMENTS", label: "Validated problems → candidate requirements" },
  { value: "EXECUTIVE_OUTLINE", label: "Conclusions → presentation outline" },
  { value: "ROADMAP_CANDIDATES", label: "Priorities → roadmap candidates" },
];

export function ArtifactsPanel({ sessionId }: { sessionId: string }): JSX.Element {
  const [workflow, setWorkflow] = useState<ResearchArtifactWorkflow>("PRODUCT_BRIEFS");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function generate(): Promise<void> {
    setBusy(true);
    setNotice(null);
    try {
      const result = await createResearchArtifacts(sessionId, { workflow });
      const titles = result.outputs.map((output) => output.title).join("; ");
      setNotice(
        result.outputs.length > 0
          ? `Created ${result.outputs.length} draft(s): ${titles}. Review and edit them before approving.`
          : "No drafts were created — the session may need findings or analysis first.",
      );
    } catch {
      setNotice("Could not create artifacts. Check that findings and evidence exist first.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4" aria-label="Research artifacts">
      <h4 className="text-sm font-semibold">Artifacts from research</h4>
      <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
        Turn findings into staged drafts — documents, briefs, matrices, candidate requirements.
        Nothing is approved automatically; lineage back to the evidence is preserved.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
        <label htmlFor="artifact-workflow">Workflow</label>
        <select
          id="artifact-workflow"
          className="rounded border bg-transparent px-1 py-0.5"
          style={{ borderColor: "var(--border)" }}
          value={workflow}
          onChange={(event) => setWorkflow(event.target.value as ResearchArtifactWorkflow)}
        >
          {WORKFLOWS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy}
          className="rounded bg-neutral-900 px-2 py-1 font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
          onClick={() => void generate()}
        >
          Create drafts
        </button>
      </div>
      {notice ? (
        <p className="mt-1 text-xs" role="status" style={{ color: "var(--muted)" }}>
          {notice}
        </p>
      ) : null}
    </div>
  );
}
