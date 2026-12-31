"use client";

import { useCallback, useEffect, useState } from "react";
import type { DecisionDto } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { createDecision, getDecision, listDecisions } from "../../../lib/api/decisions";
import { DecisionsAssistantPanel } from "./decisions-assistant-panel";
import { DecisionsEvidencePanel } from "./decisions-evidence-panel";
import { DecisionsChangesPanel } from "./decisions-changes-panel";
import { DecisionsLinksPanel } from "./decisions-links-panel";
import { DecisionsCapturePanel } from "./decisions-capture-panel";
import { DecisionsDetectionPanel } from "./decisions-detection-panel";
import { DecisionsSimulationPanel } from "./decisions-simulation-panel";
import { DecisionsTimeTravelPanel } from "./decisions-timetravel-panel";
import { DecisionsDriftPanel } from "./decisions-drift-panel";
import { DecisionsAgentPanel } from "./decisions-agent-panel";
import { DecisionsCommentsPanel } from "./decisions-comments-panel";
import { DecisionsReportsPanel } from "./decisions-reports-panel";
import { DecisionsDetailPanel } from "./decisions-detail-panel";

/**
 * Stage 3.11.3: Decision Intelligence Studio shell — Explorer
 * (grouped register + create), Workbench (detail/edit/history),
 * AI Decision Assistant (actions arrive in 3.11.6–3.11.9).
 */

const panelStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 12,
  padding: 16,
  background: "var(--surface-container-lowest)",
  display: "flex",
  flexDirection: "column",
  gap: 8,
};
const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: "6px 8px",
  width: "100%",
  background: "var(--surface-container-lowest)",
  color: "inherit",
};
const btnStyle: React.CSSProperties = {
  border: "1px solid transparent",
  borderRadius: 8,
  padding: "6px 12px",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
  background: "var(--primary)",
  color: "var(--on-primary)",
  alignSelf: "flex-start",
};

function bucketOf(d: DecisionDto): string {
  if (d.status === "APPROVED") return "Active decisions";
  if (d.status === "SUPERSEDED" || d.status === "ARCHIVED") return "Superseded decisions";
  return "Pending decisions";
}

