"use client";

import { useState, type JSX } from "react";
import type { ChatPlan, ContextSourceDto } from "@onesource/shared";
import type { AssistantMessage } from "@/features/ide/hooks/use-ide-assistant";
import { ChatMarkdown } from "./chat-markdown";
import { PlanCard } from "./plan-card";
import { cn } from "@/lib/utils";

/**
 * 3.2.3: one chat bubble. User text stays plain. Assistant text renders
 * safe markdown. Source chips open real tabs when the refId matches a
 * project artifact or entity; other chips are plain labels.
 */

function sourceTab(source: ContextSourceDto): { kind: "artifact" | "entity"; id: string } | null {
  if (!source.refId) return null;
  switch (source.kind) {
    case "SELECTED_ARTIFACT":
    case "CURRENT_ARTIFACT":
      return { kind: "artifact", id: source.refId };
    case "SELECTED_ENTITY":
    case "DECISION":
    case "ENTITY":
      return { kind: "entity", id: source.refId };
    case "EVIDENCE":
      // Knowledge chunks have no tab. The label still names the source.
      return null;
    default:
      return null;
  }
}

export function MessageBubble({
  message,
  onOpenSource,
  onEdit,
  onUpdatePlan,
  onApprovePlan,
  onDiscardPlan,
  onRunPlan,
  onReviewApproval,
  projectId,
  onApprovalChanged,
}: {
  message: AssistantMessage;
  onOpenSource: (kind: "artifact" | "entity", id: string, title: string) => void;
  onEdit?: (text: string) => void;
  onUpdatePlan?: (messageId: string, plan: ChatPlan) => void;
  onApprovePlan?: (messageId: string) => void;
  onDiscardPlan?: (messageId: string) => void;
  onRunPlan?: (messageId: string) => void;
  onReviewApproval?: () => void;
  projectId?: string;
  onApprovalChanged?: () => void;
}): JSX.Element {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const isPending =
    message.text === "Thinking…" || (message.streaming === true && message.text === "");

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className={cn(
        "max-w-[92%] rounded-lg border p-3",
        isUser ? "ml-auto bg-neutral-100 dark:bg-neutral-800" : "mr-auto",
      )}
      style={{ borderColor: "var(--border)" }}
    >
      <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
        {isUser ? "You" : "Framelyt AI"}
        {!isUser && message.model ? ` · ${message.model}` : ""}
      </p>

      {isPending ? (
        <p className="mt-1 flex items-center gap-1 text-sm" aria-label="Thinking">
          <span className="chat-dot" />
          <span className="chat-dot" />
          <span className="chat-dot" />
          <span className="ml-1">
            {message.liveStatus ? `${message.liveStatus}…` : "Thinking…"}
          </span>
        </p>
      ) : isUser ? (
        <p className="mt-1 whitespace-pre-wrap text-sm">{message.text}</p>
      ) : message.plan ? (
        <PlanCard
          messageId={message.id}
          plan={message.plan}
          status={message.planStatus ?? "PROPOSED"}
          onUpdatePlan={(id, plan) => onUpdatePlan?.(id, plan)}
          onApprovePlan={(id) => onApprovePlan?.(id)}
          onDiscardPlan={(id) => onDiscardPlan?.(id)}
          onRunPlan={(id) => onRunPlan?.(id)}
          onReviewApproval={onReviewApproval}
          projectId={projectId}
          onOpenArtifact={(id, title) => onOpenSource("artifact", id, title)}
          onApprovalChanged={onApprovalChanged}
          run={
            message.runId && message.runState
              ? {
                  id: message.runId,
                  state: message.runState,
                  toolCallCount: message.toolCallCount ?? 0,
                  events: message.events ?? [],
                  stagedApprovalId: message.stagedApprovalId,
                  stagedDraftId: message.stagedDraftId,
                }
              : null
          }
        />
      ) : (
        <div className="mt-1">
          <ChatMarkdown text={message.text} />
        </div>
      )}

      {!isUser && message.events?.length ? (
        <ul className="mt-2 space-y-1 text-xs" style={{ color: "var(--muted)" }}>
          {message.events.slice(-4).map((event) => (
            <li key={event.id}>
              {event.type === "TOOL_CALL" ? "Running" : event.type}: {event.message}
            </li>
          ))}
        </ul>
      ) : null}

      {!isUser && message.sources && message.sources.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {message.sources.map((source, index) => {
            const tab = sourceTab(source);
            const label = `${source.title} · v${source.version}`;
            return tab ? (
              <button
                key={index}
                type="button"
                className="rounded border px-2 py-0.5 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
                style={{ borderColor: "var(--border)" }}
                aria-label={`Open source ${label}`}
                onClick={() => onOpenSource(tab.kind, tab.id, source.title)}
              >
                {label}
              </button>
            ) : (
              <span
                key={index}
                className="rounded border px-2 py-0.5 text-[11px]"
                style={{ borderColor: "var(--border)", color: "var(--muted)" }}
              >
                {label}
              </span>
            );
          })}
        </div>
      ) : null}

      {!isUser && message.uncertainty === "high" && message.sources ? (
        <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
          Sources are thin for this answer. Check the sources above before you rely on it.
        </p>
      ) : null}

      {!isUser && !isPending ? (
        <p className="mt-2 text-[11px]" style={{ color: "var(--muted)" }}>
          Read-only. Ask cannot change project files.
        </p>
      ) : null}

      <div className="mt-2 flex gap-1">
        {!isUser && !isPending ? (
          <button
            type="button"
            className="rounded px-2 py-0.5 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-900"
            aria-label={copied ? "Copied" : "Copy response"}
            onClick={() => void copy()}
          >
            {copied ? "Copied" : "Copy response"}
          </button>
        ) : null}
        {isUser && onEdit ? (
          <button
            type="button"
            className="rounded px-2 py-0.5 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-900"
            aria-label="Edit message"
            onClick={() => onEdit(message.text)}
          >
            Edit
          </button>
        ) : null}
      </div>
    </div>
  );
}
