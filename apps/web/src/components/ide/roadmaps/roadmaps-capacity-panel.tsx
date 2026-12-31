"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  CapacityKind,
  CapacityPlanDto,
  CapacityUnit,
  CapacityWorkload,
  RoadmapItemDto,
} from "@onesource/shared";
import {
  createCapacityEntry,
  createCapacityPlan,
  getCapacityWorkload,
  listCapacityPlans,
} from "@/lib/api/roadmaps";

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
 * Stage 3.9.11 capacity planning: create plans (one unit each), add
 * availability/allocation/holiday/commitment entries per user+period,
 * and read the workload rollup with over-allocation warnings.
 */
export function RoadmapsCapacityPanel({
  projectId,
  items,
}: {
  projectId: string;
  items: RoadmapItemDto[];
}) {
  const [plans, setPlans] = useState<CapacityPlanDto[]>([]);
  const [planId, setPlanId] = useState("");
  const [workload, setWorkload] = useState<CapacityWorkload | null>(null);
  const [planName, setPlanName] = useState("");
  const [unit, setUnit] = useState<CapacityUnit>("PERSON_DAYS");
  const [entryUser, setEntryUser] = useState("");
  const [entryRole, setEntryRole] = useState("");
  const [entryPeriod, setEntryPeriod] = useState("");
  const [entryKind, setEntryKind] = useState<CapacityKind>("AVAILABILITY");
  const [entryValue, setEntryValue] = useState("");
  const [entryItem, setEntryItem] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPlans = useCallback(async () => {
    if (!projectId) return;
    try {
      const list = await listCapacityPlans(projectId);
      setPlans(list);
      setPlanId((prev) => prev || list[0]?.id || "");
    } catch {
      setPlans([]);
    }
  }, [projectId]);

  const loadWorkload = useCallback(async (id: string) => {
    if (!id) {
      setWorkload(null);
      return;
    }
    try {
      setWorkload(await getCapacityWorkload(id));
    } catch {
      setWorkload(null);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    void loadWorkload(planId);
  }, [planId, loadWorkload]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Capacity action failed");
    } finally {
      setBusy(false);
    }
  };

  const titleOf = (id: string) => items.find((i) => i.id === id)?.title ?? id;

  return (
    <section
      aria-label="Capacity planning"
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
      <h4 className="text-sm font-semibold">Capacity planning</h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}

      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Capacity plan name
        <input
          aria-label="Capacity plan name"
          style={inputStyle}
          value={planName}
          onChange={(e) => setPlanName(e.target.value)}
        />
      </label>
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Capacity unit
        <select
          aria-label="Capacity unit"
          style={inputStyle}
          value={unit}
          onChange={(e) => setUnit(e.target.value as CapacityUnit)}
        >
          <option value="PERSON_DAYS">PERSON_DAYS</option>
          <option value="HOURS">HOURS</option>
          <option value="DAYS">DAYS</option>
        </select>
      </label>
      <button
        type="button"
        className="text-sm font-semibold"
        disabled={busy || !planName.trim()}
        onClick={() =>
          void run(async () => {
            const created = await createCapacityPlan(projectId, {
              name: planName.trim(),
              unit,
            });
            setPlanName("");
            await loadPlans();
            setPlanId(created.id);
            setMessage(`Created capacity plan "${created.name}"`);
          })
        }
      >
        Create capacity plan
      </button>

      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Capacity plan
        <select
          aria-label="Capacity plan"
          style={inputStyle}
          value={planId}
          onChange={(e) => setPlanId(e.target.value)}
        >
          <option value="">Select plan…</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.unit})
            </option>
          ))}
        </select>
      </label>

      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Entry user
        <input
          aria-label="Entry user"
          style={inputStyle}
          value={entryUser}
          onChange={(e) => setEntryUser(e.target.value)}
          placeholder="user id"
        />
      </label>
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Entry role
        <input
          aria-label="Entry role"
          style={inputStyle}
          value={entryRole}
          onChange={(e) => setEntryRole(e.target.value)}
          placeholder="optional role"
        />
      </label>
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Entry period
        <input
          aria-label="Entry period"
          type="date"
          style={inputStyle}
          value={entryPeriod}
          onChange={(e) => setEntryPeriod(e.target.value)}
        />
      </label>
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Entry kind
        <select
          aria-label="Entry kind"
          style={inputStyle}
          value={entryKind}
          onChange={(e) => setEntryKind(e.target.value as CapacityKind)}
        >
          <option value="AVAILABILITY">AVAILABILITY</option>
          <option value="ALLOCATION">ALLOCATION</option>
          <option value="HOLIDAY">HOLIDAY</option>
          <option value="COMMITMENT">COMMITMENT</option>
        </select>
      </label>
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Entry value
        <input
          aria-label="Entry value"
          type="number"
          style={inputStyle}
          value={entryValue}
          onChange={(e) => setEntryValue(e.target.value)}
        />
      </label>
      <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        Entry item
        <select
          aria-label="Entry item"
          style={inputStyle}
          value={entryItem}
          onChange={(e) => setEntryItem(e.target.value)}
        >
          <option value="">No item</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.title}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="text-sm font-semibold"
        disabled={busy || !planId || !entryUser.trim() || !entryPeriod || entryValue === ""}
        onClick={() =>
          void run(async () => {
            const value = Number(entryValue);
            if (!Number.isFinite(value) || value < 0) {
              throw new Error("Entry value must be a non-negative number.");
            }
            await createCapacityEntry(planId, {
              userId: entryUser.trim(),
              role: entryRole.trim() || undefined,
              periodStart: entryPeriod,
              kind: entryKind,
              value,
              itemId: entryItem || null,
            });
            setMessage(`Added ${entryKind} entry for ${entryUser.trim()}`);
            await loadWorkload(planId);
          })
        }
      >
        Add capacity entry
      </button>

      <h5 className="text-sm font-semibold">Workload</h5>
      {workload && workload.rows.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {workload.rows.map((r) => (
            <li key={`${r.userId}-${r.periodStart}`} className="text-sm">
              {r.userId} · {r.periodStart} · availability {r.availability} · allocation{" "}
              {r.allocation} · holiday {r.holiday} · commitments {r.commitment}
              {r.itemAllocations.length > 0
                ? ` · ${r.itemAllocations
                    .map((a) => `${titleOf(a.itemId)}: ${a.value}`)
                    .join(", ")}`
                : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          No workload yet.
        </p>
      )}
      {workload && workload.warnings.length > 0 ? (
        <>
          <h5 className="text-sm font-semibold">Warnings</h5>
          <ul className="flex flex-col gap-1">
            {workload.warnings.map((w) => (
              <li key={w} className="text-sm">
                {w}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
