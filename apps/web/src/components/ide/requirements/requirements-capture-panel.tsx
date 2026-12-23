"use client";

import { useState } from "react";
import type {
  ExtractRequirementsOutput,
  GenerateMode,
  GenerateRequirementsOutput,
  RequirementSourceKind,
} from "@onesource/shared";
import { bulkCreateRequirements, extractPreview, generatePreview } from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";

interface Props {
  projectId: string;
  onCreated: () => void;
}

/**
 * Stage 3.8.4 capture/import + 3.8.5 AI generation. Both flows are
 * preview-first: checkboxes pick candidates, bulk apply creates them
 * (server dedupes by title and stamps evidence excerpts).
 */
export function RequirementsCapturePanel({ projectId, onCreated }: Props) {
  // Extract state
  const [sourceKind, setSourceKind] = useState<RequirementSourceKind>("NOTES");
  const [sourceId, setSourceId] = useState("");
  const [notesText, setNotesText] = useState("");
  const [extractResult, setExtractResult] = useState<ExtractRequirementsOutput | null>(null);
  const [extractChecked, setExtractChecked] = useState<Record<number, boolean>>({});
  const [extractBusy, setExtractBusy] = useState(false);

  // Generate state
  const [genMode, setGenMode] = useState<GenerateMode>("FEATURE_TEXT");
  const [genSourceId, setGenSourceId] = useState("");
  const [genFocus, setGenFocus] = useState("");
  const [genResult, setGenResult] = useState<GenerateRequirementsOutput | null>(null);
  const [genChecked, setGenChecked] = useState<Record<number, boolean>>({});
  const [genBusy, setGenBusy] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runExtract() {
    setExtractBusy(true);
    setError(null);
    setNotice(null);
    try {
      const out = await extractPreview(projectId, {
        sourceKind,
        sourceId: sourceKind === "NOTES" ? undefined : sourceId.trim() || undefined,
        text: sourceKind === "NOTES" ? notesText : undefined,
      });
      setExtractResult(out);
      const initial: Record<number, boolean> = {};
      out.candidates.forEach((c, i) => {
        initial[i] = !c.duplicateOfKey;
      });
      setExtractChecked(initial);
    } catch {
      setError("Extraction failed. Check the source and try again.");
    } finally {
      setExtractBusy(false);
    }
  }

  async function applyExtract() {
    if (!extractResult) return;
    const selected = extractResult.candidates
      .filter((_, i) => extractChecked[i])
      .map((c) => ({
        title: c.title,
        description: c.description,
        reqType: c.reqType,
        priority: c.priority,
        origin: c.origin,
        rationale: c.rationale,
        openQuestions: c.openQuestions,
        sourceExcerpt: c.sourceExcerpt,
        sourceLocation: sourceKind === "NOTES" ? "Imported notes" : `${sourceKind} ${sourceId}`,
      }));
    if (selected.length === 0) return;
    setError(null);
    try {
      const result = await bulkCreateRequirements(projectId, { requirements: selected });
      setNotice(
        `Created ${result.created.length} requirement(s)` +
          (result.skippedTitles.length > 0
            ? `; skipped ${result.skippedTitles.length} duplicate(s)`
            : "") +
          ".",
      );
      setExtractResult(null);
      onCreated();
    } catch {
      setError("Could not create the selected requirements. Try again.");
    }
  }

  async function runGenerate() {
    setGenBusy(true);
    setError(null);
    setNotice(null);
    try {
      const out = await generatePreview(projectId, {
        mode: genMode,
        sourceId: genMode === "FEATURE_TEXT" ? undefined : genSourceId.trim() || undefined,
        focus: genFocus.trim(),
      });
      setGenResult(out);
      const initial: Record<number, boolean> = {};
      out.requirements.forEach((_, i) => {
        initial[i] = true;
      });
      setGenChecked(initial);
    } catch {
      setError("Generation failed. Try again with a clearer focus.");
    } finally {
      setGenBusy(false);
    }
  }

  async function applyGenerate() {
    if (!genResult) return;
    const selected = genResult.requirements
      .filter((_, i) => genChecked[i])
      .map((r) => ({
        title: r.title,
        description: r.description,
        reqType: r.reqType,
        priority: r.priority,
        rationale: r.rationale,
        origin: "SUGGESTED" as const,
        openQuestions: r.assumptions?.map((a) => `Assumption: ${a}`),
        acceptanceCriteria: r.acceptanceCriteria?.map((c) => ({ format: c.format, text: c.text })),
      }));
    if (selected.length === 0) return;
    setError(null);
    try {
      const result = await bulkCreateRequirements(projectId, { requirements: selected });
      setNotice(
        `Created ${result.created.length} generated requirement(s)` +
          (result.skippedTitles.length > 0
            ? `; skipped ${result.skippedTitles.length} duplicate(s)`
            : "") +
          ".",
      );
      setGenResult(null);
      onCreated();
    } catch {
      setError("Could not create the selected requirements. Try again.");
    }
  }

  return (
    <div
      aria-label="Capture and generate requirements"
      className="flex max-w-2xl flex-col gap-4 border-t pt-4"
    >
      {notice ? <p className="text-sm">{notice}</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Capture &amp; import (3.8.4)</h3>
        <label className={labelCls} htmlFor="req-source-kind">
          Source kind
        </label>
        <select
          id="req-source-kind"
          className={inputCls}
          value={sourceKind}
          onChange={(e) => setSourceKind(e.target.value as RequirementSourceKind)}
        >
          <option value="NOTES">Raw notes</option>
          <option value="DOCUMENT">PRD document (artifact id)</option>
          <option value="CONCEPT">Approved concept (id)</option>
          <option value="RESEARCH_SESSION">Research session (id)</option>
          <option value="CANVAS">Canvas diagram (artifact id)</option>
        </select>
        {sourceKind !== "NOTES" ? (
          <>
            <label className={labelCls} htmlFor="req-source-id">
              Source id
            </label>
            <input
              id="req-source-id"
              className={inputCls}
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              placeholder="Paste the source id"
            />
          </>
        ) : (
          <>
            <label className={labelCls} htmlFor="req-notes-text">
              Notes text
            </label>
            <textarea
              id="req-notes-text"
              className={inputCls}
              rows={4}
              value={notesText}
              onChange={(e) => setNotesText(e.target.value)}
              placeholder="Paste meeting notes, transcript, or raw requirements…"
            />
          </>
        )}
        <button
          type="button"
          className="self-start rounded border px-3 py-1.5 text-sm"
          disabled={extractBusy}
          onClick={() => void runExtract()}
        >
          {extractBusy ? "Extracting…" : "Extract candidates"}
        </button>
        {extractResult ? (
          <div aria-label="Extraction preview" className="flex flex-col gap-2 rounded border p-3">
            {extractResult.candidates.map((c, i) => (
              <label
                key={i}
                className="flex items-start gap-2 text-sm"
                htmlFor={`req-extract-${i}`}
              >
                <input
                  id={`req-extract-${i}`}
                  type="checkbox"
                  checked={Boolean(extractChecked[i])}
                  disabled={Boolean(c.duplicateOfKey)}
                  onChange={(e) =>
                    setExtractChecked((prev) => ({ ...prev, [i]: e.target.checked }))
                  }
                />
                <span>
                  <strong>{c.title}</strong> · {c.reqType} · {c.origin}
                  {c.duplicateOfKey ? (
                    <span className="ml-1 text-destructive">Duplicate of {c.duplicateOfKey}</span>
                  ) : null}
                  <span className="block text-muted-foreground">{c.description}</span>
                </span>
              </label>
            ))}
            {extractResult.questions.length > 0 ? (
              <ul className="list-disc pl-5 text-xs text-muted-foreground">
                {extractResult.questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            ) : null}
            <button
              type="button"
              className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
              onClick={() => void applyExtract()}
            >
              Create selected extracted requirements
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Generate MVP requirements (3.8.5)</h3>
        <label className={labelCls} htmlFor="req-gen-mode">
          Generation mode
        </label>
        <select
          id="req-gen-mode"
          className={inputCls}
          value={genMode}
          onChange={(e) => setGenMode(e.target.value as GenerateMode)}
        >
          <option value="FEATURE_TEXT">Feature description</option>
          <option value="IDEA">From product idea (id)</option>
          <option value="CONCEPT">From approved concept (id)</option>
          <option value="RESEARCH">From research session (id)</option>
          <option value="PRD">From PRD document (artifact id)</option>
          <option value="DIAGRAM">From diagram (canvas artifact id)</option>
        </select>
        {genMode !== "FEATURE_TEXT" ? (
          <>
            <label className={labelCls} htmlFor="req-gen-source">
              Source id
            </label>
            <input
              id="req-gen-source"
              className={inputCls}
              value={genSourceId}
              onChange={(e) => setGenSourceId(e.target.value)}
              placeholder="Paste the source id"
            />
          </>
        ) : null}
        <label className={labelCls} htmlFor="req-gen-focus">
          Generation focus
        </label>
        <input
          id="req-gen-focus"
          className={inputCls}
          value={genFocus}
          onChange={(e) => setGenFocus(e.target.value)}
          placeholder="e.g. MVP appointment booking for small clinics"
        />
        <button
          type="button"
          className="self-start rounded border px-3 py-1.5 text-sm"
          disabled={genBusy}
          onClick={() => void runGenerate()}
        >
          {genBusy ? "Generating…" : "Generate requirements"}
        </button>
        {genResult ? (
          <div aria-label="Generation preview" className="flex flex-col gap-2 rounded border p-3">
            {genResult.requirements.map((r, i) => (
              <label key={i} className="flex items-start gap-2 text-sm" htmlFor={`req-gen-${i}`}>
                <input
                  id={`req-gen-${i}`}
                  type="checkbox"
                  checked={Boolean(genChecked[i])}
                  onChange={(e) => setGenChecked((prev) => ({ ...prev, [i]: e.target.checked }))}
                />
                <span>
                  <strong>{r.title}</strong> · {r.reqType}
                  {r.priority ? ` · ${r.priority}` : ""} · {(r.acceptanceCriteria ?? []).length}{" "}
                  criteria
                  <span className="block text-muted-foreground">{r.description}</span>
                </span>
              </label>
            ))}
            {genResult.openQuestions.length > 0 ? (
              <ul className="list-disc pl-5 text-xs text-muted-foreground">
                {genResult.openQuestions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            ) : null}
            <button
              type="button"
              className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
              onClick={() => void applyGenerate()}
            >
              Create selected generated requirements
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
