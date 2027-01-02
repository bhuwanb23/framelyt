"use client";

import { useEffect, useState, type JSX, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronsUpDown,
  Code,
  Folder,
  LayoutDashboard,
  LogOut,
  PanelRight,
  Plus,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { signOut, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { AppCommandPalette } from "./app-command-palette";
import { CreateWorkspaceDialog } from "./create-workspace-dialog";
import { StatusBadge } from "@/components/site/status-badge";

/**
 * Shared shell for the workspace pages (prototype_ui/html workspace_list /
 * workspace_home "Shared Shell"): collapsible left rail + top bar. Since
 * the 2027-01 shell unification this is the ONE global app shell: flush
 * full-viewport (h-dvh) on /workspace, workspace home, and /settings —
 * no floating card inside a page column.
 *
 * Fix pass: the rail nav is CONTEXTUAL — Workspaces always; Workspace Home
 * only with a workspaceId; Open IDE only with a projectId. No Landing/Login
 * items and no self-loop fallbacks (the Wave 2 bug: both linked to the
 * current page). Mobile gets a chip nav row since the rail is md+.
 */
export function AppFrame({
  children,
  workspaceId,
  projectId,
  workspaceName,
}: {
  children: ReactNode;
  workspaceId?: string;
  projectId?: string;
  workspaceName?: string;
}): JSX.Element {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const { data: session } = useSession();
  const user = session?.user;
  const displayName = user?.name?.trim() || user?.email?.split("@")[0] || "Account";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  // ⌘K opens the app command palette from anywhere in the shell
  // (2027-01: replaces focus-a-page-input, which was dead on /settings).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSignOut = async (): Promise<void> => {
    await signOut();
    router.push("/login");
    router.refresh();
  };

  const navItems: Array<{
    href: string;
    label: string;
    Icon: typeof Folder;
    active: boolean;
  }> = [
    {
      href: "/workspace",
      label: "Workspaces",
      Icon: Folder,
      active: pathname === "/workspace",
    },
  ];
  if (workspaceId) {
    navItems.push({
      href: `/workspace/${workspaceId}`,
      label: "Workspace Home",
      Icon: LayoutDashboard,
      active:
        pathname === `/workspace/${workspaceId}` ||
        (pathname.startsWith(`/workspace/${workspaceId}/`) && !pathname.includes("/projects/")),
    });
  }
  if (workspaceId && projectId) {
    navItems.push({
      href: `/workspace/${workspaceId}/projects/${projectId}`,
      label: "Open IDE",
      Icon: Code,
      active: pathname.includes("/projects/"),
    });
  }
  navItems.push({
    href: "/settings",
    label: "Settings",
    Icon: Settings,
    active: pathname === "/settings",
  });

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      {/* Left navigation rail (shared shell) */}
      <aside
        className={cn(
          "hidden h-full shrink-0 flex-col justify-between border-r border-outline-variant bg-surface-container-lowest p-4 transition-all duration-state-change ease-state-change md:flex",
          collapsed ? "w-[76px]" : "w-60",
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between px-1">
            <Link
              href="/workspace"
              aria-label="Framelyt home"
              className={cn("flex items-center gap-2", collapsed && "justify-center")}
            >
              <span
                className="flex h-7 w-7 items-center justify-center rounded-md bg-primary font-headline text-label-lg text-on-primary"
                aria-hidden="true"
              >
                F
              </span>
              {!collapsed ? (
                <span className="font-headline text-title-md text-on-surface">Framelyt</span>
              ) : null}
            </Link>
            <button
              type="button"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed((v) => !v)}
              className="flex h-7 w-7 items-center justify-center rounded-md text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface"
            >
              <PanelRight size={18} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label={collapsed ? "Search" : undefined}
            title={collapsed ? "Search" : undefined}
            className={cn(
              "flex items-center rounded-md border border-outline-variant bg-surface-container-low px-3 py-2 text-on-surface-variant transition-colors duration-state-change ease-state-change hover:border-outline",
              collapsed ? "justify-center" : "w-full justify-between",
            )}
          >
            <span className="flex items-center gap-2">
              <Search size={16} aria-hidden="true" />
              {!collapsed ? <span className="font-body text-body-sm">Search</span> : null}
            </span>
            {!collapsed ? (
              <span className="rounded-sm border border-outline-variant bg-surface-container-lowest px-1.5 py-0.5 font-mono text-mono-sm">
                ⌘K
              </span>
            ) : null}
          </button>

          {workspaceName && !collapsed ? (
            <div className="flex flex-col gap-0.5 px-3">
              <span className="font-label text-label-sm uppercase text-on-surface-variant">
                Current workspace
              </span>
              <span className="truncate font-body text-title-md text-on-surface">
                {workspaceName}
              </span>
            </div>
          ) : null}

          <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
            {navItems.map(({ href, label, Icon, active }) => (
              <Link
                key={label}
                href={href}
                aria-current={active ? "page" : undefined}
                aria-label={label}
                title={collapsed ? label : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 font-label text-label-md transition-colors duration-state-change ease-state-change",
                  active
                    ? "bg-secondary-container text-on-secondary-container"
                    : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
                  collapsed && "justify-center px-2",
                )}
              >
                <Icon size={18} aria-hidden="true" className="shrink-0" />
                {!collapsed ? <span>{label}</span> : null}
              </Link>
            ))}
          </nav>
        </div>

        {/* Dark espresso profile card: identity link + sign-out */}
        <div
          className={cn(
            "flex items-center rounded-lg bg-primary p-3 text-on-primary shadow-sm",
            collapsed ? "justify-center" : "gap-2",
          )}
        >
          <Link
            href="/settings"
            aria-label="Account settings"
            className={cn("flex min-w-0 items-center", !collapsed && "flex-1 gap-2")}
          >
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-container font-headline text-label-md text-on-primary-container"
              aria-hidden="true"
            >
              {initials || "A"}
            </span>
            {!collapsed ? (
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-label text-label-md">{displayName}</span>
                <span className="truncate font-body text-body-sm text-on-primary-container">
                  {user?.email ?? ""}
                </span>
              </span>
            ) : null}
          </Link>
          {!collapsed ? (
            <>
              <ChevronsUpDown
                size={16}
                className="shrink-0 text-on-primary-container"
                aria-hidden="true"
              />
              {user ? (
                <button
                  type="button"
                  aria-label="Sign out"
                  onClick={() => void handleSignOut()}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-on-primary-container transition-colors duration-state-change ease-state-change hover:bg-primary-container hover:text-on-primary"
                >
                  <LogOut size={16} aria-hidden="true" />
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </aside>

      {/* Main column: top bar + mobile nav + page content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-lowest px-4 py-3 md:px-6">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden max-w-md flex-1 items-center justify-between rounded-md border border-outline-variant bg-surface-container-low px-3.5 py-2 text-on-surface-variant transition-colors duration-state-change ease-state-change hover:border-outline md:flex"
          >
            <span className="flex items-center gap-2">
              <Sparkles size={18} className="text-secondary" aria-hidden="true" />
              <span className="font-body text-body-md">Ask or type a command</span>
            </span>
            <span className="rounded-sm border border-outline-variant bg-surface-container-lowest px-1.5 py-0.5 font-mono text-mono-sm">
              ⌘K
            </span>
          </button>

          <Link
            href="/workspace"
            aria-label="Framelyt home"
            className="flex items-center gap-2 md:hidden"
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-md bg-primary font-headline text-label-lg text-on-primary"
              aria-hidden="true"
            >
              F
            </span>
            <span className="font-headline text-title-md text-on-surface">Framelyt</span>
          </Link>

          <div className="flex items-center gap-2">
            <StatusBadge className="hidden lg:inline-flex" />
            <Button onClick={() => setCreateOpen(true)}>
              <Plus size={18} aria-hidden="true" />
              New Workspace
            </Button>
            <Link
              href="/settings"
              aria-label="Account settings"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-outline-variant bg-secondary-container font-label text-label-md text-on-secondary-container"
            >
              <span aria-hidden="true">{initials || "A"}</span>
            </Link>
          </div>
        </header>

        <nav
          aria-label="Workspace navigation"
          className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-1 pt-3 md:hidden"
        >
          {navItems.map(({ href, label, active }) => (
            <Link
              key={label}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 font-label text-label-sm transition-colors duration-state-change ease-state-change",
                active
                  ? "border-transparent bg-secondary-container text-on-secondary-container"
                  : "border-outline-variant bg-surface-container-lowest text-on-surface-variant",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>

        {/* Scrollable content region; pages keep their own inner cards.
            Keyed by pathname for the subtle enter animation on route swap. */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          <div key={pathname} className="shell-content-enter">
            {children}
          </div>
        </div>
      </div>
      <AppCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNewWorkspace={() => setCreateOpen(true)}
        onSignOut={() => void handleSignOut()}
        workspaceId={workspaceId}
      />
      <CreateWorkspaceDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
