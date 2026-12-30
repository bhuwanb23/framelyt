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

  const dotClass =
    apiStatus === "ok"
      ? "bg-success"
      : apiStatus === "unreachable"
        ? "bg-error-container"
        : "bg-warning";

  return (
    <footer
      className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-primary px-3 py-1.5 text-label-sm text-on-primary"
      aria-label="Status bar"
    >
      <button
        type="button"
        className="flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-white/10"
        onClick={() => ide.openBottomPanel("diagnostics")}
        aria-label={`API: ${apiStatus}${queueText ? `, ${queueText}` : ""}. Open diagnostics`}
      >
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotClass}`} />
        API: {apiStatus}
        {queueText ? ` · ${queueText}` : ""}
      </button>
      <span aria-hidden="true" className="text-on-primary opacity-50">
        |
      </span>
      <span>{projectName}</span>
      <button
        type="button"
        className="rounded px-1 py-0.5 hover:bg-white/10"
        onClick={() => ide.openBottomPanel("activity")}
      >
        Pending approvals: {pending}
      </button>
      <button
        type="button"
        className="rounded px-1 py-0.5 hover:bg-white/10"
        onClick={() => ide.openBottomPanel("logs")}
      >
        Agent: {runningCount > 0 ? `${runningCount} running` : latestRun}
      </button>
      <button
        type="button"
        className="rounded px-1 py-0.5 hover:bg-white/10"
        onClick={() => ide.openBottomPanel("jobs")}
        aria-label={`Jobs: ${jobCount}. Open background jobs`}
      >
        Jobs: {jobCount}
      </button>
      <span className="ml-auto text-on-primary opacity-80">Framelyt shell · 3.1.10</span>
    </footer>
  );
}
