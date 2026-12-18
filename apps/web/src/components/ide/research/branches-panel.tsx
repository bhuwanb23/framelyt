"use client";

import { useEffect, useState, type JSX } from "react";
import type { ResearchBranchSummary } from "@onesource/shared";
import { createResearchBranch, listResearchBranches } from "@/lib/api/research-extensions";
import { formatTime } from "@/components/ide/research/research-format";

/**
 * 3.5.20: lean research branches.
 * A branch clones the session (question, scope, limits, latest plan) and
 * then investigates independently — no merge in this stage. Branches appear
 * in the Research Navigator like any other session; compare across them
 * with the investigation comparison in the Navigator.
 */
export function BranchesPanel({
  sessionId,
  onBranchCreated,
}: {
  sessionId: string;
  onBranchCreated?: () => void;
}): JSX.Element {
  const [branches, setBranches] = useState<ResearchBranchSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload(): Promise<void> {
    try {
      setBranches(await listResearchBranches(sessionId));
    } catch {
      setBranches([]);
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function create(): Promise<void> {
    setBusy(true);
    setNotice(null);
    try {
      const branch = await createResearchBranch(sessionId);
      setNotice(
        `Branch “${branch.title}” created with a copy of the latest plan. Open it from the Research Navigator to run it independently.`,
      );
      await reload();
      onBranchCreated?.();
    } catch {
      setNotice("Could not create a branch for this session.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4" aria-label="Research branches">
      <h4 className="text-sm font-semibold">Branches ({branches.length})</h4>
      <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
        Clone this investigation to explore a different angle. The branch copies the plan but
        collects its own sources and findings; there is no merge — compare branches instead.
      </p>
      <button
        type="button"
        disabled={busy}
        className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
        onClick={() => void create()}
      >
        Branch this investigation
      </button>
      {notice ? (
        <p className="mt-1 text-xs" role="status" style={{ color: "var(--muted)" }}>
          {notice}
        </p>
      ) : null}
      {branches.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs">
          {branches.map((branch) => (
            <li
              key={branch.id}
              className="rounded border p-2"
              style={{ borderColor: "var(--border)" }}
            >
              <p className="font-medium">{branch.title}</p>
              <p style={{ color: "var(--muted)" }}>
                {branch.status.replace(/_/g, " ")} · updated {formatTime(branch.updatedAt)}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
