"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";

/**
 * Global shell unification (2027-01): route -> chrome is decided
 * structurally here instead of CSS-hiding a one-size-fits-all layout.
 *
 * - `/` (landing): the Wave 1 site shell — header card + 1280px column +
 *   footer. This is the ONLY route with marketing chrome.
 * - App routes (`/workspace`, `/workspace/:id`, `/settings`): bare
 *   full-viewport wrapper; the pages render the shared AppFrame shell
 *   (flush rail + topbar + scrollable content) edge-to-edge.
 * - IDE project route: bare full-viewport; the IDE owns its chrome.
 * - Everything else (`/login`, `/share/*`, `/shared/*`): bare full-height
 *   column; pages carry their own branding.
 */
const IDE_ROUTE = /^\/workspace\/[^/]+\/projects\/[^/]+/;

export function RouteShell({ children }: { children: ReactNode }): React.JSX.Element {
  const pathname = usePathname() ?? "";

  if (pathname === "/") {
    return (
      <div className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6">{children}</main>
        <SiteFooter />
      </div>
    );
  }

  const isIdeRoute = IDE_ROUTE.test(pathname);
  const isAppRoute =
    pathname === "/settings" ||
    pathname === "/workspace" ||
    (pathname.startsWith("/workspace/") && !isIdeRoute);

  if (isAppRoute || isIdeRoute) {
    // AppFrame (app routes) and the IDE shell own the full viewport.
    return <div className="h-dvh w-full">{children}</div>;
  }

  return <div className="flex min-h-dvh flex-col">{children}</div>;
}
