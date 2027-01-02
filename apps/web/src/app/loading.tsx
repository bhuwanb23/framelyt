import type { JSX } from "react";

/**
 * Route loading fallback. Renders inside whichever shell owns the route
 * (landing column or the persistent AppFrame content region), so it just
 * needs a neutral centered pulse — no bare text flash (2027-01 fix).
 */
export default function Loading(): JSX.Element {
  return (
    <div className="flex items-center justify-center p-6" role="status" aria-label="Loading">
      <div className="flex w-full max-w-md flex-col gap-4">
        <div className="h-40 animate-pulse rounded-xl border border-outline-variant bg-surface-container-low" />
        <div className="h-24 animate-pulse rounded-xl border border-outline-variant bg-surface-container-low" />
      </div>
    </div>
  );
}
