"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import { Sparkles } from "lucide-react";
import type { ConversationMemoryDto, ModelsResponse } from "@onesource/shared";
import { modelCanServeMode, requiredCapabilityForMode } from "@onesource/shared";
import { Button } from "@/components/ui/button";
import { useIde } from "@/features/ide/state/ide-context";
import { useKnowledge } from "@/features/ide/hooks/use-ide-knowledge";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { useApprovals } from "@/features/ide/hooks/use-ide-approvals";
import { useIdeAssistant } from "@/features/ide/hooks/use-ide-assistant";
import {
  deleteConversationMemory,
  getConversationMemory,
  listModels,
  refreshConversationMemory,
} from "@/lib/api/chat";
import { approveApproval, rejectApproval, submitApproval } from "@/lib/api/approvals";
import { ArtifactPreview } from "./artifact-preview";
import { ChatComposer } from "./chat-composer";
import { MessageBubble } from "./message-bubble";
import { cn } from "@/lib/utils";

/**
 * 3.1.5 + 3.2.2 + 3.2.3: right AI assistant. Ask sends go to the server chat
 * endpoint with server history, so a refresh keeps the same chat. Plan and
 * Agent keep the Stage 2 permission-checked run path until 3.2.5/3.2.6.
 * 3.2.3 adds markdown bubbles, source chips, @ and / menus in the composer,
 * a real model list, Stop, Copy, Edit, and Regenerate.
 */

