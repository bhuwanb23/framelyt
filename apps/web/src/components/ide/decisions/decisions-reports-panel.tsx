"use client";

import { useCallback, useEffect, useState } from "react";
import {
  renderDecisionReportMarkdown,
  type DecisionReport,
  type DecisionTimelineEntry,
  type PendingReviewItem,
} from "@onesource/shared";
import {
  getDecisionComparisonReport,
  getDecisionDigest,
  getDecisionHistoryReport,
  getDecisionRecordReport,
  getPendingReviews,
  getRoadmapImpactReport,
  getScopeChangeReport,
  getTimeTravelTimeline,
} from "../../../lib/api/decisions";

type ReportChoice =
  "record" | "comparison" | "history" | "scope" | "roadmap" | "digest" | "pending";

export function DecisionsReportsPanel({ projectId }: { projectId: string }) {
  const [decisions, setDecisions] = useState<DecisionTimelineEntry[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [report, setReport] = useState<DecisionReport | null>(null);
  const [pending, setPending] = useState<PendingReviewItem[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadDecisions = useCallback(async () => {
    try {
      setDecisions(await getTimeTravelTimeline(projectId));
    } catch {
      setDecisions([]);
    }
  }, [projectId]);

  useEffect(() => {
    void loadDecisions();
  }, [loadDecisions]);

  async function run(choice: ReportChoice) {
    setBusy(true);
    setError("");
    setReport(null);
    setPending([]);
    try {
      if (choice === "pending") {
        const items = await getPendingReviews(projectId);
        setPending(items);
        setMessage(
          items.length > 0
            ? `${items.length} decision(s) awaiting review`
            : "No decisions are awaiting review.",
        );
        return;
      }
      const dto =
        choice === "record"
          ? await getDecisionRecordReport(selectedId)
          : choice === "comparison"
            ? await getDecisionComparisonReport(selectedId)
            : choice === "history"
              ? await getDecisionHistoryReport(selectedId)
              : choice === "scope"
                ? await getScopeChangeReport(projectId)
                : choice === "roadmap"
                  ? await getRoadmapImpactReport(projectId)
                  : await getDecisionDigest(projectId, 7);
      setReport(dto);
      setMessage(dto.title);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Report failed");
    } finally {
      setBusy(false);
    }
  }

  function downloadMarkdown() {
    if (!report) return;
    const md = renderDecisionReportMarkdown(report);
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `decision-report-${report.kind.toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const needsDecision = (c: ReportChoice) =>
    c === "record" || c === "comparison" || c === "history";

  return (
    <section aria-label="Decision reports" className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Reports &amp; digest</h3>
        <p className="text-xs text-muted-foreground">
          Generated from recorded state only — nothing here implies an approval. Export is
          download-only.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs">
          Decision
          <select
            aria-label="Report decision"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="min-w-56 rounded-md border px-2 py-1.5 text-sm"
          >
            <option value="">Select a decision…</option>
            {decisions.map((d) => (
              <option key={d.decisionId} value={d.decisionId}>
                {d.decisionKey ?? d.decisionId.slice(0, 8)} — {d.title}
              </option>
            ))}
          </select>
        </label>
        {(
          [
            ["record", "Record"],
            ["comparison", "Comparison"],
            ["history", "History"],
            ["scope", "Scope changes"],
            ["roadmap", "Roadmap impact"],
            ["digest", "Weekly digest"],
            ["pending", "Pending review"],
          ] as Array<[ReportChoice, string]>
        ).map(([choice, label]) => (
          <button
            key={choice}
            type="button"
            disabled={busy || (needsDecision(choice) && !selectedId)}
            onClick={() => void run(choice)}
            className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          disabled={!report}
          onClick={downloadMarkdown}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
        >
          Download .md
        </button>
      </div>
      {message ? <p className="text-sm">{message}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {pending.length > 0 ? (
        <ul className="space-y-1 rounded-md border p-3 text-sm">
          {pending.map((p) => (
            <li key={p.decisionId}>
              {p.decisionKey ?? p.decisionId.slice(0, 8)} — {p.title} ({p.status}
              {p.pendingReviewCount > 0 ? `, ${p.pendingReviewCount} pending review(s)` : ""})
            </li>
          ))}
        </ul>
      ) : null}
      {report ? (
        <div className="space-y-3 rounded-md border p-3">
          {report.sections.map((s) => (
            <div key={s.heading} className="text-sm">
              <p className="font-semibold">{s.heading}</p>
              <ul className="mt-1 list-disc pl-5">
                {s.lines.map((line, i) => (
                  <li key={`${s.heading}-${i}`}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
