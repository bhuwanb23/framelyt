"use client";

import { useCallback, useState, type JSX } from "react";
import type { AgentRunDto, ApprovalDto } from "@onesource/shared";
import { Button } from "@/components/ui/button";
import { useIde } from "@/features/ide/state/ide-context";
import { useActivity } from "@/features/ide/hooks/use-ide-activity";
import { useApprovals } from "@/features/ide/hooks/use-ide-approvals";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { cancelAgentRun } from "@/lib/api/agent";
import {
  getRunDetail,
  retryAgentRun,
  retryJob,
  submitDiagnosticPing,
  type JobRow,
} from "@/lib/api/activity";
import type { BottomTab } from "@/features/ide/types/ide";
import { cn } from "@/lib/utils";

const TABS: { id: BottomTab; label: string }[] = [
  { id: "logs", label: "Agent logs" },
  { id: "jobs", label: "Background jobs" },
  { id: "activity", label: "Activity history" },
  { id: "diagnostics", label: "Diagnostics" },
];

/** Plain words for run states. The signed states stay in the API only. */
const RUN_LABELS: Record<string, string> = {
  CREATED: "Starting",
  QUEUED: "Queued",
  RUNNING: "Running",
  WAITING_FOR_APPROVAL: "Waiting for approval",
  COMPLETED: "Completed",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

const ACTIVE_STATES = ["CREATED", "QUEUED", "RUNNING", "WAITING_FOR_APPROVAL"];

function timeText(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

/**
 * 3.1.10: activity and status center. Reads the same server records the
 * AI panel and Overview use. Polls while open. Retry and job submit start
 * new records; they never rewrite old ones.
 */
export function BottomPanel(): JSX.Element {
  const ide = useIde();
  const open = ide.session.bottomOpen;
  const { events, jobs, runs, diagnostics, error, loading, load } = useActivity(
    ide.projectId,
    open,
  );
  const { approvals, load: reloadApprovals } = useApprovals(ide.projectId);
  const { artifacts } = useArtifacts(ide.projectId);
  const tab = ide.session.bottomTab;

  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [runDetail, setRunDetail] = useState<AgentRunDto | null>(null);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  const pendingApprovals = approvals.filter(
    (item) => item.state === "SUBMITTED" || item.state === "UNDER_REVIEW",
  );
  const recentArtifacts = [...artifacts]
    .filter((item) => item.status !== "ARCHIVED")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 8);

  const openRun = useCallback(
    async (runId: string) => {
      setActionError("");
      if (expandedRunId === runId) {
        setExpandedRunId(null);
        setRunDetail(null);
        return;
      }
      setExpandedRunId(runId);
      setRunDetail(null);
      try {
        setRunDetail(await getRunDetail(runId));
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Could not load the run");
      }
    },
    [expandedRunId],
  );

  const cancelRun = useCallback(
    async (runId: string) => {
      setActionError("");
      try {
        await cancelAgentRun(runId);
        await load();
        if (expandedRunId === runId) setRunDetail(await getRunDetail(runId).catch(() => null));
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Could not cancel the run");
      }
    },
    [expandedRunId, load],
  );

  const retryRun = useCallback(
    async (run: AgentRunDto) => {
      setBusy(true);
      setActionError("");
      try {
        await retryAgentRun(run);
        setExpandedRunId(null);
        setRunDetail(null);
        await load();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Could not retry the run");
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const startPing = useCallback(async () => {
    setBusy(true);
    setActionError("");
    try {
      await submitDiagnosticPing();
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not start the job");
    } finally {
      setBusy(false);
    }
  }, [load]);

  const retryOneJob = useCallback(
    async (job: JobRow) => {
      setBusy(true);
      setActionError("");
      try {
        await retryJob(job);
        await load();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Could not retry the job");
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const openArtifact = useCallback(
    (artifactId: string, title: string) => {
      ide.openTab({
        kind: "artifact",
        id: `artifact:${artifactId}`,
        title,
        projectId: ide.projectId,
      });
    },
    [ide],
  );

  const goToApprovals = useCallback(() => {
    ide.setActiveTabId("section:Overview");
    void reloadApprovals();
  }, [ide, reloadApprovals]);

  return (
    <section
      aria-label="Bottom panel"
      className={cn(
        "flex shrink-0 flex-col border-t border-outline-variant bg-surface-container-lowest",
        !open && "hidden",
      )}
    >
      <div
        className="flex items-center gap-1 border-b border-outline-variant bg-surface-container-low px-2 py-1.5"
        role="tablist"
        aria-label="Bottom panel tabs"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => ide.setBottomTab(item.id)}
            className={cn(
              "rounded-full px-3 py-1 text-label-md",
              tab === item.id
                ? "bg-secondary-container font-medium text-on-secondary-container"
                : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface",
            )}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-label-md text-on-surface-variant hover:text-on-surface"
          aria-label="Refresh activity"
          disabled={loading}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
        <button
          type="button"
          onClick={ide.toggleBottom}
          className="ml-auto rounded-lg px-2.5 py-1 text-label-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          aria-label="Close bottom panel"
        >
          Close
        </button>
      </div>

      <div className="overflow-y-auto p-3 text-sm" style={{ height: ide.session.bottomHeight }}>
        {error ? (
          <p role="alert" className="text-error">
            {error}
          </p>
        ) : null}
        {actionError ? (
          <p role="alert" className="text-error">
            {actionError}
          </p>
        ) : null}

        {tab === "logs" ? (
          runs.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>
              No agent runs yet for this project. Send a message in the AI panel to start one.
            </p>
          ) : (
            <ul className="space-y-2">
              {runs.slice(0, 20).map((run) => {
                const expanded = expandedRunId === run.id;
                const detail = expanded ? runDetail : null;
                return (
                  <li
                    key={run.id}
                    className="rounded-xl border border-outline-variant bg-surface-container-low p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{RUN_LABELS[run.state] ?? run.state}</span>
                      <span style={{ color: "var(--muted)" }}>
                        {run.mode.toLowerCase()} · {run.toolCallCount} tool calls ·{" "}
                        {timeText(run.createdAt)}
                      </span>
                      <button
                        type="button"
                        className="underline"
                        onClick={() => void openRun(run.id)}
                        aria-expanded={expanded}
                      >
                        {expanded ? "Hide details" : "Details"}
                      </button>
                      {ACTIVE_STATES.includes(run.state) ? (
                        <button
                          type="button"
                          className="underline"
                          onClick={() => void cancelRun(run.id)}
                        >
                          Cancel
                        </button>
                      ) : null}
                      {(run.state === "FAILED" || run.state === "CANCELLED") && detail ? (
                        <button
                          type="button"
                          className="underline"
                          onClick={() => void retryRun(detail)}
                          disabled={busy}
                        >
                          Retry as new run
                        </button>
                      ) : null}
                    </div>
                    <p className="mt-1 truncate" title={run.prompt}>
                      {run.prompt}
                    </p>
                    {run.error ? <p className="mt-1 text-error">{run.error}</p> : null}
                    {expanded ? (
                      detail ? (
                        <div className="mt-2">
                          {detail.events.length === 0 ? (
                            <p style={{ color: "var(--muted)" }}>
                              No events recorded for this run.
                            </p>
                          ) : (
                            <ul className="space-y-1 text-xs" style={{ color: "var(--muted)" }}>
                              {detail.events.map((event) => (
                                <li key={event.id}>
                                  {event.type === "TOOL_CALL"
                                    ? "Running"
                                    : event.type === "TOOL_RESULT"
                                      ? "Done"
                                      : event.type === "ERROR"
                                        ? "Error"
                                        : "State"}
                                  {" · "}
                                  {event.message}
                                </li>
                              ))}
                            </ul>
                          )}
                          {detail.state === "FAILED" && detail.error ? (
                            <p role="alert" className="mt-2 text-error">
                              {detail.error}
                            </p>
                          ) : null}
                          {detail.state === "FAILED" || detail.state === "CANCELLED" ? (
                            <button
                              type="button"
                              className="mt-2 underline"
                              onClick={() => void retryRun(detail)}
                              disabled={busy}
                            >
                              Retry as new run
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <p style={{ color: "var(--muted)" }}>Loading run details…</p>
                      )
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )
        ) : null}

        {tab === "jobs" ? (
          <div>
            <div className="mb-2 flex items-center gap-2">
              <Button onClick={() => void startPing()} disabled={busy}>
                Start diagnostic ping
              </Button>
              <span style={{ color: "var(--muted)" }} className="text-xs">
                A harmless test job. Shows true status, no fake progress.
              </span>
            </div>
            {jobs.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>
                No background jobs yet. Start the diagnostic ping above to see one run.
              </p>
            ) : (
              <ul className="space-y-1">
                {[...jobs]
                  .reverse()
                  .slice(0, 20)
                  .map((job) => (
                    <li key={job.id} className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{job.type ?? "job"}</span>
                      <span style={{ color: "var(--muted)" }}>
                        {job.status ?? "unknown"} · attempts {job.attemptsMade ?? 0} ·{" "}
                        {timeText(job.createdAt)}
                        {job.completedAt ? ` · done ${timeText(job.completedAt)}` : ""}
                      </span>
                      {job.error ? <span className="text-error">{job.error}</span> : null}
                      {job.status === "failed" ? (
                        <button
                          type="button"
                          className="underline"
                          onClick={() => void retryOneJob(job)}
                          disabled={busy}
                        >
                          Retry as new job
                        </button>
                      ) : null}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        ) : null}

        {tab === "activity" ? (
          <div className="space-y-4">
            <div>
              <p className="font-medium">Pending approvals ({pendingApprovals.length})</p>
              {pendingApprovals.length === 0 ? (
                <p style={{ color: "var(--muted)" }}>Nothing waits for a decision.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {pendingApprovals.map((item: ApprovalDto) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-2">
                      <span>{item.targetTitle}</span>
                      <span style={{ color: "var(--muted)" }}>{item.state}</span>
                      <button type="button" className="underline" onClick={goToApprovals}>
                        Review in Overview
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="font-medium">Recent artifact changes</p>
              {recentArtifacts.length === 0 ? (
                <p style={{ color: "var(--muted)" }}>No artifacts in this project yet.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {recentArtifacts.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-2">
                      <span>{item.title}</span>
                      <span style={{ color: "var(--muted)" }}>
                        v{item.currentVersion} · {item.status.toLowerCase()} ·{" "}
                        {timeText(item.updatedAt)}
                      </span>
                      <button
                        type="button"
                        className="underline"
                        onClick={() => openArtifact(item.id, item.title)}
                      >
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="font-medium">Project events</p>
              {events.length === 0 ? (
                <p style={{ color: "var(--muted)" }}>No activity events yet for this project.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {events.slice(0, 20).map((event) => (
                    <li key={event.id}>
                      {event.type}
                      {event.title ? ` · ${event.title}` : ""} · {timeText(event.createdAt)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}

        {tab === "diagnostics" ? (
          diagnostics ? (
            <div className="space-y-1">
              <p>
                API: {diagnostics.status === "ok" ? "ok" : "problem"} · checked{" "}
                {timeText(diagnostics.timestamp)}
              </p>
              <p>Database: {diagnostics.checks.database === "ok" ? "ok" : "problem"}</p>
              <p>
                Queue:{" "}
                {diagnostics.queue === "bullmq"
                  ? "background worker (Redis)"
                  : "in-process fallback on this server"}
                {" · "}Redis: {diagnostics.checks.redis ?? "unknown"}
              </p>
              <p style={{ color: "var(--muted)" }} className="text-xs">
                Checked against the server. If a line refresh fails, the bar above keeps the last
                good values and shows the error.
              </p>
            </div>
          ) : (
            <p style={{ color: "var(--muted)" }}>
              {error ? "Could not reach the server. See the error above." : "Checking the server…"}
            </p>
          )
        ) : null}
      </div>
    </section>
  );
}
