"use client";

import type { JSX } from "react";
import type { GraphAnswer, GraphNodeDto } from "@onesource/shared";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): JSX moved verbatim; state stays in GraphExplorer, threaded via
// props.
export interface GraphAssistantPanelProps {
  selectedTitle: string | null;
  onAskQuestion: (question: string) => void;
  askText: string;
  onAskTextChange: (value: string) => void;
  askBusy: boolean;
  askError: string | null;
  askAnswer: GraphAnswer | null;
  onSelect: (id: string) => void;
  nodesById: Map<string, GraphNodeDto>;
}

export function GraphAssistantPanel({
  selectedTitle,
  onAskQuestion,
  askText,
  onAskTextChange,
  askBusy,
  askError,
  askAnswer,
  onSelect,
  nodesById,
}: GraphAssistantPanelProps): JSX.Element {
  return (
    <div
      data-testid="graph-assistant-panel"
      className="flex flex-col gap-2 rounded-lg border border-outline-variant p-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-1">
        {selectedTitle ? (
          <>
            <button
              type="button"
              data-testid="graph-assistant-starter-why"
              onClick={() => void onAskQuestion(`Why is ${selectedTitle} connected in this graph?`)}
              className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container"
            >
              Why is this connected?
            </button>
            <button
              type="button"
              data-testid="graph-assistant-starter-dependents"
              onClick={() => void onAskQuestion(`What depends on ${selectedTitle}?`)}
              className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container"
            >
              What depends on this?
            </button>
          </>
        ) : null}
        <button
          type="button"
          data-testid="graph-assistant-starter-evidence"
          onClick={() => void onAskQuestion("Which entities are lacking evidence?")}
          className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container"
        >
          Lacking evidence
        </button>
      </div>
      <div className="flex items-center gap-1">
        <input
          data-testid="graph-assistant-input"
          value={askText}
          onChange={(e) => onAskTextChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void onAskQuestion(askText);
          }}
          placeholder="Ask about this graph…"
          className="flex-1 rounded-lg border border-outline-variant px-2 py-1"
        />
        <button
          type="button"
          data-testid="graph-assistant-run"
          disabled={askBusy || !askText.trim()}
          onClick={() => void onAskQuestion(askText)}
          className="rounded-lg border border-outline-variant px-2 py-1 hover:bg-surface-container disabled:opacity-50"
        >
          Ask
        </button>
      </div>
      {askError ? (
        <p data-testid="graph-assistant-error" className="text-error">
          {askError}
        </p>
      ) : null}
      {askAnswer ? (
        <div data-testid="graph-assistant-answer">
          <p>{askAnswer.answer}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {askAnswer.nodeIds.map((id) => (
              <button
                key={id}
                type="button"
                data-testid="graph-assistant-citation"
                data-node-id={id}
                onClick={() => onSelect(id)}
                className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-xs hover:bg-surface-container"
              >
                {nodesById.get(id)?.title ?? id}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
