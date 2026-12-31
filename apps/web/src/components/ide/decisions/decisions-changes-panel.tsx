"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CHANGE_REQUEST_TRANSITIONS,
  type ChangeRequestDto,
  type ChangeRequestStatus,
  type ChangeApplicationDto,
  type ProposalResult,
  type DecisionDto,
  type ImpactAnalysisReport,
  type ImpactLevel,
} from "@onesource/shared";
import {
  analyzeChangeImpact,
  applyChangeRequest,
  createChangeRequest,
  generateChangeOperations,
  getChangeImpactReport,
  listChangeApplications,
  listChangeRequests,
  retryChangeApplication,
  transitionChangeRequest,
} from "../../../lib/api/decisions";

/**
 * Stage 3.11.12 change requests panel: create drafts, track the
 * lifecycle (submit → analyze → review → approve/reject …) with
 * guarded transitions. Operations are recorded, never applied
 * (application arrives in 3.11.13+).
 */

const NEXT_LABELS: Record<ChangeRequestStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submit",
  ANALYZING: "Analyze",
  READY_FOR_REVIEW: "Ready for review",
  APPROVED: "Approve",
  REJECTED: "Reject",
  APPLYING: "Apply",
  APPLIED: "Mark applied",
  FAILED: "Mark failed",
  CANCELLED: "Cancel",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  background: "transparent",
  color: "inherit",
  fontSize: 14,
  width: "100%",
};

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "2px 8px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const boxStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: 10,
  display: "flex",
  flexDirection: "column",
  gap: 6,
};

