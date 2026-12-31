"use client";

import { useCallback, useEffect, useState } from "react";
import type { RequirementDto, RequirementEvidenceItem, TraceabilityRow } from "@onesource/shared";
import {
  attachEvidence,
  getTraceability,
  listEvidence,
  removeEvidence,
} from "@/lib/api/requirements";

const VERIFICATIONS = ["UNVERIFIED", "SUPPORTED", "CONTRADICTED", "STALE"] as const;

interface Props {
  projectId: string;
  requirement: RequirementDto | null;
  refreshKey: string;
}

/**
 * Stage 3.8.12 evidence & traceability: per-requirement evidence (existing
 * SourceReference rows) plus the project traceability matrix. Missing links
 * are shown, never fabricated.
 */
export function RequirementsTraceabilityPanel({ projectId, requirement, refreshKey }: Props) {
  const [rows, setRows] = useState<TraceabilityRow[]>([]);
  const [evidence, setEvidence] = useState<RequirementEvidenceItem[]>([]);
  const [location, setLocation] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [verification, setVerification] = useState<string>("UNVERIFIED");
  const [error, setError] = useState<string | null>(null);

  const reloadMatrix = useCallback(async () => {
    try {
      setRows(await getTraceability(projectId));
    } catch {
      setRows([]);
    }
  }, [projectId]);

  const reloadEvidence = useCallback(async () => {
    if (!requirement) {
      setEvidence([]);
      return;
    }
    try {
      setEvidence(await listEvidence(requirement.id));
    } catch {
      setEvidence([]);
    }
  }, [requirement]);

  useEffect(() => {
    void reloadMatrix();
  }, [reloadMatrix, refreshKey]);

  useEffect(() => {
    void reloadEvidence();
  }, [reloadEvidence]);

  async function attach() {
    if (!requirement || !location.trim()) return;
    setError(null);
    try {
      await attachEvidence(requirement.id, {
        sourceLocation: location.trim(),
        excerpt: excerpt.trim() || undefined,
        verificationStatus: verification as (typeof VERIFICATIONS)[number],
      });
      setLocation("");
      setExcerpt("");
      await reloadEvidence();
      await reloadMatrix();
    } catch {
      setError("Could not attach evidence (SUPPORTED needs an excerpt).");
    }
  }

  async function remove(refId: string) {
    if (!requirement) return;
    setError(null);
    try {
      await removeEvidence(requirement.id, refId);
      await reloadEvidence();
      await reloadMatrix();
    } catch {
      setError("Could not remove the evidence. Try again.");
    }
  }

  return (
    <div aria-label="Traceability matrix" className="flex flex-col gap-3 border-t pt-3">
      <h3 className="text-sm font-semibold">Traceability</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-on-surface-variant">No requirements to trace yet.</p>
      ) : (
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-on-surface-variant">
              <th className="py-1 pr-2 font-medium">Requirement</th>
              <th className="py-1 pr-2 font-medium">Evidence</th>
              <th className="py-1 pr-2 font-medium">Decisions</th>
              <th className="py-1 pr-2 font-medium">Tasks</th>
              <th className="py-1 pr-2 font-medium">Verification</th>
              <th className="py-1 font-medium">Missing</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.requirementId} className="border-t">
                <td className="py-1 pr-2">
                  {r.key} {r.title}
                </td>
                <td className="py-1 pr-2">{r.evidenceCount}</td>
                <td className="py-1 pr-2">{r.decisionLinks}</td>
                <td className="py-1 pr-2">{r.taskLinks}</td>
                <td className="py-1 pr-2">{r.verification}</td>
                <td className="py-1">{r.missingLinks.join(", ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div aria-label="Requirement evidence" className="flex flex-col gap-2">
        <h4 className="text-xs font-semibold">Evidence for selected requirement</h4>
        {error ? (
          <p role="alert" className="text-xs text-error">
            {error}
          </p>
        ) : null}
        {!requirement ? (
          <p className="text-xs text-on-surface-variant">
            Select a requirement to manage its evidence.
          </p>
        ) : (
          <>
            {evidence.length === 0 ? (
              <p className="text-xs text-on-surface-variant">No evidence attached yet.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {evidence.map((e) => (
                  <li key={e.id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1">
                      {e.sourceLocation}
                      <span className="text-xs text-on-surface-variant">
                        {" "}
                        · {e.verificationStatus}
                      </span>
                      {e.excerpt ? (
                        <span className="block text-xs text-on-surface-variant">“{e.excerpt}”</span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      className="rounded border px-1.5 text-xs"
                      aria-label={`Remove evidence ${e.sourceLocation}`}
                      onClick={() => void remove(e.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-on-surface-variant" htmlFor="ev-location">
                  Evidence source location
                </label>
                <input
                  id="ev-location"
                  className="rounded border px-2 py-1 text-sm"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Interview #12"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-on-surface-variant" htmlFor="ev-excerpt">
                  Evidence excerpt
                </label>
                <input
                  id="ev-excerpt"
                  className="rounded border px-2 py-1 text-sm"
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="Quote or summary"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-on-surface-variant" htmlFor="ev-verification">
                  Evidence verification
                </label>
                <select
                  id="ev-verification"
                  className="rounded border px-2 py-1 text-sm"
                  value={verification}
                  onChange={(e) => setVerification(e.target.value)}
                >
                  {VERIFICATIONS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="rounded border px-3 py-1.5 text-sm"
                onClick={() => void attach()}
              >
                Attach evidence
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
