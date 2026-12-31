"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RoadmapApprovalRequestDto,
  RoadmapBaselineDiff,
  RoadmapBaselineDto,
  RoadmapDto,
  RoadmapLifecycleStatus,
} from "@onesource/shared";
import {
  createRoadmapApprovalRequest,
  createRoadmapBaseline,
  decideRoadmapApprovalRequest,
  diffRoadmapBaseline,
  listRoadmapApprovalRequests,
  listRoadmapBaselines,
  restoreRoadmapBaseline,
  transitionRoadmapLifecycle,
} from "@/lib/api/roadmaps";

const LIFECYCLES: RoadmapLifecycleStatus[] = [
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "ACTIVE",
  "SUPERSEDED",
  "ARCHIVED",
];

/**
 * Stage 3.9.18 lifecycle panel: status transitions (validated
 * server-side), approval requests with decide actions, immutable
 * named baselines with field-level diff + copy-forward restore.
 */
export function RoadmapsLifecyclePanel(props: {
  roadmapId: string | null;
  roadmap: RoadmapDto | null;
  onChanged: () => void | Promise<void>;
}) {
  const { roadmapId, roadmap, onChanged } = props;
  const [baselines, setBaselines] = useState<RoadmapBaselineDto[]>([]);
  const [approvals, setApprovals] = useState<RoadmapApprovalRequestDto[]>([]);
  const [action, setAction] = useState<RoadmapLifecycleStatus>("IN_REVIEW");
  const [baselineName, setBaselineName] = useState("");
  const [diffs, setDiffs] = useState<Record<string, RoadmapBaselineDiff>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!roadmapId) {
      setBaselines([]);
      setApprovals([]);
      return;
    }
    try {
      setBaselines(await listRoadmapBaselines(roadmapId));
    } catch {
      setBaselines([]);
    }
    try {
      setApprovals(await listRoadmapApprovalRequests(roadmapId));
    } catch {
      setApprovals([]);
    }
  }, [roadmapId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!roadmapId) return null;

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      await load();
      await onChanged();
      if (ok) setMessage(ok);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Roadmap lifecycle"
      style={{
        borderTop: "1px solid var(--outline-variant)",
        padding: "12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <h3 style={{ margin: 0, fontSize: 14 }}>Lifecycle, approval & baselines</h3>
      {error ? (
        <p role="alert" style={{ color: "var(--danger, #c00)", margin: 0, fontSize: 12 }}>
          {error}
        </p>
      ) : null}
      {message ? <p style={{ margin: 0, fontSize: 12 }}>{message}</p> : null}

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 12 }}>
          Status: <strong>{roadmap?.lifecycleStatus ?? "—"}</strong>
        </span>
        <label style={{ fontSize: 12 }}>
          Transition to{" "}
          <select
            aria-label="Lifecycle transition target"
            value={action}
            onChange={(e) => setAction(e.target.value as RoadmapLifecycleStatus)}
          >
            {LIFECYCLES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || !roadmap}
          onClick={() =>
            void run(async () => {
              if (!roadmap) return;
              await transitionRoadmapLifecycle(roadmapId, {
                action,
                expectedVersion: roadmap.version,
              });
            }, `Lifecycle transitioned to ${action}.`)
          }
        >
          Apply transition
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <strong style={{ fontSize: 12 }}>Approval requests</strong>
        <div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await createRoadmapApprovalRequest(roadmapId, {});
              }, "Approval requested.")
            }
          >
            Request approval
          </button>
        </div>
        {approvals.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: "var(--on-surface-variant)" }}>
            No approval requests yet.
          </p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
            {approvals.map((a) => (
              <li key={a.id}>
                {a.status} · requested {a.createdAt.slice(0, 10)}
                {a.status === "PENDING" ? (
                  <>
                    {" "}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await decideRoadmapApprovalRequest(roadmapId, a.id, {
                            decision: "APPROVED",
                          });
                        }, "Request approved.")
                      }
                    >
                      Approve
                    </button>{" "}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await decideRoadmapApprovalRequest(roadmapId, a.id, {
                            decision: "REJECTED",
                          });
                        }, "Request rejected.")
                      }
                    >
                      Reject
                    </button>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <strong style={{ fontSize: 12 }}>Baselines</strong>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ fontSize: 12 }}>
            Name{" "}
            <input
              aria-label="Baseline name"
              value={baselineName}
              onChange={(e) => setBaselineName(e.target.value)}
              placeholder="MVP Roadmap Baseline v1.0"
              size={32}
            />
          </label>
          <button
            type="button"
            disabled={busy || !baselineName.trim()}
            onClick={() =>
              void run(async () => {
                await createRoadmapBaseline(roadmapId, { name: baselineName.trim() });
                setBaselineName("");
              }, "Baseline created.")
            }
          >
            Create baseline
          </button>
        </div>
        {baselines.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: "var(--on-surface-variant)" }}>
            No baselines yet.
          </p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
            {baselines.map((b) => {
              const diff = diffs[b.id];
              return (
                <li key={b.id}>
                  <strong>{b.name}</strong> · {b.status} · {b.itemCount} items{" "}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const diff = await diffRoadmapBaseline(roadmapId, b.id);
                        setDiffs((prev) => ({ ...prev, [b.id]: diff }));
                      })
                    }
                  >
                    Diff
                  </button>{" "}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const out = await restoreRoadmapBaseline(roadmapId, b.id);
                        setMessage(
                          `Restored "${b.name}": ${out.updatedItems} updated, ${out.createdItems} created, ${out.cancelledItems} cancelled.`,
                        );
                      })
                    }
                  >
                    Restore
                  </button>
                  {diff ? (
                    <span>
                      {" "}
                      — diff: {diff.added.length} added, {diff.removed.length} removed,{" "}
                      {diff.changed.length} changed
                      {diff.changed.length > 0
                        ? ` (${diff.changed.map((c) => c.title).join(", ")})`
                        : ""}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
