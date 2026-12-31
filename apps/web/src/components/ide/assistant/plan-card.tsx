"use client";

import { useEffect, useState, type JSX } from "react";
import type { ChatPlan, ChatPlanStep, ChatPlanStatus } from "@onesource/shared";
import { RunResult, type RunView } from "./run-result";

import { cn } from "@/lib/utils";

/**
 * 3.2.5: Plan Mode card. Shows a structured plan with assumptions, risks,
 * and steps. A person can edit (modify, reorder, remove), approve, discard,
 * or send an approved plan to the Agent runtime. Nothing runs before approval.
 */

const WRITE_TOOLS = new Set(["artifact.create_draft", "artifact.update_draft"]);

const STATUS_LABEL: Record<ChatPlanStatus, string> = {
  PROPOSED: "Proposed",
  APPROVED: "Approved",
  DISCARDED: "Discarded",
};

function blankStep(id: string): ChatPlanStep {
  return {
    id,
    objective: "Describe this step",
    dependencies: [],
    requiredTools: [],
    expectedOutput: "Name the expected output",
    risks: [],
    completionCondition: "State how we know this step is done",
    effort: { estimate: "10 minutes", uncertainty: "medium" },
  };
}

export function PlanCard({
  run,
  onReviewApproval,
  messageId,
  plan,
  status,
  onUpdatePlan,
  onApprovePlan,
  onDiscardPlan,
  onRunPlan,
  projectId,
  onOpenArtifact,
  onPreviewArtifact,
  onApprovalChanged,
}: {
  messageId: string;
  plan: ChatPlan;
  run: RunView | null;
  status: ChatPlanStatus | null;
  onUpdatePlan: (messageId: string, plan: ChatPlan) => void;
  onApprovePlan: (messageId: string) => void;
  onDiscardPlan: (messageId: string) => void;
  onRunPlan: (messageId: string) => void;
  onReviewApproval?: () => void;
  projectId?: string;
  onOpenArtifact?: (artifactId: string, title: string) => void;
  onPreviewArtifact?: (artifactId: string, title: string) => void;
  onApprovalChanged?: () => void;
}): JSX.Element {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ChatPlan>(plan);
  const state = status ?? "PROPOSED";

  useEffect(() => {
    if (!editing) setDraft(plan);
  }, [plan, editing]);

  const updateStep = (index: number, patch: Partial<ChatPlanStep>): void => {
    setDraft((current) => ({
      ...current,
      steps: current.steps.map((step, i) => (i === index ? { ...step, ...patch } : step)),
    }));
  };

  const moveStep = (index: number, direction: -1 | 1): void => {
    const target = index + direction;
    if (target < 0 || target >= draft.steps.length) return;
    setDraft((current) => {
      const steps = [...current.steps];
      const [item] = steps.splice(index, 1);
      if (item) steps.splice(target, 0, item);
      return { ...current, steps };
    });
  };

  const removeStep = (index: number): void => {
    setDraft((current) => ({
      ...current,
      steps: current.steps.filter((_, i) => i !== index),
    }));
  };

  const addStep = (): void => {
    setDraft((current) => ({
      ...current,
      steps: [
        ...current.steps,
        blankStep(`step-${current.steps.length + 1}-${current.steps.length}`),
      ],
    }));
  };

  const splitList = (value: string): string[] =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  return (
    <div
      className="mt-2 rounded-lg border border-outline-variant p-2"
      style={{ borderColor: "var(--outline-variant)" }}
      aria-label="Plan"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-semibold tracking-wide">PLAN</p>
        <span
          className={cn(
            "rounded px-1.5 py-0.5 text-[11px] font-medium",
            state === "APPROVED"
              ? "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100"
              : state === "DISCARDED"
                ? "bg-secondary-container text-on-secondary-container"
                : "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
          )}
        >
          {STATUS_LABEL[state]}
        </span>
        <span className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          {plan.steps.length} step{plan.steps.length === 1 ? "" : "s"} · nothing runs until approved
        </span>
      </div>

      {editing ? (
        <div className="mt-2 space-y-2">
          <label className="block text-xs">
            Plan summary
            <input
              aria-label="Plan summary"
              className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
              value={draft.summary ?? ""}
              onChange={(event) =>
                setDraft((current) => ({ ...current, summary: event.target.value }))
              }
            />
          </label>
          <label className="block text-xs">
            Assumptions (one per line)
            <textarea
              aria-label="Plan assumptions"
              className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
              rows={2}
              value={draft.assumptions.join("\n")}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  assumptions: event.target.value
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean),
                }))
              }
            />
          </label>
          <label className="block text-xs">
            Plan risks (one per line)
            <textarea
              aria-label="Plan risks"
              className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
              rows={2}
              value={draft.risks.join("\n")}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  risks: event.target.value
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean),
                }))
              }
            />
          </label>

          {draft.steps.map((step, index) => (
            <div
              key={`${step.id}-${index}`}
              className="rounded-lg border border-outline-variant p-2"
              style={{ borderColor: "var(--outline-variant)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold">Step {step.id}</p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-[11px]"
                    style={{ borderColor: "var(--outline-variant)" }}
                    aria-label={`Move step ${step.id} up`}
                    onClick={() => moveStep(index, -1)}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-[11px]"
                    style={{ borderColor: "var(--outline-variant)" }}
                    aria-label={`Move step ${step.id} down`}
                    onClick={() => moveStep(index, 1)}
                  >
                    Down
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-[11px]"
                    style={{ borderColor: "var(--outline-variant)" }}
                    aria-label={`Remove step ${step.id}`}
                    onClick={() => removeStep(index)}
                  >
                    Remove
                  </button>
                </div>
              </div>
              <label className="mt-1 block text-xs">
                Objective for {step.id}
                <input
                  aria-label={`Objective for ${step.id}`}
                  className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                  value={step.objective}
                  onChange={(event) => updateStep(index, { objective: event.target.value })}
                />
              </label>
              <div className="mt-1 grid gap-1 sm:grid-cols-2">
                <label className="block text-xs">
                  Dependencies for {step.id} (comma separated)
                  <input
                    aria-label={`Dependencies for ${step.id}`}
                    className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                    value={step.dependencies.join(", ")}
                    onChange={(event) =>
                      updateStep(index, { dependencies: splitList(event.target.value) })
                    }
                  />
                </label>
                <label className="block text-xs">
                  Required tools for {step.id} (comma separated)
                  <input
                    aria-label={`Required tools for ${step.id}`}
                    className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                    value={step.requiredTools.join(", ")}
                    onChange={(event) =>
                      updateStep(index, { requiredTools: splitList(event.target.value) })
                    }
                  />
                </label>
              </div>
              <label className="mt-1 block text-xs">
                Expected output for {step.id}
                <input
                  aria-label={`Expected output for ${step.id}`}
                  className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                  value={step.expectedOutput}
                  onChange={(event) => updateStep(index, { expectedOutput: event.target.value })}
                />
              </label>
              <label className="mt-1 block text-xs">
                Completion condition for {step.id}
                <input
                  aria-label={`Completion condition for ${step.id}`}
                  className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                  value={step.completionCondition}
                  onChange={(event) =>
                    updateStep(index, { completionCondition: event.target.value })
                  }
                />
              </label>
              <div className="mt-1 grid gap-1 sm:grid-cols-2">
                <label className="block text-xs">
                  Effort estimate for {step.id}
                  <input
                    aria-label={`Effort estimate for ${step.id}`}
                    className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                    value={step.effort.estimate}
                    onChange={(event) =>
                      updateStep(index, {
                        effort: { ...step.effort, estimate: event.target.value },
                      })
                    }
                  />
                </label>
                <label className="block text-xs">
                  Effort uncertainty for {step.id}
                  <select
                    aria-label={`Effort uncertainty for ${step.id}`}
                    className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                    value={step.effort.uncertainty}
                    onChange={(event) =>
                      updateStep(index, {
                        effort: {
                          ...step.effort,
                          uncertainty: event.target.value as "low" | "medium" | "high",
                        },
                      })
                    }
                  >
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                  </select>
                </label>
              </div>
              <label className="mt-1 block text-xs">
                Risks for {step.id} (comma separated)
                <input
                  aria-label={`Risks for ${step.id}`}
                  className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                  value={step.risks.join(", ")}
                  onChange={(event) => updateStep(index, { risks: splitList(event.target.value) })}
                />
              </label>
            </div>
          ))}

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
              style={{ borderColor: "var(--outline-variant)" }}
              onClick={addStep}
            >
              Add step
            </button>
            <button
              type="button"
              className="rounded-lg bg-primary px-2 py-1 text-xs font-medium text-on-primary hover:bg-primary/90"
              onClick={() => {
                onUpdatePlan(messageId, draft);
                setEditing(false);
              }}
            >
              Save plan
            </button>
            <button
              type="button"
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
              style={{ borderColor: "var(--outline-variant)" }}
              onClick={() => {
                setDraft(plan);
                setEditing(false);
              }}
            >
              Cancel edit
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 space-y-2 text-sm">
          {plan.summary ? <p>{plan.summary}</p> : null}
          {plan.assumptions.length > 0 ? (
            <div>
              <p className="text-xs font-semibold">Assumptions</p>
              <ul className="list-disc pl-5 text-xs">
                {plan.assumptions.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {plan.risks.length > 0 ? (
            <div>
              <p className="text-xs font-semibold">Plan risks</p>
              <ul className="list-disc pl-5 text-xs">
                {plan.risks.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <ol className="space-y-2">
            {plan.steps.map((step) => (
              <li
                key={step.id}
                className="rounded-lg border border-outline-variant p-2"
                style={{ borderColor: "var(--outline-variant)" }}
              >
                <p className="text-xs font-semibold">
                  Step {step.id}: {step.objective}
                </p>
                <dl className="mt-1 space-y-0.5 text-xs">
                  <div>
                    <dt className="inline font-semibold">Depends on: </dt>
                    <dd className="inline">
                      {step.dependencies.length > 0 ? step.dependencies.join(", ") : "None"}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Required tools: </dt>
                    <dd className="inline">
                      {step.requiredTools.length > 0
                        ? step.requiredTools.join(", ")
                        : "None (thinking step)"}
                    </dd>
                  </div>
                  {step.requiredTools.some((tool) => WRITE_TOOLS.has(tool)) ? (
                    <div>
                      <dd className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
                        Stages a draft only. It runs after approval, and the draft still needs human
                        approval.
                      </dd>
                    </div>
                  ) : null}
                  <div>
                    <dt className="inline font-semibold">Expected output: </dt>
                    <dd className="inline">{step.expectedOutput}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Risks: </dt>
                    <dd className="inline">
                      {step.risks.length > 0 ? step.risks.join("; ") : "None noted"}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Done when: </dt>
                    <dd className="inline">{step.completionCondition}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Effort: </dt>
                    <dd className="inline">
                      {step.effort.estimate} · uncertainty {step.effort.uncertainty}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap gap-1">
            {state !== "APPROVED" ? (
              <button
                type="button"
                className="rounded-lg bg-primary px-2 py-1 text-xs font-medium text-on-primary hover:bg-primary/90"
                onClick={() => onApprovePlan(messageId)}
              >
                Approve plan
              </button>
            ) : (
              <button
                type="button"
                className="rounded-lg bg-primary px-2 py-1 text-xs font-medium text-on-primary hover:bg-primary/90"
                onClick={() => onRunPlan(messageId)}
              >
                Run with Agent
              </button>
            )}
            <button
              type="button"
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
              style={{ borderColor: "var(--outline-variant)" }}
              onClick={() => setEditing(true)}
            >
              Edit plan
            </button>
            {state !== "DISCARDED" ? (
              <button
                type="button"
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
                style={{ borderColor: "var(--outline-variant)" }}
                onClick={() => onDiscardPlan(messageId)}
              >
                Discard plan
              </button>
            ) : null}
          </div>

          {run ? (
            <RunResult
              run={run}
              onReviewApproval={onReviewApproval}
              projectId={projectId}
              onOpenArtifact={onOpenArtifact}
              onPreviewArtifact={onPreviewArtifact}
              onApprovalChanged={onApprovalChanged}
            />
          ) : null}
          {state === "APPROVED" ? (
            <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              Plan approved. Run with Agent uses the existing permission-checked runtime. Draft
              changes stay staged for human approval.
            </p>
          ) : null}
          {state === "DISCARDED" ? (
            <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              Plan discarded. Nothing ran. Edit the plan to propose it again.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
