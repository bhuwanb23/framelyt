"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { CritiqueFinding, CritiqueReportDto } from "@onesource/shared";
import { critiqueCanvas, getCanvasCritique, resolveCritiqueFindings } from "@/lib/api/canvas";

/**
 * 3.6.19 critique panel: runs/merges deterministic + AI findings,
 * persists resolutions on the latest report, and offers "Draft fix"
 * which seeds the ordinary AI-edit panel (preview → approve → apply;
 * critique itself never mutates the canvas).
 */

function FindingCard({
  finding,
  onToggleResolved,
  onDraftFix,
}: {
  finding: CritiqueFinding;
  onToggleResolved: (findingId: string, resolved: boolean) => void;
  onDraftFix: (finding: CritiqueFinding) => void;
}): JSX.Element {
  return (
    <li className="rounded border p-2">
      <p className="text-xs">
        <span className="font-semibold">{finding.category.replaceAll("_", " ")}</span>{" "}
        <span style={{ color: "var(--muted)" }}>
          {finding.severity} · {finding.source === "AI" ? "AI" : "Diagram check"}
        </span>
      </p>
      <p className="mt-1 text-xs" style={finding.resolved ? { opacity: 0.6 } : undefined}>
        {finding.message}
      </p>
      {finding.evidence ? (
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Evidence: {finding.evidence}
        </p>
      ) : null}
      {finding.suggestion ? <p className="mt-1 text-xs">Suggestion: {finding.suggestion}</p> : null}
      <div className="mt-2 flex gap-2 text-xs">
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            aria-label={`Mark finding resolved: ${finding.message.slice(0, 40)}`}
            checked={finding.resolved}
            onChange={(e) => onToggleResolved(finding.id, e.target.checked)}
          />
          Resolved
        </label>
        <button
          type="button"
          className="rounded border px-1.5 py-0.5"
          onClick={() => onDraftFix(finding)}
        >
          Draft fix with AI
        </button>
      </div>
    </li>
  );
}

export function CanvasCritiquePanel({
  canvasId,
  onDraftFix,
  onClose,
}: {
  canvasId: string;
  onDraftFix: (seedPrompt: string) => void;
  onClose: () => void;
}): JSX.Element {
  const [report, setReport] = useState<CritiqueReportDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setReport(await getCanvasCritique(canvasId));
    } catch {
      setError("Could not load the latest critique.");
    } finally {
      setLoaded(true);
    }
  }, [canvasId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const onRun = () =>
    void run(async () => {
      setReport(await critiqueCanvas(canvasId, {}));
    }, "Critique failed. Nothing was changed.");

  const onToggleResolved = (findingId: string, resolved: boolean) =>
    void run(async () => {
      setReport(await resolveCritiqueFindings(canvasId, { findingIds: [findingId], resolved }));
    }, "Could not update the finding.");

  const draftFixFor = (finding: CritiqueFinding) => {
    const fix = finding.suggestion
      ? `Address this critique finding: ${finding.message} Suggestion: ${finding.suggestion}`
      : `Address this critique finding: ${finding.message}`;
    onDraftFix(fix);
  };

  const findings = report?.findings ?? [];
  const openCount = findings.filter((f) => !f.resolved).length;

  return (
    <aside
      aria-label="Canvas critique"
      className="absolute right-2 top-2 z-20 max-h-[85%] w-96 overflow-y-auto rounded border bg-background p-3 shadow-lg"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">AI critique</h2>
        <button
          type="button"
          aria-label="Close critique panel"
          className="rounded border px-2 py-0.5 text-xs"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-error">
          {error}
        </p>
      ) : null}
      <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
        {loaded && report
          ? report.disclaimer
          : "Critique combines diagram checks with AI suggestions grounded in Product Brain context."}
      </p>
      <button
        type="button"
        className="mt-2 rounded border bg-primary px-2 py-1 text-xs font-medium text-on-primary"
        disabled={busy}
        onClick={onRun}
      >
        {report ? "Run critique again" : "Run critique"}
      </button>
      {report ? (
        <>
          <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
            {findings.length} finding(s), {openCount} open ·{" "}
            {new Date(report.createdAt).toLocaleString()}
          </p>
          {findings.length === 0 ? (
            <p className="mt-2 text-xs">No findings — the diagram looks clean.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {findings.map((finding) => (
                <FindingCard
                  key={finding.id}
                  finding={finding}
                  onToggleResolved={onToggleResolved}
                  onDraftFix={draftFixFor}
                />
              ))}
            </ul>
          )}
        </>
      ) : loaded ? (
        <p className="mt-2 text-xs">No critique yet for this canvas.</p>
      ) : (
        <p className="mt-2 text-xs">Loading…</p>
      )}
    </aside>
  );
}
