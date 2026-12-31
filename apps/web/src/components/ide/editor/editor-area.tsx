"use client";

import { useEffect, useRef, type JSX, type ReactNode } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { useIde } from "@/features/ide/state/ide-context";
import { useDialogFocus } from "@/features/ide/hooks/use-dialog-focus";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { TabBar } from "./tab-bar";
import { GenericArtifactEditor } from "./generic-artifact-editor";
import { DocumentEditor } from "../document/document-editor";
import { CanvasStudio } from "../canvas/canvas-studio";
import { CanvasErrorBoundary } from "../canvas/canvas-error-boundary";
import { ResearchWorkspace } from "../research/research-workspace";
import { IdeationWorkspace } from "../ideation/ideation-workspace";
import { ExecutionStudio } from "../tasks/execution-studio";
import { RequirementsWorkspace } from "../requirements/requirements-workspace";
import { DecisionsWorkspace } from "../decisions/decisions-workspace";
import { GraphExplorer } from "../graph/graph-explorer";
import { PresentationsWorkspace } from "../presentations/presentations-workspace";
import { AnalyticsWorkspace } from "../analytics/analytics-workspace";
import { RoadmapsWorkspace } from "../roadmaps/roadmaps-workspace";
import { StrategyWorkspace } from "../strategy/strategy-workspace";
import { resolveEditorKind } from "./registry";
import { useDocuments } from "@/features/ide/hooks/use-ide-documents";
import { EntityPreview } from "../preview/entity-preview";
import { ShellErrorBoundary } from "../shell/error-boundary";
import { PanelResizeHandle } from "../shell/panel-resize-handle";
import { LAYOUT_DEFAULTS, LAYOUT_LIMITS } from "@/features/ide/types/ide";

/**
 * 3.1.4: center editor.
 * Section tabs render the Overview children. Artifact tabs render the
 * generic editor. Entity tabs render a read-only preview. Artifact editors
 * stay mounted while you switch tabs, so unsaved text is kept.
 * The split pane shows the previously active tab when it fits.
 */
