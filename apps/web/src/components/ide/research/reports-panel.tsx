"use client";

import { useEffect, useState, type JSX } from "react";
import type { ResearchReportDto, ResearchReportType } from "@onesource/shared";
import { generateResearchReport, listResearchReports } from "@/lib/api/research-extensions";
import { formatTime } from "@/components/ide/research/research-format";

/**
 * 3.5.20: synthesis reports panel (3.5.16 backend).
 * Generates an editable, cited Document Studio report for the active
 * session and lists previously generated reports.
 */
const REPORT_TYPES: Array<{ value: ResearchReportType; label: string }> = [
  { value: "RESEARCH_BRIEF", label: "Research brief" },
  { value: "MARKET_REPORT", label: "Market report" },
  { value: "COMPETITOR_COMPARISON", label: "Competitor comparison" },
  { value: "CUSTOMER_INSIGHT", label: "Customer insight" },
  { value: "OPPORTUNITY_ASSESSMENT", label: "Opportunity assessment" },
  { value: "TECHNICAL_EVALUATION", label: "Technical evaluation" },
  { value: "EXECUTIVE_SUMMARY", label: "Executive summary" },
  { value: "DISCOVERY_REPORT", label: "Discovery report" },
];

export function ReportsPanel({ sessionId }: { sessionId: string }): JSX.Element {
  const [reports, setReports] = useState<ResearchReportDto[]>([]);
  const [type, setType] = useState<ResearchReportType>("EXECUTIVE_SUMMARY");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listResearchReports(sessionId)
      .then((rows) => {
        if (!cancelled) setReports(rows);
      })
      .catch(() => {
        if (!cancelled) setReports([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  async function generate(): Promise<void> {
    setBusy(true);
    setNotice(null);
    try {
      const created = await generateResearchReport(sessionId, { type });
      setReports((prev) => [created, ...prev]);
      setNotice(
        `Report “${created.title}” created${created.artifactId ? " as an editable document" : ""}. ` +
          `${created.limitations.length} limitation(s) recorded.`,
      );
    } catch {
      setNotice("Could not generate the report. Check that findings and evidence exist first.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4" aria-label="Synthesis reports">
      <h4 className="text-sm font-semibold">Reports ({reports.length})</h4>
      <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
        A report assembles the session&apos;s engine snapshots and findings into one editable, cited
        document. Unsupported claims are flagged as limitations, never silently dropped.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
        <label htmlFor="report-type">Type</label>
        <select
          id="report-type"
          className="rounded border bg-transparent px-1 py-0.5"
          style={{ borderColor: "var(--border)" }}
          value={type}
          onChange={(event) => setType(event.target.value as ResearchReportType)}
        >
          {REPORT_TYPES.map((option) => (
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
          Generate report
        </button>
      </div>
      {notice ? (
        <p className="mt-1 text-xs" role="status" style={{ color: "var(--muted)" }}>
          {notice}
        </p>
      ) : null}
      {reports.length === 0 ? (
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          No reports yet for this session.
        </p>
      ) : (
        <ul className="mt-2 space-y-1 text-xs">
          {reports.map((report) => (
            <li
              key={report.id}
              className="rounded border p-2"
              style={{ borderColor: "var(--border)" }}
            >
              <p className="font-medium">{report.title}</p>
              <p style={{ color: "var(--muted)" }}>
                {report.type.replace(/_/g, " ")} · {formatTime(report.createdAt)} ·{" "}
                {report.sections.length} section(s) · {report.limitations.length} limitation(s)
                {report.artifactId ? " · editable in Document Studio" : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
