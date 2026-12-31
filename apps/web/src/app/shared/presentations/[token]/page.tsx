"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import { useParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Link2Off } from "lucide-react";
import type { PresentationPublicBundle, VisualResolution } from "@onesource/shared";
import { getPublicPresentationBundle } from "@/lib/api/presentations";
import { SlideRenderer } from "@/components/ide/presentations/slide-renderer";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Stage 3.13.21: public read-only presentation view.
 *
 * Anyone with the link can read the deck (no account needed):
 * the SHA-256-hashed token is the credential, and the API
 * answers a uniform 404 for invalid/revoked/expired links.
 * Speaker notes are excluded from the bundle by design.
 *
 * Wave 5 (doc 24): branded one-slide viewer (prev/next + counter +
 * keyboard), prototype-faithful. All slides stay mounted; inactive
 * slides are screen-hidden and stack again under print CSS.
 */

function ShareFooter(): JSX.Element {
  return (
    <footer className="mt-6 text-center print:hidden">
      <p className="text-xs text-on-surface-variant">
        Shared via Framelyt · Anonymous and read-only — anyone with this link can view this deck.
      </p>
    </footer>
  );
}

export default function SharedPresentationPage(): JSX.Element {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [bundle, setBundle] = useState<PresentationPublicBundle | null>(null);
  const [missing, setMissing] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setMissing(true);
      return;
    }
    void getPublicPresentationBundle(token)
      .then((data) => {
        if (!cancelled) setBundle(data);
      })
      .catch(() => {
        if (!cancelled) setMissing(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const slideCount = bundle?.slides.length ?? 0;
  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.max(0, Math.min(next, Math.max(0, slideCount - 1))));
    },
    [slideCount],
  );

  useEffect(() => {
    if (!bundle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(index + 1);
      else if (e.key === "ArrowLeft") goTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bundle, index, goTo]);

  if (missing) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-10">
        <p className="font-headline text-title-md text-on-surface">
          Framelyt <span className="text-on-surface-variant">· Shared presentation</span>
        </p>
        <section
          aria-label="Shared presentation unavailable"
          className="mt-6 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm"
        >
          <Link2Off size={28} aria-hidden="true" className="mx-auto text-on-surface-variant" />
          <h1 className="mt-3 text-lg font-semibold text-on-surface">
            This share link is not available
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-on-surface-variant">
            The link may have expired or been revoked. Ask the presenter for a new one.
          </p>
        </section>
        <ShareFooter />
      </main>
    );
  }

  if (!bundle) {
    return (
      <main className="mx-auto w-full max-w-5xl px-6 py-10">
        <section aria-label="Shared presentation loading" className="flex flex-col gap-6">
          <div>
            <Skeleton className="h-8 w-72" />
            <Skeleton className="mt-3 h-4 w-56" />
          </div>
          <Skeleton className="aspect-video w-full" />
        </section>
      </main>
    );
  }

  const atStart = index <= 0;
  const atEnd = index >= slideCount - 1;

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10">
      <section aria-label="Shared presentation" className="flex flex-col gap-6">
        <header>
          <p className="font-headline text-title-md text-on-surface">
            Framelyt <span className="text-on-surface-variant">· Shared presentation</span>
          </p>
          <h1 className="mt-2 font-headline text-headline-md text-on-surface">
            {bundle.deck.title}
          </h1>
          <p className="mt-1 text-xs text-on-surface-variant">
            {bundle.slides.length} slide{bundle.slides.length === 1 ? "" : "s"} ·{" "}
            {bundle.generatedAt.slice(0, 16).replace("T", " ")}
          </p>
        </header>
        <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-3 shadow-sm">
          {bundle.slides.map((slide, i) => {
            const visuals: Record<string, VisualResolution> = {};
            for (const v of slide.visuals) visuals[v.elementId] = v;
            const active = i === index;
            return (
              <div
                key={slide.id}
                data-share-slide={i}
                aria-hidden={!active}
                className={cn(
                  "aspect-video w-full overflow-hidden rounded-lg",
                  !active && "hidden print:block",
                )}
              >
                <SlideRenderer
                  elements={slide.elements}
                  themeId={bundle.deck.themeId}
                  themeOverrides={bundle.deck.themeOverrides}
                  visuals={visuals}
                />
              </div>
            );
          })}
          {bundle.slides.length === 0 ? (
            <p className="py-10 text-center text-sm text-on-surface-variant">
              This presentation has no slides yet.
            </p>
          ) : null}
        </div>
        {slideCount > 0 ? (
          <div className="flex items-center justify-between print:hidden">
            <button
              type="button"
              aria-label="Previous slide"
              disabled={atStart}
              onClick={() => goTo(index - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-label-md text-on-surface shadow-sm hover:bg-surface-container disabled:opacity-40"
            >
              <ChevronLeft size={16} aria-hidden="true" />
              Previous
            </button>
            <span
              data-testid="shared-slide-counter"
              className="font-mono text-mono-sm text-on-surface-variant"
            >
              Slide {index + 1} of {slideCount}
            </span>
            <button
              type="button"
              aria-label="Next slide"
              disabled={atEnd}
              onClick={() => goTo(index + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-label-md text-on-surface shadow-sm hover:bg-surface-container disabled:opacity-40"
            >
              Next
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </section>
      <ShareFooter />
    </main>
  );
}
