"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  ChangeRequestDto,
  ChangeSimulationDto,
  RoadmapDto,
  RoadmapItemDto,
} from "@onesource/shared";
import { listChangeRequests, simulateChange } from "../../../lib/api/decisions";
import { listProjectRoadmaps, listRoadmapItems } from "../../../lib/api/roadmaps";

/**
 * Stage 3.11.15 simulation panel: pick a change request, roadmap,
 * and item; replay a hypothetical delay/removal on an isolated
 * clone and compare schedule deltas. Canonical state is never
 * touched (server asserts via fingerprint).
 */

const panelStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};
const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 13,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
  alignSelf: "flex-start",
};
const selectStyle: React.CSSProperties = { ...btnStyle, alignSelf: "auto" };
const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  width: 90,
  background: "transparent",
  color: "inherit",
};

export function DecisionsSimulationPanel({ projectId }: { projectId: string | null }) {
  const [requests, setRequests] = useState<ChangeRequestDto[]>([]);
  const [roadmaps, setRoadmaps] = useState<RoadmapDto[]>([]);
  const [items, setItems] = useState<RoadmapItemDto[]>([]);
  const [crId, setCrId] = useState("");
  const [roadmapId, setRoadmapId] = useState("");
  const [itemId, setItemId] = useState("");
  const [kind, setKind] = useState<"DELAY" | "REMOVE_ITEMS">("DELAY");
  const [days, setDays] = useState("30");
  const [result, setResult] = useState<ChangeSimulationDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    void listChangeRequests(projectId)
      .then((rows) => {
        setRequests(rows);
        setCrId((prev) => prev || rows[0]?.id || "");
      })
      .catch(() => setRequests([]));
    void listProjectRoadmaps(projectId)
      .then((rows) => {
        setRoadmaps(rows);
        setRoadmapId((prev) => prev || rows[0]?.id || "");
      })
      .catch(() => setRoadmaps([]));
  }, [projectId]);

  useEffect(() => {
    if (!roadmapId) {
      setItems([]);
      return;
    }
    void listRoadmapItems(roadmapId)
      .then((rows) => {
        setItems(rows);
        setItemId((prev) => prev || rows[0]?.id || "");
      })
      .catch(() => setItems([]));
  }, [roadmapId]);

  const run = useCallback(async () => {
    if (!crId || !roadmapId || !itemId) {
      setError("Pick a change request, roadmap, and item to simulate");
      return;
    }
    const parsedDays = Number.parseInt(days, 10);
    const assumptions =
      kind === "DELAY"
        ? {
            delays: [{ itemId, extraWorkingDays: Number.isFinite(parsedDays) ? parsedDays : 0 }],
            excludeItemIds: [],
          }
        : { delays: [], excludeItemIds: [itemId] };
    try {
      setResult(
        await simulateChange(crId, {
          roadmapId,
          kind,
          assumptions: assumptions as never,
        }),
      );
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Simulation failed");
    }
  }, [crId, roadmapId, itemId, kind, days]);

  return (
    <section style={panelStyle} aria-label="Change simulation">
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        Change simulation
      </h4>
      <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
        What-if over an isolated roadmap clone — canonical state is never modified.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Simulation change request"
          style={selectStyle}
          value={crId}
          onChange={(e) => setCrId(e.target.value)}
        >
          {requests.length === 0 ? <option value="">No change requests</option> : null}
          {requests.map((r) => (
            <option key={r.id} value={r.id}>
              {r.changeKey ?? "CHG-?"} · {r.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Simulation roadmap"
          style={selectStyle}
          value={roadmapId}
          onChange={(e) => {
            setRoadmapId(e.target.value);
            setItemId("");
          }}
        >
          {roadmaps.length === 0 ? <option value="">No roadmaps</option> : null}
          {roadmaps.map((rm) => (
            <option key={rm.id} value={rm.id}>
              {rm.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Simulation item"
          style={selectStyle}
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
        >
          {items.length === 0 ? <option value="">No items</option> : null}
          {items.map((it) => (
            <option key={it.id} value={it.id}>
              {it.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Simulation kind"
          style={selectStyle}
          value={kind}
          onChange={(e) => setKind(e.target.value as "DELAY" | "REMOVE_ITEMS")}
        >
          <option value="DELAY">Delay item</option>
          <option value="REMOVE_ITEMS">Remove item</option>
        </select>
        {kind === "DELAY" ? (
          <input
            aria-label="Delay working days"
            style={inputStyle}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        ) : null}
        <button type="button" style={btnStyle} onClick={() => void run()}>
          Run simulation
        </button>
      </div>
      {error ? (
        <p className="text-sm" role="alert" style={{ color: "#b91c1c", margin: 0 }}>
          {error}
        </p>
      ) : null}
      {result ? (
        <div
          style={{
            border: "1px solid var(--outline-variant)",
            borderRadius: 6,
            padding: 10,
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <p className="text-sm font-semibold" style={{ margin: 0 }}>
            Simulation — finish shifts by {result.output.deltas.finishShiftWorkingDays} working
            day(s)
          </p>
          <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
            Baseline finish {result.output.deltas.baselineFinish ?? "—"} → scenario finish{" "}
            {result.output.deltas.scenarioFinish ?? "—"} · delayed items:{" "}
            {result.output.deltas.delayedItemIds.length} · critical path changed:{" "}
            {result.output.deltas.criticalPathChanged ? "yes" : "no"} · canonical state unchanged:{" "}
            {result.canonicalUnchanged ? "yes" : "NO"}
          </p>
        </div>
      ) : null}
    </section>
  );
}
