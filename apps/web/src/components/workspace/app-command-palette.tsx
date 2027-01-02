"use client";

import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Accessibility,
  Bell,
  Eye,
  Folder,
  Handshake,
  LayoutDashboard,
  LogOut,
  Moon,
  Palette,
  Plus,
  Search,
  Settings,
  User,
  type LucideIcon,
} from "lucide-react";
import type { WorkspaceDto } from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";
import { useDialogFocus } from "@/features/ide/hooks/use-dialog-focus";
import { cn } from "@/lib/utils";

/**
 * 2027-01 (broken-flow fix): app-level command palette for the global
 * AppFrame shell. ⌘K / the search buttons open it on every app page
 * (workspace list, home, settings) — replacing the old focus-a-page-input
 * behaviour that was dead on /settings. Commands are real navigation and
 * actions only: sections deep-link, workspaces are fetched live, and the
 * New Workspace / theme / sign-out actions run for real.
 */
type Command = {
  id: string;
  label: string;
  hint?: string;
  Icon: LucideIcon;
  run: () => void;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onNewWorkspace: () => void;
  onSignOut: () => void;
  workspaceId?: string;
};

const SETTING_SECTIONS: Array<{ key: string; label: string; Icon: LucideIcon }> = [
  { key: "profile", label: "Profile", Icon: User },
  { key: "appearance", label: "Appearance", Icon: Palette },
  { key: "notifications", label: "Notifications", Icon: Bell },
  { key: "collaboration", label: "Collaboration defaults", Icon: Handshake },
  { key: "presence", label: "Presence", Icon: Eye },
  { key: "accessibility", label: "Accessibility", Icon: Accessibility },
];

export function AppCommandPalette({
  open,
  onClose,
  onNewWorkspace,
  onSignOut,
  workspaceId,
}: Props): JSX.Element | null {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useDialogFocus(open, dialogRef);

  // Fresh workspace list on every open; reset query/selection.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    let cancelled = false;
    void apiFetch<WorkspaceDto[]>("/workspaces")
      .then((list) => {
        if (!cancelled) setWorkspaces(list);
      })
      .catch(() => {
        if (!cancelled) setWorkspaces([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const go = (href: string): void => {
    onClose();
    router.push(href);
  };

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      {
        id: "nav-workspaces",
        label: "Go to Workspaces",
        Icon: Folder,
        run: () => go("/workspace"),
      },
    ];
    if (workspaceId) {
      list.push({
        id: "nav-home",
        label: "Go to Workspace Home",
        Icon: LayoutDashboard,
        run: () => go(`/workspace/${workspaceId}`),
      });
    }
    list.push({
      id: "nav-settings",
      label: "Go to Settings",
      Icon: Settings,
      run: () => go("/settings"),
    });
    for (const section of SETTING_SECTIONS) {
      list.push({
        id: `nav-section-${section.key}`,
        label: `Settings — ${section.label}`,
        Icon: section.Icon,
        run: () => go(`/settings?section=${section.key}`),
      });
    }
    for (const ws of workspaces) {
      list.push({
        id: `ws-${ws.id}`,
        label: ws.name,
        hint: "Workspace",
        Icon: Folder,
        run: () => go(`/workspace/${ws.id}`),
      });
    }
    list.push(
      {
        id: "act-new-workspace",
        label: "Create new workspace",
        Icon: Plus,
        run: () => {
          onClose();
          onNewWorkspace();
        },
      },
      {
        id: "act-theme",
        label: "Toggle dark mode",
        Icon: Moon,
        run: () => {
          const dark = !document.documentElement.classList.contains("dark");
          document.documentElement.classList.toggle("dark", dark);
          window.localStorage.setItem("framelyt-theme", dark ? "dark" : "light");
          onClose();
        },
      },
      {
        id: "act-sign-out",
        label: "Sign out",
        Icon: LogOut,
        run: () => {
          onClose();
          onSignOut();
        },
      },
    );
    return list;
    // go/onClose/onNewWorkspace/onSignOut are stable enough for a menu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, workspaces]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || (c.hint ?? "").toLowerCase().includes(q),
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex((i) => Math.min(i, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-command-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  if (!open) return null;

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      filtered[activeIndex]?.run();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        data-testid="app-command-palette"
        className="flex max-h-[70vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-outline-variant px-4">
          <Search size={18} className="shrink-0 text-on-surface-variant" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            data-autofocus
            aria-label="Search commands"
            placeholder="Type a command or search…"
            className="w-full bg-transparent py-3.5 font-body text-body-md text-on-surface outline-none placeholder:text-on-surface-variant"
          />
          <kbd className="shrink-0 rounded-sm border border-outline-variant bg-surface-container-lowest px-1.5 py-0.5 font-mono text-mono-sm text-on-surface-variant">
            esc
          </kbd>
        </div>
        <div ref={listRef} role="listbox" aria-label="Commands" className="overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center font-body text-body-md text-on-surface-variant">
              No commands match “{query}”.
            </p>
          ) : (
            filtered.map((command, index) => {
              const Icon = command.Icon;
              const active = index === activeIndex;
              return (
                <button
                  key={command.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-command-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => command.run()}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-state-change ease-state-change",
                    active
                      ? "bg-secondary-container text-on-secondary-container"
                      : "text-on-surface hover:bg-surface-container-low",
                  )}
                >
                  <Icon size={18} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-label text-label-md">
                    {command.label}
                  </span>
                  {command.hint ? (
                    <span className="shrink-0 font-body text-body-sm text-on-surface-variant">
                      {command.hint}
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
