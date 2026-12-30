"use client";

import { useEffect, useState, type JSX, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronsUpDown,
  Code,
  Folder,
  Home,
  LayoutDashboard,
  PanelRight,
  Plus,
  Search,
  Settings,
  Sparkles,
  User,
} from "lucide-react";
import { signOut, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { Button, buttonClassName } from "@/components/ui/button";
import { StatusBadge } from "@/components/site/status-badge";

/**
 * Wave 2 shared shell for the workspace pages (prototype_ui/html
 * workspace_list.html / workspace_home.html "Shared Shell"): left rail
 * (brand switcher, search, primary nav, dark profile card) + top bar
 * (ask/command, live status, New Workspace). Used by /workspace and
 * /workspace/[workspaceId]; the IDE keeps its own shell.
 */
export function AppFrame({
  children,
  workspaceId,
  projectId,
  onNewWorkspaceAction,
  searchTargetId = "workspace-search-input",
}: {
  children: ReactNode;
  workspaceId?: string;
  projectId?: string;
  /** Focuses the page's create-workspace field; defaults to linking /workspace. */
  onNewWorkspaceAction?: () => void;
  /** Id of the in-page search input the ⌘K/search controls focus. */
  searchTargetId?: string;
}): JSX.Element {
  const pathname = usePathname() ?? "";
  const [collapsed, setCollapsed] = useState(false);
  const { data: session } = useSession();
  const user = session?.user;
  const displayName = user?.name?.trim() || user?.email?.split("@")[0] || "Account";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  const focusSearch = (): void => {
    const target = document.getElementById(searchTargetId);
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
    target?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // focusSearch reads a stable prop; re-binding per render is harmless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTargetId]);

  const workspaceHomeHref = workspaceId ? `/workspace/${workspaceId}` : "/workspace";
  const ideHref =
    workspaceId && projectId
      ? `/workspace/${workspaceId}/projects/${projectId}`
      : workspaceHomeHref;
  const navItems: Array<{
    href: string;
    label: string;
    Icon: typeof Home;
    active: boolean;
  }> = [
    { href: "/", label: "Landing", Icon: Home, active: pathname === "/" },
    { href: "/login", label: "Login", Icon: User, active: pathname === "/login" },
    {
      href: "/workspace",
      label: "Workspace List",
      Icon: Folder,
      active: pathname === "/workspace",
    },
    {
      href: workspaceHomeHref,
      label: "Workspace Home",
      Icon: LayoutDashboard,
      active: pathname.startsWith("/workspace/") && !pathname.includes("/projects/"),
    },
    { href: ideHref, label: "IDE Shell", Icon: Code, active: pathname.includes("/projects/") },
    { href: "/settings", label: "Settings", Icon: Settings, active: pathname === "/settings" },
  ];

  return (
    <div className="flex items-start gap-4">
      {/* Left navigation rail (shared shell) */}
      <aside
        className={cn(
          "sticky top-4 hidden h-[calc(100dvh-7rem)] shrink-0 flex-col justify-between rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm transition-all duration-state-change ease-state-change md:flex",
          collapsed ? "w-[76px]" : "w-60",
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between px-1">
            <Link
              href="/"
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
            {!collapsed ? (
              <button
                type="button"
                aria-label="Collapse sidebar"
                onClick={() => setCollapsed(true)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface"
              >
                <PanelRight size={18} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="Expand sidebar"
                onClick={() => setCollapsed(false)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface"
              >
                <PanelRight size={18} aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={focusSearch}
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

        {/* Dark espresso profile card */}
        <Link
          href="/settings"
          aria-label="Account settings"
          className={cn(
            "flex items-center rounded-lg bg-primary p-3 text-on-primary shadow-sm",
            collapsed ? "justify-center" : "justify-between gap-2",
          )}
        >
          <span className={cn("flex min-w-0 items-center", !collapsed && "gap-2")}>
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
          </span>
          {!collapsed ? (
            <ChevronsUpDown
              size={18}
              className="shrink-0 text-on-primary-container"
              aria-hidden="true"
            />
          ) : null}
        </Link>
      </aside>

      {/* Main column: top bar + page content */}
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <header className="flex items-center justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest px-6 py-3 shadow-sm">
          <button
            type="button"
            onClick={focusSearch}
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

          <Link href="/" aria-label="Framelyt home" className="flex items-center gap-2 md:hidden">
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
            {onNewWorkspaceAction ? (
              <Button onClick={onNewWorkspaceAction}>
                <Plus size={18} aria-hidden="true" />
                New Workspace
              </Button>
            ) : (
              <Link href="/workspace" className={buttonClassName("primary", "default")}>
                <Plus size={18} aria-hidden="true" />
                New Workspace
              </Link>
            )}
            <Link
              href="/settings"
              aria-label="Account settings"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-outline-variant bg-secondary-container font-label text-label-md text-on-secondary-container"
            >
              <span aria-hidden="true">{initials || "A"}</span>
            </Link>
            {user ? (
              <button
                type="button"
                aria-label="Sign out"
                onClick={async () => {
                  await signOut();
                  window.location.href = "/login";
                }}
                className="hidden font-label text-label-md text-on-surface-variant transition-colors duration-state-change ease-state-change hover:text-on-surface lg:block"
              >
                Sign out
              </button>
            ) : null}
          </div>
        </header>

        {children}
      </div>
    </div>
  );
}
