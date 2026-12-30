"use client";

import { useState, type JSX } from "react";
import type {
  Concept,
  ConvertPreview,
  ConvertTarget,
  EvidenceHealthItem,
  Idea,
} from "@onesource/shared";
import {
  attachEvidence,
  convertConcept,
  convertPreview,
  evidenceHealth,
  launchResearchSession,
  removeEvidence,
  visualizeConcept,
} from "@/lib/api/ideation";
import { OpenInGraphButton } from "@/components/ide/graph/open-in-graph-button";

const inputCls = "rounded border px-2 py-1 text-sm";
const inputStyle = { borderColor: "var(--border)" };
const EVIDENCE_KINDS = ["ENTITY", "FINDING", "SOURCE", "ARTIFACT", "CANVAS"] as const;

/**
 * Stage 3.7.14–3.7.16: visualize concepts on canvas, attach/check evidence,
 * launch research from an idea, and convert concepts to artifacts
 * (deterministic preview → confirm, provenance stamped).
 */
export function IdeationIntegrationsPanel({
  idea,
  concepts,
  onChanged,
}: {
  idea: Idea;
  concepts: Concept[];
  onChanged: () => void;
}): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [healthByConcept, setHealthByConcept] = useState<Record<string, EvidenceHealthItem[]>>({});
  const [attachKind, setAttachKind] = useState<Record<string, string>>({});
  const [attachRefId, setAttachRefId] = useState<Record<string, string>>({});
  const [convertTarget, setConvertTarget] = useState<Record<string, ConvertTarget>>({});
  const [previews, setPreviews] = useState<Record<string, ConvertPreview>>({});

  async function run(fn: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function onVisualize(
    concept: Concept,
    canvasType: "MIND_MAP" | "OPPORTUNITY_TREE",
  ): Promise<void> {
    await run(async () => {
      await visualizeConcept(concept.id, { canvasType });
      setNotice(
        `Canvas created for ${concept.title} — open it from the Explorer or Canvas section.`,
      );
      onChanged();
    });
  }

  async function onAttach(concept: Concept): Promise<void> {
    const kind = (attachKind[concept.id] ?? "ENTITY") as EvidenceHealthItem["ref"]["kind"];
    const refId = (attachRefId[concept.id] ?? "").trim();
    if (!refId) return;
    await run(async () => {
      await attachEvidence(concept.id, { kind, refId });
      setAttachRefId((prev) => ({ ...prev, [concept.id]: "" }));
      onChanged();
    });
  }

  async function onRemove(concept: Concept, kind: string, refId: string): Promise<void> {
    await run(async () => {
      await removeEvidence(concept.id, {
        kind: kind as EvidenceHealthItem["ref"]["kind"],
        refId,
      });
      onChanged();
    });
  }

  async function onHealth(concept: Concept): Promise<void> {
    await run(async () => {
      const items = await evidenceHealth(concept.id);
      setHealthByConcept((prev) => ({ ...prev, [concept.id]: items }));
    });
  }

  async function onLaunchResearch(): Promise<void> {
    await run(async () => {
      const out = await launchResearchSession(idea.id, {});
      setNotice(`Research session created: ${out.title}`);
    });
  }

  async function onPreviewConvert(concept: Concept): Promise<void> {
    const target = convertTarget[concept.id] ?? "DOCUMENT";
    await run(async () => {
      const preview = await convertPreview(concept.id, { target });
      setPreviews((prev) => ({ ...prev, [concept.id]: preview }));
    });
  }

  async function onApplyConvert(concept: Concept): Promise<void> {
    const target = convertTarget[concept.id] ?? "DOCUMENT";
    await run(async () => {
      const result = await convertConcept(concept.id, { target });
      setPreviews((prev) => {
        const next = { ...prev };
        delete next[concept.id];
        return next;
      });
      setNotice(
        result.artifactId
          ? `Converted ${concept.title} → ${target} artifact created.`
          : `Converted ${concept.title} → ${result.entityIds.length} requirement(s) created.`,
      );
      onChanged();
    });
  }

  return (
    <div aria-label="Canvas, evidence and conversion" className="flex flex-col gap-4">
      <p className="font-medium">Canvas, evidence &amp; conversion</p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm">
          {notice}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label="Launch research from this idea"
          disabled={busy}
          onClick={() => void onLaunchResearch()}
          className="rounded border px-3 py-1.5 disabled:opacity-50"
          style={inputStyle}
        >
          Start research on this idea
        </button>
      </div>

      {concepts.map((concept) => {
        const health = healthByConcept[concept.id];
        const preview = previews[concept.id];
        return (
          <div
            key={concept.id}
            className="rounded border p-3"
            style={inputStyle}
            aria-label={`Integrations for ${concept.title}`}
          >
            <p className="font-medium">{concept.title}</p>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label={`Visualize ${concept.title} as mind map`}
                disabled={busy}
                onClick={() => void onVisualize(concept, "MIND_MAP")}
                className="rounded border px-2 py-1 text-xs disabled:opacity-50"
                style={inputStyle}
              >
                Visualize as mind map
              </button>
              <button
                type="button"
                aria-label={`Visualize ${concept.title} as opportunity tree`}
                disabled={busy}
                onClick={() => void onVisualize(concept, "OPPORTUNITY_TREE")}
                className="rounded border px-2 py-1 text-xs disabled:opacity-50"
                style={inputStyle}
              >
                Visualize as opportunity tree
              </button>
              {concept.canvasArtifactId ? (
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Canvas linked
                </span>
              ) : null}
              {concept.convertedArtifactId ? (
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Converted artifact linked
                </span>
              ) : null}
            </div>

            <div aria-label={`Evidence for ${concept.title}`} className="mt-3 flex flex-col gap-1">
              <p className="text-sm font-medium">Evidence ({concept.evidence.length})</p>
              <ul className="flex flex-col gap-1">
                {concept.evidence.map((ref) => {
                  const item = health?.find((h) => h.ref.refId === ref.refId);
                  return (
                    <li
                      key={`${ref.kind}-${ref.refId}`}
                      className="flex flex-wrap items-center gap-2 text-sm"
                    >
                      <span>
                        [{ref.kind}] {ref.label}
                      </span>
                      {item ? (
                        <span className="text-xs" style={{ color: "var(--muted)" }}>
                          {item.status} — {item.detail}
                        </span>
                      ) : null}
                      {ref.kind === "ENTITY" ? (
                        <OpenInGraphButton
                          entityId={ref.refId}
                          from="Ideation"
                          label="Show concept relationships"
                          testId="ideation-open-in-graph"
                        />
                      ) : null}
                      <button
                        type="button"
                        aria-label={`Remove evidence ${ref.label} from ${concept.title}`}
                        disabled={busy}
                        onClick={() => void onRemove(concept, ref.kind, ref.refId)}
                        className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                        style={inputStyle}
                      >
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Evidence kind for ${concept.title}`}
                  className={inputCls}
                  style={inputStyle}
                  value={attachKind[concept.id] ?? "ENTITY"}
                  onChange={(e) =>
                    setAttachKind((prev) => ({ ...prev, [concept.id]: e.target.value }))
                  }
                >
                  {EVIDENCE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Evidence ref id for ${concept.title}`}
                  className={`${inputCls} min-w-44 flex-1`}
                  style={inputStyle}
                  placeholder="Target id (entity/finding/source/artifact)"
                  value={attachRefId[concept.id] ?? ""}
                  onChange={(e) =>
                    setAttachRefId((prev) => ({ ...prev, [concept.id]: e.target.value }))
                  }
                />
                <button
                  type="button"
                  aria-label={`Attach evidence to ${concept.title}`}
                  disabled={busy || !(attachRefId[concept.id] ?? "").trim()}
                  onClick={() => void onAttach(concept)}
                  className="rounded border px-2 py-1 text-xs disabled:opacity-50"
                  style={inputStyle}
                >
                  Attach
                </button>
                <button
                  type="button"
                  aria-label={`Check evidence health for ${concept.title}`}
                  disabled={busy}
                  onClick={() => void onHealth(concept)}
                  className="rounded border px-2 py-1 text-xs disabled:opacity-50"
                  style={inputStyle}
                >
                  Check health
                </button>
              </div>
            </div>

            <div aria-label={`Convert ${concept.title}`} className="mt-3 flex flex-col gap-1">
              <p className="text-sm font-medium">Convert to artifact</p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Conversion target for ${concept.title}`}
                  className={inputCls}
                  style={inputStyle}
                  value={convertTarget[concept.id] ?? "DOCUMENT"}
                  onChange={(e) =>
                    setConvertTarget((prev) => ({
                      ...prev,
                      [concept.id]: e.target.value as ConvertTarget,
                    }))
                  }
                >
                  <option value="DOCUMENT">Product brief (Document)</option>
                  <option value="REQUIREMENTS">Requirements (Brain)</option>
                  <option value="ROADMAP">Roadmap candidates</option>
                </select>
                <button
                  type="button"
                  aria-label={`Preview conversion for ${concept.title}`}
                  disabled={busy}
                  onClick={() => void onPreviewConvert(concept)}
                  className="rounded border px-2 py-1 text-xs disabled:opacity-50"
                  style={inputStyle}
                >
                  Preview conversion
                </button>
                <button
                  type="button"
                  aria-label={`Confirm conversion for ${concept.title}`}
                  disabled={busy || !preview}
                  onClick={() => void onApplyConvert(concept)}
                  className="rounded bg-primary px-3 py-1 text-xs font-medium text-on-primary disabled:opacity-50"
                >
                  Confirm conversion
                </button>
              </div>
              {preview ? (
                <div
                  aria-label={`Conversion preview for ${concept.title}`}
                  className="rounded border p-2"
                  style={inputStyle}
                >
                  <p className="text-sm font-medium">{preview.title}</p>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    {preview.summary}
                  </p>
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {preview.sections.map((s) => (
                      <li key={s.heading} className="text-sm">
                        <span className="font-medium">{s.heading}.</span>{" "}
                        {(s.paragraphs[0] ?? "").slice(0, 90)}
                      </li>
                    ))}
                  </ul>
                  {preview.requirements.length > 0 ? (
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      {preview.requirements.length} requirement candidate(s) from capabilities.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