export function AssistantPanel(): JSX.Element {
  const ide = useIde();
  const { context } = useKnowledge(ide.projectId);
  const { artifacts } = useArtifacts(ide.projectId);
  const { entities } = useBrain(ide.projectId);
  const activeTab = ide.tabs.find((tab) => tab.id === ide.session.activeTabId) ?? null;
  const assistant = useIdeAssistant(ide.workspaceId, ide.projectId, activeTab);
  const { approvals, load: reloadApprovals } = useApprovals(ide.projectId);
  // 3.2.11: bulk review selection (per-item results, never atomic pretending).
  const [selectedApprovals, setSelectedApprovals] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResult, setBulkResult] = useState("");
  // 3.2.12: conversation memory diagnostics (summary is non-authoritative).
  const [memoryDto, setMemoryDto] = useState<ConversationMemoryDto | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState("");
  const memorySeqRef = useRef(0);
  const loadMemory = async (conversationId: string): Promise<void> => {
    const seq = ++memorySeqRef.current;
    try {
      const dto = await getConversationMemory(conversationId);
      if (memorySeqRef.current === seq) setMemoryDto(dto);
    } catch {
      // Diagnostics are best-effort; the inspector keeps working without them.
    }
  };
  useEffect(() => {
    const conversationId = assistant.activeConversationId;
    if (!conversationId) {
      setMemoryDto(null);
      return;
    }
    // Reload after each exchange so covered counts track compaction.
    const seq = ++memorySeqRef.current;
    let cancelled = false;
    void getConversationMemory(conversationId)
      .then((dto) => {
        if (!cancelled && memorySeqRef.current === seq) setMemoryDto(dto);
      })
      .catch(() => {
        // Best-effort diagnostics; inspector works without them.
      });
    return () => {
      cancelled = true;
    };
  }, [assistant.activeConversationId, assistant.messages.length]);
  const runMemoryRefresh = async (): Promise<void> => {
    const conversationId = assistant.activeConversationId;
    if (!conversationId || memoryBusy) return;
    setMemoryBusy(true);
    setMemoryError("");
    try {
      setMemoryDto(await refreshConversationMemory(conversationId));
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : "Could not refresh memory");
    } finally {
      setMemoryBusy(false);
    }
  };
  const runMemoryDelete = async (): Promise<void> => {
    const conversationId = assistant.activeConversationId;
    if (!conversationId || memoryBusy) return;
    setMemoryBusy(true);
    setMemoryError("");
    try {
      await deleteConversationMemory(conversationId);
      await loadMemory(conversationId);
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : "Could not delete memory");
    } finally {
      setMemoryBusy(false);
    }
  };
  const [draft, setDraft] = useState("");
  // 3.2.15: in-panel artifact preview (generated documents read in place).
  const panelRef = useRef<HTMLElement | null>(null);
  const [previewArtifact, setPreviewArtifact] = useState<{ id: string; title: string } | null>(
    null,
  );
  const stopAsk = assistant.stopAsk;
  const assistantStarting = assistant.starting;

  // 3.2.15 keyboard flow, scoped to this panel so editor/browser shortcuts
  // outside the panel are untouched: Ctrl/Cmd+L focuses the composer,
  // Escape closes the preview first, then cancels an in-flight generation.
  // Open @// menus keep their own Escape handling in the composer.
  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent): void => {
      const root = panelRef.current;
      if (!root || !(event.target instanceof Node) || !root.contains(event.target)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l") {
        event.preventDefault();
        root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Chat input"]')?.focus();
        return;
      }
      if (event.key === "Escape") {
        if (previewArtifact) {
          event.preventDefault();
          setPreviewArtifact(null);
          return;
        }
        if (root.querySelector('[role="listbox"]')) return;
        if (assistantStarting) {
          event.preventDefault();
          stopAsk();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [previewArtifact, assistantStarting, stopAsk]);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [historyOpen, setHistoryOpen] = useState(true);
  const [models, setModels] = useState<ModelsResponse | null>(null);
  const [selectedModel, setSelectedModel] = useState("");

  useEffect(() => {
    let cancelled = false;
    void listModels()
      .then((response) => {
        if (cancelled) return;
        setModels(response);
        const first = response.models[0];
        setSelectedModel(first ? `${first.provider}:${first.id}` : "");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const sendDraft = (): void => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    // 3.2.13: sync the selector choice into the hook before sending. The
    // server re-validates capability/config and 400s before persisting if
    // the selection cannot serve the current mode.
    const at = selectedModel.indexOf(":");
    assistant.setModelSelection(
      at > 0 ? { provider: selectedModel.slice(0, at), model: selectedModel.slice(at + 1) } : {},
    );
    void assistant
      .submit(text, ide.session.chatMode.toUpperCase() as "ASK" | "PLAN" | "AGENT")
      .then(() => {
        const restored = assistant.takeFailedPrompt();
        if (restored) setDraft(restored);
      });
  };

  const running =
    assistant.activeRun !== null &&
    ["CREATED", "QUEUED", "RUNNING", "WAITING_FOR_APPROVAL"].includes(assistant.activeRun.state);

  const modelOptions = models?.models ?? [];

  // 3.2.11: sequential bulk approve/reject with per-item outcomes.
  const pendingApprovals = approvals.filter((a) =>
    ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED"].includes(a.state),
  );

  // 3.2.15: deterministic artifact-aware suggestions. Pure rules over the
  // active artifact's kind/status, source coverage, requirements, pending
  // approvals, and the last answer's uncertainty — no model call involved.
  const activeArtifact =
    activeTab?.kind === "artifact"
      ? artifacts.find((a) => a.id === activeTab.id.split(":").slice(1).join(":"))
      : undefined;
  const sourceCount = entities.filter((e) => e.type === "SOURCE").length;
  const requirementCount = entities.filter((e) => e.type === "REQUIREMENT").length;
  const lastAssistant = [...assistant.messages].reverse().find((m) => m.role === "assistant");
  type Suggestion = { id: string; label: string; run: () => void };
  const suggestions: Suggestion[] = [];
  if (pendingApprovals.length > 0) {
    suggestions.push({
      id: "review-approvals",
      label: `Review ${pendingApprovals.length} pending approval${pendingApprovals.length === 1 ? "" : "s"}`,
      run: () =>
        document
          .getElementById("pending-approvals")
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    });
  }
  if (activeArtifact?.status === "DRAFT") {
    suggestions.push({
      id: "critique-draft",
      label: "Critique the open draft",
      run: () => setDraft("Critique this draft. Name weak points, risks, and missing evidence: "),
    });
  }
  if (sourceCount === 0) {
    suggestions.push({
      id: "find-evidence",
      label: "No research sources yet — find evidence",
      run: () => setDraft("Find evidence in my workspace sources for: "),
    });
  }
  if (requirementCount === 0) {
    suggestions.push({
      id: "draft-requirement",
      label: "No requirements yet — draft one",
      run: () => setDraft("Draft a requirement based on the problems identified so far: "),
    });
  }
  if (lastAssistant?.uncertainty === "high") {
    suggestions.push({
      id: "missing-evidence",
      label: "Sources looked thin — ask what's missing",
      run: () => setDraft("What evidence is missing for the last answer? Name the gaps: "),
    });
  }
  const runBulk = async (kind: "approve" | "reject"): Promise<void> => {
    if (bulkBusy || selectedApprovals.length === 0) return;
    setBulkBusy(true);
    setBulkResult("");
    let ok = 0;
    const failures: string[] = [];
    for (const id of selectedApprovals) {
      const item = approvals.find((a) => a.id === id);
      if (!item) continue;
      try {
        if (kind === "approve") {
          if (item.state === "DRAFT") await submitApproval(id);
          await approveApproval(id, item.baseVersion);
        } else {
          if (item.state === "DRAFT") await submitApproval(id);
          await rejectApproval(id);
        }
        ok += 1;
      } catch (err) {
        failures.push(`${item.targetTitle}: ${err instanceof Error ? err.message : "failed"}`);
      }
    }
    setBulkResult(
      `${kind === "approve" ? "Approved" : "Rejected"} ${ok} of ${selectedApprovals.length} selected.` +
        (failures.length > 0 ? ` Failed: ${failures.join("; ")}` : ""),
    );
    setSelectedApprovals([]);
    setBulkBusy(false);
    await reloadApprovals();
  };

  return (
    <aside
      ref={panelRef}
      aria-label="AI assistant panel"
      className="flex h-full flex-col border-l border-outline-variant bg-surface-container-lowest"
    >
      <div className="flex items-center gap-2 border-b border-outline-variant px-3 pt-3">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-on-primary"
        >
          <Sparkles size={15} />
        </span>
        <span className="font-headline text-title-md text-on-surface">AI Dock</span>
      </div>
      <div
        className="flex items-center gap-1 border-b border-outline-variant bg-surface-container-low px-2 py-2"
        role="group"
        aria-label="Chat mode"
      >
        {(["Ask", "Plan", "Agent"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => ide.setChatMode(mode)}
            aria-pressed={ide.session.chatMode === mode}
            className={cn(
              "rounded-full px-3 py-1 text-label-md",
              ide.session.chatMode === mode
                ? "bg-primary font-medium text-on-primary"
                : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface",
            )}
          >
            {mode}
          </button>
        ))}
        <select
          value={selectedModel}
          onChange={(event) => setSelectedModel(event.target.value)}
          aria-label="Model selector"
          className="ml-auto min-w-0 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1 text-label-md text-on-surface"
          title="Configured models only. Ask needs text, Plan needs structured output, Agent needs tool-calling."
        >
          {modelOptions.length === 0 ? (
            <option value="">Loading models…</option>
          ) : (
            modelOptions.map((model) => {
              const mode = ide.session.chatMode.toUpperCase() as "ASK" | "PLAN" | "AGENT";
              const canServe = modelCanServeMode(model, mode);
              const suffix =
                model.configured === false
                  ? " (not configured)"
                  : !canServe
                    ? ` (needs ${requiredCapabilityForMode(mode)})`
                    : "";
              return (
                <option
                  key={`${model.provider}:${model.id}`}
                  value={`${model.provider}:${model.id}`}
                  disabled={!canServe}
                >
                  {model.displayName}
                  {suffix}
                </option>
              );
            })
          )}
        </select>
      </div>

      <div className="border-b p-2" style={{ borderColor: "var(--outline-variant)" }}>
        <div className="flex items-center gap-2">
          <Button type="button" onClick={() => assistant.newChat()}>
            New chat
          </Button>
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={assistant.showArchived}
              onChange={(event) => void assistant.toggleShowArchived(event.target.checked)}
              aria-label="Show archived chats"
            />
            Archived
          </label>
          <button
            type="button"
            className="ml-auto rounded px-2 py-1 text-xs hover:bg-surface-container"
            aria-expanded={historyOpen}
            aria-label="Past chats"
            onClick={() => setHistoryOpen((value) => !value)}
          >
            Past chats {historyOpen ? "▾" : "▸"}
          </button>
        </div>
        {historyOpen ? (
          <>
            <input
              value={assistant.conversationQuery}
              onChange={(event) => void assistant.searchConversations(event.target.value)}
              placeholder="Search chats"
              aria-label="Search chats"
              className="mt-2 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
            />
            {assistant.loadingConversations ? (
              <p className="mt-2 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                Loading chats…
              </p>
            ) : assistant.conversations.length === 0 ? (
              <p className="mt-2 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                No chats yet. Send a message to start one.
              </p>
            ) : (
              <ul aria-label="Chat history" className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                {assistant.conversations.map((conversation) => (
                  <li
                    key={conversation.id}
                    className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
                    style={{
                      borderColor: "var(--outline-variant)",
                      background:
                        assistant.activeConversationId === conversation.id
                          ? "var(--outline-variant)"
                          : undefined,
                    }}
                  >
                    {renamingId === conversation.id ? (
                      <span className="flex items-center gap-1">
                        <input
                          value={renameDraft}
                          onChange={(event) => setRenameDraft(event.target.value)}
                          aria-label="New chat title"
                          className="min-w-0 flex-1 rounded-lg border border-outline-variant px-1 py-0.5"
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              void assistant.renameConversation(conversation.id, renameDraft);
                              setRenamingId(null);
                            }
                            if (event.key === "Escape") setRenamingId(null);
                          }}
                        />
                        <button
                          type="button"
                          aria-label={`Save title for ${conversation.title}`}
                          onClick={() => {
                            void assistant.renameConversation(conversation.id, renameDraft);
                            setRenamingId(null);
                          }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          aria-label={`Cancel rename for ${conversation.title}`}
                          onClick={() => setRenamingId(null)}
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <button
                            type="button"
                            className="min-w-0 text-left"
                            aria-label={`Open chat ${conversation.title}`}
                            aria-current={assistant.activeConversationId === conversation.id}
                            onClick={() => void assistant.openConversation(conversation.id)}
                          >
                            <span className="block truncate">{conversation.title}</span>
                          </button>
                          <span style={{ color: "var(--on-surface-variant)" }}>
                            {conversation.messageCount} messages ·{" "}
                            {new Date(conversation.updatedAt).toLocaleDateString()}
                            {conversation.archivedAt ? " · archived" : ""}
                          </span>
                        </span>
                        <button
                          type="button"
                          aria-label={`Rename chat ${conversation.title}`}
                          onClick={() => {
                            setRenamingId(conversation.id);
                            setRenameDraft(conversation.title);
                          }}
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          aria-label={
                            conversation.archivedAt
                              ? `Restore chat ${conversation.title}`
                              : `Archive chat ${conversation.title}`
                          }
                          onClick={() =>
                            void assistant.setArchived(conversation.id, !conversation.archivedAt)
                          }
                        >
                          {conversation.archivedAt ? "Restore" : "Archive"}
                        </button>
                        {confirmDeleteId === conversation.id ? (
                          <>
                            <button
                              type="button"
                              aria-label={`Confirm delete chat ${conversation.title}`}
                              onClick={() => {
                                void assistant.removeConversation(conversation.id);
                                setConfirmDeleteId(null);
                              }}
                            >
                              Confirm delete
                            </button>
                            <button
                              type="button"
                              aria-label={`Cancel delete chat ${conversation.title}`}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Delete chat ${conversation.title}`}
                            onClick={() => setConfirmDeleteId(conversation.id)}
                          >
                            Delete
                          </button>
                        )}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
        {assistant.legacyNote ? (
          <p className="mt-2 text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Older browser chats were not moved. New chats are saved on the server.
          </p>
        ) : null}
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3" tabIndex={0} aria-label="Chat messages">
        {assistant.messages.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Ask about this project, inspect supporting evidence, or plan a safe next step.
          </p>
        ) : (
          assistant.messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              onOpenSource={(kind, id, title) =>
                ide.openTab({ kind, id: `${kind}:${id}`, title, projectId: ide.projectId })
              }
              onEdit={(text) => setDraft(text)}
              onUpdatePlan={(messageId, plan) => void assistant.updatePlan(messageId, plan)}
              onApprovePlan={(messageId) => void assistant.approvePlan(messageId)}
              onDiscardPlan={(messageId) => void assistant.discardPlan(messageId)}
              onRunPlan={(messageId) => void assistant.runPlan(messageId)}
              onReviewApproval={() => {
                ide.setActiveTabId("section:Overview");
                void reloadApprovals();
              }}
              projectId={ide.projectId}
              conversationId={assistant.activeConversationId ?? undefined}
              onPreviewArtifact={(id, title) => setPreviewArtifact({ id, title })}
              onApprovalChanged={() => void reloadApprovals()}
            />
          ))
        )}

        {assistant.messages.some((m) => m.role === "assistant") && !assistant.starting ? (
          <button
            type="button"
            className="rounded px-2 py-1 text-xs hover:bg-surface-container"
            aria-label="Regenerate response"
            onClick={() => void assistant.regenerate()}
          >
            Regenerate response
          </button>
        ) : null}

        <div className="border-t pt-3" style={{ borderColor: "var(--outline-variant)" }}>
          <p
            className="text-xs font-semibold tracking-wide"
            style={{ color: "var(--on-surface-variant)" }}
          >
            CONTEXT REFERENCES
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {assistant.references.map((reference) => (
              <button
                key={`${reference.kind}:${reference.id}`}
                type="button"
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
                style={{ borderColor: "var(--outline-variant)" }}
                onClick={() => assistant.removeReference(reference.id, reference.kind)}
                title="Remove reference"
              >
                {reference.title} ×
              </button>
            ))}
          </div>
          {/* 3.2.7: context inspector — what a send would use right now. */}
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <p
                className="text-xs font-semibold tracking-wide"
                style={{ color: "var(--on-surface-variant)" }}
              >
                CONTEXT INSPECTOR
              </p>
              <button
                type="button"
                className="rounded px-2 py-1 text-xs hover:bg-surface-container"
                onClick={() => void assistant.refreshContextPreview()}
              >
                Refresh context
              </button>
            </div>
            {assistant.contextPreview ? (
              <div className="mt-1">
                <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  {assistant.contextPreview.tokensUsed} / {assistant.contextPreview.tokenBudget}{" "}
                  tokens ({assistant.contextPreview.tokenEstimateMethod}) · built{" "}
                  {new Date(assistant.contextPreview.builtAt).toLocaleTimeString()}
                </p>
                <div
                  className="mt-1 h-1.5 rounded"
                  style={{ background: "var(--outline-variant)" }}
                  role="progressbar"
                  aria-label="Context token usage"
                  aria-valuemin={0}
                  aria-valuemax={assistant.contextPreview.tokenBudget}
                  aria-valuenow={Math.min(
                    assistant.contextPreview.tokensUsed,
                    assistant.contextPreview.tokenBudget,
                  )}
                >
                  <div
                    className="h-1.5 rounded"
                    style={{
                      width: `${Math.min(
                        100,
                        (assistant.contextPreview.tokensUsed /
                          Math.max(1, assistant.contextPreview.tokenBudget)) *
                          100,
                      )}%`,
                      background: "var(--primary)",
                    }}
                  />
                </div>
                {assistant.contextPreview.droppedRefs.length > 0 ? (
                  <p role="alert" className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                    {assistant.contextPreview.droppedRefs.length} attached reference(s) were not in
                    this project and were left out.
                  </p>
                ) : null}
                {assistant.contextPreview.truncatedBlockCount > 0 ? (
                  <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                    {assistant.contextPreview.truncatedBlockCount} source(s) shortened to fit the
                    token budget.
                  </p>
                ) : null}
                <ul className="mt-2 space-y-2 text-sm">
                  {assistant.contextPreview.sources.map((source, index) => (
                    <li key={index}>
                      <span>
                        {source.kind} · {source.title} · v{source.version} · {source.tokens} tokens
                      </span>
                      {source.excerpt ? (
                        <span
                          className="block text-xs"
                          style={{ color: "var(--on-surface-variant)" }}
                          title={source.excerpt}
                        >
                          {source.excerpt}
                        </span>
                      ) : null}
                    </li>
                  ))}
                  {assistant.contextPreview.sources.length === 0 ? (
                    <li style={{ color: "var(--on-surface-variant)" }}>
                      No sources in this context build.
                    </li>
                  ) : null}
                </ul>
              </div>
            ) : context ? (
              <ul className="mt-2 space-y-1 text-sm">
                {context.sources.map((source, index) => (
                  <li key={index}>
                    {source.kind} · {source.title} · v{source.version} · {source.tokens} tokens
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm" style={{ color: "var(--on-surface-variant)" }}>
                No context built yet. Attach a reference or send a message.
              </p>
            )}
          </div>
          {/* 3.2.12: conversation memory — layers, summary, refresh/delete. */}
          <div className="mt-3 border-t pt-3" style={{ borderColor: "var(--outline-variant)" }}>
            <div className="flex items-center justify-between gap-2">
              <p
                className="text-xs font-semibold tracking-wide"
                style={{ color: "var(--on-surface-variant)" }}
              >
                CONVERSATION MEMORY
              </p>
              <div className="flex gap-1">
                <button
                  type="button"
                  className="rounded px-2 py-1 text-xs hover:bg-surface-container"
                  disabled={!assistant.activeConversationId || memoryBusy}
                  onClick={() => void runMemoryRefresh()}
                >
                  Refresh memory
                </button>
                <button
                  type="button"
                  className="rounded px-2 py-1 text-xs hover:bg-surface-container"
                  disabled={!assistant.activeConversationId || memoryBusy}
                  onClick={() => void runMemoryDelete()}
                >
                  Delete memory
                </button>
              </div>
            </div>
            {memoryError ? (
              <p role="alert" className="mt-1 text-xs text-error">
                {memoryError}
              </p>
            ) : null}
            {!assistant.activeConversationId ? (
              <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                Start a conversation to view its memory layers.
              </p>
            ) : memoryDto?.hasSummary ? (
              <div className="mt-1">
                <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  Summary covers {memoryDto.coveredMessageCount} earlier message(s) · ~
                  {memoryDto.tokenEstimate} tokens · {memoryDto.method}
                  {memoryDto.updatedAt
                    ? ` · updated ${new Date(memoryDto.updatedAt).toLocaleTimeString()}`
                    : ""}
                </p>
                <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  Layers per turn: approved project facts first, then this summary
                  (non-authoritative), relevant older turns, then recent verbatim.
                </p>
                {memoryDto.summaryPreview ? (
                  <p className="mt-1 whitespace-pre-wrap text-xs">{memoryDto.summaryPreview}</p>
                ) : null}
              </div>
            ) : (
              <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                No summary yet — turns are sent verbatim (recent window) until the conversation
                grows past the compaction threshold. Approved project facts are always re-injected
                above history.
              </p>
            )}
          </div>
        </div>
        {/* 3.2.11: pending approvals with bulk review. */}
        {pendingApprovals.length > 0 ? (
          <div
            id="pending-approvals"
            className="border-t pt-3"
            style={{ borderColor: "var(--outline-variant)" }}
          >
            <p
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              PENDING APPROVALS ({pendingApprovals.length})
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {pendingApprovals.map((approval) => (
                <li key={approval.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label={`Select approval for ${approval.targetTitle}`}
                    checked={selectedApprovals.includes(approval.id)}
                    onChange={(e) =>
                      setSelectedApprovals((current) =>
                        e.target.checked
                          ? [...current, approval.id]
                          : current.filter((id) => id !== approval.id),
                      )
                    }
                  />
                  <span>
                    {approval.targetTitle} · {approval.state.replace(/_/g, " ")} · v
                    {approval.baseVersion}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-1">
              <Button
                disabled={bulkBusy || selectedApprovals.length === 0}
                onClick={() => void runBulk("approve")}
              >
                Approve selected
              </Button>
              <Button
                disabled={bulkBusy || selectedApprovals.length === 0}
                onClick={() => void runBulk("reject")}
              >
                Reject selected
              </Button>
            </div>
          </div>
        ) : null}
        {/* Outside the pending conditional: the result must survive the
            selected items leaving the pending list (e.g. last reject). */}
        {bulkResult ? (
          <p role="status" className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
            {bulkResult}
          </p>
        ) : null}
        {assistant.events.length > 0 ? (
          <div className="border-t pt-3" style={{ borderColor: "var(--outline-variant)" }}>
            <p
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              LIVE RUN
            </p>
            <p className="mt-1 text-xs">{assistant.events[assistant.events.length - 1]?.message}</p>
          </div>
        ) : null}
        {assistant.error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-lg border border-error bg-error-container p-2 text-xs text-on-error-container"
          >
            <span>{assistant.error}</span>
            <Button onClick={() => void assistant.retry()}>Retry</Button>
          </div>
        ) : null}
      </div>

      {/* 3.2.15: generated documents read in place; editing stays in the editor. */}
      {previewArtifact ? (
        <ArtifactPreview
          artifactId={previewArtifact.id}
          title={previewArtifact.title}
          onClose={() => setPreviewArtifact(null)}
          onOpenInEditor={(id, title) => {
            ide.openTab({
              kind: "artifact",
              id: `artifact:${id}`,
              title,
              projectId: ide.projectId,
            });
            setPreviewArtifact(null);
          }}
        />
      ) : null}

      <div className="border-t p-2" style={{ borderColor: "var(--outline-variant)" }}>
        <div className="mb-2 flex flex-wrap gap-1">
          <Button onClick={assistant.attachActive}>Attach active</Button>
          <Button onClick={assistant.attachSelection}>Attach selection</Button>
          {running ? <Button onClick={() => void assistant.cancel()}>Cancel run</Button> : null}
        </div>
        <ChatComposer
          draft={draft}
          setDraft={setDraft}
          mode={ide.session.chatMode}
          setMode={(mode) => ide.setChatMode(mode)}
          running={running}
          starting={assistant.starting}
          onSend={sendDraft}
          onStop={() => assistant.stopAsk()}
          onAttachReference={assistant.attachReference}
          onAttachSelectionText={(text) =>
            assistant.attachReference({
              id: "selection",
              kind: "selection",
              title: "Selected text",
              excerpt: text.slice(0, 2000),
            })
          }
          projectId={ide.projectId}
          activeTab={activeTab}
          artifacts={artifacts}
          entities={entities}
        />
        {suggestions.length > 0 ? (
          <div className="mt-2" aria-label="Suggested next steps">
            <p
              className="text-[11px] font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              SUGGESTED NEXT STEPS
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion.id}
                  type="button"
                  className="rounded px-2 py-1 text-xs hover:bg-surface-container"
                  aria-label={suggestion.label}
                  onClick={suggestion.run}
                >
                  {suggestion.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-1">
          {["Find supporting research", "Summarize this project", "What needs confirmation?"].map(
            (prompt) => (
              <button
                key={prompt}
                type="button"
                className="rounded px-2 py-1 text-xs hover:bg-surface-container"
                onClick={() => setDraft(prompt)}
              >
                {prompt}
              </button>
            ),
          )}
        </div>
        <p className="mt-2 text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          {ide.session.chatMode === "Ask"
            ? "Answers use your workspace sources and stay saved per chat. Agent runs in this panel are saved as chat turns with their run id."
            : "Plan drafts are saved per chat. Run with Agent saves the run as a chat turn. Draft changes stay staged for human approval."}
        </p>
      </div>
    </aside>
  );
}
