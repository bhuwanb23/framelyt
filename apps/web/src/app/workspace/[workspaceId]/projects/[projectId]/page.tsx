"use client";

import { useEffect, useState, type JSX } from "react";
import { useParams } from "next/navigation";
import { Lock, SearchX } from "lucide-react";
import type { ProjectDto, WorkspaceDto } from "@onesource/shared";
import { buttonClassName } from "@/components/ui/button";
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
      <div className="flex min-h-dvh items-center justify-center p-6">
        <section className="flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm">
          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-secondary-container text-on-secondary-container">
            <Lock size={22} aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="font-headline text-headline-md text-on-surface">Sign in required</h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Please sign in to open this project.
            </p>
          </div>
          <a href="/login" className={buttonClassName("primary", "default")}>
            Go to sign in
          </a>
        </section>
      </div>
    );
  }
  if (gate.kind === "notfound") {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <section className="flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm">
          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-secondary-container text-on-secondary-container">
            <SearchX size={22} aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="font-headline text-headline-md text-on-surface">Project not found</h1>
            <p className="font-body text-body-md text-on-surface-variant">
              This project does not exist here, or you do not have access to it.
            </p>
          </div>
          <a href={`/workspace/${workspaceId}`} className={buttonClassName("primary", "default")}>
            Back to workspace
          </a>
        </section>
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
    <div className="flex min-h-dvh items-center justify-center p-6">
      <section className="flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-headline text-headline-md text-on-surface">Could not open project</h1>
          <p role="alert" className="font-body text-body-md text-error">
            {message}
          </p>
        </div>
        <button
          type="button"
          className={buttonClassName("primary", "default")}
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
      </section>
    </div>
  );
}
