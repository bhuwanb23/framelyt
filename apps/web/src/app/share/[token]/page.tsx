"use client";

import { use, useEffect, useState, type JSX } from "react";
import type { SharedResourceDto } from "@onesource/shared";
import { previewSharedResource } from "@/lib/api/collaboration";

// Stage 3.15.19: public read-only shared resource page. No session is
// required; the token is the capability (hashed server-side, logged).
// Invalid/expired/revoked tokens render a generic not-found state.

export default function SharedResourcePage({
  params,
}: {
  params: Promise<{ token: string }>;
}): JSX.Element {
  const { token } = use(params);
  const [resource, setResource] = useState<SharedResourceDto | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");

  useEffect(() => {
    let cancelled = false;
    previewSharedResource(token)
      .then((r) => {
        if (!cancelled) {
          setResource(r);
          setState("ok");
        }
      })
      .catch(() => {
        if (!cancelled) setState("missing");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <main data-testid="shared-resource-page" className="mx-auto max-w-2xl p-6">
      {state === "loading" ? <p>Loading shared resource…</p> : null}
      {state === "missing" ? (
        <div>
          <h1 className="text-lg font-semibold">Link unavailable</h1>
          <p>This share link is invalid, expired, or has been revoked.</p>
        </div>
      ) : null}
      {state === "ok" && resource ? (
        <article>
          <p className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            Shared · {resource.kind} · {resource.access} access
          </p>
          <h1 data-testid="shared-resource-title" className="mt-1 text-xl font-semibold">
            {resource.title}
          </h1>
          {resource.content ? (
            <pre data-testid="shared-resource-content" className="mt-4 whitespace-pre-wrap text-sm">
              {resource.content}
            </pre>
          ) : (
            <p className="mt-4 text-sm" style={{ color: "var(--muted)" }}>
              No readable content.
            </p>
          )}
        </article>
      ) : null}
    </main>
  );
}
