"use client";

import { useState, type JSX } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

// Phase 1.8: IDE workspace shell. Layout + tabs + AI panel placeholder. No AI execution yet (1.9).

const SECTIONS = [
  "Overview",
  "Research",
  "Ideation",
  "Canvas",
  "Documents",
  "Strategy",
  "Requirements",
  "Roadmap",
  "Tasks",
  "Decisions",
  "Analytics",
] as const;

type Section = (typeof SECTIONS)[number];
type ChatMode = "Ask" | "Plan" | "Agent";

interface ChatMessage {
  role: "user" | "note";
  text: string;
}

export function WorkspaceShell({ workspaceId }: { workspaceId: string }): JSX.Element {
  const router = useRouter();
  const [openTabs, setOpenTabs] = useState<Section[]>(["Overview"]);
  const [activeTab, setActiveTab] = useState<Section>("Overview");
  const [dirtyTabs, setDirtyTabs] = useState<ReadonlySet<Section>>(new Set());
  const [aiPanelOpen, setAiPanelOpen] = useState(true);
  const [chatMode, setChatMode] = useState<ChatMode>("Ask");
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const openSection = (section: Section): void => {
    setOpenTabs((prev) => (prev.includes(section) ? prev : [...prev, section]));
    setActiveTab(section);
  };

  const closeTab = (section: Section): void => {
    setOpenTabs((prev) => {
      const next = prev.filter((tab) => tab !== section);
      if (activeTab === section) {
        setActiveTab(next[next.length - 1] ?? "Overview");
      }
      return next.length > 0 ? next : ["Overview"];
    });
  };

  const sendMessage = (): void => {
    const text = draft.trim();
    if (!text) return;
    setMessages((prev) => [
      ...prev,
      { role: "user", text },
      { role: "note", text: "AI execution arrives in Phase 1.9. Nothing was run or changed." },
    ]);
    setDraft("");
  };

  return (
    <div className="flex min-h-[70vh] flex-col border" style={{ borderColor: "var(--border)" }}>
      {/* Top command bar (1.8.1) */}
      <div
        className="flex items-center justify-between gap-3 border-b px-4 py-2"
        style={{ borderColor: "var(--border)" }}
      >
        <span className="text-sm font-semibold">Demo Project</span>
        <span className="hidden text-xs sm:block" style={{ color: "var(--muted)" }}>
          Workspace {workspaceId} · shell only
        </span>
        <Button
          onClick={() => {
            void signOut().finally(() => {
              router.push("/login");
              router.refresh();
            });
          }}
        >
          Sign out
        </Button>
        <Button onClick={() => setAiPanelOpen((v) => !v)} aria-pressed={aiPanelOpen}>
          {aiPanelOpen ? "Hide AI panel" : "Show AI panel"}
        </Button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Left sidebar + project explorer (1.8.1, 1.8.2). Collapses to top row on small screens (1.8.5). */}
        <aside
          className="w-full shrink-0 border-b sm:w-56 sm:border-b-0 sm:border-r"
          style={{ borderColor: "var(--border)" }}
        >
          <p
            className="px-4 pt-3 text-xs font-semibold tracking-wide"
            style={{ color: "var(--muted)" }}
          >
            DEMO PROJECT
          </p>
          <nav aria-label="Workspace sections" className="flex flex-wrap gap-1 p-2 sm:block">
            {SECTIONS.map((section) => (
              <button
                key={section}
                type="button"
                onClick={() => openSection(section)}
                aria-current={activeTab === section ? "page" : undefined}
                className={cn(
                  "rounded px-2 py-1 text-left text-sm sm:block sm:w-full",
                  activeTab === section
                    ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                    : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
                )}
              >
                {section}
              </button>
            ))}
          </nav>
        </aside>

        {/* Central working area with tabs (1.8.3) */}
        <section className="flex min-w-0 flex-1 flex-col">
          <div
            role="tablist"
            aria-label="Open sections"
            className="flex flex-wrap items-center gap-1 border-b px-2 py-1"
            style={{ borderColor: "var(--border)" }}
          >
            {openTabs.map((tab) => (
              <span
                key={tab}
                role="tab"
                aria-selected={activeTab === tab}
                className={cn(
                  "inline-flex items-center gap-2 rounded px-2 py-1 text-sm",
                  activeTab === tab ? "bg-neutral-200 font-medium dark:bg-neutral-800" : "",
                )}
              >
                <button type="button" onClick={() => setActiveTab(tab)}>
                  {tab}
                  {dirtyTabs.has(tab) ? (
                    <span aria-label="Unsaved changes" title="Unsaved changes">
                      {" "}
                      *
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tab}`}
                  onClick={() => closeTab(tab)}
                  className="px-1"
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              className="ml-auto text-xs underline"
              onClick={() =>
                setDirtyTabs((prev) => {
                  const next = new Set(prev);
                  if (next.has(activeTab)) next.delete(activeTab);
                  else next.add(activeTab);
                  return next;
                })
              }
            >
              Toggle unsaved marker (demo)
            </button>
          </div>

          <div className="flex-1 p-6">
            <h2 className="text-xl font-semibold">{activeTab}</h2>
            <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
              This section arrives with its own feature phase. The Stage 1 shell only proves layout,
              tabs, and navigation.
            </p>
          </div>
        </section>

        {/* Right AI assistant panel shell (1.8.4). No fake AI responses. */}
        {aiPanelOpen ? (
          <aside
            aria-label="AI assistant panel"
            className="hidden w-80 shrink-0 flex-col border-l lg:flex"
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
                  onClick={() => setChatMode(mode)}
                  aria-pressed={chatMode === mode}
                  className={cn(
                    "rounded px-3 py-1 text-sm",
                    chatMode === mode
                      ? "bg-neutral-900 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
                      : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
                  )}
                >
                  {mode}
                </button>
              ))}
              <select
                aria-label="Model selector (placeholder)"
                disabled
                className="ml-auto rounded border px-2 py-1 text-xs"
              >
                <option>Model — Phase 1.9</option>
              </select>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {messages.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--muted)" }}>
                  No messages yet. AI arrives in Phase 1.9.
                </p>
              ) : (
                messages.map((message, index) => (
                  <p key={index} className="text-sm">
                    <span className="font-semibold">
                      {message.role === "user" ? "You" : "Note"}:{" "}
                    </span>
                    {message.text}
                  </p>
                ))
              )}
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
                placeholder={`Message in ${chatMode} mode…`}
                aria-label="Chat input"
                className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
              />
              <Button onClick={sendMessage}>Send</Button>
            </div>
          </aside>
        ) : null}
      </div>

      {/* Bottom status bar (1.8.1) */}
      <div
        className="flex items-center justify-between border-t px-4 py-1 text-xs"
        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      >
        <span>Framelyt shell · Phase 1.8</span>
        <span>API: {process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1"}</span>
      </div>
    </div>
  );
}
