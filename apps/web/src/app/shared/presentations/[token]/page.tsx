"use client";

import { useEffect, useState, type JSX } from "react";
import { useParams } from "next/navigation";
import type { PresentationPublicBundle, VisualResolution } from "@onesource/shared";
import { getPublicPresentationBundle } from "@/lib/api/presentations";
import { SlideRenderer } from "@/components/ide/presentations/slide-renderer";

/**
 * Stage 3.13.21: public read-only presentation view.
 *
 * Anyone with the link can read the deck (no account needed):
 * the SHA-256-hashed token is the credential, and the API
 * answers a uniform 404 for invalid/revoked/expired links.
 * Speaker notes are excluded from the bundle by design.
 */
export default function SharedPresentationPage(): JSX.Element {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [bundle, setBundle] = useState<PresentationPublicBundle | null>(null);
  const [missing, setMissing] = useState(false);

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

  if (missing) {
    return (
      <section aria-label="Shared presentation unavailable">
        <h1 className="text-lg font-semibold">This share link is not available</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          The link may have expired or been revoked. Ask the presenter for a new one.
        </p>
      </section>
    );
  }

  if (!bundle) {
    return (
      <section aria-label="Shared presentation loading">
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Loading shared presentation…
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Shared presentation" className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{bundle.deck.title}</h1>
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          Shared presentation · {bundle.slides.length} slide
          {bundle.slides.length === 1 ? "" : "s"} ·{" "}
          {bundle.generatedAt.slice(0, 16).replace("T", " ")}
        </p>
      </header>
      {bundle.slides.map((slide) => {
        const visuals: Record<string, VisualResolution> = {};
        for (const v of slide.visuals) visuals[v.elementId] = v;
        return (
          <div key={slide.id} className="aspect-video w-full">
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
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          This presentation has no slides yet.
        </p>
      ) : null}
    </section>
  );
}
