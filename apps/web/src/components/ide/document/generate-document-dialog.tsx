"use client";

import { useState, type JSX } from "react";
import {
  documentTypeSchema,
  type DocumentDto,
  type DocumentTemplateDto,
  type DocumentType,
  type GenerateDocumentPreviewDto,
} from "@onesource/shared";
import { createDocument, generateDocumentPreview } from "@/lib/api/documents";

type Props = {
  projectId: string;
  templates: DocumentTemplateDto[];
  onClose: () => void;
  onCreated: (dto: DocumentDto) => void;
};

type PmNode = { type?: string; content?: PmNode[]; text?: string };

function previewLines(content: string): string[] {
  let doc: PmNode;
  try {
    doc = JSON.parse(content) as PmNode;
  } catch {
    return [];
  }
  const lines: string[] = [];
  const textOf = (node: PmNode): string =>
    node.type === "text" ? (node.text ?? "") : (node.content ?? []).map(textOf).join("");
  for (const child of doc.content ?? []) {
    const text = textOf(child).trim();
    if (text) lines.push(child.type === "heading" ? `# ${text}` : text);
  }
  return lines;
}

/**
 * 3.4.6: AI document generation dialog. Two steps — generate a preview
 * (references + assumptions surfaced), then create the document from
 * the preview through the normal documents API.
 */
export function GenerateDocumentDialog({
  projectId,
  templates,
  onClose,
  onCreated,
}: Props): JSX.Element {
  const [prompt, setPrompt] = useState("");
  const [documentType, setDocumentType] = useState<DocumentType>("PRD");
  const [templateId, setTemplateId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<GenerateDocumentPreviewDto | null>(null);
  const [previewTitle, setPreviewTitle] = useState("");

  const generate = async (): Promise<void> => {
    if (!prompt.trim()) return;
    setBusy(true);
    setError("");
    try {
      const dto = await generateDocumentPreview(projectId, {
        prompt: prompt.trim(),
        documentType,
        templateId: templateId || undefined,
        sourceArtifactIds: [],
      });
      setPreview(dto);
      setPreviewTitle(dto.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setBusy(false);
    }
  };

  const create = async (): Promise<void> => {
    if (!preview) return;
    setBusy(true);
    setError("");
    try {
      const dto = await createDocument(projectId, {
        documentType: preview.documentType,
        title: previewTitle.trim() || preview.title,
        content: preview.content,
      });
      onCreated(dto);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the document");
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-24"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Generate document with AI"
        className="w-[36rem] max-w-[92vw] rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface shadow-xl"
      >
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-base font-semibold">Generate document with AI</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-outline-variant px-2 py-1 text-sm"
          >
            Close
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-4">
          {!preview ? (
            <>
              <label className="text-sm font-medium" htmlFor="generate-prompt">
                What should this document cover?
              </label>
              <textarea
                id="generate-prompt"
                aria-label="Generation prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                rows={4}
                placeholder="Create a complete PRD for our onboarding improvement initiative"
                className="mt-1 w-full rounded-xl border border-outline-variant px-2 py-1 text-sm"
              />
              <div className="mt-3 flex gap-2">
                <div className="flex-1">
                  <label className="sr-only" htmlFor="generate-type">
                    Document type
                  </label>
                  <select
                    id="generate-type"
                    aria-label="Generation document type"
                    value={documentType}
                    onChange={(event) => setDocumentType(event.target.value as DocumentType)}
                    className="w-full rounded-xl border border-outline-variant px-2 py-1 text-sm"
                  >
                    {documentTypeSchema.options.map((option) => (
                      <option key={option} value={option}>
                        {option.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1">
                  <label className="sr-only" htmlFor="generate-template">
                    Generation template
                  </label>
                  <select
                    id="generate-template"
                    aria-label="Generation template"
                    value={templateId}
                    onChange={(event) => setTemplateId(event.target.value)}
                    className="w-full rounded-xl border border-outline-variant px-2 py-1 text-sm"
                  >
                    <option value="">No template</option>
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {error ? (
                <p role="alert" className="mt-3 text-sm text-error">
                  {error}
                </p>
              ) : null}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  disabled={busy || !prompt.trim()}
                  onClick={() => void generate()}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-40"
                >
                  {busy ? "Generating…" : "Generate preview"}
                </button>
              </div>
            </>
          ) : (
            <>
              <label className="text-sm font-medium" htmlFor="generate-preview-title">
                Document title
              </label>
              <input
                id="generate-preview-title"
                aria-label="Generated document title"
                value={previewTitle}
                onChange={(event) => setPreviewTitle(event.target.value)}
                className="mt-1 w-full rounded-xl border border-outline-variant px-2 py-1 text-sm"
              />

              {preview.assumptions.length > 0 ? (
                <div className="mt-3">
                  <p className="text-sm font-medium">Assumptions (verify before relying)</p>
                  <ul className="mt-1 list-disc pl-5 text-sm text-on-surface-variant">
                    {preview.assumptions.map((assumption) => (
                      <li key={assumption}>{assumption}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {preview.references.length > 0 ? (
                <div className="mt-3">
                  <p className="text-sm font-medium">Sources used</p>
                  <ul className="mt-1 list-disc pl-5 text-sm text-on-surface-variant">
                    {preview.references.map((reference) => (
                      <li key={reference.label}>{reference.label}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div
                className="mt-3 rounded-xl border border-outline-variant p-3"
                aria-label="Generation preview"
              >
                {previewLines(preview.content).map((line, index) => (
                  <p
                    key={index}
                    className={
                      line.startsWith("# ") ? "mt-2 text-sm font-semibold" : "mt-1 text-sm"
                    }
                  >
                    {line.replace(/^# /, "")}
                  </p>
                ))}
              </div>

              {error ? (
                <p role="alert" className="mt-3 text-sm text-error">
                  {error}
                </p>
              ) : null}

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void create()}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-40"
                >
                  {busy ? "Creating…" : "Create document"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPreview(null)}
                  className="rounded-xl border border-outline-variant px-3 py-2 text-sm text-on-surface-variant hover:bg-surface-container hover:text-on-surface disabled:opacity-40"
                >
                  Discard preview
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
