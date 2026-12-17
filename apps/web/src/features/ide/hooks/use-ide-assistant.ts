"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AgentEventDto,
  AgentMode,
  AgentRunDto,
  AgentStep,
  ChatContextSummaryDto,
  ChatConversationDto,
  ChatMessageDto,
  ChatPlan,
  SendChatResponse,
} from "@onesource/shared";
import { cancelAgentRun, getAgentRun, startAgentRun, streamAgentEvents } from "@/lib/api/agent";
import {
  approvePlan as approvePlanApi,
  deleteConversation,
  discardPlan as discardPlanApi,
  executePlan as executePlanApi,
  getConversation,
  listConversations,
  cancelChatStream,
  previewContext as previewContextApi,
  startChatStream,
  streamChatEvents,
  updateConversation,
  updatePlan as updatePlanApi,
} from "@/lib/api/chat";
import type { IdeTab } from "../types/ide";

export type AssistantReference = {
  id: string;
  kind: "artifact" | "entity" | "selection";
  title: string;
  excerpt?: string;
};

export type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  // 3.2.5/3.2.6: plan metadata and the run attached to a plan bubble.
  plan?: ChatMessageDto["plan"];
  planStatus?: ChatMessageDto["planStatus"];
  runId?: string;
  runState?: AgentRunDto["state"];
  toolCallCount?: number;
  stagedApprovalId?: string;
  stagedDraftId?: string;
  // 3.2.3: stored answer facts shown as chips under the bubble.
  sources?: ChatMessageDto["sources"];
  // 3.2.7: context snapshot used for this answer (from stored metadata).
  context?: ChatContextSummaryDto;
  // 3.2.9: true while server generation for this bubble is in flight.
  streaming?: boolean;
  liveStatus?: string;
  uncertainty?: ChatMessageDto["uncertainty"];
  provider?: string;
  model?: string;
  events?: AgentEventDto[];
  createdAt: string;
};

const MAX_MESSAGES = 200;
const MAX_REFERENCES = 6;
const KEY_PREFIX = "framelyt-conversation-3-2-2";

/** 3.2.2: the browser keeps only the active conversation id, never message text. */
function activeKey(workspaceId: string, projectId: string): string {
  return `${KEY_PREFIX}:${workspaceId}:${projectId}`;
}

function legacyKey(workspaceId: string, projectId: string): string {
  return `framelyt-assistant-v1:${workspaceId}:${projectId}`;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 3.2.7: read the stored context snapshot without trusting its exact shape. */
function contextFromMetadata(
  metadata: ChatMessageDto["metadata"],
): ChatContextSummaryDto | undefined {
  const raw = metadata?.context;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const candidate = raw as Partial<ChatContextSummaryDto>;
  if (!Array.isArray(candidate.sources) || typeof candidate.projectId !== "string")
    return undefined;
  return candidate as ChatContextSummaryDto;
}

function toAssistantMessage(row: ChatMessageDto): AssistantMessage {
  return {
    id: row.id,
    role: row.role === "assistant" ? "assistant" : "user",
    text: row.content,
    runId: row.runId ?? undefined,
    createdAt: row.createdAt,
    sources: row.sources,
    streaming: row.metadata?.streaming === true,
    context: contextFromMetadata(row.metadata),
    uncertainty: row.uncertainty,
    provider: typeof row.metadata?.provider === "string" ? row.metadata.provider : undefined,
    model: typeof row.metadata?.model === "string" ? row.metadata.model : undefined,
    plan: row.plan ?? undefined,
    planStatus: row.planStatus ?? undefined,
    runState: row.runId
      ? (row.metadata?.executedRunState as AgentRunDto["state"] | undefined)
      : undefined,
    toolCallCount:
      typeof row.metadata?.toolCallCount === "number" ? row.metadata.toolCallCount : undefined,
    stagedApprovalId:
      typeof row.metadata?.stagedApprovalId === "string"
        ? row.metadata.stagedApprovalId
        : undefined,
    stagedDraftId:
      typeof row.metadata?.stagedDraftId === "string" ? row.metadata.stagedDraftId : undefined,
  };
}

function loadActiveId(workspaceId: string, projectId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(activeKey(workspaceId, projectId));
  } catch {
    return null;
  }
}

