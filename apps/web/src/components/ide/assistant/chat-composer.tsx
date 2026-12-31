"use client";

import { useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import { Send } from "lucide-react";
import type { ArtifactSummaryDto, ProductEntityDto } from "@onesource/shared";
import { Button } from "@/components/ui/button";
import type { AssistantReference } from "@/features/ide/hooks/use-ide-assistant";
import type { ChatMode } from "@/features/ide/types/ide";
import {
  convertSelectionToRequirement,
  createTaskCandidatesFromSelection,
} from "@/lib/api/workspace-actions";

/**
 * 3.2.3 composer: textarea (Enter sends, Shift+Enter adds a line),
 * @ reference menu, / command menu, quick context chips, selected-text
 * actions. Menus follow 3.1.11: listbox + options with
 * aria-activedescendant on the textarea. No fake capabilities: @ attaches
 * real references or says none exist; / commands only reword the prompt
 * (and set Plan/Agent mode where that is the point).
 */

type AtOption = {
  id: string;
  label: string;
  detail: string;
  reference: AssistantReference;
};

type SlashOption = {
  id: string;
  label: string;
  detail: string;
  prefix: string;
  mode?: ChatMode;
};

const SLASH_COMMANDS: SlashOption[] = [
  {
    id: "research",
    label: "/research",
    detail: "Find evidence in your workspace sources",
    prefix: "Find evidence in my workspace sources for: ",
  },
  {
    id: "plan",
    label: "/plan",
    detail: "Switch to Plan mode and draft steps",
    prefix: "Plan how to do this: ",
    mode: "Plan",
  },
  {
    id: "create",
    label: "/create",
    detail: "Switch to Agent mode and draft it",
    prefix: "Create a draft for: ",
    mode: "Agent",
  },
  {
    id: "critique",
    label: "/critique",
    detail: "Find weak points and risks",
    prefix: "Critique this. Name weak points, risks, and missing evidence: ",
  },
  {
    id: "summarize",
    label: "/summarize",
    detail: "Short summary from workspace sources",
    prefix: "Summarize from my workspace sources: ",
  },
  {
    id: "compare",
    label: "/compare",
    detail: "Compare the attached items",
    prefix: "Compare these from my workspace sources. Show same and different: ",
  },
];

const QUICK_CHIPS = [
  "@CurrentDocument",
  "@ProductBrain",
  "@Research",
  "@Requirement",
  "@Roadmap",
] as const;

function tokenAtCaret(value: string, caret: number): { start: number; token: string } | null {
  const before = value.slice(0, caret);
  const match = before.match(/(^|\s)([@/][\w-]*)$/);
  if (!match || match.index === undefined) return null;
  return { start: match.index + (match[1] ? match[1].length : 0), token: match[2] ?? "" };
}

export function ChatComposer({
  draft,
  setDraft,
  mode,
  setMode,
  running,
  starting,
  onSend,
  onStop,
  onAttachReference,
  onAttachSelectionText,
  projectId,
  activeTab,
  artifacts,
  entities,
}: {
  draft: string;
  setDraft: (value: string) => void;
  mode: ChatMode;
  setMode: (mode: ChatMode) => void;
  running: boolean;
  starting: boolean;
  onSend: () => void;
  onStop: () => void;
  onAttachReference: (reference: AssistantReference) => void;
  onAttachSelectionText: (text: string) => void;
  projectId?: string;
  activeTab: { kind: string; id: string; title: string } | null;
  artifacts: ArtifactSummaryDto[];
  entities: ProductEntityDto[];
}): JSX.Element {
  const [menu, setMenu] = useState<"at" | "slash" | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [chipNote, setChipNote] = useState("");
  // 3.2.15: outcome of a direct selection conversion (draft created / error).
  const [selectionNote, setSelectionNote] = useState("");
  const [conversionBusy, setConversionBusy] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const atOptions: AtOption[] = useMemo(() => {
    const options: AtOption[] = [];
    if (activeTab && (activeTab.kind === "artifact" || activeTab.kind === "entity")) {
      const rawId = activeTab.id.split(":").slice(1).join(":");
      options.push({
        id: `active:${rawId}`,
        label: "@CurrentDocument",
        detail: activeTab.title,
        reference: { id: rawId, kind: activeTab.kind, title: activeTab.title },
      });
    }
    for (const entity of entities.slice(0, 8)) {
      options.push({
        id: `entity:${entity.id}`,
        label: `@${entity.type}`,
        detail: entity.title,
        reference: { id: entity.id, kind: "entity", title: entity.title },
      });
    }
    for (const artifact of artifacts.slice(0, 8)) {
      options.push({
        id: `artifact:${artifact.id}`,
        label: "@Document",
        detail: artifact.title,
        reference: { id: artifact.id, kind: "artifact", title: artifact.title },
      });
    }
    return options;
  }, [activeTab, entities, artifacts]);

  const slashOptions = SLASH_COMMANDS;

  const checkSelection = (): void => {
    setHasSelection(
      typeof window !== "undefined" && Boolean(window.getSelection()?.toString().trim()),
    );
  };

  const selectionTextNow = (): string =>
    typeof window === "undefined" ? "" : (window.getSelection()?.toString().trim() ?? "");

  // 3.2.15: text actions attach the selection as context and prefill the
  // composer; the user still presses Send. Conversion actions (below)
  // create DRAFT proposals directly — never silent canonical writes.
  const startSelectionAction = (action: "Explain" | "Improve" | "Critique" | "Rewrite"): void => {
    const text = selectionTextNow();
    if (!text) return;
    onAttachSelectionText(text);
    const verb =
      action === "Explain"
        ? "Explain this selected text in plain words"
        : action === "Improve"
          ? "Improve this selected text. Keep the meaning"
          : action === "Critique"
            ? "Critique this selected text. Name weak points, risks, and gaps"
            : "Rewrite this selected text more clearly. Keep the meaning";
    setDraft(`${verb}: `);
    textareaRef.current?.focus();
  };

  const convertSelection = async (kind: "requirement" | "tasks"): Promise<void> => {
    const text = selectionTextNow();
    if (!text || !projectId || conversionBusy) return;
    setConversionBusy(true);
    setSelectionNote("");
    try {
      if (kind === "requirement") {
        const entity = await convertSelectionToRequirement(projectId, text);
        setSelectionNote(
          `Requirement draft created: "${entity.title}". It needs review before use.`,
        );
      } else {
        const created = await createTaskCandidatesFromSelection(projectId, text);
        setSelectionNote(
          `Created ${created.length} task candidate${created.length === 1 ? "" : "s"} (drafts) from the selection.`,
        );
      }
    } catch (err) {
      setSelectionNote(
        err instanceof Error
          ? err.message
          : "Could not create the draft. Your role may not allow it.",
      );
    } finally {
      setConversionBusy(false);
      // The selection row may unmount after the click; land focus back in
      // the composer so keyboard flow (Ctrl+L included) keeps working.
      textareaRef.current?.focus();
    }
  };

  const applyQuickChip = (chip: (typeof QUICK_CHIPS)[number]): void => {
    setChipNote("");
    const active = atOptions.find((o) => o.id.startsWith("active:"));
    if (chip === "@CurrentDocument") {
      if (active) onAttachReference(active.reference);
      else setChipNote("No document is open. Open an artifact or entity tab, then try again.");
      return;
    }
    if (chip === "@ProductBrain") {
      if (entities.length === 0) {
        setChipNote("The Product Brain is empty for this project. Add an entity first.");
        return;
      }
      for (const entity of entities.slice(0, 6)) {
        onAttachReference({ id: entity.id, kind: "entity", title: entity.title });
      }
      return;
    }
    if (chip === "@Research") {
      const sources = entities.filter((e) => e.type === "SOURCE");
      if (sources.length === 0) {
        setChipNote("No research sources (SOURCE) in this project yet.");
        return;
      }
      for (const entity of sources.slice(0, 6)) {
        onAttachReference({ id: entity.id, kind: "entity", title: entity.title });
      }
      return;
    }
    if (chip === "@Requirement") {
      const reqs = entities.filter((e) => e.type === "REQUIREMENT");
      if (reqs.length === 0) {
        setChipNote("No requirements in this project yet.");
        return;
      }
      for (const entity of reqs.slice(0, 6)) {
        onAttachReference({ id: entity.id, kind: "entity", title: entity.title });
      }
      return;
    }
    // @Roadmap: no roadmap entity type exists. Match roadmap documents.
    const roads = artifacts.filter(
      (a) => a.title.toLowerCase().includes("roadmap") || a.type.toLowerCase().includes("roadmap"),
    );
    if (roads.length === 0) {
      setChipNote("No roadmap document in this project yet.");
      return;
    }
    for (const artifact of roads.slice(0, 6)) {
      onAttachReference({ id: artifact.id, kind: "artifact", title: artifact.title });
    }
  };

  const chooseAt = (option: AtOption): void => {
    const ta = textareaRef.current;
    const caret = ta?.selectionStart ?? draft.length;
    const found = tokenAtCaret(draft, caret);
    if (found) {
      const next = draft.slice(0, found.start) + draft.slice(caret);
      setDraft(next.trim() ? next : "");
    }
    onAttachReference(option.reference);
    setMenu(null);
    setActiveIndex(0);
    ta?.focus();
  };

  const chooseSlash = (option: SlashOption): void => {
    const ta = textareaRef.current;
    const caret = ta?.selectionStart ?? draft.length;
    const found = tokenAtCaret(draft, caret);
    const rest = found ? draft.slice(caret) : draft.slice(caret);
    const base = found ? draft.slice(0, found.start) : "";
    setDraft(`${base}${option.prefix}${rest}`);
    if (option.mode) setMode(option.mode);
    setMenu(null);
    setActiveIndex(0);
    ta?.focus();
  };

  const onChange = (value: string, caret: number): void => {
    setDraft(value);
    const found = tokenAtCaret(value, caret);
    if (!found) {
      setMenu(null);
      return;
    }
    const type = found.token.startsWith("@") ? "at" : "slash";
    const options = type === "at" ? atOptions : slashOptions;
    if (options.length === 0) {
      setMenu(null);
      return;
    }
    setMenu(type);
    setActiveIndex(0);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // 3.2.15: Ctrl/Cmd+Enter submits from anywhere in the composer,
    // including with a menu open (the menu choice is not applied).
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      setMenu(null);
      onSend();
      return;
    }
    if (menu) {
      const options = menu === "at" ? atOptions : slashOptions;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((v) => Math.min(options.length - 1, v + 1));
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((v) => Math.max(0, v - 1));
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const option = options[activeIndex];
        if (!option) return;
        if (menu === "at") chooseAt(option as AtOption);
        else chooseSlash(option as SlashOption);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setMenu(null);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      onSend();
    }
  };

  const menuOptions = menu === "at" ? atOptions : slashOptions;
  const menuLabel = menu === "at" ? "Attach a reference" : "Chat commands";
  const activeId = menu
    ? `chat-menu-${menuLabel.replace(/\s+/g, "-").toLowerCase()}-${activeIndex}`
    : undefined;

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-1" aria-label="Quick context">
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            className="rounded-full border border-outline-variant bg-surface-container-low px-2.5 py-1 text-[11px] text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            onClick={() => applyQuickChip(chip)}
          >
            {chip}
          </button>
        ))}
      </div>
      {chipNote ? (
        <p className="mb-2 text-xs" style={{ color: "var(--on-surface-variant)" }}>
          {chipNote}
        </p>
      ) : null}

      {hasSelection ? (
        <div className="mb-2">
          <div className="flex flex-wrap gap-1" aria-label="Selected text actions">
            <span
              className="px-1 py-0.5 text-[11px]"
              style={{ color: "var(--on-surface-variant)" }}
            >
              Selection:
            </span>
            {(["Explain", "Improve", "Critique", "Rewrite"] as const).map((action) => (
              <button
                key={action}
                type="button"
                className="rounded-full border border-outline-variant bg-surface-container-low px-2.5 py-1 text-[11px] text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                aria-label={`${action} selection`}
                onClick={() => startSelectionAction(action)}
              >
                {action} selection
              </button>
            ))}
            <button
              type="button"
              className="rounded-full border border-outline-variant bg-surface-container-low px-2.5 py-1 text-[11px] text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
              aria-label="Convert selection to requirement"
              disabled={!projectId || conversionBusy}
              onClick={() => void convertSelection("requirement")}
            >
              Convert to requirement
            </button>
            <button
              type="button"
              className="rounded-full border border-outline-variant bg-surface-container-low px-2.5 py-1 text-[11px] text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
              aria-label="Create task candidates from selection"
              disabled={!projectId || conversionBusy}
              onClick={() => void convertSelection("tasks")}
            >
              Create task candidates
            </button>
          </div>
          {selectionNote ? (
            <p
              role="status"
              className="mt-1 text-[11px]"
              style={{ color: "var(--on-surface-variant)" }}
            >
              {selectionNote}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="relative">
        {menu ? (
          <ul
            id={`chat-menu-${menuLabel.replace(/\s+/g, "-").toLowerCase()}`}
            role="listbox"
            aria-label={menuLabel}
            className="absolute bottom-full left-0 z-10 mb-1 max-h-48 w-full overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest shadow-lg"
          >
            {menuOptions.map((option, index) => {
              const label =
                "label" in option ? (option as AtOption).label : (option as SlashOption).label;
              const detail = "detail" in option ? (option as { detail: string }).detail : "";
              return (
                <li
                  key={"id" in option ? option.id : index}
                  id={`chat-menu-${menuLabel.replace(/\s+/g, "-").toLowerCase()}-${index}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`cursor-pointer px-2 py-1.5 text-xs ${index === activeIndex ? "bg-surface-container-high" : ""}`}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    if (menu === "at") chooseAt(option as AtOption);
                    else chooseSlash(option as SlashOption);
                  }}
                >
                  <span className="font-medium">{label}</span>{" "}
                  <span style={{ color: "var(--on-surface-variant)" }}>{detail}</span>
                </li>
              );
            })}
          </ul>
        ) : null}

        <textarea
          ref={textareaRef}
          value={draft}
          rows={2}
          aria-label="Chat input"
          aria-controls={
            menu ? `chat-menu-${menuLabel.replace(/\s+/g, "-").toLowerCase()}` : undefined
          }
          aria-activedescendant={activeId}
          placeholder={`Message in ${mode} mode…  (@ for context, / for commands)`}
          disabled={running}
          className="w-full resize-y rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-outline focus:outline-none"
          onChange={(event) =>
            onChange(event.target.value, event.target.selectionStart ?? event.target.value.length)
          }
          onKeyDown={onKeyDown}
          onKeyUp={checkSelection}
          onMouseUp={checkSelection}
          onSelect={checkSelection}
        />
      </div>

      <div className="mt-2 flex items-center gap-2">
        {starting ? (
          <Button onClick={onStop}>Stop</Button>
        ) : (
          <Button onClick={onSend} disabled={running || !draft.trim()}>
            <Send size={14} aria-hidden="true" />
            Send
          </Button>
        )}
        <span className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          {starting
            ? "Waiting for the answer…"
            : "Enter or Ctrl+Enter sends. Shift+Enter adds a line."}
        </span>
      </div>
    </div>
  );
}
