"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import { useRouter } from "next/navigation";
import { Bell, Command, Maximize2, Minimize2, RotateCcw, Search, Sparkles } from "lucide-react";
import type { ProjectDto } from "@onesource/shared";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { useIde } from "@/features/ide/state/ide-context";
import { useProjects } from "@/features/ide/hooks/use-ide-projects";
import { useWorkspaces } from "@/features/ide/hooks/use-ide-workspaces";
import { useApprovals } from "@/features/ide/hooks/use-ide-approvals";
import { useDocuments } from "@/features/ide/hooks/use-ide-documents";
import { signOut, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

/**
 * 3.1.2 + 3.1.6 + 3.1.7: IDE top navigation.
 * Workspace and project selectors switch routes for real.
 * The Commands button opens the palette (Ctrl/Cmd+K). Search opens the
 * global search dialog (Ctrl+Shift+F).
 */
export function TopBar(): JSX.Element {
  const ide = useIde();
  const router = useRouter();
  const { workspaces, loading: wsLoading } = useWorkspaces();
  const { projects, loading: prLoading } = useProjects(ide.workspaceId);
  const { approvals } = useApprovals(ide.projectId);
  const { data: session } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const pending = approvals.filter(
    (item) => item.state === "SUBMITTED" || item.state === "UNDER_REVIEW",
  ).length;
  const activeProject: ProjectDto | undefined = projects.find(
    (project) => project.id === ide.projectId,
  );
  const activeTab = ide.tabs.find((tab) => tab.id === ide.session.activeTabId);
  // 3.4.4: document tabs get a Documents breadcrumb segment.
  const { documents } = useDocuments(ide.projectId);
  const activeTabArtifactId =
    activeTab?.kind === "artifact" && activeTab.id.startsWith("artifact:")
      ? activeTab.id.slice("artifact:".length)
      : null;
  const activeTabIsDocument =
    activeTabArtifactId !== null && documents.some((doc) => doc.artifactId === activeTabArtifactId);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [menuOpen]);

  const switchWorkspace = (nextId: string): void => {
    if (!nextId || nextId === ide.workspaceId) return;
    router.push(`/workspace/${nextId}`);
  };

  const switchProject = (nextId: string): void => {
    if (!nextId || nextId === ide.projectId) return;
    router.push(`/workspace/${ide.workspaceId}/projects/${nextId}`);
  };

  const userLabel = session?.user?.name ?? session?.user?.email ?? "Signed in";

  const initials = userLabel
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-outline-variant bg-surface-container-lowest px-3 py-2">
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary font-headline text-sm font-semibold text-on-primary"
        >
          F
        </span>
        <span className="font-headline text-sm font-semibold text-on-surface">Framelyt</span>
      </span>

      <label className="sr-only" htmlFor="ide-workspace-select">
        Workspace
      </label>
      <select
        id="ide-workspace-select"
        value={ide.workspaceId}
        onChange={(event) => switchWorkspace(event.target.value)}
        className="max-w-44 rounded-lg border border-outline-variant bg-surface-container-low px-2 py-1.5 text-label-md text-on-surface"
        disabled={wsLoading && workspaces.length === 0}
      >
        {workspaces.length === 0 ? (
          <option value={ide.workspaceId}>Workspace</option>
        ) : (
          workspaces.map((workspace) => (
            <option key={workspace.id} value={workspace.id}>
              {workspace.name}
            </option>
          ))
        )}
      </select>

      <label className="sr-only" htmlFor="ide-project-select">
        Project
      </label>
      <select
        id="ide-project-select"
        value={ide.projectId}
        onChange={(event) => switchProject(event.target.value)}
        className="max-w-44 rounded-lg border border-outline-variant bg-surface-container-low px-2 py-1.5 text-label-md text-on-surface"
        disabled={prLoading && projects.length === 0}
      >
        {ide.projectId === "" ? <option value="">No project</option> : null}
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>

      <nav
        aria-label="Breadcrumb"
        className="hidden min-w-0 items-center gap-1.5 text-label-md text-on-surface-variant md:flex"
      >
        <a
          className="truncate rounded px-1 py-0.5 hover:bg-surface-container-low hover:text-on-surface"
          href={`/workspace/${ide.workspaceId}`}
        >
          {workspaces.find((workspace) => workspace.id === ide.workspaceId)?.name ?? "Workspace"}
        </a>
        <span aria-hidden="true" className="text-outline">
          /
        </span>
        <span className="truncate px-1 py-0.5">{activeProject?.name ?? "No project"}</span>
        {activeTab ? (
          <>
            <span aria-hidden="true" className="text-outline">
              /
            </span>
            {activeTabIsDocument ? (
              <>
                <span className="truncate px-1 py-0.5">Documents</span>
                <span aria-hidden="true" className="text-outline">
                  /
                </span>
              </>
            ) : null}
            <span className="truncate px-1 py-0.5 font-medium text-on-surface" aria-current="page">
              {activeTab.title}
            </span>
          </>
        ) : null}
      </nav>

      <div className="ml-auto flex items-center gap-1.5">
        <button
          type="button"
          title="Open global search (Ctrl+Shift+F)"
          aria-label="Search. Open global search"
          onClick={() => {
            document.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "F",
                ctrlKey: true,
                shiftKey: true,
                bubbles: true,
              }),
            );
          }}
          className="hidden items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-label-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface sm:flex"
        >
          <Search size={15} aria-hidden="true" />
          Search
        </button>
        <button
          type="button"
          title="Open command palette (Ctrl/Cmd+K)"
          aria-label="Commands. Open command palette"
          onClick={() => {
            document.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "k",
                ctrlKey: true,
                bubbles: true,
              }),
            );
          }}
          className="hidden items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-label-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface md:flex"
        >
          <Command size={15} aria-hidden="true" />
          Commands
        </button>
        <button
          type="button"
          onClick={() => ide.openBottomPanel("activity")}
          className="relative hidden items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-label-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface md:flex"
          aria-label={`Notifications, ${pending} pending approvals`}
        >
          <Bell size={15} aria-hidden="true" />
          Notifications
          {pending > 0 ? (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 font-label text-[10px] font-semibold text-on-error tabular-nums">
              {pending}
            </span>
          ) : null}
        </button>
        <Button onClick={ide.toggleAiPanel} aria-pressed={ide.session.aiPanelOpen} size="sm">
          <Sparkles size={15} aria-hidden="true" />
          {ide.session.aiPanelOpen ? "Hide AI panel" : "Show AI panel"}
        </Button>
        <button
          type="button"
          onClick={ide.toggleFullscreen}
          aria-pressed={ide.session.fullscreenOpen}
          title="Toggle fullscreen editor"
          className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-label-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface sm:flex"
        >
          {ide.session.fullscreenOpen ? (
            <Minimize2 size={15} aria-hidden="true" />
          ) : (
            <Maximize2 size={15} aria-hidden="true" />
          )}
          {ide.session.fullscreenOpen ? "Exit fullscreen" : "Fullscreen"}
        </button>
        <button
          type="button"
          onClick={ide.resetLayout}
          title="Reset layout to defaults"
          aria-label="Reset layout"
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-label-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
        >
          <RotateCcw size={15} aria-hidden="true" />
          <span className="hidden lg:inline">Reset layout</span>
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="flex items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-low px-2 py-1.5 text-label-md text-on-surface hover:bg-surface-container-high"
          >
            <span
              aria-hidden="true"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-primary font-label text-[11px] font-semibold text-on-primary"
            >
              {initials || "?"}
            </span>
            <span className="max-w-36 truncate">{userLabel}</span>
          </button>
          {menuOpen ? (
            <div
              role="menu"
              aria-label="Profile menu"
              className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-outline-variant bg-surface-container-lowest p-2 shadow-lg"
            >
              <p className="px-2 py-1 text-sm font-medium">{session?.user?.name ?? "User"}</p>
              <p className="px-2 pb-2 text-xs" style={{ color: "var(--muted)" }}>
                {session?.user?.email ?? ""}
              </p>
              <div className="border-t px-2 py-2" style={{ borderColor: "var(--border)" }}>
                <ThemeToggle />
              </div>
              <div className="border-t px-2 py-2" style={{ borderColor: "var(--border)" }}>
                <p className="text-xs font-semibold">Shortcuts</p>
                <ul className="mt-1 space-y-0.5 text-xs" style={{ color: "var(--muted)" }}>
                  <li>Ctrl/Cmd+K — Command palette</li>
                  <li>Ctrl+Shift+F — Search</li>
                  <li>Ctrl+S — Save</li>
                  <li>Ctrl+W — Close tab</li>
                  <li>Ctrl+Tab — Next tab</li>
                  <li>Ctrl+B — Toggle sidebar</li>
                  <li>Ctrl+J — Toggle AI panel</li>
                  <li>Alt+1…9 — Switch tab</li>
                  <li>Esc — Close dialog</li>
                </ul>
              </div>
              <button
                type="button"
                role="menuitem"
                className="w-full rounded-lg px-2 py-1 text-left text-sm text-error hover:bg-error-container hover:text-on-error-container"
                onClick={() => {
                  // Full reload (like the AppFrame sign-out): a client-side
                  // push to /login can race the stale session atom and get
                  // bounced back to /workspace by the login redirect.
                  void signOut().finally(() => {
                    window.location.href = "/login";
                  });
                }}
              >
                Sign out
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <span className={cn("sr-only")}>Pending approvals: {pending}</span>
    </header>
  );
}
