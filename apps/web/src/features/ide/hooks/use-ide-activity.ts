"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentRunSummaryDto } from "@onesource/shared";
import {
  getDiagnostics,
  listJobs,
  listProjectEvents,
  listProjectRuns,
  type DiagnosticsRow,
  type JobRow,
  type ProjectEventRow,
} from "@/lib/api/activity";

/**
 * 3.1.10: status center data for one project.
 * Loads once on open, then polls gently while the bottom panel is open.
 * Failed loads keep the last good data and report one plain error line.
 */
export function useActivity(projectId: string, enabled: boolean) {
  const [events, setEvents] = useState<ProjectEventRow[]>([]);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [runs, setRuns] = useState<AgentRunSummaryDto[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsRow | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        projectId ? listProjectEvents(projectId) : Promise.resolve<ProjectEventRow[]>([]),
        listJobs(),
        projectId ? listProjectRuns(projectId) : Promise.resolve<AgentRunSummaryDto[]>([]),
        getDiagnostics(),
      ]);
      if (results[0].status === "fulfilled") setEvents(results[0].value);
      if (results[1].status === "fulfilled") setJobs(results[1].value);
      if (results[2].status === "fulfilled") setRuns(results[2].value);
      if (results[3].status === "fulfilled") setDiagnostics(results[3].value);
      const failed = results.find((result) => result.status === "rejected");
      setError(
        failed && failed.status === "rejected"
          ? failed.reason instanceof Error
            ? failed.reason.message
            : "Could not load activity"
          : "",
      );
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!enabled) return;
    void load();
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [enabled, load]);

  return { events, jobs, runs, diagnostics, error, loading, load };
}
