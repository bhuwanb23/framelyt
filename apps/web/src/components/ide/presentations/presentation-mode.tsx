"use client";

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import type { PresentationThemeOverrides, VisualResolution } from "@onesource/shared";
import { getSlide, getSlideVisuals, type PresentationSlide } from "@/lib/api/presentations";
import { SlideRenderer } from "./slide-renderer";

/**
 * Stage 3.13.21: fullscreen presentation mode.
 *
 * Keyboard navigation (arrows/space/PageUp/PageDown/Home/End,
 * Esc to exit), a rehearsal timer, an overview grid, and a
 * speaker-notes pane. Missing slides/visuals are backfilled
 * from the API on demand so the studio's loaded cache is never
 * a precondition for presenting.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid rgba(255,255,255,0.35)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "#fff",
};

interface PresentationModeProps {
  deckId: string;
  slideIds: string[];
  slidesById: Record<string, PresentationSlide>;
  themeId?: string | null;
  themeOverrides?: PresentationThemeOverrides | null;
  onClose: () => void;
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function PresentationMode({
  deckId,
  slideIds,
  slidesById,
  themeId,
  themeOverrides,
  onClose,
}: PresentationModeProps): JSX.Element {
  const [fetched, setFetched] = useState<Record<string, PresentationSlide>>({});
  const [visualsBySlide, setVisualsBySlide] = useState<
    Record<string, Record<string, VisualResolution>>
  >({});
  const [index, setIndex] = useState(0);
  const [showOverview, setShowOverview] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  // Backfill any slides the studio has not loaded yet.
  useEffect(() => {
    let cancelled = false;
    const missing = slideIds.filter((id) => !slidesById[id] && !fetched[id]);
    void Promise.all(
      missing.map(async (id) => {
        try {
          const slide = await getSlide(id);
          if (!cancelled) setFetched((prev) => ({ ...prev, [id]: slide }));
        } catch {
          // Slide will render as missing below; navigation continues.
        }
      }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckId, slideIds.join(",")]);

  const ordered = useMemo(
    () =>
      slideIds
        .map((id) => slidesById[id] ?? fetched[id])
        .filter((s): s is PresentationSlide => Boolean(s)),
    [slideIds, slidesById, fetched],
  );
  const safeIndex = Math.min(index, Math.max(ordered.length - 1, 0));
  const current = ordered[safeIndex] ?? null;

  // Lazily resolve visuals for the visible slide.
  useEffect(() => {
    if (!current || visualsBySlide[current.id]) return;
    let cancelled = false;
    void getSlideVisuals(deckId, current.id)
      .then((res) => {
        if (cancelled) return;
        const record: Record<string, VisualResolution> = {};
        for (const v of res.visuals) record[v.elementId] = v;
        setVisualsBySlide((prev) => ({ ...prev, [current.id]: record }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [current, deckId, visualsBySlide]);

  useEffect(() => {
    if (!timerRunning) return;
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [timerRunning]);

  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.max(0, Math.min(next, Math.max(ordered.length - 1, 0))));
    },
    [ordered.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        goTo(safeIndex + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        goTo(safeIndex - 1);
      } else if (e.key === "Home") {
        goTo(0);
      } else if (e.key === "End") {
        goTo(ordered.length - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, onClose, ordered.length, safeIndex]);

  const slideLabel = (slide: PresentationSlide, i: number): string => {
    const text = slide.elements.find((el) => el.kind === "TEXT");
    return text && text.kind === "TEXT" ? text.text.slice(0, 60) : `Slide ${i + 1}`;
  };

  return (
    <div
      aria-label="Presentation mode"
      role="dialog"
      className="fixed inset-0 z-50 flex flex-col"
      style={{ background: "#000" }}
    >
      <div className="flex flex-wrap items-center gap-2 p-3" style={{ color: "#fff" }}>
        <span className="text-sm" role="status">
          Slide {ordered.length === 0 ? 0 : safeIndex + 1} of {ordered.length}
        </span>
        <span className="text-sm" aria-label="Presentation timer">
          {formatClock(elapsed)}
        </span>
        <button
          type="button"
          style={btnStyle}
          aria-label="Toggle presentation timer"
          onClick={() => setTimerRunning((r) => !r)}
        >
          {timerRunning ? "Pause timer" : "Start timer"}
        </button>
        <button
          type="button"
          style={btnStyle}
          aria-label="Toggle slide overview"
          onClick={() => setShowOverview((v) => !v)}
        >
          Overview
        </button>
        <button
          type="button"
          style={btnStyle}
          aria-label="Toggle speaker notes"
          onClick={() => setShowNotes((v) => !v)}
        >
          Notes
        </button>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          style={btnStyle}
          disabled={safeIndex === 0}
          aria-label="Previous slide"
          onClick={() => goTo(safeIndex - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          style={btnStyle}
          disabled={safeIndex >= ordered.length - 1}
          aria-label="Next slide"
          onClick={() => goTo(safeIndex + 1)}
        >
          Next
        </button>
        <button
          type="button"
          style={btnStyle}
          aria-label="Exit presentation mode"
          onClick={onClose}
        >
          Exit
        </button>
      </div>

      {showOverview ? (
        <div className="grid grid-cols-3 gap-2 overflow-y-auto p-3 md:grid-cols-5">
          {ordered.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              style={{ ...btnStyle, textAlign: "left" }}
              aria-label={`Go to slide ${i + 1}`}
              onClick={() => {
                goTo(i);
                setShowOverview(false);
              }}
            >
              <span className="block font-medium">{i + 1}</span>
              <span className="block truncate">{slideLabel(slide, i)}</span>
            </button>
          ))}
        </div>
      ) : current ? (
        <div className="flex flex-1 items-center justify-center overflow-hidden p-4">
          <div className="aspect-video w-full" style={{ maxWidth: 1100 }}>
            <SlideRenderer
              elements={current.elements}
              themeId={themeId}
              themeOverrides={themeOverrides}
              visuals={visualsBySlide[current.id] ?? {}}
            />
          </div>
        </div>
      ) : (
        <p className="p-6 text-sm" style={{ color: "#fff" }}>
          No slides to present yet.
        </p>
      )}

      {showNotes ? (
        <div className="p-3" style={{ color: "#fff" }} aria-label="Speaker notes">
          <p className="text-sm">
            {current?.speakerNotes?.trim()
              ? current.speakerNotes
              : "No speaker notes for this slide yet."}
          </p>
        </div>
      ) : null}
    </div>
  );
}
