"use client";

import { useEffect, useState, type JSX } from "react";
import type { WorkspaceDto } from "@onesource/shared";
import { apiFetch, ApiError } from "@/lib/api-client";
import { WorkspaceShell } from "@/components/ide/workspace-shell";
import { useWorkspaceNameSetter } from "@/components/site/route-shell";
import { WorkspaceGate } from "./workspace-gate";

type GateState =
  | { kind: "loading" }
  | { kind: "signin" }
  | { kind: "notfound" }
  | { kind: "ready"; workspace: WorkspaceDto | null };

/**
 * Fix pass: owns the single GET /workspaces/:id fetch for the home route.
 * 401 -> sign-in gate, 404 -> not-found gate (instead of a dashboard full
 * of error alerts); other failures fall through to the dashboard with its
 * own inline panel errors. On success the workspace feeds both the rail's
 * "Current workspace" label (via RouteShell's name context — AppFrame is
 * owned by RouteShell since the 2027-01 persistent-shell fix) and
 * WorkspaceShell's header strip.
 */
export function WorkspaceHomeFrame({ workspaceId }: { workspaceId: string }): JSX.Element {
  const [gate, setGate] = useState<GateState>({ kind: "loading" });
  const setWorkspaceName = useWorkspaceNameSetter();

  useEffect(() => {
    let cancelled = false;
    void apiFetch<WorkspaceDto>(`/workspaces/${workspaceId}`)
      .then((workspace) => {
        if (!cancelled) setGate({ kind: "ready", workspace });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          setGate({ kind: "signin" });
        } else if (error instanceof ApiError && error.status === 404) {
          setGate({ kind: "notfound" });
        } else {
          setGate({ kind: "ready", workspace: null });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  // Publish the fetched name to the persistent shell rail; clear on leave.
  useEffect(() => {
    if (gate.kind === "ready") setWorkspaceName(gate.workspace?.name ?? null);
  }, [gate, setWorkspaceName]);

  useEffect(() => {
    return () => setWorkspaceName(null);
  }, [setWorkspaceName]);

  if (gate.kind === "loading") {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Loading workspace">
        <div className="h-24 animate-pulse rounded-xl border border-outline-variant bg-surface-container-low" />
        <div className="h-64 animate-pulse rounded-xl border border-outline-variant bg-surface-container-low" />
      </div>
    );
  }

  if (gate.kind === "signin" || gate.kind === "notfound") {
    return (
      <div className="flex justify-center py-16">
        <WorkspaceGate variant={gate.kind} />
      </div>
    );
  }

  return <WorkspaceShell workspaceId={workspaceId} workspaceData={gate.workspace} />;
}
