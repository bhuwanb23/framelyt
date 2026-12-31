"use client";

import { useState } from "react";
import type {
  RoadmapMoscowLevel,
  RoadmapPrioritizationInput,
  RoadmapPrioritizationMethod,
  RoadmapPrioritizationPreview,
  RoadmapItemDto,
} from "@onesource/shared";
import { previewRoadmapPrioritization, prioritizeRoadmapItem } from "@/lib/api/roadmaps";

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 13,
  background: "transparent",
  color: "inherit",
  width: "100%",
};

const METHODS: RoadmapPrioritizationMethod[] = [
  "RICE",
  "ICE",
  "MOSCOW",
  "IMPACT_EFFORT",
  "VALUE_RISK",
  "CUSTOM",
];

/**
 * Stage 3.9.10 prioritization for the selected item: deterministic
 * preview (no writes) then apply (server recomputes + stores with
 * evidence-cited explanation). Blank numeric fields are omitted, so
 * incomplete methods preview as "no score" with missing inputs named.
 */
export function RoadmapsPrioritizationPanel({
  item,
  onChanged,
}: {
  item: RoadmapItemDto | null;
  onChanged: () => void | Promise<void>;
}) {
  const [method, setMethod] = useState<RoadmapPrioritizationMethod>("RICE");
  const [moscowLevel, setMoscowLevel] = useState<RoadmapMoscowLevel>("SHOULD");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<RoadmapPrioritizationPreview | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const num = (key: string): number | undefined => {
    const raw = fields[key]?.trim();
    if (!raw) return undefined;
    const value = Number(raw);
    return Number.isFinite(value) ? value : undefined;
  };

  const buildInput = (): RoadmapPrioritizationInput => {
    const input: RoadmapPrioritizationInput = { method };
    for (const key of [
      "reach",
      "impact",
      "confidence",
      "effort",
      "ease",
      "value",
      "risk",
      "customScore",
    ] as const) {
      const value = num(key);
      if (value !== undefined) input[key] = value;
    }
    if (method === "MOSCOW") input.moscowLevel = moscowLevel;
    return input;
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Prioritization failed");
    } finally {
      setBusy(false);
    }
  };

  const numberField = (label: string, key: string) => (
    <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
      {label}
      <input
        aria-label={label}
        type="number"
        style={inputStyle}
        value={fields[key] ?? ""}
        onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
      />
    </label>
  );

  return (
    <section
      aria-label="Roadmap prioritization"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        minWidth: 240,
      }}
    >
      <h4 className="text-sm font-semibold">Prioritization</h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}
      {!item ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Select an item to prioritize it.
        </p>
      ) : (
        <>
          {item.prioritization ? (
            <p className="text-sm">
              Stored prioritization: {item.prioritization.method}
              {item.prioritization.score !== undefined
                ? ` score ${item.prioritization.score}`
                : " (no score)"}
              {item.prioritization.explanation ? ` — ${item.prioritization.explanation}` : ""}
            </p>
          ) : null}
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Prioritization method
            <select
              aria-label="Prioritization method"
              style={inputStyle}
              value={method}
              onChange={(e) => setMethod(e.target.value as RoadmapPrioritizationMethod)}
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          {method === "MOSCOW" ? (
            <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              MoSCoW level
              <select
                aria-label="MoSCoW level"
                style={inputStyle}
                value={moscowLevel}
                onChange={(e) => setMoscowLevel(e.target.value as RoadmapMoscowLevel)}
              >
                <option value="MUST">MUST</option>
                <option value="SHOULD">SHOULD</option>
                <option value="COULD">COULD</option>
                <option value="WONT">WONT</option>
              </select>
            </label>
          ) : null}
          {numberField("Reach", "reach")}
          {numberField("Impact", "impact")}
          {numberField("Confidence (0-1)", "confidence")}
          {numberField("Effort", "effort")}
          {numberField("Ease", "ease")}
          {numberField("Value", "value")}
          {numberField("Risk", "risk")}
          {numberField("Custom score", "customScore")}
          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                setPreview(await previewRoadmapPrioritization(item.roadmapId, buildInput()));
              })
            }
          >
            Preview prioritization
          </button>
          {preview ? (
            <p className="text-sm">
              Preview score: {preview.score ?? "none"} — {preview.explanation}
            </p>
          ) : null}
          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const saved = await prioritizeRoadmapItem(item.id, buildInput());
                setMessage(
                  `Prioritized "${saved.title}" (${saved.prioritization?.method ?? method}${
                    saved.prioritization?.score !== undefined
                      ? ` score ${saved.prioritization.score}`
                      : " no score"
                  })`,
                );
                await onChanged();
              })
            }
          >
            Apply prioritization
          </button>
        </>
      )}
    </section>
  );
}