function storeActiveId(workspaceId: string, projectId: string, id: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const key = activeKey(workspaceId, projectId);
    if (id) window.localStorage.setItem(key, id);
    else window.localStorage.removeItem(key);
  } catch {
    // Storage is optional. The server list still finds the latest chat.
  }
}

/**
 * 3.1.5 note: the legacy key held browser-only run text. It is retired in
 * 3.2.2. Old chats are not moved silently; the panel shows one plain note.
 */
function retireLegacyKey(workspaceId: string, projectId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = legacyKey(workspaceId, projectId);
    const had = window.localStorage.getItem(key) !== null;
    if (had) window.localStorage.removeItem(key);
    return had;
  } catch {
    return false;
  }
}

function stepsFor(
  prompt: string,
  references: AssistantReference[],
  active: AssistantReference | null,
): AgentStep[] {
  const steps: AgentStep[] = [
    { tool: "workspace.read", input: {} },
    { tool: "project.read", input: {} },
  ];
  // 3.1.5: the active artifact or entity is context even when the user did
  // not attach it by hand. Attached references follow and dedupe by id.
  const allRefs = active ? [active, ...references] : references;
  const seen = new Set<string>();
  for (const reference of allRefs) {
    const key = `${reference.kind}:${reference.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (reference.kind === "artifact") {
      steps.push({ tool: "artifact.read", input: { artifactId: reference.id } });
    }
    if (reference.kind === "entity") {
      steps.push({ tool: "product_entity.read", input: { entityId: reference.id } });
    }
  }
  const selectedText = allRefs
    .filter((reference) => reference.kind === "selection" && reference.excerpt)
    .map((reference) => reference.excerpt)
    .join("\n");
  if (prompt.trim()) {
    steps.push({
      tool: "knowledge.search",
      input: { query: [prompt.trim(), selectedText].filter(Boolean).join("\n"), limit: 5 },
    });
  }
  // The current Stage 2 runtime uses fixed caller-supplied steps. Agent mode
  // is still permission-checked and does not invent a write operation.
  return steps;
}

function activeReference(tab: IdeTab | null): AssistantReference | null {
  if (!tab || (tab.kind !== "artifact" && tab.kind !== "entity")) return null;
  return {
    id: tab.id.split(":").slice(1).join(":"),
    kind: tab.kind,
    title: tab.title,
  };
}

export function useIdeAssistant(workspaceId: string, projectId: string, activeTab: IdeTab | null) {
  const key = useMemo(() => activeKey(workspaceId, projectId), [workspaceId, projectId]);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [conversations, setConversations] = useState<ChatConversationDto[]>([]);
  const [activeConversationId, setActiveConversationIdState] = useState<string | null>(null);
  const [activeConversationArchived, setActiveConversationArchived] = useState(false);
  const [conversationQuery, setConversationQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [legacyNote, setLegacyNote] = useState(false);
  const [references, setReferences] = useState<AssistantReference[]>([]);
  // 3.2.7: latest context snapshot (preview or last send) for the inspector.
  const [contextPreview, setContextPreview] = useState<ChatContextSummaryDto | null>(null);
  const contextSeqRef = useRef(0);
  const [events, setEvents] = useState<AgentEventDto[]>([]);
  const [activeRun, setActiveRun] = useState<AgentRunDto | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // 3.2.3: stop path for an in-flight Ask send. The composer reads the
  // restored text from failedPromptRef after the abort lands.
  const askAbortRef = useRef<AbortController | null>(null);
  const failedPromptRef = useRef<string>("");
  // 3.2.13: panel model selection, applied to every send/run payload. Empty
  // means "server default" (no provider/model sent).
  const modelSelectionRef = useRef<{ provider?: string; model?: string }>({});
  const setModelSelection = useCallback((selection: { provider?: string; model?: string }) => {
    modelSelectionRef.current = selection;
  }, []);
  // 3.2.9: assistant message currently generating (for cancel + resume).
  const streamingMessageIdRef = useRef<string | null>(null);
  const resumingRef = useRef<Set<string>>(new Set());
  const runTokenRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const streamedSeqRef = useRef(0);
  const lastRequestRef = useRef<{
    prompt: string;
    mode: AgentMode;
    refs: AssistantReference[];
  } | null>(null);
  const activeConversationRef = useRef<string | null>(null);

  const setActiveConversationId = useCallback(
    (id: string | null): void => {
      activeConversationRef.current = id;
      storeActiveId(workspaceId, projectId, id);
      setActiveConversationIdState(id);
    },
    [workspaceId, projectId],
  );

  const filterConversations = useCallback(
    (rows: ChatConversationDto[]): ChatConversationDto[] => {
      const q = conversationQuery.trim().toLowerCase();
      return q ? rows.filter((row) => row.title.toLowerCase().includes(q)) : rows;
    },
    [conversationQuery],
  );

  const loadList = useCallback(async (): Promise<ChatConversationDto[]> => {
    const rows = await listConversations(projectId, {
      archived: showArchived,
      q: conversationQuery.trim() || undefined,
      limit: 50,
    });
    setConversations(rows);
    return rows;
  }, [projectId, showArchived, conversationQuery]);

  const openConversation = useCallback(
    async (id: string): Promise<void> => {
      const detail = await getConversation(id);
      const mapped = detail.messages.map(toAssistantMessage);
      setMessages(mapped);
      // 3.2.7: restore the inspector from the newest stored snapshot.
      const lastContext = [...mapped].reverse().find((m) => m.context)?.context;
      setContextPreview(lastContext ?? null);
      // 3.2.9: a bubble still generating when the panel closed resumes from
      // persisted events (no duplicates: replay reapplies full-buffer text).
      const inflight = [...mapped].reverse().find((m) => m.role === "assistant" && m.streaming);
      if (inflight && projectId && !resumingRef.current.has(inflight.id)) {
        resumingRef.current.add(inflight.id);
        const assistantId = inflight.id;
        const conversationId = id;
        void (async () => {
          try {
            await streamChatEvents(projectId, assistantId, {
              onEvent: (event) => {
                if (event.type === "message.delta") {
                  setMessages((current) =>
                    current.map((m) =>
                      m.id === assistantId
                        ? {
                            ...m,
                            text: event.text ?? m.text + (event.delta ?? ""),
                            streaming: true,
                          }
                        : m,
                    ),
                  );
                }
              },
            });
            const fresh = await getConversation(conversationId).catch(() => null);
            if (fresh) setMessages(fresh.messages.map(toAssistantMessage));
          } catch {
            // Advisory resume: stored partial text remains visible.
          } finally {
            resumingRef.current.delete(assistantId);
          }
        })();
      }
      setActiveConversationArchived(detail.conversation.archivedAt !== null);
      setActiveConversationId(id);
    },
    [setActiveConversationId, projectId],
  );

  // 3.2.2: restore on project open. Server list first, remembered id second.
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    runTokenRef.current = null;
    inFlightRef.current = false;
    activeConversationRef.current = null;
    setMessages([]);
    setConversations([]);
    // 3.2.7: references and the inspector snapshot belong to one project.
    // Clearing them here is the client half of the no-leakage rule; the
    // server independently drops foreign references.
    setReferences([]);
    setContextPreview(null);
    setActiveConversationIdState(null);
    setActiveConversationArchived(false);
    setEvents([]);
    setActiveRun(null);
    setError("");
    setStarting(false);
    if (!projectId) return;
    let cancelled = false;
    setLegacyNote(retireLegacyKey(workspaceId, projectId));
    setLoadingConversations(true);
    void (async () => {
      try {
        const rows = await listConversations(projectId, { limit: 50 });
        if (cancelled) return;
        setConversations(rows);
        const remembered = loadActiveId(workspaceId, projectId);
        const target =
          rows.find((row) => row.id === remembered) ?? rows.find((row) => row.id !== null);
        const first = target ?? rows[0];
        if (first) {
          await openConversation(first.id);
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load past chats");
      } finally {
        if (!cancelled) setLoadingConversations(false);
      }
    })();
    return () => {
      cancelled = true;
      abortRef.current?.abort();
      abortRef.current = null;
      runTokenRef.current = null;
    };
    // openConversation changes identity only with setActiveConversationId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, projectId, workspaceId]);

  // Keep the server list fresh without a manual refresh button.
  useEffect(() => {
    if (!projectId) return;
    void loadList().catch(() => undefined);
    // loadList is stable enough for this panel; query changes reload via search input handler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, showArchived]);

  const attachActive = useCallback(() => {
    const reference = activeReference(activeTab);
    if (!reference) return;
    setReferences((current) =>
      current.some((item) => item.id === reference.id && item.kind === reference.kind)
        ? current
        : [...current, reference].slice(-MAX_REFERENCES),
    );
  }, [activeTab]);

  const attachSelection = useCallback(() => {
    if (typeof window === "undefined") return;
    const excerpt = window.getSelection()?.toString().trim();
    if (!excerpt) return;
    const selectionRef: AssistantReference = {
      id: "selection",
      kind: "selection",
      title: "Selected text",
      excerpt: excerpt.slice(0, 2000),
    };
    setReferences((current) =>
      [...current.filter((item) => item.kind !== "selection"), selectionRef].slice(-MAX_REFERENCES),
    );
  }, []);

  const removeReference = useCallback((id: string, kind: AssistantReference["kind"]) => {
    setReferences((current) => current.filter((item) => item.id !== id || item.kind !== kind));
  }, []);

  /**
   * 3.2.7: ask the server what context a send would use right now. Same
   * engine as a real send, no model call. Sequence-guarded so a slow reply
   * for an old project/reference set cannot overwrite the current one.
   */
  const refreshContextPreview = useCallback(
    async (promptOverride?: string): Promise<void> => {
      if (!projectId) return;
      const seq = ++contextSeqRef.current;
      const active = activeReference(activeTab);
      const allRefs = active ? [active, ...references] : references;
      const entityIds = allRefs.filter((r) => r.kind === "entity").map((r) => r.id);
      const artifactId = allRefs.find((r) => r.kind === "artifact")?.id;
      const selectedText =
        allRefs
          .filter((r) => r.kind === "selection" && r.excerpt)
          .map((r) => r.excerpt)
          .join("\n") || undefined;
      try {
        const summary = await previewContextApi(projectId, {
          prompt: promptOverride?.trim() || "Context preview",
          selectedEntityIds: entityIds.length > 0 ? entityIds : undefined,
          selectedArtifactId: artifactId,
          selectedText,
        });
        if (seq === contextSeqRef.current) setContextPreview(summary);
      } catch {
        // The inspector is advisory. A failed preview keeps the last snapshot.
      }
    },
    [projectId, activeTab, references],
  );

  // Refresh the inspector when the reference set or active document changes.
  useEffect(() => {
    if (!projectId) return;
    void refreshContextPreview();
  }, [refreshContextPreview, projectId]);

  const referenceIds = useCallback(
    (refs: AssistantReference[]): { entityIds: string[]; artifactId?: string } => {
      const entityIds = refs.filter((r) => r.kind === "entity").map((r) => r.id);
      const artifact = refs.find((r) => r.kind === "artifact");
      return artifact ? { entityIds, artifactId: artifact.id } : { entityIds };
    },
    [],
  );

  /** 3.2.2: Ask sends go to the server chat endpoint. Plan/Agent keep the 3.1.5 run path. */
  const submitAsk = useCallback(
    async (
      prompt: string,
      refsOverride?: AssistantReference[],
      mode: "ASK" | "PLAN" = "ASK",
    ): Promise<void> => {
      const text = prompt.trim();
      if (!text || !projectId || inFlightRef.current || starting) return;
      const refs = (refsOverride ?? references).slice(-MAX_REFERENCES);
      const active = activeReference(activeTab);
      const allRefs = active ? [active, ...refs] : refs;
      const { entityIds, artifactId } = referenceIds(allRefs);
      const knownId = activeConversationRef.current;
      // First send creates the server conversation (title from the prompt).
      // No empty pre-created row, so New chat stays clean until a message exists.
      const conversationId = knownId ?? undefined;
      const selectionText = allRefs
        .filter((r) => r.kind === "selection" && r.excerpt)
        .map((r) => r.excerpt)
        .join("\n");
      inFlightRef.current = true;
      setStarting(true);
      setError("");
      failedPromptRef.current = "";
      const askController = new AbortController();
      askAbortRef.current = askController;
      const optimistic: AssistantMessage = {
        id: makeId("user"),
        role: "user",
        text,
        createdAt: new Date().toISOString(),
      };
      const pending: AssistantMessage = {
        id: makeId("assistant"),
        role: "assistant",
        text: "Thinking…",
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, optimistic, pending].slice(-MAX_MESSAGES));
      try {
        // 3.2.9: start the turn, then follow persisted SSE events. The
        // idempotency key makes a retried start return the same pair.
        const idempotencyKey =
          typeof globalThis.crypto?.randomUUID === "function"
            ? globalThis.crypto.randomUUID()
            : makeId("idem");
        const started: SendChatResponse = await startChatStream(
          projectId,
          {
            mode,
            // 3.2.7: the prompt stays the user's words. Selected text rides
            // as structured context, and the response carries the snapshot.
            prompt: text,
            conversationId,
            selectedEntityIds: entityIds,
            selectedArtifactId: artifactId,
            selectedText: selectionText || undefined,
            idempotencyKey,
            // 3.2.13: explicit selection when the panel chose one.
            provider: modelSelectionRef.current.provider,
            model: modelSelectionRef.current.model,
          },
          askController.signal,
        );
        if (started.context) setContextPreview(started.context);
        setActiveConversationId(started.conversation.id);
        setActiveConversationArchived(started.conversation.archivedAt !== null);
        const assistantId = started.assistantMessage.id;
        streamingMessageIdRef.current = assistantId;
        setMessages((current) =>
          current
            .filter((m) => m.id !== optimistic.id && m.id !== pending.id)
            .concat([
              toAssistantMessage(started.userMessage),
              { ...toAssistantMessage(started.assistantMessage), text: "", streaming: true },
            ])
            .slice(-MAX_MESSAGES),
        );

        const completedRef: { current: SendChatResponse | null } = { current: null };
        const failureRef: { current: { error?: string; state?: string } | null } = {
          current: null,
        };
        await streamChatEvents(projectId, assistantId, {
          signal: askController.signal,
          onEvent: (event) => {
            if (event.type === "message.delta") {
              setMessages((current) =>
                current.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        text: event.text ?? m.text + (event.delta ?? ""),
                        liveStatus: undefined,
                      }
                    : m,
                ),
              );
            } else if (event.type === "agent.status" && event.state) {
              setMessages((current) =>
                current.map((m) => (m.id === assistantId ? { ...m, liveStatus: event.state } : m)),
              );
            } else if (event.type === "message.completed") {
              completedRef.current = event.response ?? null;
            } else if (event.type === "message.failed") {
              failureRef.current = { error: event.error, state: event.state };
            }
          },
        });

        if (completedRef.current) {
          const response: SendChatResponse = completedRef.current;
          if (response.context) setContextPreview(response.context);
          setMessages((current) =>
            current
              .filter((m) => m.id !== assistantId && m.id !== response.userMessage.id)
              .concat([
                toAssistantMessage(response.userMessage),
                toAssistantMessage(response.assistantMessage),
              ])
              .slice(-MAX_MESSAGES),
          );
        } else {
          // Failed or cancelled: show exactly what the server persisted
          // (partial text included) instead of guessing locally.
          const detail = await getConversation(started.conversation.id).catch(() => null);
          if (detail) {
            setMessages(detail.messages.map(toAssistantMessage));
          }
          if (failureRef.current?.state === "cancelled") {
            failedPromptRef.current = text;
            setError("Generation stopped. Partial text is saved in this chat.");
          } else if (failureRef.current?.error) {
            failedPromptRef.current = text;
            setError(failureRef.current.error);
          }
        }
        void loadList().catch(() => undefined);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          // 3.2.3 stop: the server keeps partial text; restore draft text.
          failedPromptRef.current = text;
          setError("Generation stopped. Your text is back in the composer.");
          const activeId = activeConversationRef.current;
          if (activeId) {
            const detail = await getConversation(activeId).catch(() => null);
            if (detail) setMessages(detail.messages.map(toAssistantMessage));
          } else {
            setMessages((current) =>
              current.filter((m) => m.id !== pending.id && m.id !== optimistic.id),
            );
          }
        } else {
          setError(err instanceof Error ? err.message : "Could not send the message");
          failedPromptRef.current = text;
          setMessages((current) =>
            current.filter((m) => m.id !== pending.id && m.id !== optimistic.id),
          );
        }
      } finally {
        streamingMessageIdRef.current = null;
        askAbortRef.current = null;
        inFlightRef.current = false;
        setStarting(false);
      }
    },
    [activeTab, loadList, projectId, referenceIds, references, setActiveConversationId, starting],
  );

  const submitRunInternal = useCallback(
    async (prompt: string, mode: AgentMode, refsOverride?: AssistantReference[]): Promise<void> => {
      const text = prompt.trim();
      if (
        !text ||
        !projectId ||
        inFlightRef.current ||
        starting ||
        (activeRun &&
          ["CREATED", "QUEUED", "RUNNING", "WAITING_FOR_APPROVAL"].includes(activeRun.state))
      ) {
        return;
      }
      const runToken = makeId("run");
      runTokenRef.current = runToken;
      inFlightRef.current = true;
      abortRef.current?.abort();
      setStarting(true);
      setError("");
      setEvents([]);
      const requestRefs = (refsOverride ?? references).slice(-MAX_REFERENCES);
      const requestActive = activeReference(activeTab);
      lastRequestRef.current = { prompt: text, mode, refs: requestRefs };
      const userMessage: AssistantMessage = {
        id: makeId("user"),
        role: "user",
        text,
        createdAt: new Date().toISOString(),
      };
      const assistantMessage: AssistantMessage = {
        id: makeId("assistant"),
        role: "assistant",
        text: "Starting a permission-checked run…",
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, userMessage, assistantMessage].slice(-MAX_MESSAGES));

      try {
        const run = await startAgentRun(projectId, {
          mode,
          prompt: text,
          // 3.2.13: only send a model/provider when the user selected one;
          // the legacy "test-provider" label is gone (server validates any
          // explicit selection for the mode's capability before creating).
          provider: modelSelectionRef.current.provider,
          model: modelSelectionRef.current.model,
          steps: stepsFor(text, requestRefs, requestActive),
        });
        if (runTokenRef.current !== runToken) return;
        setActiveRun(run);
        setEvents(run.events);
        streamedSeqRef.current = Math.max(0, ...run.events.map((event) => event.seq));
        setMessages((current) =>
          current.map((message) =>
            message.id === assistantMessage.id
              ? { ...message, runId: run.id, state: run.state, events: run.events }
              : message,
          ),
        );

        const controller = new AbortController();
        abortRef.current = controller;
        await streamAgentEvents(
          run.id,
          (event) => {
            if (runTokenRef.current !== runToken) return;
            if (event.seq <= streamedSeqRef.current) return;
            streamedSeqRef.current = event.seq;
            setEvents((current) => [...current, event]);
            setMessages((current) =>
              current.map((message) =>
                message.id === assistantMessage.id
                  ? {
                      ...message,
                      runId: run.id,
                      runState:
                        event.type === "STATE"
                          ? (event.message as AgentRunDto["state"])
                          : message.runState,
                      events: [...(message.events ?? []), event],
                      text: event.message,
                    }
                  : message,
              ),
            );
          },
          controller.signal,
        );
        const finished = await getAgentRun(run.id);
        if (runTokenRef.current !== runToken) return;
        setActiveRun(finished);
        setEvents(finished.events);
        setMessages((current) =>
          current.map((message) =>
            message.id === assistantMessage.id
              ? {
                  ...message,
                  state: finished.state,
                  events: finished.events,
                  text:
                    finished.state === "COMPLETED"
                      ? mode === "PLAN"
                        ? `Plan ready. ${finished.toolCallCount} read-only tool call(s) ran. No changes were made.`
                        : `Completed. ${finished.toolCallCount} authorized tool call(s) ran.`
                      : (finished.error ?? `Run ${finished.state.toLowerCase()}.`),
                }
              : message,
          ),
        );
      } catch (err) {
        if (runTokenRef.current !== runToken) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        const message = err instanceof Error ? err.message : "Assistant run failed";
        setError(message);
        setActiveRun(null);
        setMessages((current) =>
          current.map((item) =>
            item.id === assistantMessage.id
              ? { ...item, text: "The run failed. Retry to try again." }
              : item,
          ),
        );
      } finally {
        if (runTokenRef.current === runToken) {
          abortRef.current = null;
          inFlightRef.current = false;
          setStarting(false);
        }
      }
    },
    [activeRun, activeTab, projectId, references, starting],
  );

  const submitInternal = useCallback(
    async (prompt: string, mode: AgentMode, refsOverride?: AssistantReference[]): Promise<void> => {
      // 3.2.5: ASK and PLAN go to the server chat handler. Agent keeps the
      // Stage 2 run path in the panel until 3.2.6.
      if (mode === "ASK" || mode === "PLAN") {
        lastRequestRef.current = { prompt, mode, refs: refsOverride ?? references };
        return submitAsk(prompt, refsOverride, mode);
      }
      return submitRunInternal(prompt, mode, refsOverride);
    },
    [references, submitAsk, submitRunInternal],
  );

  // Retry goes through submitInternal so it keeps the refs from the failed
  // attempt. It does not read stale panel state.
  const submit = useCallback(
    (prompt: string, mode: AgentMode): Promise<void> => submitInternal(prompt, mode),
    [submitInternal],
  );

  const retry = useCallback(() => {
    const request = lastRequestRef.current;
    if (!request) return Promise.resolve();
    return submitInternal(request.prompt, request.mode, request.refs);
  }, [submitInternal]);

  // 3.2.3: stop an in-flight Ask send. Plan/Agent stops use cancel() (run path).
  const stopAsk = useCallback((): boolean => {
    if (!askAbortRef.current) return false;
    // 3.2.9: tell the server to stop generating (partial text is kept),
    // then drop the local SSE connection.
    const streamingId = streamingMessageIdRef.current;
    if (streamingId && projectId) {
      void cancelChatStream(projectId, streamingId).catch(() => undefined);
    }
    askAbortRef.current.abort();
    askAbortRef.current = null;
    return true;
  }, [projectId]);

  // 3.2.3: resend the last user prompt in Ask mode (current references).
  // The old answer stays in history; this appends a new turn pair.
  const regenerate = useCallback(async (): Promise<void> => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    const mode = lastRequestRef.current?.mode === "PLAN" ? "PLAN" : "ASK";
    await submitAsk(lastUser.text, undefined, mode);
  }, [messages, submitAsk]);

  // ---- 3.2.5 Plan Mode actions ----
  const replaceMessage = useCallback((row: ChatMessageDto): void => {
    setMessages((current) => current.map((m) => (m.id === row.id ? toAssistantMessage(row) : m)));
  }, []);

  const updatePlan = useCallback(
    async (messageId: string, plan: ChatPlan): Promise<void> => {
      try {
        const row = await updatePlanApi(messageId, plan);
        replaceMessage(row);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the plan");
      }
    },
    [replaceMessage],
  );

  const approvePlan = useCallback(
    async (messageId: string): Promise<void> => {
      try {
        const row = await approvePlanApi(messageId);
        replaceMessage(row);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not approve the plan");
      }
    },
    [replaceMessage],
  );

  const discardPlan = useCallback(
    async (messageId: string): Promise<void> => {
      try {
        const row = await discardPlanApi(messageId);
        replaceMessage(row);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not discard the plan");
      }
    },
    [replaceMessage],
  );

  const runPlan = useCallback(async (messageId: string): Promise<void> => {
    try {
      const run = await executePlanApi(messageId);
      // 3.2.6: the plan bubble gets the run result. A new bubble is not added,
      // so the history stays one approved plan -> one result.
      const steps = ((run.result as { steps?: { output?: unknown }[] } | null)?.steps ?? []) as {
        output?: unknown;
      }[];
      const staged = steps.find((step) => {
        const output = step.output as { stagedChange?: { approvalRequired?: boolean } } | null;
        return Boolean(output?.stagedChange?.approvalRequired);
      });
      const stagedApprovalId = staged
        ? ((staged.output as { stagedChange: { id: string } }).stagedChange?.id ?? undefined)
        : undefined;
      const createdDraft = steps.find((step) => {
        const output = step.output as { id?: unknown; status?: unknown } | null;
        return Boolean(output && typeof output.id === "string" && output.status === "DRAFT");
      });
      const stagedDraftId = createdDraft
        ? ((createdDraft.output as { id: string }).id ?? undefined)
        : undefined;
      setMessages((current) =>
        current.map((message) =>
          message.id === messageId
            ? {
                ...message,
                runId: run.id,
                runState: run.state,
                toolCallCount: run.toolCallCount,
                stagedApprovalId,
                stagedDraftId,
                events: run.events,
                text:
                  run.state === "COMPLETED"
                    ? `Agent run completed. ${run.toolCallCount} authorized tool call(s) ran. Draft changes stay staged for human approval.`
                    : (run.error ?? `Agent run ${run.state.toLowerCase()}.`),
              }
            : message,
        ),
      );
      setActiveRun(run);
      setEvents(run.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run the plan");
    }
  }, []);

  const cancel = useCallback(async (): Promise<void> => {
    if (!activeRun) return;
    try {
      const cancelled = await cancelAgentRun(activeRun.id);
      setActiveRun(cancelled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel the run");
    }
  }, [activeRun]);

  // 3.2.3: generic attach used by @ chips and quick context chips.
  const attachReference = useCallback((reference: AssistantReference): void => {
    setReferences((current) =>
      current.some((item) => item.id === reference.id && item.kind === reference.kind)
        ? current
        : [...current, reference].slice(-MAX_REFERENCES),
    );
  }, []);

  // 3.2.3: failed send text so the composer can restore it after Stop/error.
  const takeFailedPrompt = useCallback((): string => {
    const value = failedPromptRef.current;
    failedPromptRef.current = "";
    return value;
  }, []);

  const newChat = useCallback((): void => {
    setMessages([]);
    setActiveConversationArchived(false);
    setActiveConversationId(null);
    setError("");
  }, [setActiveConversationId]);

  // 3.2.2/3.2.3: open a saved chat with error handling for the panel.
  const openConversationById = useCallback(
    async (id: string): Promise<void> => {
      setError("");
      try {
        await openConversation(id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not open the chat");
      }
    },
    [openConversation],
  );

  const renameConversation = useCallback(async (id: string, title: string): Promise<void> => {
    const next = title.trim();
    if (!next) return;
    try {
      const updated = await updateConversation(id, { title: next });
      setConversations((current) => current.map((row) => (row.id === id ? updated : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename the chat");
    }
  }, []);

  const setArchived = useCallback(
    async (id: string, archived: boolean): Promise<void> => {
      try {
        const updated = await updateConversation(id, { archived });
        setConversations((current) =>
          current
            .map((row) => (row.id === id ? updated : row))
            .filter((row) => showArchived || row.archivedAt === null),
        );
        if (activeConversationRef.current === id) {
          setActiveConversationArchived(updated.archivedAt !== null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not update the chat");
      }
    },
    [showArchived],
  );

  const removeConversation = useCallback(
    async (id: string): Promise<void> => {
      try {
        await deleteConversation(id);
        setConversations((current) => current.filter((row) => row.id !== id));
        if (activeConversationRef.current === id) {
          setMessages([]);
          setActiveConversationArchived(false);
          setActiveConversationId(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not delete the chat");
      }
    },
    [setActiveConversationId],
  );

  const searchConversations = useCallback(
    async (value: string): Promise<void> => {
      setConversationQuery(value);
      try {
        const rows = await listConversations(projectId, {
          archived: showArchived,
          q: value.trim() || undefined,
          limit: 50,
        });
        setConversations(rows);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not search chats");
      }
    },
    [projectId, showArchived],
  );

  const toggleShowArchived = useCallback(
    async (next: boolean): Promise<void> => {
      setShowArchived(next);
      try {
        const rows = await listConversations(projectId, {
          archived: next,
          q: conversationQuery.trim() || undefined,
          limit: 50,
        });
        setConversations(rows);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load chats");
      }
    },
    [projectId, conversationQuery],
  );

  return {
    messages,
    references,
    contextPreview,
    refreshContextPreview,
    events,
    activeRun,
    starting,
    error,
    attachActive,
    attachSelection,
    attachReference,
    removeReference,
    submit,
    retry,
    cancel,
    stopAsk,
    regenerate,
    takeFailedPrompt,
    updatePlan,
    approvePlan,
    discardPlan,
    runPlan,
    setModelSelection,
    conversations: filterConversations(conversations),
    activeConversationId,
    activeConversationArchived,
    conversationQuery,
    showArchived,
    legacyNote,
    loadingConversations,
    newChat,
    openConversation: openConversationById,
    renameConversation,
    setArchived,
    removeConversation,
    searchConversations,
    toggleShowArchived,
  };
}
