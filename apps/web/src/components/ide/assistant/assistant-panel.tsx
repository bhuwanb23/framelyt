"use client";

import { useState, type FormEvent, type JSX } from "react";
import { Button } from "@/components/ui/button";
import { useIde } from "@/features/ide/state/ide-context";
import { useKnowledge } from "@/features/ide/hooks/use-ide-knowledge";
import { useIdeAssistant } from "@/features/ide/hooks/use-ide-assistant";
import { cn } from "@/lib/utils";

/**
 * 3.1.5 + 3.2.2: right AI assistant. Ask sends go to the server chat endpoint
 * with server history, so a refresh keeps the same chat. Plan and Agent keep
 * the Stage 2 permission-checked run path until 3.2.5/3.2.6.
 */

export function AssistantPanel(): JSX.Element {
  const ide = useIde();
  const { context } = useKnowledge(ide.projectId);
  const activeTab = ide.tabs.find((tab) => tab.id === ide.session.activeTabId) ?? null;
  const assistant = useIdeAssistant(ide.workspaceId, ide.projectId, activeTab);
  const [draft, setDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const sendMessage = (event?: FormEvent): void => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void assistant.submit(text, ide.session.chatMode.toUpperCase() as "ASK" | "PLAN" | "AGENT");
  };

  const running =
    assistant.starting ||
    (assistant.activeRun !== null &&
      ["CREATED", "QUEUED", "RUNNING", "WAITING_FOR_APPROVAL"].includes(assistant.activeRun.state));

  return (
    <aside
      aria-label="AI assistant panel"
      className="flex h-full flex-col border-l"
      style={{ borderColor: "var(--border)" }}
    >
      <div
        className="flex items-center gap-1 border-b p-2"
        style={{ borderColor: "var(--border)" }}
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
              "rounded px-3 py-1 text-sm",
              ide.session.chatMode === mode
                ? "bg-neutral-900 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
                : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
            )}
          >
            {mode}
          </button>
        ))}
        <select
          aria-label="Model selector (test provider)"
          className="ml-auto rounded border px-2 py-1 text-xs"
          title="Test provider until a real key exists"
        >
          <option value="test-provider">Test provider</option>
        </select>
      </div>

      <div className="border-b p-2" style={{ borderColor: "var(--border)" }}>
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
        </div>
        <input
          value={assistant.conversationQuery}
          onChange={(event) => void assistant.searchConversations(event.target.value)}
          placeholder="Search chats"
          aria-label="Search chats"
          className="mt-2 w-full rounded border px-2 py-1 text-sm"
        />
        {assistant.loadingConversations ? (
          <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
            Loading chats…
          </p>
        ) : assistant.conversations.length === 0 ? (
          <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
            No chats yet. Send a message to start one.
          </p>
        ) : (
          <ul aria-label="Past chats" className="mt-2 max-h-40 space-y-1 overflow-y-auto">
            {assistant.conversations.map((conversation) => (
              <li
                key={conversation.id}
                className="flex items-center gap-1 rounded border px-2 py-1 text-xs"
                style={{ borderColor: "var(--border)" }}
              >
                {renamingId === conversation.id ? (
                  <>
                    <input
                      value={renameDraft}
                      onChange={(event) => setRenameDraft(event.target.value)}
                      aria-label="New chat title"
                      className="min-w-0 flex-1 rounded border px-1 py-0.5"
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
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left"
                      aria-label={`Open chat ${conversation.title}`}
                      aria-current={assistant.activeConversationId === conversation.id}
                      onClick={() => void assistant.openConversation(conversation.id)}
                    >
                      {conversation.title}
                      {conversation.archivedAt ? " (archived)" : ""}
                    </button>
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
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {assistant.legacyNote ? (
          <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
            Older browser chats were not moved. New chats are saved on the server.
          </p>
        ) : null}
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {assistant.messages.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Ask about this project, inspect supporting evidence, or plan a safe next step.
          </p>
        ) : (
          assistant.messages.map((message) => (
            <div
              key={message.id}
              className={cn(
                "rounded border p-2 text-sm",
                message.role === "user" ? "ml-4" : "mr-2",
              )}
              style={{ borderColor: "var(--border)" }}
            >
              <p className="font-semibold">{message.role === "user" ? "You" : "Assistant"}</p>
              <p className="mt-1 whitespace-pre-wrap">{message.text}</p>
              {message.role === "assistant" && message.events?.length ? (
                <ul className="mt-2 space-y-1 text-xs" style={{ color: "var(--muted)" }}>
                  {message.events.slice(-4).map((event) => (
                    <li key={event.id}>
                      {event.type === "TOOL_CALL" ? "Running" : event.type}: {event.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))
        )}

        <div className="border-t pt-3" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
            CONTEXT REFERENCES
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {assistant.references.map((reference) => (
              <button
                key={`${reference.kind}:${reference.id}`}
                type="button"
                className="rounded border px-2 py-1 text-xs"
                style={{ borderColor: "var(--border)" }}
                onClick={() => assistant.removeReference(reference.id, reference.kind)}
                title="Remove reference"
              >
                {reference.title} ×
              </button>
            ))}
          </div>
          {context ? (
            <ul className="mt-2 space-y-1 text-sm">
              {context.sources.map((source, index) => (
                <li key={index}>
                  {source.kind} · {source.title} · v{source.version} · {source.tokens} tokens
                </li>
              ))}
              {context.sources.length === 0 ? (
                <li style={{ color: "var(--muted)" }}>No sources in the last context build.</li>
              ) : null}
            </ul>
          ) : (
            <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
              No context built yet. Build context in the Overview panel.
            </p>
          )}
        </div>

        {assistant.events.length > 0 ? (
          <div className="border-t pt-3" style={{ borderColor: "var(--border)" }}>
            <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
              LIVE RUN
            </p>
            <p className="mt-1 text-xs">{assistant.events[assistant.events.length - 1]?.message}</p>
          </div>
        ) : null}
        {assistant.error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border border-red-300 p-2 text-xs text-red-700"
          >
            <span>{assistant.error}</span>
            <Button onClick={() => void assistant.retry()}>Retry</Button>
          </div>
        ) : null}
      </div>

      <div className="border-t p-2" style={{ borderColor: "var(--border)" }}>
        <div className="mb-2 flex flex-wrap gap-1">
          <Button onClick={assistant.attachActive}>Attach active</Button>
          <Button onClick={assistant.attachSelection}>Attach selection</Button>
          {running ? <Button onClick={() => void assistant.cancel()}>Cancel run</Button> : null}
        </div>
        <form className="flex gap-2" onSubmit={sendMessage}>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={`Message in ${ide.session.chatMode} mode…`}
            aria-label="Chat input"
            disabled={running}
            className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
          />
          <Button type="submit" disabled={running || !draft.trim()}>
            Send
          </Button>
        </form>
        <div className="mt-2 flex flex-wrap gap-1">
          {["Find supporting research", "Summarize this project", "What needs confirmation?"].map(
            (prompt) => (
              <button
                key={prompt}
                type="button"
                className="rounded px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-900"
                onClick={() => setDraft(prompt)}
              >
                {prompt}
              </button>
            ),
          )}
        </div>
        <p className="mt-2 text-[11px]" style={{ color: "var(--muted)" }}>
          {ide.session.chatMode === "Ask"
            ? "Answers use your workspace sources and stay saved per chat. Plan and Agent runs in this panel are not saved as chat turns yet (3.2.5/3.2.6)."
            : "Plan and Agent runs here are not saved as chat turns yet. They arrive in 3.2.5/3.2.6. Ask answers are saved per chat."}
        </p>
      </div>
    </aside>
  );
}
