import type { JSX } from "react";
import { HealthCheck } from "@/components/health-check";

/** Phase 1.3 acceptance surface: navigation (header), theme switch (header), one API request below. */
export default function HomePage(): JSX.Element {
  return (
    <section>
      <h1 className="text-3xl font-semibold">OneSource PM</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
        AI-Native Product Development IDE — Stage 1 foundation shell.
      </p>
      <div className="mt-6">
        <HealthCheck />
      </div>
    </section>
  );
}
