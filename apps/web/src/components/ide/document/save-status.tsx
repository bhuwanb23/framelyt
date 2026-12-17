import type { JSX } from "react";

export type SaveStatusKind = "saved" | "dirty" | "saving" | "conflict" | "error";

/** 3.4.3: compact autosave status line for the document editor. */
export function SaveStatus({ status }: { status: SaveStatusKind }): JSX.Element {
  const label =
    status === "saved"
      ? "Saved"
      : status === "dirty"
        ? "Unsaved changes"
        : status === "saving"
          ? "Saving…"
          : status === "conflict"
            ? "Save conflict"
            : "Save failed";
  return (
    <span
      role="status"
      aria-label={`Save status: ${label}`}
      className="text-xs"
      style={{
        color:
          status === "conflict" || status === "error"
            ? "var(--destructive, #dc2626)"
            : "var(--muted)",
      }}
    >
      {label}
    </span>
  );
}
