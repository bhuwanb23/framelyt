"use client";

import type { JSX } from "react";
import type { AgentEventDto, AgentRunDto } from "@onesource/shared";
import { cn } from "@/lib/utils";
import { ApprovalCard } from "./approval-card";

/** The fields a run bubble needs. A run from the hook or from message metadata fits. */
export type RunView = {
  id: string;
  state: AgentRunDto["state"];
  toolCallCount: number;
  error?: string | null;
  result?: unknown;
  events: AgentEventDto[];
  stagedApprovalId?: string;
  stagedDraftId?: string;
};

const RUN_LABELS: Record<string, string> = {
  CREATED: "Starting",
  QUEUED: "Queued",
  RUNNING: "Running",
  WAITING_FOR_APPROVAL: "Waiting for approval",
  COMPLETED: "Completed",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

const ACTIVE = ["CREATED", "QUEUED", "RUNNING", "WAITING_FOR_APPROVAL"];

const WRITE_TOOLS = new Set(["artifact.create_draft", "artifact.update_draft"]);

function isStagedChange(output: unknown): boolean {
  if (!output || typeof output !== "object") return false;
  const staged = (output as { stagedChange?: unknown }).stagedChange;
  if (!staged || typeof staged !== "object") return false;
  return Boolean((staged as { approvalRequired?: boolean }).approvalRequired);
}

/** 3.2.6: a result bubble for a run started from an approved plan. It shows
 * the run id, the state, the tool calls, the staged change, and a link to the
 * human review. The agent never approves anything itself. */
export function RunResult({
  run,
  onReviewApproval,
  projectId,
  onOpenArtifact,
  onApprovalChanged,
}: {
  run: RunView | null;
  onReviewApproval?: () => void;
  projectId?: string;
  onOpenArtifact?: (artifactId: string, title: string) => void;
  onApprovalChanged?: () => void;
}): JSX.Element | null {
  if (!run) return null;
  const outputs = ((run.result as { steps?: { output?: unknown }[] } | null)?.steps ?? []) as {
    output?: unknown;
  }[];
  const staged = outputs.find((step) => isStagedChange(step.output));
  const createdDraft = outputs.find((step) => {
    const output = step.output as { id?: unknown; status?: unknown } | null;
    return Boolean(output && typeof output.id === "string" && output.status === "DRAFT");
  });
  const createdDraftId =
    run.stagedDraftId ?? (createdDraft ? (createdDraft.output as { id: string }).id : undefined);
  const stagedId =
    run.stagedApprovalId ??
    (staged
      ? ((staged.output as { stagedChange: { id: string } }).stagedChange?.id ?? null)
      : null);
  const finalText =
    run.state === "COMPLETED"
      ? `Agent run completed. ${run.toolCallCount} authorized tool call(s) ran. Draft changes stay staged for human approval.`
      : run.state === "FAILED"
        ? `Agent run failed: ${run.error ?? "Tool failed."} A new run is needed to retry.`
        : run.state === "CANCELLED"
          ? "Agent run cancelled. Nothing was applied. A new run is needed to retry."
          : `Agent run ${RUN_LABELS[run.state] ?? run.state.toLowerCase()}.`;

  return (
    <div
      className="mt-2 rounded border p-2"
      style={{ borderColor: "var(--border)" }}
      aria-label="Agent run result"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold">Agent run</span>
        <span
          className={cn(
            "rounded px-1.5 py-0.5 text-[11px] font-medium",
            run.state === "COMPLETED"
              ? "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100"
              : run.state === "FAILED" || run.state === "CANCELLED"
                ? "bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100"
                : "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
          )}
        >
          {RUN_LABELS[run.state] ?? run.state}
        </span>
        <span className="text-[11px]" style={{ color: "var(--muted)" }}>
          run {run.id.slice(0, 12)} · {run.toolCallCount} tool call
          {run.toolCallCount === 1 ? "" : "s"} · {"approved plan run"}
        </span>
      </div>
      <p className="mt-1 text-sm">{finalText}</p>
      {run.error ? <p className="mt-1 text-xs text-red-600">{run.error}</p> : null}

      <details className="mt-1">
        <summary className="cursor-pointer text-xs" style={{ color: "var(--muted)" }}>
          Tool history
        </summary>
        <ul className="mt-1 space-y-1 text-xs" style={{ color: "var(--muted)" }}>
          {run.events.slice(-8).map((event) => (
            <li key={event.id}>
              {event.type === "TOOL_CALL" ? "Running" : event.type}: {event.message}
            </li>
          ))}
        </ul>
      </details>

      {stagedId ? (
        <ApprovalCard
          approvalId={stagedId}
          projectId={projectId}
          onOpenArtifact={onOpenArtifact}
          onChanged={onApprovalChanged}
        />
      ) : null}

      {stagedId || createdDraftId ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            A draft change is staged. A person must review it. This agent cannot approve it.
          </span>
          {onReviewApproval ? (
            <button
              type="button"
              className="rounded bg-neutral-900 px-2 py-1 text-xs text-white dark:bg-neutral-100 dark:text-neutral-900"
              onClick={() => onReviewApproval?.()}
            >
              {stagedId ? "Review approval in Overview" : "Review draft in Overview"}
            </button>
          ) : null}
        </div>
      ) : null}

      {ACTIVE.includes(run.state) ? (
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          This run is still active. Wait for it to finish before you send another message.
        </p>
      ) : null}
    </div>
  );
}
