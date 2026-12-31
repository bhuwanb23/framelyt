"use client";

import { useEffect, useRef, useState, type JSX } from "react";

/**
 * Stage 3.13.22: AI command palette (Ctrl/Cmd+K). One-line
 * natural-language instruction applied to the selected slide
 * through the existing AI slide-edit endpoint; the workspace
 * owns execution, undo state, and notices.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "6px 10px",
  fontSize: 13,
  background: "transparent",
  color: "inherit",
  width: "100%",
};

interface CommandPaletteProps {
  open: boolean;
  busy: boolean;
  slideLabel: string | null;
  onClose: () => void;
  onRun: (instruction: string) => void;
}

export function CommandPalette({
  open,
  busy,
  slideLabel,
  onClose,
  onRun,
}: CommandPaletteProps): JSX.Element | null {
  const [instruction, setInstruction] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setInstruction("");
      inputRef.current?.focus();
    }
  }, [open]);

  if (!open) return null;

  const run = () => {
    const value = instruction.trim();
    if (!value || busy) return;
    onRun(value);
  };

  return (
    <div
      role="dialog"
      aria-label="AI command palette"
      className="fixed inset-0 z-40 flex items-start justify-center"
      style={{ background: "rgba(0,0,0,0.45)" }}
      onClick={onClose}
    >
      <div
        className="mt-24 flex w-[min(560px,92vw)] flex-col gap-2 rounded-lg border p-4 shadow-xl"
        style={{
          background: "var(--panel, #fff)",
          borderColor: "var(--outline-variant)",
          color: "inherit",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-semibold">AI command</h3>
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Applies to {slideLabel ?? "no slide selected"}. Describe the change, e.g. &ldquo;make the
          title larger and centered&rdquo;.
        </p>
        <input
          ref={inputRef}
          aria-label="Command instruction"
          style={inputStyle}
          placeholder="Describe the edit…"
          value={instruction}
          disabled={busy}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") run();
            else if (e.key === "Escape") onClose();
          }}
        />
        <div className="flex gap-1">
          <button
            type="button"
            style={btnStyle}
            disabled={busy || !instruction.trim()}
            aria-label="Run AI command"
            onClick={run}
          >
            Run command
          </button>
          <button
            type="button"
            style={btnStyle}
            aria-label="Close command palette"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
