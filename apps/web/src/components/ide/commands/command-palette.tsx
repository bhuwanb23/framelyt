"use client";

import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { useIde } from "@/features/ide/state/ide-context";
import { useDialogFocus } from "@/features/ide/hooks/use-dialog-focus";
import { useProjects } from "@/features/ide/hooks/use-ide-projects";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { useDocuments } from "@/features/ide/hooks/use-ide-documents";
import { createDocument, duplicateDocument } from "@/lib/api/documents";
import { createCanvas, duplicateCanvas, listCanvases, updateCanvas } from "@/lib/api/canvas";
import type { CanvasType, DocumentType } from "@onesource/shared";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { buildCommands, filterCommands, type IdeCommand, type PaletteContext } from "./registry";
import { cn } from "@/lib/utils";

/**
 * 3.1.6: command palette.
 * Ctrl/Cmd+K opens it from the shell. Input filters as you type. Arrow keys
 * move the active row. Enter or click runs the command. Esc, outside click,
 * or Ctrl/Cmd+K closes it. Commands come from registry.ts and run only
 * authorized actions through existing hooks and IdeContext.
 */

type Props = {
  open: boolean;
  onClose: () => void;
};

function toggleThemeInPage(): void {
  const dark = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", dark);
  window.localStorage.setItem("framelyt-theme", dark ? "dark" : "light");
}

