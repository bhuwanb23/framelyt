"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { TeamDashboard } from "@onesource/shared";
import {
  getCollaborationPreferences,
  getTeamDashboard,
  updateCollaborationPreferences,
} from "@/lib/api/collaboration";

// Stage 3.15.20: team dashboard widgets. Coordination visibility only —
// counts reflect recorded work; no productivity inference.

export function DashboardPanel({ workspaceId }: { workspaceId: string }): JSX.Element {
  const [dash, setDash] = useState<TeamDashboard | null>(null);
  const [savedNames, setSavedNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!workspaceId) return;
    getTeamDashboard(workspaceId)
      .then(setDash)
      .catch(() => setError("Failed to load dashboard"));
    getCollaborationPreferences()
      .then((p) =>
        setSavedNames(
          p.savedDashboardFilters.filter((f) => f.workspaceId === workspaceId).map((f) => f.name),
        ),
      )
      .catch(() => undefined);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveFilter(): Promise<void> {
    if (!workspaceId) return;
    try {
      const prefs = await getCollaborationPreferences();
      const next = [
        ...prefs.savedDashboardFilters.filter(
          (f) => !(f.workspaceId === workspaceId && f.name === "My workspace"),
        ),
        { name: "My workspace", workspaceId, filter: {} },
      ];
      await updateCollaborationPreferences({ savedDashboardFilters: next.slice(0, 20) });
      load();
    } catch {
      setError("Failed to save filter");
    }
  }

  if (!workspaceId) {
    return (
      <p
        data-testid="dashboard-empty"
        className="text-xs"
        style={{ color: "var(--on-surface-variant)" }}
      >
        Open a workspace to see the team dashboard.
      </p>
    );
  }
  if (!dash) {
    return (
      <p
        data-testid="dashboard-loading"
        className="text-xs"
        style={{ color: "var(--on-surface-variant)" }}
      >
        {error ?? "Loading dashboard…"}
      </p>
    );
  }

  return (
    <div data-testid="dashboard-panel" className="flex flex-col gap-2 text-xs">
      <div className="grid grid-cols-2 gap-1">
        <div
          data-testid="dashboard-my-tasks"
          className="rounded-lg border border-outline-variant p-2"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          <p className="font-medium">My tasks</p>
          <p data-testid="dashboard-my-tasks-count">{dash.myTasks.openCount} open</p>
        </div>
        <div
          data-testid="dashboard-pending-reviews"
          className="rounded-lg border border-outline-variant p-2"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          <p className="font-medium">Pending reviews</p>
          <p>
            <span data-testid="dashboard-pending-mine">{dash.pendingReviewsMine}</span> mine ·{" "}
            <span data-testid="dashboard-pending-team">{dash.pendingReviewsTeam}</span> team
          </p>
        </div>
        <div
          data-testid="dashboard-decisions"
          className="rounded-lg border border-outline-variant p-2"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          <p className="font-medium">Decisions</p>
          <p data-testid="dashboard-decisions-count">{dash.assignedDecisions.count} yours</p>
        </div>
        <div
          data-testid="dashboard-blocked"
          className="rounded-lg border border-outline-variant p-2"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          <p className="font-medium">Blocked work</p>
          <p data-testid="dashboard-blocked-count">{dash.blockedWork.count} blocked</p>
        </div>
        <div
          data-testid="dashboard-projects"
          className="rounded-lg border border-outline-variant p-2"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          <p className="font-medium">Active projects</p>
          <p data-testid="dashboard-projects-count">{dash.activeProjects}</p>
        </div>
        <div
          data-testid="dashboard-agent"
          className="rounded-lg border border-outline-variant p-2"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          <p className="font-medium">Agent activity (7d)</p>
          <p data-testid="dashboard-agent-count">{dash.agentActivity.runsLast7Days} runs</p>
        </div>
      </div>
      {dash.upcomingDeadlines.length > 0 ? (
        <div data-testid="dashboard-deadlines">
          <p className="font-medium">Upcoming deadlines</p>
          <ul>
            {dash.upcomingDeadlines.slice(0, 5).map((t) => (
              <li key={t.id}>
                {t.title}
                {t.dueDate ? ` · ${t.dueDate.slice(0, 10)}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="dashboard-save-filter"
          className="rounded-lg border border-outline-variant px-2 py-0.5"
          onClick={() => void saveFilter()}
        >
          Save filter
        </button>
        {savedNames.map((n) => (
          <span key={n} data-testid="dashboard-saved-filter">
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}
