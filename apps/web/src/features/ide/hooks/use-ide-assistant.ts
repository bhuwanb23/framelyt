"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentEventDto, AgentMode, AgentRunDto, AgentStep } from "@onesource/shared";
import { cancelAgentRun, getAgentRun, startAgentRun, streamAgentEvents } from "@/lib/api/agent";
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
  runId?: string;
  state?: AgentRunDto["state"];
  events?: AgentEventDto[];
  createdAt: string;
};

type StoredAssistantState = {
  messages: AssistantMessage[];
  references: AssistantReference[];
};

const MAX_HISTORY = 40;
const MAX_REFERENCES = 6;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function storageKey(workspaceId: string, projectId: string): string {
  return `framelyt-assistant-v1:${workspaceId}:${projectId}`;
}

function loadStoredState(key: string): StoredAssistantState {
  if (typeof window === "undefined") return { messages: [], references: [] };
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "null") as StoredAssistantState;
    if (!parsed || !Array.isArray(parsed.messages) || !Array.isArray(parsed.references)) {
      return { messages: [], references: [] };
    }
    return {
      messages: parsed.messages.slice(-MAX_HISTORY),
      references: parsed.references,
    };
  } catch {
    return { messages: [], references: [] };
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
  const key = useMemo(() => storageKey(workspaceId, projectId), [workspaceId, projectId]);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [references, setReferences] = useState<AssistantReference[]>([]);
  const [events, setEvents] = useState<AgentEventDto[]>([]);
  const [activeRun, setActiveRun] = useState<AgentRunDto | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runTokenRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const streamedSeqRef = useRef(0);
  const lastRequestRef = useRef<{
    prompt: string;
    mode: AgentMode;
    refs: AssistantReference[];
  } | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    runTokenRef.current = null;
    inFlightRef.current = false;
    const stored = loadStoredState(key);
    setMessages(stored.messages);
    setReferences(stored.references);
    setEvents([]);
    setActiveRun(null);
    setError("");
    setStarting(false);
    setHydratedKey(key);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      runTokenRef.current = null;
    };
  }, [key]);

  useEffect(() => {
    if (typeof window === "undefined" || hydratedKey !== key) return;
    const state: StoredAssistantState = { messages: messages.slice(-MAX_HISTORY), references };
    window.localStorage.setItem(key, JSON.stringify(state));
  }, [hydratedKey, key, messages, references]);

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

  const submitInternal = useCallback(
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
      setMessages((current) => [...current, userMessage, assistantMessage].slice(-MAX_HISTORY));

      try {
        const run = await startAgentRun(projectId, {
          mode,
          prompt: text,
          model: "test-provider",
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
                      state:
                        event.type === "STATE"
                          ? (event.message as AgentRunDto["state"])
                          : message.state,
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

  const cancel = useCallback(async (): Promise<void> => {
    if (!activeRun) return;
    try {
      const cancelled = await cancelAgentRun(activeRun.id);
      setActiveRun(cancelled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel the run");
    }
  }, [activeRun]);

  return {
    messages,
    references,
    events,
    activeRun,
    starting,
    error,
    attachActive,
    attachSelection,
    removeReference,
    submit,
    retry,
    cancel,
  };
}
