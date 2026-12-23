"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  HandoffKind,
  RequirementBaselineSummary,
  RequirementExportFormat,
} from "@onesource/shared";
import { createHandoffDocument, exportRequirements, listBaselines } from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";
const btnCls = "rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground";

const KINDS: Array<{ kind: HandoffKind; label: string }> = [
  { kind: "REQUIREMENTS_SPECIFICATION", label: "Requirements specification" },
  { kind: "FEATURE_SPECIFICATION", label: "Feature specification" },
  { kind: "USER_STORY_COLLECTION", label: "User story collection" },
  { kind: "ACCEPTANCE_CRITERIA_CHECKLIST", label: "Acceptance criteria checklist" },
  { kind: "TRACEABILITY_MATRIX", label: "Traceability matrix" },
  { kind: "ENGINEERING_HANDOFF", label: "Engineering handoff" },
  { kind: "CHANGE_REPORT", label: "Requirements change report" },
  { kind: "APPROVED_BASELINE_REPORT", label: "Approved baseline report" },
];

interface Props {
  projectId: string;
  refreshKey: string;
}

/**
 * Stage 3.8.19 export & handoff: deterministic Markdown/CSV/JSON exports
 * (optionally of a frozen baseline) and formatted handoff documents created
 * in Document Studio (PDF/DOCX then come from the document exporter).
 */
export function RequirementsExportPanel({ projectId, refreshKey }: Props) {
  const [format, setFormat] = useState<RequirementExportFormat>("MARKDOWN");
  const [baselineId, setBaselineId] = useState("");
  const [baselines, setBaselines] = useState<RequirementBaselineSummary[]>([]);
  const [kind, setKind] = useState<HandoffKind>("REQUIREMENTS_SPECIFICATION");
  const [busy, setBusy] = useState<"export" | "handoff" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBaselines(await listBaselines(projectId));
    } catch {
      setBaselines([]);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const needsBaseline = kind === "CHANGE_REPORT" || kind === "APPROVED_BASELINE_REPORT";

  async function runExport() {
    setBusy("export");
    setError(null);
    setMessage(null);
    try {
      const res = await exportRequirements(projectId, {
        format,
        baselineId: baselineId || null,
      });
      const blob = new Blob([res.content], { type: res.contentType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(url);
      setMessage(`Exported ${res.itemCount} requirement(s) as ${format} (${res.filename}).`);
    } catch {
      setError("Export failed — try again.");
    } finally {
      setBusy(null);
    }
  }

  async function runHandoff() {
    setBusy("handoff");
    setError(null);
    setMessage(null);
    try {
      const doc = await createHandoffDocument(projectId, {
        kind,
        baselineId: baselineId || null,
      });
      setMessage(`Created “${doc.title}” — open it in Document Studio to export as PDF or DOCX.`);
    } catch {
      setError(
        needsBaseline && !baselineId
          ? "Pick a baseline above first — this handoff kind needs one."
          : "Could not create the handoff document — try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div aria-label="Requirements export" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Export &amp; handoff</h3>
      <p className="text-xs text-muted-foreground">
        Deterministic exports with stable REQ keys, versions, dependencies, and evidence. A baseline
        scope freezes the approved snapshot; handoff documents land in Document Studio.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}
      <label className={labelCls} htmlFor="req-export-format">
        Export format
      </label>
      <select
        id="req-export-format"
        className={inputCls}
        value={format}
        onChange={(e) => setFormat(e.target.value as RequirementExportFormat)}
      >
        <option value="MARKDOWN">Markdown</option>
        <option value="CSV">CSV</option>
        <option value="JSON">JSON</option>
      </select>
      <label className={labelCls} htmlFor="req-export-baseline">
        Export baseline
      </label>
      <select
        id="req-export-baseline"
        className={inputCls}
        value={baselineId}
        onChange={(e) => setBaselineId(e.target.value)}
      >
        <option value="">Current requirements</option>
        {baselines.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name} ({b.versionLabel})
          </option>
        ))}
      </select>
      <button
        type="button"
        className={`${btnCls} self-start`}
        disabled={busy !== null}
        onClick={() => void runExport()}
      >
        {busy === "export" ? "Exporting…" : "Export requirements"}
      </button>
      <label className={labelCls} htmlFor="req-handoff-kind">
        Handoff kind
      </label>
      <select
        id="req-handoff-kind"
        className={inputCls}
        value={kind}
        onChange={(e) => setKind(e.target.value as HandoffKind)}
      >
        {KINDS.map((k) => (
          <option key={k.kind} value={k.kind}>
            {k.label}
          </option>
        ))}
      </select>
      {needsBaseline && !baselineId ? (
        <p className="text-xs text-muted-foreground">
          This handoff kind needs a baseline — pick one above.
        </p>
      ) : null}
      <button
        type="button"
        className={`${btnCls} self-start`}
        disabled={busy !== null}
        onClick={() => void runHandoff()}
      >
        {busy === "handoff" ? "Creating…" : "Create handoff document"}
      </button>
    </div>
  );
}
