"use client";

import { useEffect, useState } from "react";
import type { DateConfidence, ReadinessCriterion, RoadmapItemDto } from "@onesource/shared";
import { updateRoadmapItem } from "@/lib/api/roadmaps";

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
 * Stage 3.9.8 milestone/release management for the selected item:
 * target vs committed dates, date confidence + approval, readiness
 * criteria checklist, and derived risk indicators (read-only).
 */
export function RoadmapsMilestonePanel({
  item,
  items,
  onChanged,
}: {
  item: RoadmapItemDto | null;
  items: RoadmapItemDto[];
  onChanged: () => void | Promise<void>;
}) {
  const [targetDate, setTargetDate] = useState("");
  const [committedDate, setCommittedDate] = useState("");
  const [confidence, setConfidence] = useState<DateConfidence | "">("");
  const [approved, setApproved] = useState(false);
  const [criteria, setCriteria] = useState<ReadinessCriterion[]>([]);
  const [newCriterion, setNewCriterion] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!item) return;
    setTargetDate(item.targetDate?.slice(0, 10) ?? "");
    setCommittedDate(item.committedDate?.slice(0, 10) ?? "");
    setConfidence(item.dateConfidence ?? "");
    setApproved(item.dateApproved);
    setCriteria(item.readinessCriteria);
    // Note: message/error intentionally not cleared here — a version bump
    // from the parent reload would erase the just-set save confirmation.
  }, [item?.id, item?.version]);

  if (!item) {
    return (
      <section
        aria-label="Milestone and readiness"
        style={{
          border: "1px solid var(--outline-variant)",
          borderRadius: 8,
          padding: 12,
          minWidth: 240,
        }}
      >
        <h4 className="text-sm font-semibold">Milestone &amp; readiness</h4>
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Select an item to manage milestone dates and readiness.
        </p>
      </section>
    );
  }

  const isMilestoneLike = item.itemType === "MILESTONE" || item.itemType === "RELEASE";

  const statusOf = (id: string) => items.find((i) => i.id === id)?.planningStatus;
  const risks: string[] = [];
  if (
    item.targetDate &&
    new Date(item.targetDate).getTime() < Date.now() &&
    item.planningStatus !== "COMPLETED" &&
    item.planningStatus !== "CANCELLED"
  ) {
    risks.push("Overdue target date");
  }
  if (item.dependencyIds.some((d) => statusOf(d) !== "COMPLETED")) {
    risks.push("Blocked by incomplete dependencies");
  }
  if (items.some((i) => i.parentId === item.id && i.planningStatus === "BLOCKED")) {
    risks.push("Has blocked child items");
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Milestone and readiness"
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
      <h4 className="text-sm font-semibold">Milestone &amp; readiness</h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}

      {isMilestoneLike ? (
        <>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Target date
            <input
              aria-label="Target date"
              type="date"
              style={inputStyle}
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Committed date
            <input
              aria-label="Committed date"
              type="date"
              style={inputStyle}
              value={committedDate}
              onChange={(e) => setCommittedDate(e.target.value)}
            />
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Date confidence
            <select
              aria-label="Date confidence"
              style={inputStyle}
              value={confidence}
              onChange={(e) => setConfidence(e.target.value as DateConfidence | "")}
            >
              <option value="">Not set</option>
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
            </select>
          </label>
          <label className="flex gap-2 text-sm" style={{ alignItems: "center" }}>
            <input
              aria-label="Date approved"
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
            Date approved
          </label>
          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const saved = await updateRoadmapItem(item.id, {
                  targetDate: targetDate ? `${targetDate}T00:00:00.000Z` : null,
                  committedDate: committedDate ? `${committedDate}T00:00:00.000Z` : null,
                  dateConfidence: confidence || null,
                  dateApproved: approved,
                  expectedVersion: item.version,
                });
                setMessage(`Saved milestone dates (version ${saved.version})`);
              })
            }
          >
            Save milestone dates
          </button>
        </>
      ) : (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Target/committed dates apply to milestones and releases.
        </p>
      )}

      <h5 className="text-sm font-semibold">Readiness criteria</h5>
      <ul className="flex flex-col gap-1">
        {criteria.map((c) => (
          <li key={c.id} className="flex gap-2" style={{ alignItems: "center" }}>
            <label className="flex gap-2 text-sm" style={{ alignItems: "center" }}>
              <input
                aria-label={`Criterion done ${c.text}`}
                type="checkbox"
                checked={c.done}
                onChange={(e) =>
                  setCriteria((prev) =>
                    prev.map((x) => (x.id === c.id ? { ...x, done: e.target.checked } : x)),
                  )
                }
              />
              {c.text}
            </label>
            <button
              type="button"
              className="text-sm font-semibold"
              onClick={() => setCriteria((prev) => prev.filter((x) => x.id !== c.id))}
            >
              Remove criterion {c.text}
            </button>
          </li>
        ))}
      </ul>
      {criteria.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          No readiness criteria yet.
        </p>
      ) : null}
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        New readiness criterion
        <input
          aria-label="New readiness criterion"
          style={inputStyle}
          value={newCriterion}
          onChange={(e) => setNewCriterion(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="text-sm font-semibold"
        disabled={!newCriterion.trim()}
        onClick={() => {
          setCriteria((prev) => [
            ...prev,
            { id: `criterion-${Date.now()}`, text: newCriterion.trim().slice(0, 500), done: false },
          ]);
          setNewCriterion("");
        }}
      >
        Add criterion
      </button>
      <button
        type="button"
        className="text-sm font-semibold"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const saved = await updateRoadmapItem(item.id, {
              readinessCriteria: criteria,
              expectedVersion: item.version,
            });
            setMessage(`Saved readiness criteria (version ${saved.version})`);
          })
        }
      >
        Save readiness
      </button>

      <h5 className="text-sm font-semibold">Risk indicators</h5>
      {risks.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          No risk indicators.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {risks.map((r) => (
            <li key={r} className="text-sm">
              {r}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
