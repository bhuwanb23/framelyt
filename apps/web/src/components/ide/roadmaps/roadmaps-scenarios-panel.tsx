"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RoadmapItemDto,
  RoadmapScenarioAssumptions,
  RoadmapScenarioDto,
  RoadmapScenarioExplanation,
  SimulateRoadmapScenarioOutput,
} from "@onesource/shared";
import {
  adoptRoadmapScenario,
  createRoadmapScenario,
  explainRoadmapScenario,
  listRoadmapScenarios,
  simulateRoadmapScenario,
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
 * Stage 3.9.13 scenario panel: edit assumptions (capacity %, scope
 * exclusions, per-item delays), simulate against the baseline without
 * writing, save scenario clones, adopt as a new roadmap copy, and ask
 * AI to explain the computed deltas.
 */
export function RoadmapsScenariosPanel({
  roadmapId,
  items,
}: {
  roadmapId: string | null;
  items: RoadmapItemDto[];
}) {
  const [scenarios, setScenarios] = useState<RoadmapScenarioDto[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [capacityPct, setCapacityPct] = useState("");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [delays, setDelays] = useState<Record<string, string>>({});
  const [simResult, setSimResult] = useState<SimulateRoadmapScenarioOutput | null>(null);
  const [explanation, setExplanation] = useState<RoadmapScenarioExplanation | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadScenarios = useCallback(async () => {
    if (!roadmapId) return;
    try {
      setScenarios(await listRoadmapScenarios(roadmapId));
    } catch {
      setScenarios([]);
    }
  }, [roadmapId]);

  useEffect(() => {
    void loadScenarios();
    setSelectedId("");
    setSimResult(null);
    setExplanation(null);
  }, [loadScenarios]);

  const buildAssumptions = (): RoadmapScenarioAssumptions => {
    const pct = Number(capacityPct);
    return {
      startDate: startDate || undefined,
      capacityChangePercent: capacityPct.trim() !== "" && Number.isFinite(pct) ? pct : undefined,
      excludeItemIds: [...excluded],
      delays: Object.entries(delays)
        .map(([itemId, raw]) => ({ itemId, extraWorkingDays: Number(raw) }))
        .filter((d) => Number.isFinite(d.extraWorkingDays) && d.extraWorkingDays > 0)
        .map((d) => ({ itemId: d.itemId, extraWorkingDays: Math.floor(d.extraWorkingDays) })),
      milestoneTargetOverrides: [],
      addedItems: [],
    };
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scenario action failed");
    } finally {
      setBusy(false);
    }
  };

  const selected = scenarios.find((s) => s.id === selectedId) ?? null;
  const deltas = simResult?.deltas;

  return (
    <section
      aria-label="Roadmap scenarios"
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
      <h4 className="text-sm font-semibold">Scenarios</h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}
      {!roadmapId ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Select a roadmap to simulate scenarios.
        </p>
      ) : (
        <>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Scenario name
            <input
              aria-label="Scenario name"
              style={inputStyle}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Scenario start date
            <input
              aria-label="Scenario start date"
              type="date"
              style={inputStyle}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Capacity change percent
            <input
              aria-label="Capacity change percent"
              type="number"
              style={inputStyle}
              value={capacityPct}
              onChange={(e) => setCapacityPct(e.target.value)}
              placeholder="e.g. -25"
            />
          </label>

          <h5 className="text-sm font-semibold">Scope and delays</h5>
          {items.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              No items yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {items.map((item) => (
                <li key={item.id} className="flex gap-2" style={{ alignItems: "center" }}>
                  <label className="flex gap-2 text-sm" style={{ alignItems: "center" }}>
                    <input
                      aria-label={`Exclude ${item.title}`}
                      type="checkbox"
                      checked={excluded.has(item.id)}
                      onChange={(e) =>
                        setExcluded((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(item.id);
                          else next.delete(item.id);
                          return next;
                        })
                      }
                    />
                    {item.title}
                  </label>
                  <input
                    aria-label={`Delay days ${item.title}`}
                    type="number"
                    style={{ ...inputStyle, width: 70 }}
                    value={delays[item.id] ?? ""}
                    onChange={(e) => setDelays((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="delay"
                  />
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                setSimResult(
                  await simulateRoadmapScenario(roadmapId, { assumptions: buildAssumptions() }),
                );
              })
            }
          >
            Simulate scenario
          </button>
          {deltas ? (
            <div className="flex flex-col gap-1">
              <p className="text-sm">
                Baseline finish {deltas.baselineFinish ?? "—"} → Scenario finish{" "}
                {deltas.scenarioFinish ?? "—"} ({deltas.finishShiftWorkingDays >= 0 ? "+" : ""}
                {deltas.finishShiftWorkingDays}d)
              </p>
              {deltas.delayedMilestones.map((m) => (
                <p key={m.itemId} className="text-sm">
                  Delayed milestone: {m.title} {m.baselineFinish} → {m.scenarioFinish}
                </p>
              ))}
            </div>
          ) : null}

          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy || !name.trim()}
            onClick={() =>
              void run(async () => {
                const created = await createRoadmapScenario(roadmapId, {
                  name: name.trim(),
                  assumptions: buildAssumptions(),
                });
                await loadScenarios();
                setSelectedId(created.id);
                setMessage(`Saved scenario "${created.name}"`);
              })
            }
          >
            Save scenario
          </button>

          <h5 className="text-sm font-semibold">Saved scenarios</h5>
          {scenarios.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              No scenarios yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {scenarios.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="text-sm font-semibold"
                    aria-pressed={selectedId === s.id}
                    onClick={() => {
                      setSelectedId(s.id);
                      setExplanation(null);
                    }}
                  >
                    {s.name}
                  </button>
                  {s.summary ? (
                    <span className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                      {" "}
                      · finish {s.summary.finishDate ?? "—"} · {s.summary.delayedMilestoneCount}{" "}
                      delayed milestone(s)
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy || !selectedId}
            onClick={() =>
              void run(async () => {
                setExplanation(await explainRoadmapScenario(roadmapId, selectedId));
              })
            }
          >
            Explain scenario (AI)
          </button>
          {explanation ? (
            <div className="flex flex-col gap-1">
              <p className="text-sm">{explanation.summary}</p>
              {explanation.tradeoffs.map((t) => (
                <p key={t} className="text-sm">
                  Trade-off: {t}
                </p>
              ))}
              {explanation.risks.map((r) => (
                <p key={r} className="text-sm">
                  Risk: {r}
                </p>
              ))}
            </div>
          ) : null}

          <button
            type="button"
            className="text-sm font-semibold"
            disabled={busy || !selectedId}
            onClick={() =>
              void run(async () => {
                const created = await adoptRoadmapScenario(roadmapId, selectedId, {});
                setMessage(`Adopted scenario as "${created.title}"`);
              })
            }
          >
            Adopt scenario
          </button>
          {selected ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              Selected: {selected.name}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
