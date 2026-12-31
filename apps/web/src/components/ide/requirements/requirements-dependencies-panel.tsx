"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RequirementDependencyType,
  RequirementDependencies,
  RequirementDto,
} from "@onesource/shared";
import { addDependency, listDependencies, removeDependency } from "@/lib/api/requirements";

const DEPENDENCY_TYPES: RequirementDependencyType[] = [
  "DEPENDS_ON",
  "BLOCKS",
  "RELATES_TO",
  "CONFLICTS_WITH",
  "REFINES",
  "SUPERSEDES",
  "IMPLEMENTS",
];

interface Props {
  requirement: RequirementDto | null;
  siblings: RequirementDto[];
}

/** Stage 3.8.11 dependencies: add/remove + upstream/downstream views (cycles rejected server-side). */
export function RequirementsDependenciesPanel({ requirement, siblings }: Props) {
  const [view, setView] = useState<RequirementDependencies | null>(null);
  const [targetId, setTargetId] = useState("");
  const [type, setType] = useState<RequirementDependencyType>("DEPENDS_ON");
  const [explanation, setExplanation] = useState("");
  const [error, setError] = useState<string | null>(null);

  const reqId = requirement?.id;
  const reload = useCallback(async () => {
    if (!reqId) {
      setView(null);
      return;
    }
    try {
      setView(await listDependencies(reqId));
    } catch {
      setView(null);
    }
  }, [reqId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function add() {
    if (!requirement || !targetId) return;
    setError(null);
    try {
      await addDependency(requirement.id, {
        targetId,
        type,
        explanation: explanation.trim() || undefined,
      });
      setExplanation("");
      await reload();
    } catch {
      setError("Could not add the dependency (it may already exist or create a cycle).");
    }
  }

  async function remove(depId: string) {
    setError(null);
    try {
      await removeDependency(depId);
      await reload();
    } catch {
      setError("Could not remove the dependency. Try again.");
    }
  }

  return (
    <div aria-label="Requirement dependencies" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Dependencies</h3>
      {error ? (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      ) : null}
      {!requirement ? (
        <p className="text-xs text-on-surface-variant">
          Select a requirement to manage its dependencies.
        </p>
      ) : (
        <>
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Outgoing</p>
            {view && view.outgoing.length > 0 ? (
              <ul className="flex flex-col gap-1">
                {view.outgoing.map((item) => (
                  <li key={item.dependency.id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1">
                      {item.dependency.type} → {item.requirement.key} {item.requirement.title}
                    </span>
                    <button
                      type="button"
                      className="rounded border px-1.5 text-xs"
                      aria-label={`Remove dependency ${item.dependency.type} to ${item.requirement.key}`}
                      onClick={() => void remove(item.dependency.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-on-surface-variant">None.</p>
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Incoming</p>
            {view && view.incoming.length > 0 ? (
              <ul className="flex flex-col gap-1">
                {view.incoming.map((item) => (
                  <li key={item.dependency.id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1">
                      {item.requirement.key} {item.requirement.title} {item.dependency.type} → this
                    </span>
                    <button
                      type="button"
                      className="rounded border px-1.5 text-xs"
                      aria-label={`Remove incoming ${item.dependency.type} from ${item.requirement.key}`}
                      onClick={() => void remove(item.dependency.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-on-surface-variant">None.</p>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-on-surface-variant" htmlFor="dep-target">
                Depends on requirement
              </label>
              <select
                id="dep-target"
                className="rounded border px-2 py-1 text-sm"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
              >
                <option value="">Select requirement…</option>
                {siblings
                  .filter((r) => r.id !== requirement.id)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.key} {r.title}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-on-surface-variant" htmlFor="dep-type">
                Dependency type
              </label>
              <select
                id="dep-type"
                className="rounded border px-2 py-1 text-sm"
                value={type}
                onChange={(e) => setType(e.target.value as RequirementDependencyType)}
              >
                {DEPENDENCY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-on-surface-variant" htmlFor="dep-explanation">
                Dependency explanation
              </label>
              <input
                id="dep-explanation"
                className="rounded border px-2 py-1 text-sm"
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Why this link?"
              />
            </div>
            <button
              type="button"
              className="rounded border px-3 py-1.5 text-sm"
              onClick={() => void add()}
            >
              Add dependency
            </button>
          </div>
        </>
      )}
    </div>
  );
}