export function DecisionsChangesPanel({
  projectId,
  decision,
}: {
  projectId: string;
  decision: DecisionDto | null;
}) {
  const [requests, setRequests] = useState<ChangeRequestDto[]>([]);
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ImpactAnalysisReport | null>(null);
  const [reportForId, setReportForId] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ProposalResult | null>(null);
  const [application, setApplication] = useState<ChangeApplicationDto | null>(null);
  const idemKeys = useRef<Record<string, string>>({});

  const idemKeyFor = (crId: string) => {
    if (!idemKeys.current[crId]) idemKeys.current[crId] = `apply-${crId}-${Date.now()}`;
    return idemKeys.current[crId]!;
  };

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      setRequests(await listChangeRequests(projectId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load change requests");
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!projectId || !title.trim() || !reason.trim()) return;
    try {
      await createChangeRequest(projectId, {
        title: title.trim(),
        reason: reason.trim(),
        initiatingDecisionId: decision?.id ?? null,
      });
      setTitle("");
      setReason("");
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create change request");
    }
  };

  const analyze = async (req: ChangeRequestDto) => {
    try {
      const result = await analyzeChangeImpact(req.id);
      setReport(result);
      setReportForId(req.id);
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impact analysis failed");
    }
  };

  const showReport = async (req: ChangeRequestDto) => {
    try {
      setReport(await getChangeImpactReport(req.id));
      setReportForId(req.id);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No impact report yet — run Analyze impact first");
    }
  };

  const generateOps = async (req: ChangeRequestDto) => {
    try {
      setProposal(await generateChangeOperations(req.id));
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operation generation failed");
    }
  };

  const applyCr = async (req: ChangeRequestDto) => {
    try {
      setApplication(await applyChangeRequest(req.id, idemKeyFor(req.id)));
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Apply failed");
    }
  };

  const showApplication = async (req: ChangeRequestDto) => {
    try {
      const rows = await listChangeApplications(req.id);
      setApplication(rows[0] ?? null);
      setError(rows.length === 0 ? "No applications yet — approve then apply" : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load application");
    }
  };

  const retryApplication = async () => {
    if (!application) return;
    try {
      setApplication(
        await retryChangeApplication(application.id, idemKeyFor(application.changeRequestId)),
      );
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed");
    }
  };

  const transition = async (req: ChangeRequestDto, action: ChangeRequestStatus) => {
    try {
      await transitionChangeRequest(req.id, { action, expectedVersion: req.version });
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transition failed");
    }
  };

  return (
    <section
      aria-label="Change requests"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        Change requests
      </h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)", margin: 0 }}>
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1" style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2">
            <span className="text-sm">
              {r.changeKey ?? "CHG-?"} · {r.title} · {r.status} · v{r.version}
            </span>
            {(CHANGE_REQUEST_TRANSITIONS[r.status] ?? []).map((action) => (
              <button
                key={action}
                type="button"
                style={btnStyle}
                onClick={() => void transition(r, action)}
              >
                {NEXT_LABELS[action]}
              </button>
            ))}
            <button type="button" style={btnStyle} onClick={() => void analyze(r)}>
              Analyze impact
            </button>
            <button type="button" style={btnStyle} onClick={() => void showReport(r)}>
              Impact report
            </button>
            <button type="button" style={btnStyle} onClick={() => void generateOps(r)}>
              Generate operations
            </button>
            {r.status === "APPROVED" ? (
              <button type="button" style={btnStyle} onClick={() => void applyCr(r)}>
                Apply
              </button>
            ) : null}
            <button type="button" style={btnStyle} onClick={() => void showApplication(r)}>
              Application
            </button>
          </li>
        ))}
      </ul>
      {proposal ? (
        <div style={boxStyle}>
          <p className="text-sm font-semibold" style={{ margin: 0 }}>
            AI proposal — {proposal.operations.length} operation(s) drafted
          </p>
          <ul className="flex flex-col gap-1" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {proposal.operations.map((op, i) => (
              <li key={i} className="text-sm">
                {op.kind} · {op.summary}
                {op.payload?.requiresApproval === true
                  ? " · requires approval (protected target)"
                  : ""}
              </li>
            ))}
          </ul>
          {proposal.droppedTargetIds.length > 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
              Dropped unknown targets: {proposal.droppedTargetIds.length}
            </p>
          ) : null}
        </div>
      ) : null}
      {report && reportForId ? (
        <div style={boxStyle}>
          <p className="text-sm font-semibold" style={{ margin: 0 }}>
            Impact report —{" "}
            {requests.find((r) => r.id === reportForId)?.changeKey ?? "change request"}
          </p>
          {(["CONFIRMED", "DIRECT", "INDIRECT", "POTENTIAL", "UNRESOLVED"] as ImpactLevel[]).map(
            (level) => {
              const rows = report.nodes.filter((n) => n.level === level);
              if (rows.length === 0) return null;
              return (
                <div key={level}>
                  <p className="text-sm font-semibold" style={{ margin: "4px 0" }}>
                    {level} ({rows.length})
                  </p>
                  <ul
                    className="flex flex-col gap-1"
                    style={{ margin: 0, padding: 0, listStyle: "none" }}
                  >
                    {rows.map((n) => (
                      <li key={n.entityId} className="text-sm">
                        {n.entityType ?? "—"} · {n.title ?? n.entityId} · depth {n.depth}
                        {n.viaType ? ` · via ${n.viaType}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            },
          )}
          {report.conflicts.length > 0 ? (
            <p className="text-sm" style={{ color: "#b91c1c", margin: 0 }}>
              Conflicts: {report.conflicts.map((c) => `${c.viaType} → ${c.entityId}`).join("; ")}
            </p>
          ) : null}
          {report.nodes.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
              No affected artifacts found in the recorded graph.
            </p>
          ) : null}
        </div>
      ) : null}
      {application ? (
        <div style={boxStyle}>
          <p className="text-sm font-semibold" style={{ margin: 0 }}>
            Application — {application.status} · checkpoint {application.checkpointIndex}/
            {application.totalOperations}
          </p>
          <ul className="flex flex-col gap-1" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {application.results.map((r) => (
              <li key={r.id} className="text-sm">
                {r.kind} · {r.status}
                {r.detail ? ` — ${r.detail}` : ""}
              </li>
            ))}
          </ul>
          {application.status === "PARTIALLY_APPLIED" ? (
            <button type="button" style={btnStyle} onClick={() => void retryApplication()}>
              Retry failed operations
            </button>
          ) : null}
        </div>
      ) : null}
      {requests.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
          No change requests yet.
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <input
          aria-label="Change request title"
          style={inputStyle}
          placeholder="Change request title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          aria-label="Change request reason"
          style={inputStyle}
          placeholder="Reason for change"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button
          type="button"
          disabled={!title.trim() || !reason.trim()}
          onClick={() => void create()}
          style={{
            ...btnStyle,
            alignSelf: "flex-start",
            fontSize: 14,
            opacity: title.trim() && reason.trim() ? 1 : 0.55,
          }}
        >
          Create change request
        </button>
      </div>
    </section>
  );
}
