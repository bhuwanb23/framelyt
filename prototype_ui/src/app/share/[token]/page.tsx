"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Lock, Sparkles, ArrowLeft, AlertTriangle } from "lucide-react";

interface SharedData {
  available: boolean;
  share?: {
    title: string;
    kind: string;
    access: string;
    createdBy: string;
    createdAt: string;
    content: string;
  };
}

export default function SharePreviewPage() {
  const params = useParams<{ token: string }>();
  const [data, setData] = useState<SharedData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/share/${params.token}`)
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => {
        setData({ available: false });
        setLoading(false);
      });
  }, [params.token]);

  return (
    <main className="min-h-dvh px-6 py-12">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Framelyt Public Preview
          </Link>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium text-zinc-500"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <Lock className="h-3 w-3" /> Read-only External Share
          </span>
        </div>

        {loading ? (
          <div className="surface-card h-80 animate-pulse rounded-3xl" />
        ) : !data?.available || !data.share ? (
          <div className="surface-card rounded-3xl p-12 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
            <h1 className="mt-4 text-xl font-semibold">Link unavailable</h1>
            <p className="mt-2 text-sm text-zinc-500">
              This share link has been revoked by its owner or does not exist.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
            >
              Return Home
            </Link>
          </div>
        ) : (
          <article className="float-card rounded-3xl p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {data.share.kind}
              </span>
              <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                {data.share.access}
              </span>
              <span className="text-xs text-zinc-400">Shared by {data.share.createdBy}</span>
            </div>

            <h1 className="mt-4 text-2xl font-semibold tracking-tight">{data.share.title}</h1>

            <div
              className="mt-6 whitespace-pre-wrap rounded-2xl border p-6 font-sans text-sm leading-relaxed text-zinc-700 dark:text-zinc-300"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            >
              {data.share.content}
            </div>

            <div
              className="mt-6 flex items-center justify-between border-t pt-4 text-xs text-zinc-400"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                Powered by Framelyt Product IDE
              </span>
              <span>No login required</span>
            </div>
          </article>
        )}
      </div>
    </main>
  );
}
