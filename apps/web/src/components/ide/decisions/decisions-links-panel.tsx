"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DecisionDto,
  DecisionLinkType,
  DecisionLinksView,
  MissingLinks,
} from "@onesource/shared";
import { apiFetch } from "../../../lib/api-client";
import { createDecisionLink, getMissingLinks, listDecisionLinks } from "../../../lib/api/decisions";

/**
 * Stage 3.11.10 decision links panel: outgoing/incoming links over
 * the Relationship engine, create-link form (entity target picker +
 * decision link types), and missing-link detection readout.
 */

const LINK_TYPES: DecisionLinkType[] = [
  "SUPERSEDES",
  "SUPPORTS",
  "EXCLUDES",
  "AFFECTS",
  "CONSTRAINS",
  "DERIVED_FROM",
  "RELATES_TO",
  "REFERENCES",
];

interface EntityLite {
  id: string;
  title: string;
  type: string;
}

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  background: "transparent",
  color: "inherit",
  fontSize: 14,
  width: "100%",
};

export function DecisionsLinksPanel({
  decision,
  projectId,
  onChanged,
}: {
  decision: DecisionDto | null;
  projectId: string;
  onChanged: () => Promise<void>;
}) {
  const [view, setView] = useState<DecisionLinksView | null>(null);
  const [missing, setMissing] = useState<MissingLinks | null>(null);
  const [entities, setEntities] = useState<EntityLite[]>([]);
  const [targetId, setTargetId] = useState("");
  const [linkType, setLinkType] = useState<DecisionLinkType>("RELATES_TO");
  const [error, setError] = useState<string | null>(null);
  const prevIdRef = useRef<string | null>(null);

  const titleOf = useCallback(
    (id: string) => entities.find((e) => e.id === id)?.title ?? id,
    [entities],
  );

  const load = useCallback(
    async (id: string) => {
      try {
        const [links, miss] = await Promise.all([
          listDecisionLinks(id),
          getMissingLinks(projectId),
        ]);
        setView(links);
        setMissing(miss);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load links");
      }
    },
    [projectId],
  );

  useEffect(() => {
    const id = decision?.id ?? null;
    if (prevIdRef.current !== id) {
      prevIdRef.current = id;
      setView(null);
      setTargetId("");
      setError(null);
    }
    if (id) void load(id);
  }, [decision, load]);

  useEffect(() => {
    if (!projectId) return;
    apiFetch<EntityLite[]>(`/projects/${projectId}/entities`)
      .then((rows) => setEntities(Array.isArray(rows) ? rows.slice(0, 200) : []))
      .catch(() => setEntities([]));
  }, [projectId]);

  const create = async () => {
    if (!decision || !targetId) return;
    try {
      await createDecisionLink(decision.id, { targetId, type: linkType });
      setError(null);
      await load(decision.id);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create link");
    }
  };

  if (!decision) return null;

  return (
    <section
      aria-label="Decision links"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        Links — {decision.decisionKey ?? decision.title}
      </h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)", margin: 0 }}>
          {error}
        </p>
      ) : null}
      <div>
        <p
          className="text-xs font-semibold"
          style={{ color: "var(--on-surface-variant)", margin: "4px 0" }}
        >
          Outgoing
        </p>
        <ul style={{ margin: 0, paddingLeft: 16 }}>
          {(view?.outgoing ?? []).map((r) => (
            <li key={r.id} className="text-sm">
              {r.type} → {titleOf(r.targetId)}
            </li>
          ))}
        </ul>
        {(view?.outgoing.length ?? 0) === 0 ? (
          <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
            No outgoing links.
          </p>
        ) : null}
      </div>
      <div>
        <p
          className="text-xs font-semibold"
          style={{ color: "var(--on-surface-variant)", margin: "4px 0" }}
        >
          Incoming
        </p>
        <ul style={{ margin: 0, paddingLeft: 16 }}>
          {(view?.incoming ?? []).map((r) => (
            <li key={r.id} className="text-sm">
              {titleOf(r.sourceId)} —{r.type}→ this decision
            </li>
          ))}
        </ul>
        {(view?.incoming.length ?? 0) === 0 ? (
          <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
            No incoming links.
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <select
          aria-label="Link target"
          style={inputStyle}
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
        >
          <option value="">Select target entity…</option>
          {entities
            .filter((e) => e.id !== decision.id)
            .map((e) => (
              <option key={e.id} value={e.id}>
                {e.title} ({e.type})
              </option>
            ))}
        </select>
        <select
          aria-label="Link type"
          style={inputStyle}
          value={linkType}
          onChange={(e) => setLinkType(e.target.value as DecisionLinkType)}
        >
          {LINK_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!targetId}
          onClick={() => void create()}
          style={{
            ...inputStyle,
            width: "auto",
            alignSelf: "flex-start",
            cursor: "pointer",
            opacity: targetId ? 1 : 0.55,
          }}
        >
          Create link
        </button>
      </div>
      {missing &&
      (missing.unlinkedApproved.length > 0 ||
        missing.decisionsWithoutSelectedAlternative.length > 0) ? (
        <div aria-label="Missing links">
          {missing.unlinkedApproved.length > 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
              Approved with no links: {missing.unlinkedApproved.map((d) => d.title).join(", ")}
            </p>
          ) : null}
          {missing.decisionsWithoutSelectedAlternative.length > 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
              Alternatives without a selection:{" "}
              {missing.decisionsWithoutSelectedAlternative.map((d) => d.title).join(", ")}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
