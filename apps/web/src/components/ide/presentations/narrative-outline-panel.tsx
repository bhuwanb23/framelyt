"use client";

import { useEffect, useState, type JSX } from "react";
import { applyLayout, flattenOutlineSlides, type PresentationOutline } from "@onesource/shared";
import {
  addSlide,
  generatePresentationOutline,
  generatePresentationSlides,
  getPresentation,
} from "@/lib/api/presentations";

/**
 * Stage 3.13.8: AI narrative outline panel.
 * Generate a grounded outline for the open deck, review/edit slide
 * titles, then accept — which creates one slide per outline entry
 * (layout-applied title + intent elements, talking points as
 * speaker notes) through the Wave 2 slide APIs.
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

interface NarrativeOutlinePanelProps {
  deckId: string;
  onChanged: () => Promise<void>;
  onNotice: (message: string) => void;
  /** 3.13.13: outline produced by document conversion for this deck. */
  externalOutline?: PresentationOutline | null;
  externalDeckId?: string;
}

export function NarrativeOutlinePanel({
  deckId,
  onChanged,
  onNotice,
  externalOutline,
  externalDeckId,
}: NarrativeOutlinePanelProps): JSX.Element {
  const [goal, setGoal] = useState("");
  const [audience, setAudience] = useState("");
  const [outline, setOutline] = useState<PresentationOutline | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busyLocal, setBusyLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (externalOutline && externalDeckId === deckId) {
      setOutline(externalOutline);
      setAccepted(false);
    }
  }, [externalOutline, externalDeckId, deckId]);

  const onGenerate = async () => {
    setBusyLocal(true);
    setError(null);
    try {
      const result = await generatePresentationOutline(deckId, {
        goal: goal.trim(),
        audience: audience.trim() || undefined,
        slideCount: 8,
      });
      setOutline(result);
      setAccepted(false);
      onNotice(`Outline generated: ${flattenOutlineSlides(result).length} slides`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const setSlideTitle = (sectionId: string, slideId: string, title: string) => {
    setOutline((current) =>
      current
        ? {
            ...current,
            sections: current.sections.map((section) =>
              section.id !== sectionId
                ? section
                : {
                    ...section,
                    slides: section.slides.map((s) => (s.id === slideId ? { ...s, title } : s)),
                  },
            ),
          }
        : current,
    );
  };

  const onAccept = async () => {
    if (!outline) return;
    setBusyLocal(true);
    setError(null);
    try {
      const slides = flattenOutlineSlides(outline);
      let version = (await getPresentation(deckId)).version;
      for (const slide of slides) {
        const baseElements = [
          {
            id: `outline-title-${slide.id}`,
            kind: "TEXT" as const,
            text: slide.title,
            x: 64,
            y: 48,
            width: 1152,
            height: 110,
            fontSize: 44,
          },
          {
            id: `outline-body-${slide.id}`,
            kind: "TEXT" as const,
            text: slide.intent,
            x: 64,
            y: 190,
            width: 1152,
            height: 460,
          },
        ];
        const elements = slide.suggestedLayoutId
          ? applyLayout({ elements: baseElements }, slide.suggestedLayoutId).elements
          : baseElements;
        await addSlide(deckId, {
          layoutId: slide.suggestedLayoutId ?? undefined,
          elements,
          speakerNotes: slide.talkingPoints.length ? slide.talkingPoints.join("\n") : undefined,
          expectedVersion: version,
        });
        version += 1;
      }
      setAccepted(true);
      await onChanged();
      onNotice(`Outline accepted: ${slides.length} slides created`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  // 3.13.9: replace/extend the accepted slides with generated
  // content. The deterministic generationKey makes a retry replay
  // the server-side result instead of regenerating.
  const onGenerateContent = async () => {
    if (!outline) return;
    setBusyLocal(true);
    setError(null);
    try {
      const result = await generatePresentationSlides(deckId, {
        outline,
        generationKey: `panel-${flattenOutlineSlides(outline)
          .map((s) => s.id)
          .join("-")}`,
      });
      await onChanged();
      onNotice(
        `Generated slide content: ${result.slides.length} slides (deck v${result.deckVersion})`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const slideTotal = outline ? flattenOutlineSlides(outline).length : 0;
  let slideNumber = 0;

  return (
    <div className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        AI OUTLINE
      </h3>
      <label
        className="flex flex-col gap-1 text-xs font-semibold"
        style={{ color: "var(--on-surface-variant)" }}
      >
        Outline goal
        <input
          aria-label="Outline goal"
          style={inputStyle}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="Quarterly review for leadership"
        />
      </label>
      <label
        className="flex flex-col gap-1 text-xs font-semibold"
        style={{ color: "var(--on-surface-variant)" }}
      >
        Audience
        <input
          aria-label="Outline audience"
          style={inputStyle}
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          placeholder="Exec team"
        />
      </label>
      <button
        type="button"
        style={btnStyle}
        disabled={busyLocal || goal.trim().length < 10}
        onClick={() => void onGenerate()}
      >
        Generate outline
      </button>
      {error ? (
        <p role="alert" className="text-xs" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      {outline ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold">{outline.title}</p>
          {outline.sections.map((section) => (
            <div key={section.id} className="flex flex-col gap-1">
              <p
                className="text-[11px] font-semibold"
                style={{ color: "var(--on-surface-variant)" }}
              >
                {section.title}
              </p>
              {section.slides.map((slide) => {
                slideNumber += 1;
                const n = slideNumber;
                return (
                  <div key={slide.id} className="flex flex-col gap-0.5">
                    <input
                      aria-label={`Outline slide ${n} title`}
                      style={inputStyle}
                      value={slide.title}
                      onChange={(e) => setSlideTitle(section.id, slide.id, e.target.value)}
                    />
                    <p className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
                      {slide.suggestedLayoutId ?? "freeform"} · {slide.intent.slice(0, 90)}
                      {slide.evidenceEntityIds.length > 0
                        ? ` · evidence: ${slide.evidenceEntityIds.length}`
                        : ""}
                    </p>
                  </div>
                );
              })}
            </div>
          ))}
          {!accepted ? (
            <button
              type="button"
              style={btnStyle}
              disabled={busyLocal}
              onClick={() => void onAccept()}
            >
              Accept outline ({slideTotal} slides)
            </button>
          ) : (
            <button
              type="button"
              style={btnStyle}
              disabled={busyLocal}
              onClick={() => void onGenerateContent()}
            >
              Generate slide content
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
