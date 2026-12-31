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

type GeneratedArtifact = { id: string; title: string };

function generatedArtifactsFrom(outputs: { output?: unknown }[]): GeneratedArtifact[] {
  const found: GeneratedArtifact[] = [];
  const seen = new Set<string>();
  for (const step of outputs) {
    const output = step.output as { id?: unknown; title?: unknown; status?: unknown } | null;
    if (
      output &&
      typeof output.id === "string" &&
      typeof output.title === "string" &&
      typeof output.status === "string" &&
      !seen.has(output.id)
    ) {
      seen.add(output.id);
      found.push({ id: output.id, title: output.title });
    }
  }
  return found;
}

/** 3.2.6: a result bubble for a run started from an approved plan. It shows
 * the run id, the state, the tool calls, the staged change, and a link to the
 * human review. The agent never approves anything itself.
 * 3.2.15: an activity summary (current step, active tool, completed steps,
 * generated artifacts, pending approvals) derived from the persisted run
 * events, with in-panel preview for generated documents. */
export function RunResult({
  run,
  onReviewApproval,
  projectId,
  onOpenArtifact,
  onPreviewArtifact,
  onApprovalChanged,
}: {
  run: RunView | null;
  onReviewApproval?: () => void;
  projectId?: string;
  onOpenArtifact?: (artifactId: string, title: string) => void;
  onPreviewArtifact?: (artifactId: string, title: string) => void;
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
      className="mt-2 rounded-lg border border-outline-variant p-2"
      style={{ borderColor: "var(--outline-variant)" }}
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
                ? "bg-error-container text-on-error-container"
                : "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
          )}
        >
          {RUN_LABELS[run.state] ?? run.state}
        </span>
        <span className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          run {run.id.slice(0, 12)} · {run.toolCallCount} tool call
          {run.toolCallCount === 1 ? "" : "s"} · {"approved plan run"}
        </span>
      </div>
      <p className="mt-1 text-sm">{finalText}</p>
      {run.error ? <p className="mt-1 text-xs text-error">{run.error}</p> : null}

      {/* 3.2.15: activity summary from the persisted event stream. */}
      {(() => {
        const toolCalls = run.events.filter((event) => event.type === "TOOL_CALL");
        const lastToolCall = toolCalls[toolCalls.length - 1];
        const completedFromEvents = run.events.filter(
          (event) => event.type === "TOOL_RESULT" && event.status === "ok",
        ).length;
        const completedSteps =
          completedFromEvents > 0
            ? completedFromEvents
            : outputs.filter((step) => step.output !== undefined && step.output !== null).length;
        const generated = generatedArtifactsFrom(outputs);
        const isActive = ACTIVE.includes(run.state);
        const pendingApprovals = stagedId ? 1 : 0;
        return (
          <div className="mt-2 text-xs" aria-label="Run activity">
            <p
              className="font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              ACTIVITY
            </p>
            <ul className="mt-1 space-y-0.5" style={{ color: "var(--on-surface-variant)" }}>
              {isActive && lastToolCall?.tool ? (
                <li>
                  Current step: <span className="font-medium">{lastToolCall.tool}</span> (active
                  tool)
                </li>
              ) : null}
              <li>
                Completed steps: {completedSteps}
                {toolCalls.length > 0 ? ` of ${toolCalls.length} tool call(s)` : ""}
              </li>
              <li>Generated artifacts: {generated.length}</li>
              <li>
                Pending approvals: {pendingApprovals}
                {pendingApprovals > 0 ? " (review below; nothing applies without approval)" : ""}
              </li>
            </ul>
            {generated.length > 0 ? (
              <ul className="mt-1 space-y-1" aria-label="Generated artifacts">
                {generated.map((artifact) => (
                  <li key={artifact.id} className="flex flex-wrap items-center gap-1">
                    <span>{artifact.title}</span>
                    {onPreviewArtifact ? (
                      <button
                        type="button"
                        className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-[11px] hover:bg-surface-container"
                        aria-label={`Preview generated artifact ${artifact.title}`}
                        onClick={() => onPreviewArtifact(artifact.id, artifact.title)}
                      >
                        Preview
                      </button>
                    ) : null}
                    {onOpenArtifact ? (
                      <button
                        type="button"
                        className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-[11px] hover:bg-surface-container"
                        aria-label={`Open generated artifact ${artifact.title} in editor`}
                        onClick={() => onOpenArtifact(artifact.id, artifact.title)}
                      >
                        Open in editor
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })()}

      <details className="mt-1">
        <summary className="cursor-pointer text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Tool history
        </summary>
        <ul className="mt-1 space-y-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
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
          onPreviewArtifact={onPreviewArtifact}
          onChanged={onApprovalChanged}
        />
      ) : null}

      {stagedId || createdDraftId ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            A draft change is staged. A person must review it. This agent cannot approve it.
          </span>
          {onReviewApproval ? (
            <button
              type="button"
              className="rounded-lg bg-primary px-2 py-1 text-xs font-medium text-on-primary hover:bg-primary/90"
              onClick={() => onReviewApproval?.()}
            >
              {stagedId ? "Review approval in Overview" : "Review draft in Overview"}
            </button>
          ) : null}
        </div>
      ) : null}

      {ACTIVE.includes(run.state) ? (
        <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
          This run is still active. Wait for it to finish before you send another message.
        </p>
      ) : null}
    </div>
  );
}
