"use client";

import { useCallback, useEffect, useState } from "react";
import type { CapacityPlanDto, RoadmapSchedule } from "@onesource/shared";
import { calculateRoadmapSchedule, listCapacityPlans } from "@/lib/api/roadmaps";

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
 * Stage 3.9.12 scheduling panel: run the deterministic CPM engine over
 * the selected roadmap (working-day calendar, optional capacity
 * feasibility check) and show dates, slack, conflicts, critical path.
 */
export function RoadmapsSchedulingPanel({
  projectId,
  roadmapId,
}: {
  projectId: string;
  roadmapId: string | null;
}) {
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [hoursPerDay, setHoursPerDay] = useState("8");
  const [holidaysText, setHolidaysText] = useState("");
  const [capacityPlanId, setCapacityPlanId] = useState("");
  const [plans, setPlans] = useState<CapacityPlanDto[]>([]);
  const [result, setResult] = useState<RoadmapSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPlans = useCallback(async () => {
    if (!projectId) return;
    try {
      setPlans(await listCapacityPlans(projectId));
    } catch {
      setPlans([]);
    }
  }, [projectId]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    setResult(null);
  }, [roadmapId]);

  const titleOf = (id: string) => result?.items.find((i) => i.itemId === id)?.title ?? id;

  return (
    <section
      aria-label="Roadmap schedule"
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
      <h4 className="text-sm font-semibold">Schedule</h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      {!roadmapId ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Select a roadmap to calculate its schedule.
        </p>
      ) : (
        <>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Schedule start date
            <input
              aria-label="Schedule start date"
              type="date"
              style={inputStyle}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Hours per day
            <input
              aria-label="Hours per day"
              type="number"
              style={inputStyle}
              value={hoursPerDay}
              onChange={(e) => setHoursPerDay(e.target.value)}
            />
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Holidays (comma-separated ISO dates)
            <input
              aria-label="Schedule holidays"
              style={inputStyle}
              value={holidaysText}
              onChange={(e) => setHolidaysText(e.target.value)}
              placeholder="2026-01-01, 2026-01-02"
            />
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Capacity plan check
            <select
              aria-label="Schedule capacity plan"
              style={inputStyle}
              value={capacityPlanId}
              onChange={(e) => setCapacityPlanId(e.target.value)}
            >
              <option value="">No capacity check</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.unit})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy || !startDate}
            onClick={() => {
              setBusy(true);
              setError(null);
              const hours = Number(hoursPerDay);
              calculateRoadmapSchedule(roadmapId, {
                startDate,
                hoursPerDay: Number.isFinite(hours) && hours >= 1 && hours <= 24 ? hours : 8,
                holidays: holidaysText
                  .split(",")
                  .map((s) => s.trim())
                  .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)),
                ...(capacityPlanId ? { capacityPlanId } : {}),
              })
                .then(setResult)
                .catch((e) =>
                  setError(e instanceof Error ? e.message : "Schedule calculation failed"),
                )
                .finally(() => setBusy(false));
            }}
          >
            Calculate schedule
          </button>
          {result ? (
            <div className="flex flex-col gap-1">
              <p className="text-sm">Finish: {result.finishDate ?? "—"}</p>
              {result.criticalPath.length > 0 ? (
                <p className="text-sm">
                  Critical path: {result.criticalPath.map(titleOf).join(" → ")}
                </p>
              ) : null}
              <ul className="flex flex-col gap-1">
                {result.items.map((item) => (
                  <li key={item.itemId} className="text-sm">
                    {item.title} — {item.scheduledStart} → {item.scheduledFinish} · slack{" "}
                    {item.slackWorkingDays ?? "—"}d{item.onCriticalPath ? " · critical" : ""}
                    {item.unscheduledReason ? ` · ${item.unscheduledReason}` : ""}
                  </li>
                ))}
              </ul>
              {result.conflicts.map((c) => (
                <p
                  key={`${c.itemId}-${c.kind}`}
                  className="text-sm"
                  style={{ color: "var(--error)" }}
                >
                  {c.message}
                </p>
              ))}
              {result.capacityWarnings.map((w) => (
                <p key={w} className="text-sm">
                  {w}
                </p>
              ))}
            </div>
          ) : (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              No schedule calculated yet.
            </p>
          )}
        </>
      )}
    </section>
  );
}
