"use client";

import { useEffect, useState, type JSX } from "react";
import { useParams } from "next/navigation";
import type { ProjectDto, WorkspaceDto } from "@onesource/shared";
import { WorkspaceShell } from "@/components/ide/workspace-shell";
import { IdeShell } from "@/components/ide/shell/ide-shell";
import { IdeProvider } from "@/features/ide/state/ide-context";
import { ApiError, apiFetch } from "@/lib/api-client";

/**
 * 3.1.1 + 3.1.2: IDE route. Access is proven by the backend before content shows.
 * 401 -> sign-in block. 404 -> not-found block. Valid -> full application shell.
 */
type Gate =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "signin" }
  | { kind: "notfound" }
  | { kind: "error"; message: string };

function GateSkeleton(): JSX.Element {
  return (
    <div className="flex h-dvh flex-col" aria-label="Loading project">
      <div className="h-12 animate-pulse border-b" style={{ borderColor: "var(--border)" }} />
      <div className="flex flex-1">
        <div
          className="hidden w-56 animate-pulse border-r md:block"
          style={{ borderColor: "var(--border)" }}
        />
        <div className="flex-1 space-y-3 p-6">
          <div className="h-6 w-48 animate-pulse rounded" />
          <div className="h-4 w-72 animate-pulse rounded" />
          <div className="h-24 animate-pulse rounded" />
        </div>
        <div
          className="hidden w-80 animate-pulse border-l lg:block"
          style={{ borderColor: "var(--border)" }}
        />
      </div>
      <div className="h-8 animate-pulse border-t" style={{ borderColor: "var(--border)" }} />
      <p className="sr-only">Opening project…</p>
    </div>
  );
}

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
    return <GateSkeleton />;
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
    return <GateErrorMessage message={gate.message} />;
  }

  return (
    <IdeProvider workspaceId={workspaceId} projectId={projectId}>
      <IdeShell>
        <WorkspaceShell workspaceId={workspaceId} projectId={projectId} showHeaderStrip={false} />
      </IdeShell>
    </IdeProvider>
  );
}

function GateErrorMessage({ message }: { message: string }): JSX.Element {
  return (
    <div className="p-6">
      <h1 className="text-xl font-semibold">Could not open project</h1>
      <p role="alert" className="mt-2 text-sm text-red-600">
        {message}
      </p>
      <button
        type="button"
        className="mt-3 rounded border px-3 py-1 text-sm"
        onClick={() => window.location.reload()}
      >
        Try again
      </button>
    </div>
  );
}
