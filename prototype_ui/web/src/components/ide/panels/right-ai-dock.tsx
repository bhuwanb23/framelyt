"use client";

import React, { useState } from "react";
import { Bot, Check, History, Plus, Send, Settings2, Sparkles, X } from "lucide-react";
import type { ProjectBundle } from "@/lib/types";

interface Props {
  bundle: ProjectBundle;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
  onWorkspaceAction: (payload: Record<string, unknown>) => Promise<unknown>;
  chatInputRef: React.RefObject<HTMLInputElement | null>;
}

export function RightAiDock({ bundle, onAction, onWorkspaceAction, chatInputRef }: Props) {
  const [dockTab, setDockTab] = useState<"chat" | "agent" | "history">("chat");
  const [model, setModel] = useState(bundle.settings?.defaultModel ?? "Claude 5.1");
  const [selectedThreadId, setSelectedThreadId] = useState<number>(bundle.chatThreads[0]?.id ?? 0);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [instructions, setInstructions] = useState(bundle.settings?.agentInstructions ?? "");

  const activeThread =
    bundle.chatThreads.find((t) => t.id === selectedThreadId) ?? bundle.chatThreads[0];

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    setSending(true);
    const res = (await onAction({
      action: "sendChatMessage",
      threadId: activeThread?.id,
      content: input.trim(),
      model,
    })) as { threadId?: number };
    setInput("");
    if (res?.threadId) setSelectedThreadId(res.threadId);
    setSending(false);
  };

  const handleNewChat = async () => {
    const res = (await onAction({
      action: "createChatThread",
      title: `Copilot Session #${bundle.chatThreads.length + 1}`,
      model,
    })) as { thread?: { id: number } };
    if (res?.thread) setSelectedThreadId(res.thread.id);
    setDockTab("chat");
  };

  const pendingApprovals = bundle.approvals.filter((a) => a.status === "PENDING");
  const tokenUsage = Math.min(
    94,
    28 + (activeThread?.messages.length ?? 0) * 9 + bundle.entities.length * 2,
  );

  const doneTasks = bundle.tasks.filter((t) => t.status === "DONE").length;
  const taskProgress = bundle.tasks.length
    ? Math.max(40, Math.round((doneTasks / bundle.tasks.length) * 100))
    : 70;

  return (
    <aside
      className="flex h-full w-80 shrink-0 flex-col border-l"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      {/* Top Switcher (TETON-inspired Agent | Chat | History) */}
      <div
        className="flex items-center justify-between border-b px-3 py-2"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="grid grid-cols-3 rounded-xl p-0.5 text-[11px] font-semibold"
          style={{ backgroundColor: "var(--bg-subtle)" }}
        >
          <button
            onClick={() => setDockTab("chat")}
            className={`rounded-lg px-2.5 py-1 transition ${
              dockTab === "chat"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500"
            }`}
          >
            Chat
          </button>
          <button
            onClick={() => setDockTab("agent")}
            className={`rounded-lg px-2.5 py-1 transition ${
              dockTab === "agent"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500"
            }`}
          >
            Agent
          </button>
          <button
            onClick={() => setDockTab("history")}
            className={`rounded-lg px-2.5 py-1 transition ${
              dockTab === "history"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500"
            }`}
          >
            History
          </button>
        </div>

        <button
          onClick={handleNewChat}
          title="New Chat"
          className="rounded-lg border p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Model Selector + Context Meter */}
      <div
        className="flex items-center justify-between border-b px-3 py-2 text-[11px]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="rounded-lg border px-2 py-1 text-[11px] font-semibold outline-none"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <option value="Claude 5.1">✦ Claude 5.1</option>
          <option value="GPT-5 Thinking">◈ GPT-5 Thinking</option>
          <option value="Gemini 2.5 Pro">❖ Gemini 2.5 Pro</option>
        </select>

        <div className="flex items-center gap-1.5 text-zinc-400">
          <span>Context</span>
          <div className="h-1.5 w-14 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-400 to-indigo-500"
              style={{ width: `${tokenUsage}%` }}
            />
          </div>
          <span className="font-mono text-[10px]">{tokenUsage}%</span>
        </div>
      </div>

      {/* Body */}
      {dockTab === "chat" && (
        <>
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {/* Inline Approval Cards */}
            {pendingApprovals.map((app) => (
              <div
                key={app.id}
                className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900/50 dark:bg-amber-950/30"
              >
                <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  Approval Card
                </div>
                <p className="mt-1 font-semibold">{app.title}</p>
                <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">{app.note}</p>
                <div className="mt-2 flex gap-1.5">
                  <button
                    onClick={() =>
                      onAction({
                        action: "actApproval",
                        id: app.id,
                        status: "APPROVED",
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white"
                  >
                    <Check className="h-3 w-3" /> Approve
                  </button>
                  <button
                    onClick={() =>
                      onAction({
                        action: "actApproval",
                        id: app.id,
                        status: "REJECTED",
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10px] font-semibold text-rose-600"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <X className="h-3 w-3" /> Reject
                  </button>
                </div>
              </div>
            ))}

            {/* Messages */}
            {(activeThread?.messages ?? []).map((msg) => (
              <div
                key={msg.id}
                className={`rounded-2xl p-3 text-xs leading-relaxed ${
                  msg.role === "user"
                    ? "ml-6 bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "mr-2 border"
                }`}
                style={{
                  borderColor: msg.role === "assistant" ? "var(--border-subtle)" : undefined,
                  backgroundColor: msg.role === "assistant" ? "var(--bg-canvas)" : undefined,
                }}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold opacity-65">
                  {msg.role === "assistant" ? (
                    <>
                      <Bot className="h-3 w-3" /> Teton Copilot
                    </>
                  ) : (
                    "You"
                  )}
                </div>
                <div className="whitespace-pre-wrap">{msg.content}</div>
                {msg.cardData && Array.isArray((msg.cardData as { steps?: string[] }).steps) && (
                  <div
                    className="mt-2.5 rounded-xl border p-2.5 text-[11px]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    <p className="font-semibold text-indigo-600 dark:text-indigo-400">
                      {(msg.cardData as { title?: string }).title || "Agent Plan"}
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {(msg.cardData as { steps: string[] }).steps.map((st, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                          <span>{st}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSend}
            className="border-t p-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div
              className="flex items-center gap-1.5 rounded-2xl border px-3 py-2"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            >
              <input
                ref={chatInputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Copilot or run plan..."
                className="flex-1 bg-transparent text-xs outline-none"
              />
              <button
                type="submit"
                disabled={sending}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </>
      )}

      {dockTab === "agent" && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
          {/* Instructions */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <Settings2 className="h-3.5 w-3.5 text-rose-500" />
                Agent instructions
              </span>
              <button
                onClick={() =>
                  onWorkspaceAction({
                    action: "updateSettings",
                    agentInstructions: instructions,
                    defaultModel: model,
                  })
                }
                className="rounded-lg bg-zinc-900 px-2.5 py-1 text-[10px] font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                Save
              </button>
            </div>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={3}
              className="w-full rounded-xl border p-2.5 text-[11px] outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </div>

          {/* TETON Today Task Segmented Bar */}
          <div className="rounded-2xl border p-3" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center justify-between font-semibold">
              <span>Today task</span>
              <span>{taskProgress}%</span>
            </div>
            <div className="mt-2.5 flex gap-0.5">
              {Array.from({ length: 24 }).map((_, i) => {
                const filled = i < Math.round((taskProgress / 100) * 24);
                return (
                  <div
                    key={i}
                    className={`h-4 flex-1 rounded-xs ${
                      filled
                        ? i < 10
                          ? "bg-rose-300 dark:bg-rose-400"
                          : "bg-zinc-900 dark:bg-white"
                        : "bg-zinc-200 dark:bg-zinc-800"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Connections */}
          <div
            className="rounded-2xl border p-3 space-y-2"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <p className="font-semibold">Connections</p>
            {(bundle.settings?.connections ?? []).map((conn) => (
              <div
                key={conn.id}
                className="flex items-center justify-between rounded-xl px-2 py-1.5"
                style={{ backgroundColor: "var(--bg-canvas)" }}
              >
                <span className="font-medium">{conn.name}</span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    conn.connected ? "bg-emerald-500" : "bg-rose-500"
                  }`}
                />
              </div>
            ))}
          </div>

          {/* Triggers */}
          <div
            className="rounded-2xl border p-3 space-y-2"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <p className="font-semibold">Triggers</p>
            {(bundle.settings?.triggers ?? []).map((trg) => (
              <div
                key={trg.id}
                className="flex items-center justify-between rounded-xl px-2 py-1.5"
                style={{ backgroundColor: "var(--bg-canvas)" }}
              >
                <div>
                  <p className="font-medium line-clamp-1">{trg.title}</p>
                  <p className="text-[10px] text-zinc-400">{trg.schedule}</p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    trg.enabled
                      ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                      : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800"
                  }`}
                >
                  {trg.enabled ? "ON" : "OFF"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {dockTab === "history" && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
          <div
            className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <History className="h-3.5 w-3.5 text-zinc-400" />
            <input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search past chats..."
              className="w-full bg-transparent outline-none"
            />
          </div>
          {bundle.chatThreads
            .filter(
              (t) =>
                !historySearch.trim() ||
                t.title.toLowerCase().includes(historySearch.toLowerCase()),
            )
            .map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setSelectedThreadId(t.id);
                  setDockTab("chat");
                }}
                className={`w-full rounded-xl border p-2.5 text-left transition ${
                  t.id === activeThread?.id
                    ? "border-indigo-400 bg-indigo-50/40 dark:bg-indigo-950/30"
                    : "hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                }`}
                style={{
                  borderColor: t.id === activeThread?.id ? undefined : "var(--border-subtle)",
                }}
              >
                <p className="font-semibold line-clamp-1">{t.title}</p>
                <p className="mt-0.5 text-[10px] text-zinc-400">
                  {t.model} • {t.messages.length} messages
                </p>
              </button>
            ))}
        </div>
      )}
    </aside>
  );
}
