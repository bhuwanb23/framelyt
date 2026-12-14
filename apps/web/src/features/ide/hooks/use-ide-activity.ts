"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getApiHealth,
  listJobs,
  listProjectEvents,
  type JobRow,
  type ProjectEventRow,
} from "@/lib/api/activity";

/** 3.1.2: bottom panel data. Loads only while the panel is open. */
export function useActivity(projectId: string, enabled: boolean) {
  const [events, setEvents] = useState<ProjectEventRow[]>([]);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [health, setHealth] = useState<{ status: string; timestamp: string } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const results = await Promise.allSettled([
      projectId ? listProjectEvents(projectId) : Promise.resolve<ProjectEventRow[]>([]),
      listJobs(),
      getApiHealth(),
    ]);
    const failed = results.find((result) => result.status === "rejected");
    if (results[0].status === "fulfilled") setEvents(results[0].value);
    if (results[1].status === "fulfilled") setJobs(results[1].value);
    if (results[2].status === "fulfilled") setHealth(results[2].value);
    setError(
      failed && failed.status === "rejected"
        ? failed.reason instanceof Error
          ? failed.reason.message
          : "Could not load activity"
        : "",
    );
  }, [projectId]);

  useEffect(() => {
    if (!enabled) return;
    void load();
  }, [enabled, load]);

  return { events, jobs, health, error, load };
}
