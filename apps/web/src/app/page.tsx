import type { JSX } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  FileText,
  FlaskConical,
  ListChecks,
  Map,
  PenTool,
  Scale,
} from "lucide-react";
import { LandingHero } from "@/components/landing/landing-hero";

const FEATURES: Array<{
  title: string;
  description: string;
  Icon: typeof FlaskConical;
}> = [
  {
    title: "Research",
    description: "Capture sources and synthesize findings into product insight.",
    Icon: FlaskConical,
  },
  {
    title: "Canvas",
    description: "Sketch flows and concepts on an infinite visual board.",
    Icon: PenTool,
  },
  {
    title: "Documents",
    description: "Write specs with AI assistance, gated by approval workflows.",
    Icon: FileText,
  },
  {
    title: "Requirements",
    description: "Structure, trace and govern what your product must do.",
    Icon: ListChecks,
  },
  {
    title: "Roadmaps",
    description: "Plan horizons with scenarios, dependencies and risk.",
    Icon: Map,
  },
  {
    title: "Decisions",
    description: "Record trade-offs and measure their outcomes over time.",
    Icon: Scale,
  },
];

/** Wave 1 redesign landing; fix pass: honest CTA hierarchy + studio grid. */
export default function HomePage(): JSX.Element {
  return (
    // id="status": target of the site header's Status link (hero carries
    // the live API-health telemetry). Was a dead anchor until 2027-01.
    <div id="status" className="flex scroll-mt-6 flex-col gap-6">
      <LandingHero />

      <section
        aria-labelledby="studios-heading"
        className="flex flex-col gap-5 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 shadow-sm"
      >
        <div className="flex flex-col gap-1">
          <h2 id="studios-heading" className="font-headline text-headline-md text-on-surface">
            Everything between idea and launch
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            One IDE-shaped workspace for the whole product lifecycle.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ title, description, Icon }) => (
            <Link
              key={title}
              href="/workspace"
              className="group flex flex-col gap-3 rounded-lg border border-outline-variant bg-surface-container-low p-5 transition-colors duration-state-change ease-state-change hover:border-outline hover:bg-secondary-container"
            >
              <span className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary-container text-on-secondary-container transition-colors duration-state-change ease-state-change group-hover:bg-surface-container-lowest">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <ArrowUpRight size={18} className="text-on-surface-variant" aria-hidden="true" />
              </span>
              <span className="font-body text-title-md text-on-surface">{title}</span>
              <span className="font-body text-body-sm text-on-surface-variant">{description}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
