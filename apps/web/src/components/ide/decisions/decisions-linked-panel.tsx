"use client";

import { useCallback, useEffect, useState } from "react";
import { getLinkedDecisions, type LinkedDecisionRef } from "../../../lib/api/decisions";

/**
 * Stage 3.11.22 cross-studio reference: decisions linked to the
 * host entity (requirements, roadmap items, …) via Product Brain
 * relationships, in both directions. Read-only; governance actions
 * stay in the Decisions studio.
 */
export function DecisionsLinkedPanel({
  entityId,
  entityLabel = "This item",
}: {
  entityId: string | null;
  entityLabel?: string;
}) {
  const [refs, setRefs] = useState<LinkedDecisionRef[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!entityId) {
      setRefs([]);
      return;
    }
    try {
      setRefs(await getLinkedDecisions(entityId));
      setError("");
    } catch {
      setRefs([]);
    }
  }, [entityId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-label="Linked decisions" className="space-y-2">
      <div>
        <h3 className="text-sm font-semibold">Linked decisions</h3>
        <p className="text-xs text-on-surface-variant">
          Decisions connected to {entityLabel.toLowerCase()} in the Product Brain.
        </p>
      </div>
      {!entityId ? (
        <p className="text-sm text-on-surface-variant">
          Select an item to see its linked decisions.
        </p>
      ) : refs.length === 0 ? (
        <p className="text-sm text-on-surface-variant">No linked decisions.</p>
      ) : (
        <ul className="space-y-1">
          {refs.map((r) => (
            <li key={`${r.direction}-${r.decisionId}`} className="text-sm">
              <span className="font-medium">{r.decisionKey ?? r.decisionId.slice(0, 8)}</span> —{" "}
              {r.title}{" "}
              <span className="text-on-surface-variant">
                ({r.status}, {r.type})
              </span>
            </li>
          ))}
        </ul>
      )}
      {error ? <p className="text-sm text-error">{error}</p> : null}
    </section>
  );
}
