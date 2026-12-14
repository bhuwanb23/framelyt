"use client";

import type { JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { useApprovals } from "@/features/ide/hooks/use-ide-approvals";
import { useKnowledge } from "@/features/ide/hooks/use-ide-knowledge";
import { useProjects } from "@/features/ide/hooks/use-ide-projects";
import { getHealth } from "@/lib/api-client";
import { useEffect, useState } from "react";

/** 3.1.2: status bar. Clicking an item opens the matching bottom tab. */
export function StatusBar(): JSX.Element {
  const ide = useIde();
  const { approvals } = useApprovals(ide.projectId);
  const { agentRun } = useKnowledge(ide.projectId);
  const { projects } = useProjects(ide.workspaceId);
  const [apiStatus, setApiStatus] = useState("checking");

  useEffect(() => {
    let alive = true;
    void getHealth()
      .then(() => {
        if (alive) setApiStatus("ok");
      })
      .catch(() => {
        if (alive) setApiStatus("unreachable");
      });
    return () => {
      alive = false;
    };
  }, []);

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
      >
        API: {apiStatus}
      </button>
      <span>{projectName}</span>
      <button type="button" className="underline" onClick={() => ide.openBottomPanel("activity")}>
        Pending approvals: {pending}
      </button>
      <button type="button" className="underline" onClick={() => ide.openBottomPanel("logs")}>
        Agent: {agentRun ? agentRun.state : "no run yet"}
      </button>
      <button
        type="button"
        className="underline"
        onClick={() => ide.openBottomPanel("jobs")}
        aria-label="Open background jobs"
      >
        Jobs
      </button>
      <span className="ml-auto">Framelyt shell · 3.1.2</span>
    </footer>
  );
}
