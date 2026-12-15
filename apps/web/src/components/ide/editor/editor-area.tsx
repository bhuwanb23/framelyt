"use client";

import type { JSX, ReactNode } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { TabBar } from "./tab-bar";
import { ShellErrorBoundary } from "../shell/error-boundary";

/**
 * 3.1.2: center workspace frame.
 * Section tabs render the panels passed in as children (behavior unchanged).
 * Artifact tabs are read-only previews until 3.1.4 adds editing.
 * The split slot is a labeled empty pane, not a fake split.
 */
export function EditorArea({ children }: { children: ReactNode }): JSX.Element {
  const ide = useIde();
  const { artifacts, error: artifactError } = useArtifacts(ide.projectId);
  const { entities, error: brainError } = useBrain(ide.projectId);
  const active = ide.tabs.find((tab) => tab.id === ide.session.activeTabId) ?? null;

  let body: ReactNode;
  if (!active) {
    body = (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-lg font-semibold">No tab open</p>
        <p className="max-w-md text-sm" style={{ color: "var(--muted)" }}>
          Open a feature from the left sidebar, or pick a recent artifact. Your work stays in this
          project, and the shell keeps the last tab active.
        </p>
      </div>
    );
  } else if (active.kind === "artifact") {
    const artifact = artifacts.find((item) => `artifact:${item.id}` === active.id);
    body = artifact ? (
      <div className="p-6">
        <h2 className="text-xl font-semibold">{artifact.title}</h2>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
          {artifact.type} · Version {artifact.currentVersion} · {artifact.status}
        </p>
        <p className="mt-4 text-sm" style={{ color: "var(--muted)" }}>
          Read-only preview. Editing and save arrive in 3.1.4.
        </p>
      </div>
    ) : (
      <div className="p-6">
        <h2 className="text-xl font-semibold">{active.title}</h2>
        <p role="alert" className="mt-2 text-sm text-red-600">
          {artifactError ||
            "This artifact is no longer in the project list. Close the tab or reload."}
        </p>
      </div>
    );
  } else if (active.kind === "entity") {
    const entity = entities.find((item) => `entity:${item.id}` === active.id);
    body = entity ? (
      <div className="p-6">
        <h2 className="text-xl font-semibold">{entity.title}</h2>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
          {entity.type} · Version {entity.version} · {entity.status}
          {entity.updatedAt ? ` · Updated ${entity.updatedAt.slice(0, 10)}` : ""}
        </p>
        <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          {entity.status === "ARCHIVED"
            ? "This record is archived. Restore it from the explorer. Full editing arrives with the Product Brain UI."
            : "Read-only preview. Full editing arrives with the Product Brain UI."}
        </p>
        <dl className="mt-4 space-y-2">
          {Object.entries(entity.payload).map(([key, value]) => (
            <div key={key} className="flex gap-2 text-sm">
              <dt className="w-36 shrink-0 font-medium">{key}</dt>
              <dd className="min-w-0 whitespace-pre-wrap">
                {Array.isArray(value) ? value.join(", ") : String(value)}
              </dd>
            </div>
          ))}
        </dl>
        {Object.keys(entity.payload).length === 0 ? (
          <p className="mt-4 text-sm" style={{ color: "var(--muted)" }}>
            No detail fields on this record.
          </p>
        ) : null}
      </div>
    ) : (
      <div className="p-6">
        <h2 className="text-xl font-semibold">{active.title}</h2>
        <p role="alert" className="mt-2 text-sm text-red-600">
          {brainError || "This record is no longer in the project list. Close the tab or reload."}
        </p>
      </div>
    );
  } else {
    body = (
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <h2 className="text-xl font-semibold">{active.title}</h2>
        {active.title === "Overview" ? (
          children
        ) : (
          <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
            This section arrives with its own feature phase. The shell proves layout, tabs, and
            navigation.
          </p>
        )}
      </div>
    );
  }

  return (
    <section aria-label="Editor" className="flex min-w-0 min-h-0 flex-1 flex-col">
      <TabBar />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <ShellErrorBoundary label="editor">{body}</ShellErrorBoundary>
        </div>
        {ide.session.splitOpen ? (
          <div
            className="hidden w-72 shrink-0 flex-col border-l p-4 lg:flex"
            style={{ borderColor: "var(--border)" }}
            aria-label="Split editor slot"
          >
            <p className="text-sm font-medium">Split editor</p>
            <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
              The split pane arrives in a later step. This slot keeps the layout honest.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
