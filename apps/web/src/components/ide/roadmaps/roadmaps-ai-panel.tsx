"use client";

import { useState } from "react";
import type { RoadmapGenerateOutput } from "@onesource/shared";
import { applyRoadmapPreview, generateRoadmapPreview } from "@/lib/api/roadmaps";

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 13,
  background: "transparent",
  color: "inherit",
  width: "100%",
};

/**
 * Stage 3.9.5 AI roadmap assistant: prompt -> preview (with assumptions,
 * risks, missing inputs and the hypothetical/scheduled honesty markers)
 * -> apply. Nothing is created until the user applies the preview.
 */
export function RoadmapsAiPanel({
  projectId,
  onChanged,
}: {
  projectId: string;
  onChanged: () => void | Promise<void>;
}) {
  const [prompt, setPrompt] = useState("12-week MVP roadmap from our approved requirements");
  const [horizonWeeks, setHorizonWeeks] = useState("12");
  const [preview, setPreview] = useState<RoadmapGenerateOutput | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const weeks = Number(horizonWeeks);
      const out = await generateRoadmapPreview(projectId, {
        prompt: prompt.trim(),
        horizonWeeks: Number.isFinite(weeks) && weeks > 0 ? weeks : undefined,
      });
      setPreview(out);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const created = await applyRoadmapPreview(projectId, { preview });
      setMessage(`Applied AI roadmap "${created.title}"`);
      setPreview(null);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Apply failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="AI roadmap assistant"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h4 className="text-sm font-semibold">AI roadmap assistant</h4>
      {message ? (
        <p role="status" className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Roadmap prompt
        <textarea
          aria-label="Roadmap prompt"
          style={{ ...inputStyle, minHeight: 48 }}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </label>
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Horizon weeks
        <input
          aria-label="Horizon weeks"
          style={inputStyle}
          value={horizonWeeks}
          onChange={(e) => setHorizonWeeks(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="text-sm font-semibold"
        disabled={busy || !prompt.trim()}
        onClick={() => void handleGenerate()}
      >
        Generate roadmap preview
      </button>

      {preview ? (
        <div aria-label="AI roadmap preview" className="flex flex-col gap-2">
          <p className="text-sm font-semibold">{preview.title}</p>
          <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            {preview.hypothetical
              ? "Hypothetical draft — not a delivery commitment."
              : "Scheduled draft."}{" "}
            {preview.scheduled ? "Scheduled." : "Not scheduled."}
          </p>
          {preview.missingInputs.length > 0 ? (
            <div>
              <p className="text-sm font-semibold">Missing inputs</p>
              <ul className="flex flex-col gap-1">
                {preview.missingInputs.map((m) => (
                  <li key={m} className="text-sm">
                    {m}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {preview.assumptions.length > 0 ? (
            <div>
              <p className="text-sm font-semibold">Assumptions</p>
              <ul className="flex flex-col gap-1">
                {preview.assumptions.map((a) => (
                  <li key={a} className="text-sm">
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {preview.risks.length > 0 ? (
            <div>
              <p className="text-sm font-semibold">Risks</p>
              <ul className="flex flex-col gap-1">
                {preview.risks.map((r) => (
                  <li key={r} className="text-sm">
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <p className="text-sm font-semibold">Items ({preview.items.length})</p>
            <ul className="flex flex-col gap-1">
              {preview.items.map((item) => (
                <li key={item.title} className="text-sm">
                  {item.itemType} · {item.title}
                </li>
              ))}
            </ul>
          </div>
          {preview.milestones.length > 0 ? (
            <div>
              <p className="text-sm font-semibold">Milestones</p>
              <ul className="flex flex-col gap-1">
                {preview.milestones.map((m) => (
                  <li key={m.title} className="text-sm">
                    {m.title}
                    {m.targetDate ? ` · ${m.targetDate}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy}
            onClick={() => void handleApply()}
          >
            Apply roadmap preview
          </button>
        </div>
      ) : null}
    </section>
  );
}
