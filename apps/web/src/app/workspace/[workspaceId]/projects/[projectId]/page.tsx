"use client";

import { useEffect, useState, type JSX } from "react";
import { useParams } from "next/navigation";
import type { ProjectDto, WorkspaceDto } from "@onesource/shared";
import { WorkspaceShell } from "@/components/ide/workspace-shell";
import { IdeProvider } from "@/features/ide/state/ide-context";
import { ApiError, apiFetch } from "@/lib/api-client";

/**
 * 3.1.1: IDE route. Access is proven by the backend before content shows.
 * 401 -> sign-in block. 404 -> not-found block. Valid -> shell with this project.
 */
type Gate =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "signin" }
  | { kind: "notfound" }
  | { kind: "error"; message: string };

export default function ProjectIdePage(): JSX.Element {
  const params = useParams<{ workspaceId: string; projectId: string }>();
  const workspaceId = params.workspaceId ?? "";
  const projectId = params.projectId ?? "";
  const [gate, setGate] = useState<Gate>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [workspace, project] = await Promise.all([
          apiFetch<WorkspaceDto>(`/workspaces/${workspaceId}`),
          apiFetch<ProjectDto>(`/projects/${projectId}`),
        ]);
        if (!alive) return;
        if (project.workspaceId !== workspaceId) {
          setGate({ kind: "notfound" });
          return;
        }
        void workspace;
        setGate({ kind: "ready" });
      } catch (err) {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 401) {
          setGate({ kind: "signin" });
        } else if (err instanceof ApiError && err.status === 404) {
          setGate({ kind: "notfound" });
        } else {
          setGate({
            kind: "error",
            message: err instanceof Error ? err.message : "Could not open this project",
          });
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [workspaceId, projectId]);

  if (gate.kind === "loading") {
    return <p className="p-6 text-sm">Opening project…</p>;
  }
  if (gate.kind === "signin") {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold">Sign in required</h1>
        <p className="mt-2 text-sm">Please sign in to open this project.</p>
        <a className="mt-3 inline-block text-sm font-medium underline" href="/login">
          Go to sign in
        </a>
      </div>
    );
  }
  if (gate.kind === "notfound") {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold">Project not found</h1>
        <p className="mt-2 text-sm">
          This project does not exist here, or you do not have access to it.
        </p>
        <a
          className="mt-3 inline-block text-sm font-medium underline"
          href={`/workspace/${workspaceId}`}
        >
          Back to workspace
        </a>
      </div>
    );
  }
  if (gate.kind === "error") {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold">Could not open project</h1>
        <p role="alert" className="mt-2 text-sm text-red-600">
          {gate.message}
        </p>
      </div>
    );
  }

  return (
    <IdeProvider workspaceId={workspaceId} projectId={projectId}>
      <WorkspaceShell workspaceId={workspaceId} projectId={projectId} />
    </IdeProvider>
  );
}
