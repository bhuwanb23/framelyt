"use client";

import { useCallback, useEffect, useState } from "react";
import type { ScopeWarning } from "@onesource/shared";
import { getScopeWarnings } from "@/lib/api/requirements";

interface Props {
  projectId: string;
  refreshKey: string;
}

/**
 * Stage 3.8.13 dependency warnings: in-scope/MUST requirements that depend
 * on out-of-scope, deferred, or candidate requirements. Shown before
 * baselining (Wave E) so scope conflicts surface while they are cheap.
 */
export function RequirementsScopeWarningsPanel({ projectId, refreshKey }: Props) {
  const [warnings, setWarnings] = useState<ScopeWarning[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setWarnings(await getScopeWarnings(projectId));
      setError(null);
    } catch {
      setError("Could not load scope warnings. Try again.");
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  return (
    <div aria-label="Scope warnings" className="flex flex-col gap-2 border-t pt-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">Scope warnings</h3>
        <button
          type="button"
          className="rounded border px-2 py-0.5 text-xs"
          onClick={() => void load()}
        >
          Refresh scope warnings
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      {warnings.length === 0 && !error ? (
        <p className="text-sm text-on-surface-variant">No dependency scope conflicts.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {warnings.map((w) => (
            <li key={`${w.requirementId}:${w.dependsOnId}`} className="text-sm">
              <span
                className={`mr-1 rounded px-1.5 py-0.5 text-xs font-medium ${
                  w.severity === "ERROR"
                    ? "bg-destructive text-error-foreground"
                    : "bg-secondary-container text-on-secondary-container"
                }`}
              >
                {w.severity}
              </span>
              {w.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
