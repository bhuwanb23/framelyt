"use client";

import { useEffect, useRef, useState, type FormEvent, type JSX } from "react";
import { useRouter } from "next/navigation";
import type { WorkspaceDto } from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";
import { useDialogFocus } from "@/features/ide/hooks/use-dialog-focus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * 2027-01 (broken-flow fix): create-workspace modal for the global
 * AppFrame shell — "New Workspace" works from every app page (previously
 * it only focused the list page's inline field and dead-ended elsewhere).
 * Same POST /workspaces call as the list page's inline form; on success
 * the user lands in the new workspace's home. The list page keeps its
 * inline form as well.
 */
type Props = {
  open: boolean;
  onClose: () => void;
};

export function CreateWorkspaceDialog({ open, onClose }: Props): JSX.Element | null {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocus(open, dialogRef);

  useEffect(() => {
    if (open) {
      setName("");
      setError("");
      setBusy(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError("");
    try {
      const created = await apiFetch<WorkspaceDto>("/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: trimmed }),
      });
      onClose();
      router.push(`/workspace/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Create workspace"
        data-testid="create-workspace-dialog"
        className="w-full max-w-md rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-xl"
      >
        <h2 className="font-headline text-headline-md text-on-surface">New workspace</h2>
        <p className="mt-1 font-body text-body-md text-on-surface-variant">
          An engineering environment to launch the Framelyt IDE shell.
        </p>
        <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            data-autofocus
            data-testid="create-workspace-name-input"
            aria-label="New workspace name"
            placeholder="New workspace name"
          />
          {error ? (
            <p role="alert" className="font-body text-body-sm text-error">
              {error}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? "Creating…" : "Create workspace"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
