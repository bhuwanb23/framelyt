"use client";

import Link from "next/link";
import { ArrowRight, Zap } from "lucide-react";
import { TelemetryCard } from "@/components/health-check";
import { useApiHealth } from "@/components/site/use-api-health";
import { Button, buttonClassName } from "@/components/ui/button";

/**
 * Wave 1 redesign landing hero (prototype main panel): copy + real health
 * actions on the left, live telemetry card on the right. Client component
 * because the health check is interactive state.
 */
export function LandingHero(): React.JSX.Element {
  const health = useApiHealth();
  const checking = health.state === "checking";

  return (
    <section
      id="status"
      className="relative grid scroll-mt-6 grid-cols-1 items-center gap-8 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest p-8 shadow-sm lg:grid-cols-12"
    >
      <div
        className="pointer-events-none absolute -top-24 right-12 h-96 w-96 rounded-full bg-blush opacity-70 blur-3xl"
        aria-hidden="true"
      />
      <div className="relative z-10 flex flex-col gap-6 lg:col-span-7">
        <div className="inline-flex items-center gap-2 self-start rounded-full bg-secondary-container px-3 py-1.5 text-on-secondary-container">
          <Zap size={16} aria-hidden="true" />
          <span className="font-label text-label-sm">Core Engineering · v2.4 Shell</span>
        </div>

        <div className="flex flex-col gap-4">
          <h1 className="text-balance font-display text-display-lg-mobile text-on-surface md:text-display-lg">
            AI-Native Product Development IDE
          </h1>
          <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
            Inspect the foundation shell and verify API health before launching Core Engineering.
            Real-time architecture specs, BullMQ telemetry, and AI-assisted reviews in one calm
            workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Button
            size="lg"
            onClick={health.recheck}
            disabled={checking}
            aria-label="Check API health"
          >
            {checking ? "Checking…" : "Check API health"}
            <ArrowRight size={18} aria-hidden="true" />
          </Button>
          <Link href="/workspace" className={buttonClassName("secondary", "lg")}>
            Launch IDE Shell
          </Link>
        </div>
      </div>

      <div className="relative z-10 flex flex-col gap-4 lg:col-span-5">
        <TelemetryCard health={health} />
      </div>
    </section>
  );
}
