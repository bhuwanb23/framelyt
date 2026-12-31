"use client";

import { useEffect, useState, type JSX } from "react";
import type { ArtifactDto } from "@onesource/shared";
import { getArtifact } from "@/lib/api/artifacts";

/**
 * 3.2.15: in-panel artifact preview. Generated documents can be opened and
 * read without leaving the conversation; "Open in editor" remains the full
 * editing path. Escape closes the preview (handled by the panel) and the
 * close button restores focus to the composer flow.
 */
export function ArtifactPreview({
  artifactId,
  title,
  onClose,
  onOpenInEditor,
}: {
  artifactId: string;
  title: string;
  onClose: () => void;
  onOpenInEditor: (artifactId: string, title: string) => void;
}): JSX.Element {
  const [artifact, setArtifact] = useState<ArtifactDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setArtifact(null);
    setError("");
    void getArtifact(artifactId)
      .then((dto) => {
        if (!cancelled) setArtifact(dto);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Could not load the artifact");
      });
    return () => {
      cancelled = true;
    };
  }, [artifactId]);

  return (
    <section
      aria-label="Artifact preview"
      className="border-t p-2"
      style={{ borderColor: "var(--outline-variant)" }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-xs font-semibold">{title}</p>
        <button
          type="button"
          className="rounded-lg border border-outline-variant px-2 py-0.5 text-[11px] hover:bg-surface-container"
          aria-label={`Open ${title} in editor`}
          onClick={() => onOpenInEditor(artifactId, title)}
        >
          Open in editor
        </button>
        <button
          type="button"
          className="rounded-lg border border-outline-variant px-2 py-0.5 text-[11px] hover:bg-surface-container"
          aria-label="Close artifact preview"
          onClick={onClose}
        >
          Close preview
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-error">
          {error}
        </p>
      ) : !artifact ? (
        <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Loading preview…
        </p>
      ) : (
        <>
          <p className="mt-1 text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
            {artifact.type} · {artifact.status} · v{artifact.currentVersion}
          </p>
          <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded bg-surface-container p-2 text-xs">
            {artifact.content || "(empty document)"}
          </pre>
        </>
      )}
    </section>
  );
}
