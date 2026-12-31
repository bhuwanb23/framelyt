"use client";

import { use, useEffect, useState, type JSX } from "react";
import { Link2Off } from "lucide-react";
import type { SharedResourceDto } from "@onesource/shared";
import { previewSharedResource } from "@/lib/api/collaboration";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

// Stage 3.15.19: public read-only shared resource page. No session is
// required; the token is the capability (hashed server-side, logged).
// Invalid/expired/revoked tokens render a generic not-found state.
// Wave 5 (doc 24): branded minimal shell (wordmark card + honest
// security footer); landmarks/testids preserved verbatim.

function ShareFooter(): JSX.Element {
  return (
    <footer className="mt-6 text-center">
      <p className="text-xs text-on-surface-variant">
        Shared via Framelyt · Anonymous and read-only — anyone with this link can view this
        resource.
      </p>
    </footer>
  );
}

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
    <main data-testid="shared-resource-page" className="mx-auto w-full max-w-3xl px-6 py-10">
      <p className="font-headline text-title-md text-on-surface">
        Framelyt <span className="text-on-surface-variant">· Shared resource</span>
      </p>
      {state === "loading" ? (
        <div className="mt-6 rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-sm">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="mt-3 h-8 w-2/3" />
          <Skeleton className="mt-5 h-40 w-full" />
        </div>
      ) : null}
      {state === "missing" ? (
        <div className="mt-6 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm">
          <Link2Off size={28} aria-hidden="true" className="mx-auto text-on-surface-variant" />
          <h1 className="mt-3 text-lg font-semibold text-on-surface">Link unavailable</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-on-surface-variant">
            This share link is invalid, expired, or has been revoked. Ask the sender for a new link.
          </p>
        </div>
      ) : null}
      {state === "ok" && resource ? (
        <article className="mt-6 rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral" dot={false}>
              {resource.kind}
            </Badge>
            <Badge variant="neutral" dot={false}>
              {resource.access} access
            </Badge>
          </div>
          <h1
            data-testid="shared-resource-title"
            className="mt-3 font-headline text-headline-md text-on-surface"
          >
            {resource.title}
          </h1>
          {resource.content ? (
            <pre
              data-testid="shared-resource-content"
              className="mt-4 rounded-lg bg-surface-container-low p-4 font-body text-sm whitespace-pre-wrap text-on-surface"
            >
              {resource.content}
            </pre>
          ) : (
            <p className="mt-4 text-sm text-on-surface-variant">No readable content.</p>
          )}
        </article>
      ) : null}
      <ShareFooter />
    </main>
  );
}
