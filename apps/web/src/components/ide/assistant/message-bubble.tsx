"use client";

import { useState, type JSX } from "react";
import type { ChatPlan, ContextSourceDto } from "@onesource/shared";
import type { AssistantMessage } from "@/features/ide/hooks/use-ide-assistant";
import { ChatMarkdown } from "./chat-markdown";
import { PlanCard } from "./plan-card";
import {
  saveMessageAsDecision,
  saveMessageAsDocument,
  saveMessageAsInsight,
  saveMessageAsRequirement,
} from "@/lib/api/workspace-actions";
import { cn } from "@/lib/utils";
import { OpenInGraphButton } from "@/components/ide/graph/open-in-graph-button";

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
  conversationId,
  onPreviewArtifact,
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
  conversationId?: string;
  onPreviewArtifact?: (artifactId: string, title: string) => void;
  onApprovalChanged?: () => void;
}): JSX.Element {
  const [copied, setCopied] = useState(false);
  // 3.2.15: save-to-workspace outcome (draft created or server refusal).
  const [saveNote, setSaveNote] = useState("");
  const [savingKind, setSavingKind] = useState("");
  const [savedArtifact, setSavedArtifact] = useState<{ id: string; title: string } | null>(null);
  const isUser = message.role === "user";
  const isPending =
    message.text === "Thinking…" || (message.streaming === true && message.text === "");

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable/denied (e.g. unfocused document): fall back
      // to the legacy textarea copy so the button still works everywhere.
      try {
        const area = document.createElement("textarea");
        area.value = message.text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.focus();
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        setCopied(ok);
        if (ok) window.setTimeout(() => setCopied(false), 2000);
      } catch {
        setCopied(false);
      }
    }
  };

  // 3.2.15: save this answer into the workspace as DRAFT state. The server
  // enforces membership (viewers are refused) and links the source message.
  const saveToWorkspace = async (
    kind: "document" | "insight" | "requirement" | "decision",
  ): Promise<void> => {
    if (!projectId || savingKind) return;
    setSavingKind(kind);
    setSaveNote("");
    setSavedArtifact(null);
    const source = { conversationId, messageId: message.id };
    try {
      if (kind === "document") {
        const artifact = await saveMessageAsDocument(projectId, message.text, source);
        setSavedArtifact({ id: artifact.id, title: artifact.title });
        setSaveNote(`Saved as document draft "${artifact.title}".`);
      } else if (kind === "insight") {
        const entity = await saveMessageAsInsight(projectId, message.text, source);
        setSaveNote(`Saved as insight draft "${entity.title}".`);
      } else if (kind === "requirement") {
        const entity = await saveMessageAsRequirement(projectId, message.text, source);
        setSaveNote(`Saved as requirement draft "${entity.title}".`);
      } else {
        const entity = await saveMessageAsDecision(projectId, message.text, source);
        setSaveNote(`Added to the decision log as draft "${entity.title}".`);
      }
    } catch (err) {
      setSaveNote(
        err instanceof Error
          ? err.message
          : "Could not save. Your role may not allow creating drafts.",
      );
    } finally {
      setSavingKind("");
    }
  };

  return (
    <div
      className={cn(
        "max-w-[92%] rounded-lg border p-3",
        isUser ? "ml-auto bg-secondary-container text-on-secondary-container" : "mr-auto",
      )}
      style={{ borderColor: "var(--outline-variant)" }}
    >
      <p
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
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
          onPreviewArtifact={onPreviewArtifact}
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
        <ul className="mt-2 space-y-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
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
              <span key={index} className="flex items-center gap-1">
                <button
                  type="button"
                  className="rounded-lg border border-outline-variant px-2 py-0.5 text-[11px] hover:bg-surface-container"
                  style={{ borderColor: "var(--outline-variant)" }}
                  aria-label={`Open source ${label}`}
                  onClick={() => onOpenSource(tab.kind, tab.id, source.title)}
                >
                  {label}
                </button>
                {tab.kind === "entity" ? (
                  <OpenInGraphButton
                    entityId={tab.id}
                    from="AI Chat"
                    label="Open graph from AI response"
                    testId="assistant-open-in-graph"
                  />
                ) : null}
              </span>
            ) : (
              <span
                key={index}
                className="rounded-lg border border-outline-variant px-2 py-0.5 text-[11px]"
                style={{
                  borderColor: "var(--outline-variant)",
                  color: "var(--on-surface-variant)",
                }}
              >
                {label}
              </span>
            );
          })}
        </div>
      ) : null}

      {!isUser && message.uncertainty === "high" && message.sources ? (
        <p className="mt-2 text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Sources are thin for this answer. Check the sources above before you rely on it.
        </p>
      ) : null}

      {!isUser && !isPending ? (
        <p className="mt-2 text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          Read-only. Ask cannot change project files.
        </p>
      ) : null}

      {!isUser && !isPending && !message.plan && projectId ? (
        <div className="mt-2">
          <div className="flex flex-wrap items-center gap-1" aria-label="Save to workspace">
            <span
              className="px-1 py-0.5 text-[11px]"
              style={{ color: "var(--on-surface-variant)" }}
            >
              Save to workspace:
            </span>
            {(
              [
                ["document", "Document draft"],
                ["insight", "Product insight"],
                ["requirement", "Requirement"],
                ["decision", "Decision log"],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                className="rounded-lg border border-outline-variant px-2 py-0.5 text-[11px] hover:bg-surface-container"
                style={{ borderColor: "var(--outline-variant)" }}
                aria-label={`Save as ${label.toLowerCase()}`}
                disabled={savingKind !== ""}
                onClick={() => void saveToWorkspace(kind)}
              >
                {savingKind === kind ? "Saving…" : label}
              </button>
            ))}
          </div>
          {saveNote ? (
            <p
              role="status"
              className="mt-1 text-[11px]"
              style={{ color: "var(--on-surface-variant)" }}
            >
              {saveNote}{" "}
              {savedArtifact && onPreviewArtifact ? (
                <button
                  type="button"
                  className="underline"
                  aria-label={`Preview saved document ${savedArtifact.title}`}
                  onClick={() => onPreviewArtifact(savedArtifact.id, savedArtifact.title)}
                >
                  Preview
                </button>
              ) : null}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-2 flex gap-1">
        {!isUser && !isPending ? (
          <button
            type="button"
            className="rounded px-2 py-0.5 text-[11px] hover:bg-surface-container"
            aria-label={copied ? "Copied" : "Copy response"}
            onClick={() => void copy()}
          >
            {copied ? "Copied" : "Copy response"}
          </button>
        ) : null}
        {isUser && onEdit ? (
          <button
            type="button"
            className="rounded px-2 py-0.5 text-[11px] hover:bg-surface-container"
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