export function EditorArea({ children }: { children: ReactNode }): JSX.Element {
  const ide = useIde();
  const { artifacts, error: artifactError } = useArtifacts(ide.projectId);
  const { documents } = useDocuments(ide.projectId);
  const { entities, error: brainError } = useBrain(ide.projectId);
  const active = ide.tabs.find((tab) => tab.id === ide.session.activeTabId) ?? null;
  const prevActiveId = useRef<string | null>(null);

  // Track the previous active tab for the split pane.
  useEffect(() => {
    if (ide.session.activeTabId && ide.session.activeTabId !== prevActiveId.current) {
      prevActiveId.current = ide.session.activeTabId;
    }
  }, [ide.session.activeTabId]);

  const lastTab = ide.tabs.find((tab) => tab.id === ide.lastActiveTabId) ?? null;
  const confirmRef = useRef<HTMLDivElement>(null);
  // 3.1.11: trap Tab in the close confirm and return focus when it closes.
  useDialogFocus(ide.closeConfirmTabId !== null, confirmRef);

  const renderTab = (tab: (typeof ide.tabs)[number], keySuffix: string) => {
    if (tab.kind === "artifact") {
      const artifactId = tab.id.replace("artifact:", "");
      const summary = artifacts.find((item) => item.id === artifactId);
      const kind = resolveEditorKind(summary?.type ?? "DOCUMENT");
      if (!summary && artifactError) {
        return (
          <div key={tab.id + keySuffix} className="p-6">
            <h2 className="text-xl font-semibold">{tab.title}</h2>
            <p role="alert" className="mt-2 text-sm text-red-600">
              {artifactError || "This artifact is no longer in the project list."}
            </p>
          </div>
        );
      }
      // 3.4.3: artifacts with a Document row use the rich-text editor;
      // everything else keeps the generic text editor.
      const isDocument = documents.some((d) => d.artifactId === artifactId);
      if (kind === "canvas") {
        return (
          <div key={tab.id + keySuffix} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <CanvasErrorBoundary key={artifactId} artifactId={artifactId}>
              <CanvasStudio artifactId={artifactId} projectId={ide.projectId} />
            </CanvasErrorBoundary>
          </div>
        );
      }
      if (isDocument || kind === "document") {
        return <DocumentEditor key={tab.id + keySuffix} artifactId={artifactId} />;
      }
      return <GenericArtifactEditor key={tab.id + keySuffix} artifactId={artifactId} />;
    }
    if (tab.kind === "entity") {
      const entityId = tab.id.replace("entity:", "");
      const entity = entities.find((item) => item.id === entityId);
      if (!entity) {
        return (
          <div key={tab.id + keySuffix} className="p-6">
            <h2 className="text-xl font-semibold">{tab.title}</h2>
            <p role="alert" className="mt-2 text-sm text-red-600">
              {brainError || "This record is no longer in the project list."}
            </p>
          </div>
        );
      }
      return <EntityPreview key={tab.id + keySuffix} entity={entity} />;
    }
    if (tab.kind === "research") {
      return (
        <div key={tab.id + keySuffix} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ResearchWorkspace sessionId={tab.id.replace("research:", "")} />
        </div>
      );
    }
    return (
      <div key={tab.id + keySuffix} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6">
        <h2 className="text-xl font-semibold">{tab.title}</h2>
        {tab.title === "Overview" ? (
          children
        ) : tab.title === "Research" ? (
          <ResearchWorkspace />
        ) : tab.title === "Ideation" ? (
          <IdeationWorkspace />
        ) : tab.title === "Tasks" ? (
          <ExecutionStudio />
        ) : tab.title === "Requirements" ? (
          <RequirementsWorkspace />
        ) : tab.title === "Strategy" ? (
          <StrategyWorkspace />
        ) : tab.title === "Roadmaps" ? (
          <RoadmapsWorkspace />
        ) : tab.title === "Decisions" ? (
          <DecisionsWorkspace />
        ) : tab.title === "Graph" ? (
          <GraphExplorer />
        ) : tab.title === "Presentations" ? (
          <PresentationsWorkspace />
        ) : tab.title === "Analytics" ? (
          <AnalyticsWorkspace />
        ) : (
          <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
            This section arrives with its own feature phase. The shell proves layout, tabs, and
            navigation.
          </p>
        )}
      </div>
    );
  };

  const splitTab = ide.session.splitOpen && lastTab && lastTab.id !== active?.id ? lastTab : null;

  const confirmTab = ide.tabs.find((tab) => tab.id === ide.closeConfirmTabId) ?? null;
  const isOthersConfirm = ide.closeConfirmTabId === "__others__";
  const confirmTitle = isOthersConfirm ? "Close other tabs?" : (confirmTab?.title ?? "this tab");

  return (
    <section
      aria-label="Editor"
      id="ide-editor-region"
      tabIndex={-1}
      className="flex min-h-0 min-w-0 flex-1 flex-col outline-none ide-center-min"
    >
      <div className="flex items-stretch">
        <div className="min-w-0 flex-1">
          <TabBar />
        </div>
        <button
          type="button"
          onClick={ide.toggleFullscreen}
          aria-pressed={ide.session.fullscreenOpen}
          title="Toggle fullscreen editor"
          className="mr-2 flex shrink-0 items-center gap-1.5 self-center rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-label-md text-on-surface-variant hover:text-on-surface"
        >
          {ide.session.fullscreenOpen ? (
            <Minimize2 size={14} aria-hidden="true" />
          ) : (
            <Maximize2 size={14} aria-hidden="true" />
          )}
          {ide.session.fullscreenOpen ? "Exit fullscreen" : "Fullscreen"}
        </button>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Keep every open artifact editor mounted so switching tabs keeps unsaved text. */}
          {ide.tabs.map((tab) =>
            tab.kind === "artifact" ? (
              <div
                key={tab.id}
                className={active?.id === tab.id ? "flex min-h-0 flex-1 flex-col" : "hidden"}
                aria-hidden={active?.id !== tab.id}
              >
                <ShellErrorBoundary label="editor">{renderTab(tab, "")}</ShellErrorBoundary>
              </div>
            ) : null,
          )}
          {active && active.kind !== "artifact" ? (
            <ShellErrorBoundary label="editor">{renderTab(active, "-main")}</ShellErrorBoundary>
          ) : null}
          {!active ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-lg font-semibold">No tab open</p>
              <p className="max-w-md text-sm" style={{ color: "var(--muted)" }}>
                Open a feature from the left sidebar, or pick a recent artifact. Your work stays in
                this project, and the shell keeps the last tab active.
              </p>
            </div>
          ) : null}
        </div>
        {ide.session.splitOpen ? (
          <>
            <PanelResizeHandle
              label="Resize split editor"
              orientation="vertical"
              direction={-1}
              className="hidden lg:block"
              min={LAYOUT_LIMITS.splitWidth.min}
              max={LAYOUT_LIMITS.splitWidth.max}
              value={ide.session.splitWidth}
              onResize={(px) => ide.setSplitWidth(px)}
              onReset={() => ide.setSplitWidth(LAYOUT_DEFAULTS.splitWidth)}
            />
            <div
              className="hidden shrink-0 flex-col border-l lg:flex"
              style={{ width: ide.session.splitWidth, borderColor: "var(--border)" }}
              aria-label="Split editor pane"
            >
              <p className="border-b px-4 py-2 text-sm font-medium">Split editor</p>
              {splitTab ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <ShellErrorBoundary label="split editor">
                    {renderTab(splitTab, "-split")}
                  </ShellErrorBoundary>
                </div>
              ) : (
                <p className="p-4 text-sm" style={{ color: "var(--muted)" }}>
                  Switch to another tab and it will show here. Artifact tabs only.
                </p>
              )}
            </div>
          </>
        ) : null}
      </div>

      {ide.closeConfirmTabId ? (
        <div
          ref={confirmRef}
          role="alertdialog"
          aria-label="Unsaved changes"
          aria-describedby="close-confirm-text"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
        >
          <div
            className="w-96 max-w-[90vw] rounded border bg-[var(--background)] p-4 shadow-xl"
            style={{ borderColor: "var(--border)" }}
          >
            <h3 className="text-base font-semibold">Unsaved changes</h3>
            <p id="close-confirm-text" className="mt-1 text-sm">
              {isOthersConfirm
                ? "Some other tabs have unsaved changes. Close them and lose that text?"
                : `"${confirmTitle}" has unsaved changes. Save before closing, or discard the text?`}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {!isOthersConfirm ? (
                <button
                  type="button"
                  onClick={() => {
                    if (ide.closeConfirmTabId) ide.requestSaveAndClose(ide.closeConfirmTabId);
                    ide.setCloseConfirmTabId(null);
                  }}
                  className="rounded bg-neutral-900 px-3 py-1 text-sm font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
                >
                  Save and close
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  if (ide.closeConfirmTabId) ide.closeTabNow(ide.closeConfirmTabId);
                }}
                className="rounded border px-3 py-1 text-sm text-red-600"
                style={{ borderColor: "var(--border)" }}
              >
                Discard and close
              </button>
              <button
                type="button"
                data-autofocus
                onClick={() => ide.setCloseConfirmTabId(null)}
                className="rounded border px-3 py-1 text-sm"
                style={{ borderColor: "var(--border)" }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
