"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, RefreshCw } from "lucide-react";
import { IdeShell } from "@/components/ide/ide-shell";
import type { ProjectBundle } from "@/lib/types";

function IdeGate() {
  const params = useParams<{ workspaceId: string; projectId: string }>();
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "not_found" | "error">("loading");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await fetch(
        `/api/projects/${params.projectId}?workspaceId=${params.workspaceId}`,
      );
      if (res.status === 404 || res.status === 400) {
        setStatus("not_found");
        return;
      }
      if (!res.ok) {
        setStatus("error");
        return;
      }
      const data = (await res.json()) as ProjectBundle;
      setBundle(data);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [params.projectId, params.workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  if (status === "loading") {
    return (
      <div
        className="flex h-dvh w-screen flex-col p-4 gap-3"
        style={{ backgroundColor: "var(--bg-canvas)" }}
      >
        <div className="surface-card h-12 animate-pulse rounded-xl" />
        <div className="flex flex-1 gap-3">
          <div className="surface-card w-64 animate-pulse rounded-2xl" />
          <div className="surface-card flex-1 animate-pulse rounded-2xl" />
          <div className="surface-card w-80 animate-pulse rounded-2xl" />
        </div>
      </div>
    );
  }

  if (status === "not_found") {
    return (
      <div className="flex h-dvh w-screen items-center justify-center p-6">
        <div className="surface-card max-w-md rounded-3xl p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 text-xl font-semibold">Project not found</h1>
          <p className="mt-2 text-xs text-zinc-500">
            This project does not exist in the selected workspace or you do not have access.
          </p>
          <Link
            href={`/workspace/${params.workspaceId}`}
            className="mt-6 inline-block rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
          >
            Back to Workspace
          </Link>
        </div>
      </div>
    );
  }

  if (status === "error" || !bundle) {
    return (
      <div className="flex h-dvh w-screen items-center justify-center p-6">
        <div className="surface-card max-w-md rounded-3xl p-8 text-center">
          <h1 className="text-lg font-semibold">Unable to load IDE</h1>
          <p className="mt-1 text-xs text-zinc-500">Check database connectivity and retry.</p>
          <button
            onClick={load}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      </div>
    );
  }

  return <IdeShell initialBundle={bundle} />;
}

export default function ProjectIdePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-screen items-center justify-center text-xs text-zinc-400">
          Bootstrapping Framelyt IDE...
        </div>
      }
    >
      <IdeGate />
    </Suspense>
  );
}