export function DecisionsWorkspace() {
  const ide = useIde();
  const projectId = ide.projectId;
  const [decisions, setDecisions] = useState<DecisionDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DecisionDto | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newQuestion, setNewQuestion] = useState("");
  const [newChoice, setNewChoice] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      setDecisions(
        await listDecisions(projectId, {
          ...(search ? { search } : {}),
          ...(statusFilter ? { status: statusFilter as DecisionDto["status"] } : {}),
          ...(categoryFilter
            ? { category: categoryFilter as NonNullable<DecisionDto["category"]> }
            : {}),
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load decisions");
    }
  }, [projectId, search, statusFilter, categoryFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const select = useCallback(async (id: string) => {
    setSelectedId(id);
    try {
      setDetail(await getDecision(id));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load decision");
    }
  }, []);

  const create = async () => {
    if (!projectId) return;
    try {
      const created = await createDecision(projectId, {
        title: newTitle.trim(),
        question: newQuestion.trim() || undefined,
        choice: newChoice.trim() || undefined,
      });
      setMessage(`Created ${created.decisionKey ?? created.id}: ${created.title}`);
      setNewTitle("");
      setNewQuestion("");
      setNewChoice("");
      setError(null);
      await load();
      await select(created.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create decision");
    }
  };

  const reloadDetail = useCallback(async () => {
    await load();
    if (selectedId) await select(selectedId);
  }, [load, select, selectedId]);

  const buckets = ["Pending decisions", "Active decisions", "Superseded decisions"];

  return (
    <div className="flex flex-col gap-4" style={{ padding: 4 }}>
      <h3 className="text-base font-semibold">Decision Intelligence</h3>
      {message ? (
        <p
          role="status"
          className="text-sm"
          style={{ color: "var(--on-surface-variant)", margin: 0 }}
        >
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)", margin: 0 }}>
          {error}
        </p>
      ) : null}

      <div className="flex gap-4" style={{ alignItems: "flex-start" }}>
        <section aria-label="Decision explorer" style={{ ...panelStyle, minWidth: 260 }}>
          <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
            Decisions
          </h4>
          <input
            aria-label="Search decisions"
            style={inputStyle}
            placeholder="Search decisions…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Decision status filter"
            style={inputStyle}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PROPOSED">Proposed</option>
            <option value="IN_REVIEW">In review</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUPERSEDED">Superseded</option>
            <option value="ARCHIVED">Archived</option>
          </select>
          <select
            aria-label="Decision category filter"
            style={inputStyle}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">All categories</option>
            <option value="PRODUCT_STRATEGY">Product strategy</option>
            <option value="FEATURE_SCOPE">Feature scope</option>
            <option value="USER_EXPERIENCE">User experience</option>
            <option value="TECHNICAL_ARCHITECTURE">Technical architecture</option>
            <option value="PRICING">Pricing</option>
            <option value="PRIORITIZATION">Prioritization</option>
            <option value="RELEASE_PLANNING">Release planning</option>
            <option value="CUSTOMER_SEGMENT">Customer segment</option>
            <option value="BUSINESS_MODEL">Business model</option>
            <option value="OPERATIONAL_POLICY">Operational policy</option>
          </select>
          {buckets.map((bucket) => {
            const rows = decisions.filter((d) => bucketOf(d) === bucket);
            if (rows.length === 0) return null;
            return (
              <div key={bucket}>
                <p
                  className="text-xs font-semibold"
                  style={{ color: "var(--on-surface-variant)", margin: "4px 0" }}
                >
                  {bucket}
                </p>
                <ul
                  className="flex flex-col gap-1"
                  style={{ margin: 0, padding: 0, listStyle: "none" }}
                >
                  {rows.map((d) => (
                    <li key={d.id}>
                      <button
                        type="button"
                        className={`w-full rounded-lg border px-2 py-1.5 text-left text-sm ${
                          d.id === selectedId
                            ? "border-primary bg-secondary-container font-semibold text-on-secondary-container"
                            : "border-outline-variant text-on-surface hover:bg-surface-container"
                        }`}
                        onClick={() => void select(d.id)}
                      >
                        {d.decisionKey ?? "—"} · {d.title} · {d.status}
                        {d.reviewDueAt ? ` · review by ${d.reviewDueAt.slice(0, 10)}` : ""}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {decisions.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
              No decisions yet — capture the first one below.
            </p>
          ) : null}

          <h5 className="text-sm font-semibold" style={{ margin: "6px 0 0" }}>
            New decision
          </h5>
          <input
            aria-label="Decision title"
            style={inputStyle}
            placeholder="Decision title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <input
            aria-label="Decision question"
            style={inputStyle}
            placeholder="Question being decided"
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value)}
          />
          <input
            aria-label="Decision choice"
            style={inputStyle}
            placeholder="Choice made"
            value={newChoice}
            onChange={(e) => setNewChoice(e.target.value)}
          />
          <button type="button" style={btnStyle} onClick={() => void create()}>
            Create decision
          </button>
        </section>

        <DecisionsDetailPanel decision={detail} onChanged={reloadDetail} />

        <DecisionsAssistantPanel decision={detail} projectId={projectId} />
      </div>

      <DecisionsEvidencePanel decision={detail} onChanged={reloadDetail} />
      {detail ? <DecisionsCommentsPanel decision={detail} onChanged={reloadDetail} /> : null}

      <DecisionsLinksPanel decision={detail} projectId={projectId} onChanged={reloadDetail} />

      <DecisionsChangesPanel projectId={projectId} decision={detail} />

      <DecisionsDetectionPanel projectId={projectId} />

      <DecisionsSimulationPanel projectId={projectId} />
      <DecisionsTimeTravelPanel projectId={projectId} />
      <DecisionsDriftPanel projectId={projectId} />
      <DecisionsAgentPanel projectId={projectId} />
      <DecisionsReportsPanel projectId={projectId} />

      <DecisionsCapturePanel projectId={projectId} onChanged={load} />
    </div>
  );
}
