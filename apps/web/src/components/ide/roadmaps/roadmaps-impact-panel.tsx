"use client";

import { useEffect, useState } from "react";
import type { RoadmapImpactReport, RoadmapLinkTarget } from "@onesource/shared";
import { listRoadmapLinkTargets, previewRoadmapImpact } from "@/lib/api/roadmaps";

/**
 * Stage 3.9.17 impact panel: pick a requirement and preview what its
 * change would affect (linked items, milestones, stale links,
 * schedule delta, suggestions). Computed-only — nothing is applied.
 */
export function RoadmapsImpactPanel(props: { roadmapId: string | null; projectId: string }) {
  const { roadmapId, projectId } = props;
  const [requirements, setRequirements] = useState<RoadmapLinkTarget[]>([]);
  const [requirementId, setRequirementId] = useState("");
  const [report, setReport] = useState<RoadmapImpactReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    void listRoadmapLinkTargets(projectId)
      .then((targets) => setRequirements(targets.filter((t) => t.type === "REQUIREMENT")))
      .catch(() => setRequirements([]));
  }, [projectId]);

  if (!roadmapId) return null;

  async function analyze() {
    if (!roadmapId || !requirementId) return;
    setBusy(true);
    setError(null);
    try {
      setReport(await previewRoadmapImpact(roadmapId, { requirementIds: [requirementId] }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impact analysis failed");
    } finally {
      setBusy(false);
    }
  }

  const impact = report?.roadmaps[0] ?? null;

  return (
    <section
      aria-label="Roadmap impact"
      style={{
        borderTop: "1px solid var(--outline-variant)",
        padding: "12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h3 style={{ margin: 0, fontSize: 14 }}>Requirement impact</h3>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12 }}>
          Requirement{" "}
          <select
            aria-label="Impact requirement"
            value={requirementId}
            onChange={(e) => setRequirementId(e.target.value)}
          >
            <option value="">Select requirement…</option>
            {requirements.map((r) => (
              <option key={r.id} value={r.id}>
                {r.key ? `${r.key} · ` : ""}
                {r.title}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void analyze()} disabled={busy || !requirementId}>
          {busy ? "Analyzing…" : "Analyze impact"}
        </button>
      </div>
      {error ? (
        <p role="alert" style={{ color: "var(--danger, #c00)", margin: 0, fontSize: 12 }}>
          {error}
        </p>
      ) : null}
      {impact ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
          <p style={{ margin: 0 }}>
            Affected items:{" "}
            {impact.affectedItems.length > 0
              ? impact.affectedItems.map((i) => i.title).join(", ")
              : "none"}
          </p>
          <p style={{ margin: 0 }}>
            Affected milestones:{" "}
            {impact.affectedMilestones.length > 0
              ? impact.affectedMilestones.map((m) => m.title).join(", ")
              : "none"}
          </p>
          <p style={{ margin: 0 }}>
            Finish: {impact.finishDate ?? "—"} (without linked items:{" "}
            {impact.finishWithoutLinkedItems ?? "—"}
            {impact.finishShiftWorkingDays !== null
              ? `, shift ${impact.finishShiftWorkingDays} working days`
              : ""}
            )
          </p>
          <p style={{ margin: 0 }}>Stale links: {impact.staleLinks.length}</p>
          {report && report.suggestions.length > 0 ? (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {report.suggestions.map((s, idx) => (
                <li key={idx}>
                  <strong>{s.type}</strong>: {s.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
