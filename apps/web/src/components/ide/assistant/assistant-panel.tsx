"use client";

import { useState, type JSX } from "react";
import { Button } from "@/components/ui/button";
import { useIde } from "@/features/ide/state/ide-context";
import { useKnowledge } from "@/features/ide/hooks/use-ide-knowledge";
import { cn } from "@/lib/utils";

type ChatMessage = { role: "user" | "note"; text: string };

/**
 * 3.1.2: right AI panel frame.
 * Mode selector and history are real local state. Sending still shows an
 * honest note: no fake reply. Real runs arrive in 3.1.5.
 * Context references come from the 2.5 context build already loaded.
 */
export function AssistantPanel(): JSX.Element {
  const ide = useIde();
  const { context } = useKnowledge(ide.projectId);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const sendMessage = (): void => {
    const text = draft.trim();
    if (!text) return;
    setMessages((prev) => [
      ...prev,
      { role: "user", text },
      { role: "note", text: "Runs arrive in 3.1.5. Nothing was run or changed." },
    ]);
    setDraft("");
  };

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
          disabled
          className="ml-auto rounded border px-2 py-1 text-xs"
          title="Test provider until a real key exists"
        >
          <option>Test provider</option>
        </select>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {messages.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            No messages yet. Runs arrive in 3.1.5.
          </p>
        ) : (
          messages.map((message, index) => (
            <p key={index} className="text-sm">
              <span className="font-semibold">{message.role === "user" ? "You" : "Note"}: </span>
              {message.text}
            </p>
          ))
        )}

        <div className="border-t pt-3" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
            CONTEXT REFERENCES
          </p>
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

        <p className="pt-2 text-xs" style={{ color: "var(--muted)" }}>
          Tool activity: none yet.
        </p>
      </div>

      <div className="flex gap-2 border-t p-2" style={{ borderColor: "var(--border)" }}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") sendMessage();
          }}
          placeholder={`Message in ${ide.session.chatMode} mode…`}
          aria-label="Chat input"
          className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
        />
        <Button onClick={sendMessage}>Send</Button>
      </div>
    </aside>
  );
}
