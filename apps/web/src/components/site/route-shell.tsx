"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AppFrame } from "@/components/workspace/app-frame";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";

/**
 * Global shell map (2027-01): route -> chrome is decided structurally
 * here instead of CSS-hiding a one-size-fits-all layout.
 *
 * - `/` (landing): the Wave 1 site shell — header card + 1280px column +
 *   footer. This is the ONLY route with marketing chrome.
 * - App routes (`/workspace`, `/workspace/:id`, `/settings`): ONE
 *   persistent AppFrame owned here, so the sidebar/topbar never remount
 *   between pages (no flash, collapse state survives navigation). Pages
 *   render content only; the workspace-home frame publishes its name via
 *   `useWorkspaceNameSetter` for the rail label.
 * - IDE project route: bare full-viewport; the IDE owns its chrome.
 * - Everything else (`/login`, `/share/*`, `/shared/*`): bare full-height
 *   column; pages carry their own branding.
 */
const IDE_ROUTE = /^\/workspace\/[^/]+\/projects\/[^/]+/;
const WORKSPACE_ROUTE = /^\/workspace\/([^/]+)/;

const WorkspaceNameContext = createContext<(name: string | null) => void>(() => {});

/** Workspace-home frame publishes the current workspace name for the rail. */
export function useWorkspaceNameSetter(): (name: string | null) => void {
  return useContext(WorkspaceNameContext);
}

export function RouteShell({ children }: { children: ReactNode }): React.JSX.Element {
  const pathname = usePathname() ?? "";
  const [workspaceName, setWorkspaceName] = useState<string | null>(null);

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

  if (isIdeRoute) {
    return <div className="h-dvh w-full">{children}</div>;
  }

  if (isAppRoute) {
    const workspaceId = pathname.match(WORKSPACE_ROUTE)?.[1];
    return (
      <WorkspaceNameContext.Provider value={setWorkspaceName}>
        <AppFrame workspaceId={workspaceId} workspaceName={workspaceName ?? undefined}>
          {children}
        </AppFrame>
      </WorkspaceNameContext.Provider>
    );
  }

  return <div className="flex min-h-dvh flex-col">{children}</div>;
}
