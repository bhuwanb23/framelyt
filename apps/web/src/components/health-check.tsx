"use client";

import type { ApiHealth } from "@/components/site/use-api-health";

/**
 * Wave 1 redesign: landing telemetry card (prototype visual companion).
 * The external orb photo is replaced by a CSS radial-gradient orb; every
 * number is real (live getHealth status, measured latency, server time).
 */
export function TelemetryCard({ health }: { health: ApiHealth }): React.JSX.Element {
  const statusValue =
    health.state === "operational"
      ? "Operational"
      : health.state === "unreachable"
        ? "Unreachable"
        : "Checking…";
  const latencyValue = health.latencyMs != null ? `${health.latencyMs}ms` : "—";
  const checkedValue = health.checkedAt ? new Date(health.checkedAt).toLocaleTimeString() : "—";

  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-low p-6">
      <div
        aria-hidden="true"
        className="h-48 w-48 rounded-full shadow-sm"
        style={{
          background: "radial-gradient(circle at 35% 30%, #f6b7b4 0%, #82514f 52%, #211a1a 100%)",
          boxShadow:
            "inset -18px -24px 48px rgba(33, 26, 26, 0.45), 0 8px 24px rgba(33, 26, 26, 0.18)",
        }}
      />
      <div className="grid w-full grid-cols-3 gap-2 border-t border-outline-variant pt-3">
        <div className="flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-on-surface-variant">API Health</span>
          <span className="font-mono text-mono-md tabular-nums text-on-surface">{statusValue}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-on-surface-variant">Latency</span>
          <span className="font-mono text-mono-md tabular-nums text-on-surface">
            {latencyValue}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-on-surface-variant">Last checked</span>
          <span className="font-mono text-mono-md tabular-nums text-on-surface">
            {checkedValue}
          </span>
        </div>
      </div>
      {health.state === "unreachable" && health.detail ? (
        <p role="status" className="w-full text-left font-body text-body-sm text-error">
          {health.detail}
        </p>
      ) : null}
    </div>
  );
}