export function CommandPalette({ open, onClose }: Props): JSX.Element | null {
  const ide = useIde();
  const router = useRouter();
  const { projects } = useProjects(ide.workspaceId);
  const { artifacts, rename: renameArtifact } = useArtifacts(ide.projectId);
  // 3.4.4: Document Studio commands read the same document list.
  const { documents } = useDocuments(ide.projectId);
  const { entities } = useBrain(ide.projectId);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // 3.1.11: trap Tab inside the dialog and restore focus on close.
  useDialogFocus(open, dialogRef);

  const ctx: PaletteContext = useMemo(
    () => ({
      openTab: (tab) => ide.openTab({ ...tab, projectId: ide.projectId }),
      setActiveTabId: (id) => ide.setActiveTabId(id),
      toggleSidebar: () => ide.toggleSidebar(),
      toggleBottom: () => ide.toggleBottom(),
      toggleSplit: () => ide.toggleSplit(),
      toggleAiPanel: () => ide.toggleAiPanel(),
      setAiPanelOpen: (nextOpen) => {
        if (ide.session.aiPanelOpen !== nextOpen) ide.toggleAiPanel();
      },
      setChatMode: (mode) => ide.setChatMode(mode),
      session: ide.session,
      tabs: ide.tabs,
      workspaceId: ide.workspaceId,
      projectId: ide.projectId,
      pushRoute: (path) => router.push(path),
      documents: documents.map((doc) => ({
        id: doc.artifactId,
        title: doc.title,
        documentType: doc.documentType,
        status: doc.status,
      })),
      activeTabId: ide.session.activeTabId,
      createStudioDocument: async (documentType) => {
        const created = await createDocument(ide.projectId, {
          documentType: documentType as DocumentType,
          title: `Untitled ${documentType.replace(/_/g, " ")}`,
        });
        ide.bumpDataVersion();
        ide.openTab({
          kind: "artifact",
          id: `artifact:${created.artifactId}`,
          title: created.title,
          projectId: ide.projectId,
        });
      },
      renameDocumentById: (artifactId) => {
        const summary = artifacts.find((artifact) => artifact.id === artifactId);
        const doc = documents.find((item) => item.artifactId === artifactId);
        const next = window.prompt("New document title", doc?.title ?? summary?.title ?? "");
        const title = next?.trim();
        if (!title || !summary || title === summary.title) return;
        void renameArtifact(artifactId, title, summary.currentVersion);
      },
      duplicateDocumentById: async (artifactId) => {
        const copy = await duplicateDocument(artifactId);
        ide.bumpDataVersion();
        ide.openTab({
          kind: "artifact",
          id: `artifact:${copy.artifactId}`,
          title: copy.title,
          projectId: ide.projectId,
        });
      },
      canvases: artifacts
        .filter((artifact) => artifact.type === "CANVAS" || artifact.type === "DIAGRAM")
        .map((artifact) => ({
          id: artifact.id,
          title: artifact.title,
          canvasType: artifact.type,
          status: artifact.status,
        })),
      createStudioCanvas: async (canvasType) => {
        const created = await createCanvas(ide.projectId, {
          canvasType: canvasType as CanvasType,
          title: `Untitled ${canvasType.replace(/_/g, " ")}`,
        });
        ide.bumpDataVersion();
        ide.openTab({
          kind: "artifact",
          id: `artifact:${created.artifactId}`,
          title: created.title,
          projectId: ide.projectId,
        });
      },
      renameCanvasByArtifactId: (artifactId) => {
        void (async () => {
          const summary = artifacts.find((artifact) => artifact.id === artifactId);
          const next = window.prompt("New canvas title", summary?.title ?? "");
          const title = next?.trim();
          if (!title || !summary || title === summary.title) return;
          const rows = await listCanvases(ide.projectId);
          const canvas = rows.find((row) => row.artifactId === artifactId);
          if (!canvas) return;
          await updateCanvas(canvas.id, { title });
          ide.bumpDataVersion();
        })();
      },
      duplicateCanvasByArtifactId: async (artifactId) => {
        const rows = await listCanvases(ide.projectId);
        const canvas = rows.find((row) => row.artifactId === artifactId);
        if (!canvas) return;
        const copy = await duplicateCanvas(canvas.id);
        ide.bumpDataVersion();
        ide.openTab({
          kind: "artifact",
          id: `artifact:${copy.artifactId}`,
          title: copy.title,
          projectId: ide.projectId,
        });
      },
      saveActiveCanvas: () => {
        const tabId = ide.session.activeTabId;
        const artifactId =
          tabId && tabId.startsWith("artifact:") ? tabId.slice("artifact:".length) : undefined;
        window.dispatchEvent(new CustomEvent("framelyt:canvas-save", { detail: { artifactId } }));
      },
      canvasAction: (action: string, layout?: string) => {
        const tabId = ide.session.activeTabId;
        const artifactId =
          tabId && tabId.startsWith("artifact:") ? tabId.slice("artifact:".length) : undefined;
        window.dispatchEvent(
          new CustomEvent("framelyt:canvas-action", { detail: { action, artifactId, layout } }),
        );
      },
      saveActiveDocument: () => {
        if (ide.session.activeTabId) ide.requestSave(ide.session.activeTabId);
      },
      showDocumentHistory: (artifactId) => {
        const doc = documents.find((item) => item.artifactId === artifactId);
        ide.openTab({
          kind: "artifact",
          id: `artifact:${artifactId}`,
          title: doc?.title ?? "Document",
          projectId: ide.projectId,
        });
        // The editor (already mounted, or just opened) listens for this.
        window.setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("framelyt:document-history", { detail: { artifactId } }),
          );
        }, 350);
      },
      notifyDocumentExport: (artifactId) => {
        const doc = documents.find((item) => item.artifactId === artifactId);
        ide.openTab({
          kind: "artifact",
          id: `artifact:${artifactId}`,
          title: doc?.title ?? "Document",
          projectId: ide.projectId,
        });
        window.setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("framelyt:document-export", { detail: { artifactId } }),
          );
        }, 350);
      },
      focusChatInput: () => {
        requestAnimationFrame(() => {
          const input = document.querySelector<HTMLInputElement>('[aria-label="Chat input"]');
          input?.focus();
        });
      },
      focusExplorerSearch: () => {
        requestAnimationFrame(() => {
          document.getElementById("explorer-search")?.focus();
        });
      },
      openGlobalSearch: () => {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "F", ctrlKey: true, shiftKey: true, bubbles: true }),
        );
      },
      toggleFullscreen: () => ide.toggleFullscreen(),
      resetLayout: () => ide.resetLayout(),
      resetSession: () => ide.resetSession(),
      openActivityCenter: () => ide.openBottomPanel("logs"),
      toggleTheme: () => toggleThemeInPage(),
      hasProject: ide.projectId !== "",
      projects: projects.map((project) => ({ id: project.id, name: project.name })),
      artifacts: artifacts.map((artifact) => ({
        id: artifact.id,
        title: artifact.title,
        type: artifact.type,
        status: artifact.status,
      })),
      entities: entities.map((entity) => ({
        id: entity.id,
        title: entity.title,
        type: entity.type,
        status: entity.status,
      })),
      recentTabs: ide.tabs
        .filter((tab) => tab.kind === "artifact" || tab.kind === "entity")
        .map((tab) => ({ id: tab.id, title: tab.title })),
    }),
    [ide, router, projects, artifacts, entities, documents, renameArtifact],
  );

  const allCommands = useMemo(() => buildCommands(ctx), [ctx]);
  const visible = useMemo(() => filterCommands(allCommands, query), [allCommands, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  if (!open) return null;

  const runCommand = async (command: IdeCommand): Promise<void> => {
    onClose();
    await command.run();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(visible.length - 1, prev + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const command = visible[activeIndex];
      if (command) void runCommand(command);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  let lastCategory = "";

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-24"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-[36rem] max-w-[92vw] overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-xl"
      >
        <label className="sr-only" htmlFor="command-palette-input">
          Search commands
        </label>
        <input
          id="command-palette-input"
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Type a command or search…"
          autoComplete="off"
          aria-controls="command-palette-list"
          aria-activedescendant={visible[activeIndex] ? `command-option-${activeIndex}` : undefined}
          className="w-full border-b border-outline-variant bg-surface-container-lowest px-4 py-3 text-base text-on-surface placeholder:text-on-surface-variant focus:outline-none"
        />
        <div
          ref={listRef}
          id="command-palette-list"
          role="listbox"
          tabIndex={0}
          className="max-h-80 overflow-y-auto p-1"
          aria-label="Commands"
        >
          {visible.length === 0 ? (
            <p className="px-3 py-4 text-sm" style={{ color: "var(--muted)" }}>
              No commands match.
            </p>
          ) : (
            visible.map((command, index) => {
              const showCategory = command.category !== lastCategory;
              lastCategory = command.category;
              return (
                <div key={command.id}>
                  {showCategory ? (
                    <p
                      className="px-3 pt-2 text-[11px] font-semibold tracking-wide"
                      style={{ color: "var(--muted)" }}
                    >
                      {command.category.toUpperCase()}
                    </p>
                  ) : null}
                  <div
                    key={command.id}
                    role="option"
                    id={`command-option-${index}`}
                    aria-selected={index === activeIndex}
                    data-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => void runCommand(command)}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-sm",
                      index === activeIndex
                        ? "bg-secondary-container font-medium text-on-secondary-container"
                        : "text-on-surface hover:bg-surface-container-low",
                    )}
                  >
                    <span>{command.label}</span>
                    {command.shortcut ? (
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        {command.shortcut}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
        <p
          className="border-t px-4 py-2 text-xs"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          Arrows move. Enter runs. Esc closes. Search workspace runs global search (Ctrl+Shift+F).
        </p>
      </div>
    </div>
  );
}
