"use client";

import { useEffect, useState, type JSX } from "react";
import { extractProseMirrorText } from "@onesource/shared";
import { getDocument, listDocuments } from "@/lib/api/documents";

/**
 * Stage 3.13.22: split-screen source preview. Decks converted
 * from a document (3.13.13) keep `sourceDocumentId` (the
 * Document row id); this panel resolves its artifactId via the
 * project document list, then shows the document's title and
 * extracted plain text beside the editor so generated slides
 * can be checked against their source without leaving the studio.
 */

/** Document content is a JSON-encoded ProseMirror string. */
export function extractNodeText(content: string): string {
  return extractProseMirrorText(content);
}

interface SourcePreviewProps {
  documentId: string;
  projectId: string;
}

export function SourcePreview({ documentId, projectId }: SourcePreviewProps): JSX.Element {
  const [title, setTitle] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTitle(null);
    setText(null);
    setError(null);
    (async () => {
      const rows = await listDocuments(projectId);
      const row = rows.find((r) => r.id === documentId);
      if (!row) throw new Error("not found");
      return getDocument(row.artifactId);
    })()
      .then((doc) => {
        if (cancelled) return;
        setTitle(doc.title);
        setText(extractNodeText(doc.content).slice(0, 4000));
      })
      .catch(() => {
        if (!cancelled) setError("Source document unavailable.");
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, projectId]);

  return (
    <section
      aria-label="Source document preview"
      className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded border p-2"
      style={{ borderColor: "var(--outline-variant)" }}
    >
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        SOURCE DOCUMENT{title ? `: ${title}` : ""}
      </h3>
      {error ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          {error}
        </p>
      ) : text === null ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Loading source…
        </p>
      ) : (
        <pre className="whitespace-pre-wrap text-xs">{text || "(no extractable text)"}</pre>
      )}
    </section>
  );
}
