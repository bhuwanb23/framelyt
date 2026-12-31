"use client";

import { useState, type JSX } from "react";
import type { SpeakerNotesResult } from "@onesource/shared";
import { generateSpeakerNotes } from "@/lib/api/presentations";

/**
 * Stage 3.13.15: speaker-notes panel.
 *
 * Audience/duration/tone controls feed the grounded notes
 * generation endpoint; results show the executive summary, per-
 * slide timings against the target, Q&A prep, and the rehearsal
 * checklist. Per-slide notes persist server-side (presenter panel
 * shows them after reload).
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  width: "100%",
  background: "transparent",
  color: "inherit",
};

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

interface SpeakerNotesPanelProps {
  deckId: string;
  onChanged: () => Promise<void>;
  onNotice: (message: string) => void;
}

export function SpeakerNotesPanel({
  deckId,
  onChanged,
  onNotice,
}: SpeakerNotesPanelProps): JSX.Element {
  const [audience, setAudience] = useState("");
  const [duration, setDuration] = useState("5");
  const [tone, setTone] = useState("");
  const [result, setResult] = useState<SpeakerNotesResult | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onGenerate = async () => {
    const minutes = Number.parseInt(duration, 10);
    setBusyLocal(true);
    setError(null);
    try {
      const generated = await generateSpeakerNotes(deckId, {
        audience: audience.trim() || undefined,
        durationMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : undefined,
        tone: tone.trim() || undefined,
      });
      setResult(generated);
      await onChanged();
      onNotice(
        `Speaker notes generated: ${generated.slides.length} slides · ${formatDuration(generated.totalSeconds)}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <section aria-label="AI speaker notes" className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        SPEAKER NOTES
      </h3>
      <label className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
        Audience
        <input
          aria-label="Notes audience"
          style={inputStyle}
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          placeholder="Executives"
        />
      </label>
      <label className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
        Duration (minutes)
        <input
          aria-label="Notes duration minutes"
          style={inputStyle}
          inputMode="numeric"
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
        />
      </label>
      <label className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
        Tone (optional)
        <input
          aria-label="Notes tone"
          style={inputStyle}
          value={tone}
          onChange={(e) => setTone(e.target.value)}
          placeholder="Direct, evidence-led"
        />
      </label>
      <button type="button" style={btnStyle} disabled={busyLocal} onClick={() => void onGenerate()}>
        Generate speaker notes
      </button>
      {error ? (
        <p className="text-xs" style={{ color: "var(--error)" }} role="alert">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="flex flex-col gap-2 text-xs">
          <p aria-label="Notes timing">
            Timing: {formatDuration(result.totalSeconds)}
            {result.targetSeconds ? ` of ${formatDuration(result.targetSeconds)} target` : ""}
          </p>
          <p>{result.executiveSummary}</p>
          <ul className="flex flex-col gap-0.5" aria-label="Slide timings">
            {result.slides.map((timing, i) => (
              <li key={timing.slideId}>
                Slide {i + 1}: {formatDuration(timing.seconds)}
              </li>
            ))}
          </ul>
          {result.qaPairs.length > 0 ? (
            <div>
              <p className="font-semibold">Likely Q&A</p>
              <ul className="flex flex-col gap-1">
                {result.qaPairs.map((pair, i) => (
                  <li key={i}>
                    <strong>{pair.question}</strong>
                    <br />
                    {pair.answer}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {result.rehearsalChecklist.length > 0 ? (
            <div>
              <p className="font-semibold">Rehearsal checklist</p>
              <ul className="list-inside list-disc">
                {result.rehearsalChecklist.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
