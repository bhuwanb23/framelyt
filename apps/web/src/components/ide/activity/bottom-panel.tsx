"use client";

import type { JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { useActivity } from "@/features/ide/hooks/use-ide-activity";
import { useKnowledge } from "@/features/ide/hooks/use-ide-knowledge";
import type { BottomTab } from "@/features/ide/types/ide";
import { cn } from "@/lib/utils";

const TABS: { id: BottomTab; label: string }[] = [
  { id: "logs", label: "Agent logs" },
  { id: "jobs", label: "Background jobs" },
  { id: "activity", label: "Activity history" },
  { id: "diagnostics", label: "Diagnostics" },
];

/** 3.1.2: bottom panel. Closed by default. Reads real endpoints only. */
export function BottomPanel(): JSX.Element {
  const ide = useIde();
  const open = ide.session.bottomOpen;
  const { events, jobs, health, error } = useActivity(ide.projectId, open);
  const { agentRun, agentError } = useKnowledge(ide.projectId);
  const tab = ide.session.bottomTab;

  return (
    <section
      aria-label="Bottom panel"
      className={cn("flex shrink-0 flex-col border-t", !open && "hidden")}
      style={{ borderColor: "var(--border)" }}
    >
      <div
        className="flex items-center gap-1 border-b px-2 py-1"
        style={{ borderColor: "var(--border)" }}
        role="tablist"
        aria-label="Bottom panel tabs"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => ide.setBottomTab(item.id)}
            className={cn(
              "rounded px-2 py-1 text-sm",
              tab === item.id
                ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
            )}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          onClick={ide.toggleBottom}
          className="ml-auto rounded border px-2 py-1 text-xs"
          aria-label="Close bottom panel"
        >
          Close
        </button>
      </div>

      <div className="overflow-y-auto p-3 text-sm" style={{ height: ide.session.bottomHeight }}>
        {error ? (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        ) : null}

        {tab === "logs" ? (
          agentError ? (
            <p role="alert" className="text-red-600">
              {agentError}
            </p>
          ) : agentRun ? (
            <p>
              Latest run: state {agentRun.state} · mode {agentRun.mode} · {agentRun.toolCallCount}{" "}
              tool calls · {agentRun.createdAt}
            </p>
          ) : (
            <p style={{ color: "var(--muted)" }}>
              No agent runs yet in this page load. Run Ask in the Overview panel.
            </p>
          )
        ) : null}

        {tab === "jobs" ? (
          jobs.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>
              No background jobs listed. Jobs here are diagnostic only.
            </p>
          ) : (
            <ul className="space-y-1">
              {jobs.slice(0, 20).map((job) => (
                <li key={job.id}>
                  {String(job.name ?? "job")} · {String(job.status ?? "unknown")} ·{" "}
                  {String(job.createdAt ?? "")}
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === "activity" ? (
          events.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>No activity events yet for this project.</p>
          ) : (
            <ul className="space-y-1">
              {events.slice(0, 20).map((event) => (
                <li key={event.id}>
                  {event.type}
                  {event.title ? ` · ${event.title}` : ""} · {event.createdAt}
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === "diagnostics" ? (
          health ? (
            <p>
              API {health.status} · checked {health.timestamp}
            </p>
          ) : (
            <p style={{ color: "var(--muted)" }}>API health not loaded yet.</p>
          )
        ) : null}
      </div>
    </section>
  );
}
