"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  CapacityPlanDto,
  RoadmapItemDto,
  RoadmapRiskDto,
  RoadmapRiskStatus,
} from "@onesource/shared";
import {
  detectRoadmapRisks,
  listCapacityPlans,
  listRoadmapRisks,
  updateRoadmapRisk,
} from "@/lib/api/roadmaps";

/**
 * Stage 3.9.14 risk panel: run deterministic detection, grouped review
 * by severity, and per-risk status/owner/mitigation review actions.
 */
export function RoadmapsRiskPanel(props: {
  roadmapId: string | null;
  projectId: string;
  items: RoadmapItemDto[];
}) {
  const { roadmapId, projectId, items } = props;
  const [risks, setRisks] = useState<RoadmapRiskDto[]>([]);
  const [plans, setPlans] = useState<CapacityPlanDto[]>([]);
  const [planId, setPlanId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { ownerId: string; mitigation: string }>>({});

  const titleById = new Map(items.map((i) => [i.id, i.title]));

  const load = useCallback(async () => {
    if (!roadmapId) {
      setRisks([]);
      return;
    }
    try {
      setRisks(await listRoadmapRisks(roadmapId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load risks");
    }
  }, [roadmapId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!projectId) return;
    void listCapacityPlans(projectId)
      .then(setPlans)
      .catch(() => setPlans([]));
  }, [projectId]);

  async function runDetect() {
    if (!roadmapId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const found = await detectRoadmapRisks(roadmapId, {
        capacityPlanId: planId || undefined,
      });
      setRisks(found);
      setMessage(`Detected ${found.length} risk(s).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Risk detection failed");
    } finally {
      setBusy(false);
    }
  }

  async function applyStatus(risk: RoadmapRiskDto, status: RoadmapRiskStatus) {
    if (!roadmapId) return;
    setError(null);
    try {
      const updated = await updateRoadmapRisk(roadmapId, risk.id, { status });
      setRisks((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update risk");
    }
  }

  async function applyReview(risk: RoadmapRiskDto) {
    if (!roadmapId) return;
    const draft = drafts[risk.id];
    setError(null);
    try {
      const updated = await updateRoadmapRisk(roadmapId, risk.id, {
        ownerId: draft?.ownerId?.trim() ? draft.ownerId.trim() : null,
        mitigation: draft?.mitigation?.trim() ? draft.mitigation.trim() : null,
      });
      setRisks((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setMessage(`Risk updated: ${updated.title}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update risk");
    }
  }

  if (!roadmapId) return null;

  const grouped: Array<[string, RoadmapRiskDto[]]> = (["HIGH", "MEDIUM", "LOW"] as const).map(
    (sev) => [sev, risks.filter((r) => r.severity === sev)],
  );

  return (
    <section
      aria-label="Roadmap risks"
      style={{
        borderTop: "1px solid var(--outline-variant)",
        padding: "12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h3 style={{ margin: 0, fontSize: 14 }}>Risks</h3>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12 }}>
          Capacity plan{" "}
          <select
            aria-label="Capacity plan for risk detection"
            value={planId}
            onChange={(e) => setPlanId(e.target.value)}
          >
            <option value="">None</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void runDetect()} disabled={busy}>
          {busy ? "Detecting…" : "Detect risks"}
        </button>
      </div>
      {error ? (
        <p role="alert" style={{ color: "var(--danger, #c00)", margin: 0, fontSize: 12 }}>
          {error}
        </p>
      ) : null}
      {message ? <p style={{ margin: 0, fontSize: 12 }}>{message}</p> : null}
      {risks.length === 0 ? (
        <p style={{ margin: 0, fontSize: 12, color: "var(--on-surface-variant)" }}>
          No risks detected yet. Run detection to analyze dependencies, schedule, capacity, and
          requirement links.
        </p>
      ) : null}
      {grouped.map(([sev, group]) =>
        group.length === 0 ? null : (
          <div key={sev} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h4 style={{ margin: "4px 0 0", fontSize: 12 }}>
              {sev} ({group.length})
            </h4>
            {group.map((risk) => {
              const draft = drafts[risk.id] ?? {
                ownerId: risk.ownerId ?? "",
                mitigation: risk.mitigation ?? "",
              };
              const evidenceTitles = risk.evidenceItemIds
                .map((id) => titleById.get(id) ?? id)
                .slice(0, 6);
              return (
                <article
                  key={risk.id}
                  style={{
                    border: "1px solid var(--outline-variant)",
                    borderRadius: 6,
                    padding: "8px 10px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <strong style={{ fontSize: 13 }}>{risk.title}</strong>
                  <span style={{ fontSize: 12, color: "var(--on-surface-variant)" }}>
                    {risk.category} · seen ×{risk.occurrenceCount} · {risk.status}
                  </span>
                  <span style={{ fontSize: 12 }}>{risk.message}</span>
                  {evidenceTitles.length > 0 ? (
                    <span style={{ fontSize: 12 }}>Evidence: {evidenceTitles.join(", ")}</span>
                  ) : null}
                  {risk.evidenceRequirementIds.length > 0 ? (
                    <span style={{ fontSize: 12 }}>
                      Requirements: {risk.evidenceRequirementIds.join(", ")}
                    </span>
                  ) : null}
                  {risk.mitigation ? (
                    <span style={{ fontSize: 12 }}>
                      <em>Mitigation:</em> {risk.mitigation}
                    </span>
                  ) : null}
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <label style={{ fontSize: 12 }}>
                      Status{" "}
                      <select
                        aria-label={`Status for ${risk.title}`}
                        value={risk.status}
                        onChange={(e) =>
                          void applyStatus(risk, e.target.value as RoadmapRiskStatus)
                        }
                      >
                        {(["OPEN", "ACKNOWLEDGED", "MITIGATED", "ACCEPTED"] as const).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={{ fontSize: 12 }}>
                      Owner{" "}
                      <input
                        aria-label={`Owner for ${risk.title}`}
                        value={draft.ownerId}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [risk.id]: { ...draft, ownerId: e.target.value },
                          }))
                        }
                        placeholder="user id"
                      />
                    </label>
                    <label style={{ fontSize: 12 }}>
                      Mitigation{" "}
                      <input
                        aria-label={`Mitigation for ${risk.title}`}
                        value={draft.mitigation}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [risk.id]: { ...draft, mitigation: e.target.value },
                          }))
                        }
                        placeholder="mitigation plan"
                      />
                    </label>
                    <button type="button" onClick={() => void applyReview(risk)}>
                      Apply review
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ),
      )}
    </section>
  );
}
