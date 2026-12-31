"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RoadmapItemDto,
  RoadmapLinkDto,
  RoadmapLinkTarget,
  RoadmapLinkType,
  RoadmapTaskRef,
} from "@onesource/shared";
import {
  createRoadmapLink,
  deleteRoadmapLink,
  listRoadmapLinkTargets,
  listRoadmapLinks,
  updateRoadmapItem,
} from "@/lib/api/roadmaps";
import { OpenInGraphButton } from "@/components/ide/graph/open-in-graph-button";

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 13,
  background: "transparent",
  color: "inherit",
  width: "100%",
};

/**
 * Stage 3.9.7 item linking: IMPLEMENTS (item -> requirement),
 * CONTRIBUTES_TO (item -> goal), RELATES_TO (either). Also shows the
 * initiative progress rollup computed from descendants (read-only).
 */
export function RoadmapsItemLinksPanel({
  projectId,
  item,
  items,
  onChanged,
}: {
  projectId: string;
  item: RoadmapItemDto | null;
  items: RoadmapItemDto[];
  onChanged: () => void | Promise<void>;
}) {
  const [targets, setTargets] = useState<RoadmapLinkTarget[]>([]);
  const [links, setLinks] = useState<RoadmapLinkDto[]>([]);
  const [linkType, setLinkType] = useState<RoadmapLinkType>("IMPLEMENTS");
  const [targetId, setTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadLinks = useCallback(async (itemId: string) => {
    try {
      setLinks(await listRoadmapLinks(itemId));
    } catch {
      setLinks([]);
    }
  }, []);

  useEffect(() => {
    if (!projectId) return;
    void listRoadmapLinkTargets(projectId)
      .then(setTargets)
      .catch(() => setTargets([]));
  }, [projectId]);

  useEffect(() => {
    if (item) void loadLinks(item.id);
    else setLinks([]);
  }, [item, loadLinks]);

  const [refProvider, setRefProvider] = useState<"internal" | "external">("internal");
  const [refExternalId, setRefExternalId] = useState("");
  const [refTitle, setRefTitle] = useState("");
  const [refUrl, setRefUrl] = useState("");

  const eligibleTargets = targets.filter((t) => {
    if (linkType === "IMPLEMENTS") return t.type === "REQUIREMENT";
    if (linkType === "CONTRIBUTES_TO") return t.type === "GOAL";
    // Stage 3.9.16: RELATES_TO spans requirements, goals, decisions, opportunities.
    return (
      t.type === "REQUIREMENT" ||
      t.type === "GOAL" ||
      t.type === "DECISION" ||
      t.type === "OPPORTUNITY"
    );
  });

  const progress = (() => {
    if (!item || item.itemType !== "INITIATIVE") return null;
    const descendantIds = new Set<string>();
    let frontier = [item.id];
    while (frontier.length > 0) {
      const next: string[] = [];
      for (const child of items) {
        if (child.parentId && frontier.includes(child.parentId) && !descendantIds.has(child.id)) {
          descendantIds.add(child.id);
          next.push(child.id);
        }
      }
      frontier = next;
    }
    const descendants = items.filter((i) => descendantIds.has(i.id));
    const completed = descendants.filter((d) => d.planningStatus === "COMPLETED").length;
    const pct = descendants.length === 0 ? 0 : Math.round((completed / descendants.length) * 100);
    return { completed, total: descendants.length, pct };
  })();

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (item) await loadLinks(item.id);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Link action failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Roadmap item links"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        minWidth: 240,
      }}
    >
      <h4 className="text-sm font-semibold">Item links</h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      {!item ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Select an item to link requirements and goals.
        </p>
      ) : (
        <>
          {progress ? (
            <p className="text-sm">
              Progress: {progress.completed}/{progress.total} completed ({progress.pct}%)
            </p>
          ) : null}
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.id} className="flex gap-2" style={{ alignItems: "center" }}>
                <span className="text-sm">
                  {link.linkType} · {link.targetTitle}
                </span>
                <OpenInGraphButton
                  entityId={link.targetId}
                  from="Roadmap"
                  label="Show affected features and milestones"
                  testId={`roadmap-open-in-graph-${link.id}`}
                />
                <button
                  type="button"
                  className="text-sm font-semibold"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await deleteRoadmapLink(item.id, link.id);
                    })
                  }
                >
                  Remove link {link.targetTitle}
                </button>
              </li>
            ))}
          </ul>
          {links.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              No links yet.
            </p>
          ) : null}
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Link type
            <select
              aria-label="Link type"
              style={inputStyle}
              value={linkType}
              onChange={(e) => {
                setLinkType(e.target.value as RoadmapLinkType);
                setTargetId("");
              }}
            >
              <option value="IMPLEMENTS">IMPLEMENTS (requirement)</option>
              <option value="CONTRIBUTES_TO">CONTRIBUTES_TO (goal)</option>
              <option value="RELATES_TO">RELATES_TO</option>
            </select>
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Link target
            <select
              aria-label="Link target"
              style={inputStyle}
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
            >
              <option value="">Select target…</option>
              {eligibleTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.key ? `${t.key} · ` : ""}
                  {t.title} ({t.type})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy || !targetId}
            onClick={() =>
              void run(async () => {
                await createRoadmapLink(item.id, { targetId, linkType });
                setTargetId("");
              })
            }
          >
            Add link
          </button>

          <div
            style={{
              borderTop: "1px solid var(--outline-variant)",
              paddingTop: 8,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <strong className="text-sm">Task references</strong>
            <ul className="flex flex-col gap-1">
              {(item.taskRefs ?? []).map((ref, idx) => (
                <li key={idx} className="flex gap-2" style={{ alignItems: "center" }}>
                  <span className="text-sm">
                    {ref.provider} · {ref.externalId}
                    {ref.title ? ` · ${ref.title}` : ""}
                  </span>
                  <button
                    type="button"
                    className="text-sm font-semibold"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await updateRoadmapItem(item.id, {
                          taskRefs: (item.taskRefs ?? []).filter((_, i) => i !== idx),
                          expectedVersion: item.version,
                        });
                      })
                    }
                  >
                    Remove task ref {ref.externalId}
                  </button>
                </li>
              ))}
            </ul>
            {(item.taskRefs ?? []).length === 0 ? (
              <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                No task references yet.
              </p>
            ) : null}
            <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              Provider
              <select
                aria-label="Task ref provider"
                style={inputStyle}
                value={refProvider}
                onChange={(e) => setRefProvider(e.target.value as "internal" | "external")}
              >
                <option value="internal">internal</option>
                <option value="external">external</option>
              </select>
            </label>
            <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              External ID
              <input
                aria-label="Task ref external ID"
                style={inputStyle}
                value={refExternalId}
                onChange={(e) => setRefExternalId(e.target.value)}
                placeholder="task-123 or GH-42"
              />
            </label>
            <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              Title (optional)
              <input
                aria-label="Task ref title"
                style={inputStyle}
                value={refTitle}
                onChange={(e) => setRefTitle(e.target.value)}
              />
            </label>
            <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              URL (optional)
              <input
                aria-label="Task ref URL"
                style={inputStyle}
                value={refUrl}
                onChange={(e) => setRefUrl(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="text-sm font-semibold"
              disabled={busy || !refExternalId.trim()}
              onClick={() =>
                void run(async () => {
                  const ref: RoadmapTaskRef = {
                    provider: refProvider,
                    externalId: refExternalId.trim(),
                    ...(refTitle.trim() ? { title: refTitle.trim() } : {}),
                    ...(refUrl.trim() ? { url: refUrl.trim() } : {}),
                  };
                  await updateRoadmapItem(item.id, {
                    taskRefs: [...(item.taskRefs ?? []), ref],
                    expectedVersion: item.version,
                  });
                  setRefExternalId("");
                  setRefTitle("");
                  setRefUrl("");
                })
              }
            >
              Add task ref
            </button>
          </div>
        </>
      )}
    </section>
  );
}
