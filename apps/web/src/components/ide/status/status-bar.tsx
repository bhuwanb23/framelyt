"use client";

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { useApprovals } from "@/features/ide/hooks/use-ide-approvals";
import { useProjects } from "@/features/ide/hooks/use-ide-projects";
import { getDiagnostics, listJobs, listProjectRuns } from "@/lib/api/activity";

/**
 * 3.1.10: status bar. Polls server truth gently while the page is open:
 * API and queue health, latest agent run state, pending approvals, jobs.
 * Clicking an item opens the matching bottom panel tab.
 */
export function StatusBar(): JSX.Element {
  const ide = useIde();
  const { approvals, load: loadApprovals } = useApprovals(ide.projectId);
  const { projects } = useProjects(ide.workspaceId);
  const [apiStatus, setApiStatus] = useState<"checking" | "ok" | "degraded" | "unreachable">(
    "checking",
  );
  const [queueText, setQueueText] = useState("");
  const [latestRun, setLatestRun] = useState("");
  const [runningCount, setRunningCount] = useState(0);
  const [jobCount, setJobCount] = useState(0);
  const busyRef = useRef(false);

  const refresh = useCallback(async () => {
    if (busyRef.current || !ide.projectId) return;
    busyRef.current = true;
    try {
      const [diag, runs, jobs] = await Promise.allSettled([
        getDiagnostics(),
        listProjectRuns(ide.projectId),
        listJobs(),
      ]);
      if (diag.status === "fulfilled") {
        setApiStatus(diag.value.status === "ok" ? "ok" : "degraded");
        setQueueText(diag.value.queue === "bullmq" ? "worker" : "in-process");
      } else {
        setApiStatus("unreachable");
        setQueueText("");
      }
      if (runs.status === "fulfilled") {
        const rows = runs.value;
        const active = rows.filter((run) =>
          ["CREATED", "QUEUED", "RUNNING", "WAITING_FOR_APPROVAL"].includes(run.state),
        );
        setRunningCount(active.length);
        setLatestRun(rows[0]?.state ?? "no run yet");
      } else {
        setLatestRun("unreachable");
      }
      if (jobs.status === "fulfilled") setJobCount(jobs.value.length);
      await loadApprovals();
    } finally {
      busyRef.current = false;
    }
  }, [ide.projectId, loadApprovals]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const pending = approvals.filter(
    (item) => item.state === "SUBMITTED" || item.state === "UNDER_REVIEW",
  ).length;
  const projectName =
    projects.find((project) => project.id === ide.projectId)?.name ?? "No project";

  return (
    <footer
      className="flex flex-wrap items-center gap-3 border-t px-3 py-1 text-xs"
      style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      aria-label="Status bar"
    >
      <button
        type="button"
        className="underline"
        onClick={() => ide.openBottomPanel("diagnostics")}
        aria-label={`API: ${apiStatus}${queueText ? `, ${queueText}` : ""}. Open diagnostics`}
      >
        API: {apiStatus}
        {queueText ? ` · ${queueText}` : ""}
      </button>
      <span>{projectName}</span>
      <button type="button" className="underline" onClick={() => ide.openBottomPanel("activity")}>
        Pending approvals: {pending}
      </button>
      <button type="button" className="underline" onClick={() => ide.openBottomPanel("logs")}>
        Agent: {runningCount > 0 ? `${runningCount} running` : latestRun}
      </button>
      <button
        type="button"
        className="underline"
        onClick={() => ide.openBottomPanel("jobs")}
        aria-label={`Jobs: ${jobCount}. Open background jobs`}
      >
        Jobs: {jobCount}
      </button>
      <span className="ml-auto">Framelyt shell · 3.1.10</span>
    </footer>
  );
}
