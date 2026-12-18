"use client";

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import type {
  ResearchCapability,
  ResearchClaim,
  ResearchClaimHistoryEntry,
  ResearchClaimStatus,
  ResearchConnectorInfo,
  ResearchEvidenceRepository,
  ResearchFinding,
  ResearchFindingStatus,
  ResearchRunDto,
  CompetitorAnalysisDto,
  CustomerAnalysisDto,
  CompetitorCompare,
  OpportunityAnalysisDto,
  CriticAnalysisDto,
  TechnicalAnalysisDto,
  VerificationAnalysisDto,
  MarketAnalysisDto,
  MarketSizingFigure,
  ResearchRunStep,
  ResearchSessionDetail,
  ResearchSessionStatus,
  ResearchSource,
  ResearchSourceComparison,
  ResearchSourceKind,
  ResearchTrust,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { cn } from "@/lib/utils";
import {
  acquireResearchSource,
  addResearchClaim,
  addResearchFinding,
  addResearchSource,
  cancelResearchRun,
  compareCompetitorAnalyses,
  compareResearchSources,
  createResearchRun,
  createResearchSession,
  editResearchPlan,
  executeResearchRun,
  executeResearchRunStep,
  extractSourceClaims,
  generateCompetitorAnalysis,
  generateCustomerAnalysis,
  generateMarketAnalysis,
  generateOpportunityAnalysis,
  generateCriticAnalysis,
  generateTechnicalAnalysis,
  listCriticAnalyses,
  listVerifications,
  runVerification,
  getClaimHistory,
  getResearchEvidence,
  getResearchSession,
  listCompetitorAnalyses,
  listCustomerAnalyses,
  listMarketAnalyses,
  listOpportunityAnalyses,
  listTechnicalAnalyses,
  listResearchConnectors,
  listResearchFindings,
  listResearchRunSteps,
  listResearchRuns,
  listResearchSessions,
  listResearchSources,
  pauseResearchRun,
  planResearchSession,
  resumeResearchRun,
  reviewResearchClaim,
  saveFindingToBrain,
  updateResearchSession,
} from "@/lib/api/research";

const CAPABILITIES: ResearchCapability[] = [
  "MARKET",
  "COMPETITOR",
  "CUSTOMER",
  "PRODUCT_DISCOVERY",
  "TECHNICAL",
  "BUSINESS",
  "INDUSTRY",
  "VALIDATION",
];
const CAPABILITY_LABELS: Record<ResearchCapability, string> = {
  MARKET: "Market",
  COMPETITOR: "Competitor",
  CUSTOMER: "Customer",
  PRODUCT_DISCOVERY: "Product discovery",
  TECHNICAL: "Technical",
  BUSINESS: "Business",
  INDUSTRY: "Industry",
  VALIDATION: "Validation",
};
const SOURCE_KINDS: ResearchSourceKind[] = ["UPLOAD", "EXTERNAL_URL", "KNOWLEDGE", "PRODUCT_BRAIN"];
const TRUST_LEVELS: ResearchTrust[] = ["UNVERIFIED", "SECONDARY", "PRIMARY"];
const FINDING_STATUSES: ResearchFindingStatus[] = [
  "UNVERIFIED",
  "SUPPORTED",
  "CONTRADICTED",
  "ASSUMPTION",
];
const CLAIM_STATUSES: ResearchClaimStatus[] = [
  "SUPPORTED",
  "PARTIALLY_SUPPORTED",
  "UNVERIFIED",
  "CONTRADICTED",
  "OUTDATED",
];

const STATUS_STYLE: Record<ResearchSessionStatus, string> = {
  DRAFT: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  PLANNED: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  APPROVED: "bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100",
  RUNNING: "bg-violet-100 text-violet-900 dark:bg-violet-900/40 dark:text-violet-100",
  PAUSED: "bg-yellow-100 text-yellow-900 dark:bg-yellow-900/40 dark:text-yellow-100",
  COMPLETED: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  FAILED: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100",
  CANCELLED: "bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400",
};

const TERMINAL: ResearchSessionStatus[] = ["COMPLETED", "FAILED", "CANCELLED"];

type SessionBundle = {
  detail: ResearchSessionDetail;
  sources: ResearchSource[];
  findings: ResearchFinding[];
};

function StatusChip({ status }: { status: ResearchSessionStatus }): JSX.Element {
  return (
    <span
      className={cn("rounded px-1.5 py-0.5 text-xs font-medium", STATUS_STYLE[status])}
      data-research-status={status}
    >
      {status.replace("_", " ")}
    </span>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

/** 3.5.9: human-readable sizing amount ("—" when unsupported). */
function formatFigureAmount(figure: MarketSizingFigure | null): string {
  if (!figure || figure.amount === null) return "—";
  const amount = figure.amount.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return figure.currency ? `${figure.currency} ${amount}` : amount;
}

/** 3.5.8: one-line summary of a runtime step's detail payload. */
function summarizeStepDetail(detail: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof detail.query === "string") parts.push(`“${detail.query}”`);
  if (typeof detail.url === "string") parts.push(detail.url);
  if (typeof detail.sourceId === "string") parts.push(`source ${detail.sourceId.slice(0, 8)}`);
  if (typeof detail.claimsCreated === "number") parts.push(`${detail.claimsCreated} claims`);
  if (typeof detail.satisfied === "boolean")
    parts.push(detail.satisfied ? "coverage satisfied" : "coverage not yet satisfied");
  if (typeof detail.checked === "number")
    parts.push(
      `${detail.checked} verified${typeof detail.drifted === "number" ? `, ${detail.drifted} drifted` : ""}`,
    );
  if (typeof detail.findingsDrafted === "number")
    parts.push(`${detail.findingsDrafted} findings drafted`);
  if (Array.isArray(detail.queries)) parts.push(`${detail.queries.length} refinement queries`);
  if (typeof detail.note === "string") parts.push(detail.note);
  if (typeof detail.reason === "string") parts.push(detail.reason);
  if (typeof detail.error === "string") parts.push(detail.error);
  const text = parts.join(" · ");
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

/**
 * 3.5.2 + 3.5.3: Research Workspace inside the IDE.
 * Left: Research Navigator. Center: Research Workbench. Right: Research
 * Agent. Bottom: Execution Activity. All data is server-persisted research
 * (sessions, plans, runs, sources, findings). The autonomous research agent
 * runtime lands in 3.5.8; the AI planning engine lands in 3.5.4.
 */
export function ResearchWorkspace({
  sessionId: tabSessionId,
}: {
  sessionId?: string;
}): JSX.Element {
  const ide = useIde();
  const projectId = ide.projectId;

  const [sessions, setSessions] = useState<ResearchSessionDetail[]>([]);
  const [selectedId, setSelectedId] = useState<string>(tabSessionId ?? "");
  const [detail, setDetail] = useState<ResearchSessionDetail | null>(null);
  const [sources, setSources] = useState<ResearchSource[]>([]);
  const [findings, setFindings] = useState<ResearchFinding[]>([]);
  const [runs, setRuns] = useState<ResearchRunDto[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Create form.
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [capability, setCapability] = useState<ResearchCapability>("MARKET");
  const [geographicScope, setGeographicScope] = useState("");
  const [industryScope, setIndustryScope] = useState("");
  const [timeScope, setTimeScope] = useState("");
  const [scopeNotes, setScopeNotes] = useState("");

  // Source form + filter.
  const [sourceKind, setSourceKind] = useState<ResearchSourceKind>("EXTERNAL_URL");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourcePublisher, setSourcePublisher] = useState("");
  const [sourceExcerpt, setSourceExcerpt] = useState("");
  const [sourceTrust, setSourceTrust] = useState<ResearchTrust>("UNVERIFIED");
  const [sourceFilter, setSourceFilter] = useState("");
  const [trustFilter, setTrustFilter] = useState("");

  // Finding form.
  const [findingStatement, setFindingStatement] = useState("");
  const [findingStatus, setFindingStatus] = useState<ResearchFindingStatus>("UNVERIFIED");
  const [findingNotes, setFindingNotes] = useState("");
  const [findingSourceIds, setFindingSourceIds] = useState<string[]>([]);

  // 3.5.4 plan editing + 3.5.5 connectors.
  const [editingPlan, setEditingPlan] = useState(false);
  const [planStepEdits, setPlanStepEdits] = useState<
    Record<string, { objective: string; questions: string; completionCriteria: string }>
  >({});
  const [connectors, setConnectors] = useState<ResearchConnectorInfo[]>([]);

  // 3.5.6 acquisition + 3.5.7 evidence repository state.
  const [acquireUrl, setAcquireUrl] = useState("");
  const [acquireTrust, setAcquireTrust] = useState<ResearchTrust>("UNVERIFIED");
  const [evidence, setEvidence] = useState<ResearchEvidenceRepository | null>(null);
  const [claimSourceId, setClaimSourceId] = useState("");
  const [claimText, setClaimText] = useState("");
  const [claimQuote, setClaimQuote] = useState("");
  const [findingClaimIds, setFindingClaimIds] = useState<string[]>([]);
  const [inspectedSourceId, setInspectedSourceId] = useState("");
  const [historyByClaim, setHistoryByClaim] = useState<Record<string, ResearchClaimHistoryEntry[]>>(
    {},
  );
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewStatusByClaim, setReviewStatusByClaim] = useState<
    Record<string, ResearchClaimStatus>
  >({});
  const [compareSourceIds, setCompareSourceIds] = useState<string[]>([]);
  const [sourceCompare, setSourceCompare] = useState<ResearchSourceComparison | null>(null);

  // Compare view.
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");
  const [compareData, setCompareData] = useState<{
    a: SessionBundle | null;
    b: SessionBundle | null;
  }>({ a: null, b: null });

  // 3.5.8 runtime step timelines, keyed by run id.
  const [runStepsByRun, setRunStepsByRun] = useState<Record<string, ResearchRunStep[]>>({});
  const [expandedRunId, setExpandedRunId] = useState("");

  // 3.5.9 market engine snapshots.
  const [marketAnalyses, setMarketAnalyses] = useState<MarketAnalysisDto[]>([]);
  const [marketAnalysisId, setMarketAnalysisId] = useState("");

  // 3.5.10 competitor engine snapshots + compare.
  const [competitorAnalyses, setCompetitorAnalyses] = useState<CompetitorAnalysisDto[]>([]);
  const [competitorAnalysisId, setCompetitorAnalysisId] = useState("");
  const [compareFromId, setCompareFromId] = useState("");
  const [compareToId, setCompareToId] = useState("");
  const [competitorCompare, setCompetitorCompare] = useState<CompetitorCompare | null>(null);

  // 3.5.11 customer engine snapshots.
  const [customerAnalyses, setCustomerAnalyses] = useState<CustomerAnalysisDto[]>([]);
  const [customerAnalysisId, setCustomerAnalysisId] = useState("");

  // 3.5.12 opportunity engine snapshots.
  const [opportunityAnalyses, setOpportunityAnalyses] = useState<OpportunityAnalysisDto[]>([]);
  const [opportunityAnalysisId, setOpportunityAnalysisId] = useState("");

  // 3.5.13 technical feasibility snapshots.
  const [technicalAnalyses, setTechnicalAnalyses] = useState<TechnicalAnalysisDto[]>([]);
  const [technicalAnalysisId, setTechnicalAnalysisId] = useState("");

  // 3.5.14 deterministic verification snapshots.
  const [verificationAnalyses, setVerificationAnalyses] = useState<VerificationAnalysisDto[]>([]);
  const [verificationAnalysisId, setVerificationAnalysisId] = useState("");

  // 3.5.15 critic challenge snapshots.
  const [criticAnalyses, setCriticAnalyses] = useState<CriticAnalysisDto[]>([]);
  const [criticAnalysisId, setCriticAnalysisId] = useState("");

  const activeId = tabSessionId ?? selectedId;
  const activeFromList = sessions.find((s) => s.id === activeId) ?? null;
  const active = detail && detail.id === activeId ? detail : activeFromList;

  // 3.5.9: latest (or explicitly selected) market snapshot + claim lookup.
  const selectedMarket =
    marketAnalyses.find((m) => m.id === marketAnalysisId) ?? marketAnalyses[0] ?? null;
  const selectedCompetitor =
    competitorAnalyses.find((c) => c.id === competitorAnalysisId) ?? competitorAnalyses[0] ?? null;
  const selectedCustomer =
    customerAnalyses.find((c) => c.id === customerAnalysisId) ?? customerAnalyses[0] ?? null;
  const selectedOpportunity =
    opportunityAnalyses.find((o) => o.id === opportunityAnalysisId) ??
    opportunityAnalyses[0] ??
    null;
  const selectedTechnical =
    technicalAnalyses.find((t) => t.id === technicalAnalysisId) ?? technicalAnalyses[0] ?? null;
  const selectedVerification =
    verificationAnalyses.find((v) => v.id === verificationAnalysisId) ??
    verificationAnalyses[0] ??
    null;
  const selectedCritic =
    criticAnalyses.find((c) => c.id === criticAnalysisId) ?? criticAnalyses[0] ?? null;
  const claimTextById = new Map((evidence?.claims ?? []).map((c) => [c.id, c.text]));

  const reloadSessions = useCallback(async (): Promise<ResearchSessionDetail[]> => {
    if (!projectId) return [];
    try {
      const rows = await listResearchSessions(projectId);
      setSessions(rows ?? []);
      return rows ?? [];
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load research sessions");
      return [];
    }
  }, [projectId]);

  const loadActive = useCallback(async (id: string): Promise<void> => {
    if (!id) {
      setDetail(null);
      setSources([]);
      setFindings([]);
      setRuns([]);
      setEvidence(null);
      setMarketAnalyses([]);
      setCompetitorAnalyses([]);
      setCustomerAnalyses([]);
      setOpportunityAnalyses([]);
      setTechnicalAnalyses([]);
      setVerificationAnalyses([]);
      setCriticAnalyses([]);
      return;
    }
    try {
      const [
        sessionDetail,
        sourceRows,
        findingRows,
        runRows,
        repo,
        marketRows,
        competitorRows,
        customerRows,
        opportunityRows,
        technicalRows,
        verificationRows,
        criticRows,
      ] = await Promise.all([
        getResearchSession(id),
        listResearchSources(id),
        listResearchFindings(id),
        listResearchRuns(id),
        getResearchEvidence(id).catch(() => null),
        listMarketAnalyses(id).catch(() => []),
        listCompetitorAnalyses(id).catch(() => []),
        listCustomerAnalyses(id).catch(() => []),
        listOpportunityAnalyses(id).catch(() => []),
        listTechnicalAnalyses(id).catch(() => []),
        listVerifications(id).catch(() => []),
        listCriticAnalyses(id).catch(() => []),
      ]);
      setDetail(sessionDetail);
      setSources(sourceRows ?? []);
      setFindings(findingRows ?? []);
      setRuns(runRows ?? []);
      setEvidence(repo);
      setMarketAnalyses(marketRows ?? []);
      setCompetitorAnalyses(competitorRows ?? []);
      setCustomerAnalyses(customerRows ?? []);
      setOpportunityAnalyses(opportunityRows ?? []);
      setTechnicalAnalyses(technicalRows ?? []);
      setVerificationAnalyses(verificationRows ?? []);
      setCriticAnalyses(criticRows ?? []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the investigation");
    }
  }, []);

  useEffect(() => {
    void reloadSessions();
  }, [reloadSessions, ide.dataVersion]);

  useEffect(() => {
    let cancelled = false;
    void listResearchConnectors()
      .then((rows) => {
        if (!cancelled) setConnectors(rows ?? []);
      })
      .catch(() => {
        // Connector status is informative; the workspace still works.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setEditingPlan(false);
    void loadActive(activeId);
  }, [activeId, loadActive]);

  useEffect(() => {
    if (tabSessionId) return;
    if (selectedId && sessions.some((s) => s.id === selectedId)) return;
    if (sessions.length > 0) setSelectedId(sessions[0]?.id ?? "");
  }, [sessions, selectedId, tabSessionId]);

  const refresh = async (id: string): Promise<void> => {
    await Promise.all([reloadSessions(), loadActive(id)]);
  };

  const run = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action failed");
    } finally {
      setBusy(false);
    }
  };

  const openSessionTab = (id: string, sessionTitle: string): void => {
    ide.openTab({
      kind: "research",
      id: `research:${id}`,
      title: sessionTitle || "Research",
      projectId,
    });
  };

  const createSession = async (): Promise<void> => {
    if (!projectId || !question.trim()) return;
    await run(async () => {
      const created = await createResearchSession(projectId, {
        title: title.trim() || undefined,
        question: question.trim(),
        capability,
        geographicScope: geographicScope.trim() || undefined,
        industryScope: industryScope.trim() || undefined,
        timeScope: timeScope.trim() || undefined,
        scope: scopeNotes.trim() || undefined,
      });
      setTitle("");
      setQuestion("");
      setGeographicScope("");
      setIndustryScope("");
      setTimeScope("");
      setScopeNotes("");
      await reloadSessions();
      setSelectedId(created.id);
      openSessionTab(created.id, created.title);
      setNotice(`Investigation created: ${created.title}`);
    });
  };

  const generatePlan = async (id: string): Promise<void> => {
    await run(async () => {
      const plan = await planResearchSession(id);
      await refresh(id);
      setNotice(`Plan v${plan.version} generated with ${plan.steps.length} steps.`);
    });
  };

  const approvePlan = async (id: string): Promise<void> => {
    await run(async () => {
      await updateResearchSession(id, { status: "APPROVED" });
      await refresh(id);
      setNotice("Plan approved. A run can now be queued.");
    });
  };

  const queueRun = async (id: string): Promise<void> => {
    await run(async () => {
      await createResearchRun(id);
      await refresh(id);
      setNotice("Run queued. Execute it step-by-step or run it to completion below.");
    });
  };

  const refreshRunSteps = async (sessionId: string, runId: string): Promise<void> => {
    const rows = await listResearchRunSteps(sessionId, runId);
    setRunStepsByRun((prev) => ({ ...prev, [runId]: rows ?? [] }));
  };

  const runtimeStep = async (sessionId: string, runId: string): Promise<void> => {
    await run(async () => {
      const result = await executeResearchRunStep(sessionId, runId);
      await refresh(sessionId);
      await refreshRunSteps(sessionId, runId);
      setNotice(
        result.step
          ? `Step ${result.step.seq} (${result.step.kind}) ${result.step.status.toLowerCase()}. Run ${result.run.status.toLowerCase()}.`
          : `Run ${result.run.status.toLowerCase()}.`,
      );
    });
  };

  const runtimeExecuteAll = async (sessionId: string, runId: string): Promise<void> => {
    await run(async () => {
      const finished = await executeResearchRun(sessionId, runId);
      await refresh(sessionId);
      await refreshRunSteps(sessionId, runId);
      setNotice(
        `Run ${finished.status.toLowerCase()}${finished.stopReason ? ` — ${finished.stopReason.replace(/_/g, " ").toLowerCase()}` : ""}. Draft findings await human review.`,
      );
    });
  };

  const runtimePause = async (sessionId: string, runId: string): Promise<void> => {
    await run(async () => {
      await pauseResearchRun(sessionId, runId);
      await refresh(sessionId);
      await refreshRunSteps(sessionId, runId);
      setNotice("Run paused. Progress is checkpointed; resume continues where it stopped.");
    });
  };

  const runtimeResume = async (sessionId: string, runId: string): Promise<void> => {
    await run(async () => {
      await resumeResearchRun(sessionId, runId);
      await refresh(sessionId);
      await refreshRunSteps(sessionId, runId);
      setNotice("Run resumed.");
    });
  };

  const runtimeCancel = async (sessionId: string, runId: string): Promise<void> => {
    await run(async () => {
      await cancelResearchRun(sessionId, runId);
      await refresh(sessionId);
      await refreshRunSteps(sessionId, runId);
      setNotice("Run cancelled. Captured sources and claims are preserved.");
    });
  };

  const generateCustomer = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const created = await generateCustomerAnalysis(sessionId);
      setCustomerAnalyses((prev) => [created, ...prev]);
      setCustomerAnalysisId(created.id);
      setNotice(
        "Customer analysis generated from verbatim quotes. Small samples are flagged — they are not generalized to a whole market.",
      );
    });
  };

  const generateOpportunity = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const created = await generateOpportunityAnalysis(sessionId);
      setOpportunityAnalyses((prev) => [created, ...prev]);
      setOpportunityAnalysisId(created.id);
      setNotice(
        "Opportunities generated. Scores and evidence strength are computed server-side; ungated opportunities are dropped, never ranked.",
      );
    });
  };

  const generateTechnical = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const created = await generateTechnicalAnalysis(sessionId);
      setTechnicalAnalyses((prev) => [created, ...prev]);
      setTechnicalAnalysisId(created.id);
      setNotice(
        "Technical feasibility generated. Uncertainties without evidence are flagged as requiring benchmarks; recommendations must cite evidence.",
      );
    });
  };

  const runVerificationNow = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const created = await runVerification(sessionId);
      setVerificationAnalyses((prev) => [created, ...prev]);
      setVerificationAnalysisId(created.id);
      setNotice(
        "Verification complete. Every claim and finding was re-checked deterministically against its cited source — no model involved.",
      );
    });
  };

  const generateCritic = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const created = await generateCriticAnalysis(sessionId);
      setCriticAnalyses((prev) => [created, ...prev]);
      setCriticAnalysisId(created.id);
      setNotice(
        "Critic challenges generated. Deterministic detectors seed them from the evidence; ungrounded challenges are discarded.",
      );
    });
  };

  const generateCompetitor = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const created = await generateCompetitorAnalysis(sessionId);
      setCompetitorAnalyses((prev) => {
        if (prev[0] && !compareFromId) setCompareFromId(prev[0].id);
        return [created, ...prev];
      });
      setCompetitorAnalysisId(created.id);
      setCompareToId(created.id);
      setCompetitorCompare(null);
      setNotice(
        "Competitor analysis generated. Capabilities without evidence stay UNVERIFIED or NOT_MENTIONED — never asserted absent.",
      );
    });
  };

  const runCompetitorCompare = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const diff = await compareCompetitorAnalyses(sessionId, compareFromId, compareToId);
      setCompetitorCompare(diff);
      setNotice("Snapshots compared. On-demand diff only — no scheduled monitoring.");
    });
  };

  const generateMarket = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const created = await generateMarketAnalysis(sessionId);
      setMarketAnalyses((prev) => [created, ...prev]);
      setMarketAnalysisId(created.id);
      setNotice(
        "Market analysis generated from grounded claims. Figures without provenance are typed UNSUPPORTED, never invented.",
      );
    });
  };

  const toggleRunSteps = async (sessionId: string, runId: string): Promise<void> => {
    if (expandedRunId === runId) {
      setExpandedRunId("");
      return;
    }
    setExpandedRunId(runId);
    await run(async () => {
      await refreshRunSteps(sessionId, runId);
    });
  };

  const cancelSession = async (id: string): Promise<void> => {
    await run(async () => {
      await updateResearchSession(id, { status: "CANCELLED" });
      await refresh(id);
      setNotice("Investigation cancelled.");
    });
  };

  const splitPlanList = (value: string): string[] =>
    value
      .split(/[;\n]/)
      .map((v) => v.trim())
      .filter(Boolean);

  const startPlanEdit = (): void => {
    const plan = active?.latestPlan;
    if (!plan) return;
    const edits: Record<
      string,
      { objective: string; questions: string; completionCriteria: string }
    > = {};
    for (const step of plan.steps) {
      edits[step.id] = {
        objective: step.objective,
        questions: step.questions.join("; "),
        completionCriteria: step.completionCriteria.join("; "),
      };
    }
    setPlanStepEdits(edits);
    setEditingPlan(true);
  };

  const savePlanEdit = async (id: string): Promise<void> => {
    const plan = active?.latestPlan;
    if (!plan) return;
    await run(async () => {
      const edited = await editResearchPlan(id, {
        steps: plan.steps.map((step) => {
          const edit = planStepEdits[step.id];
          if (!edit) return step;
          const questions = splitPlanList(edit.questions);
          const completionCriteria = splitPlanList(edit.completionCriteria);
          return {
            ...step,
            objective: edit.objective.trim() || step.objective,
            questions: questions.length > 0 ? questions : step.questions,
            completionCriteria:
              completionCriteria.length > 0 ? completionCriteria : step.completionCriteria,
          };
        }),
      });
      setEditingPlan(false);
      await refresh(id);
      setNotice(`Plan v${edited.version} saved. It stays a proposal until a person approves it.`);
    });
  };

  const addSource = async (id: string): Promise<void> => {
    if (!sourceTitle.trim()) return;
    await run(async () => {
      await addResearchSource(id, {
        kind: sourceKind,
        url: sourceUrl.trim() || undefined,
        title: sourceTitle.trim(),
        publisher: sourcePublisher.trim() || undefined,
        excerpt: sourceExcerpt.trim() || undefined,
        trust: sourceTrust,
      });
      setSourceUrl("");
      setSourceTitle("");
      setSourcePublisher("");
      setSourceExcerpt("");
      await refresh(id);
      setNotice("Source saved with a content hash.");
    });
  };

  const acquireSource = async (id: string): Promise<void> => {
    if (!acquireUrl.trim()) return;
    await run(async () => {
      const result = await acquireResearchSource(id, {
        url: acquireUrl.trim(),
        trust: acquireTrust,
      });
      setAcquireUrl("");
      await refresh(id);
      if (result.deduplicated) {
        setNotice("Duplicate content: this source was already captured.");
      } else if (
        result.source.extractionStatus === "EXTRACTED" ||
        result.source.extractionStatus === "TRUNCATED"
      ) {
        setNotice(
          `Source captured (v${result.source.sourceVersion}, ${result.source.knowledgeChunkCount} chunks indexed).`,
        );
      } else {
        setNotice(
          `Source fetch ${result.source.extractionStatus.toLowerCase()}: saved with metadata only, no content.`,
        );
      }
    });
  };

  const extractClaims = async (sessionId: string, sourceId: string): Promise<void> => {
    await run(async () => {
      const result = await extractSourceClaims(sessionId, sourceId);
      await refresh(sessionId);
      setNotice(
        result.claims.length > 0
          ? `Extracted ${result.claims.length} claim(s); ${result.skipped} skipped.`
          : `No new grounded claims found (${result.skipped} skipped).`,
      );
    });
  };

  const addClaim = async (id: string): Promise<void> => {
    if (!claimSourceId || !claimText.trim()) return;
    await run(async () => {
      await addResearchClaim(id, {
        sourceId: claimSourceId,
        text: claimText.trim(),
        quote: claimQuote.trim() || undefined,
        status: "UNVERIFIED",
      });
      setClaimText("");
      setClaimQuote("");
      await refresh(id);
      setNotice("Claim saved. It stays unverified until a person reviews it.");
    });
  };

  const reviewClaim = async (sessionId: string, claim: ResearchClaim): Promise<void> => {
    await run(async () => {
      const note = (reviewNotes[claim.id] ?? "").trim() || "Reviewed";
      const status = reviewStatusByClaim[claim.id] ?? claim.status;
      const updated = await reviewResearchClaim(sessionId, claim.id, {
        status: status ?? claim.status,
        note,
      });
      setReviewNotes((prev) => ({ ...prev, [claim.id]: "" }));
      setReviewStatusByClaim((prev) => ({ ...prev, [claim.id]: updated.status }));
      await refresh(sessionId);
      setNotice(`Claim reviewed: ${updated.status}.`);
    });
  };

  const loadClaimHistory = async (sessionId: string, claimId: string): Promise<void> => {
    await run(async () => {
      const rows = await getClaimHistory(sessionId, claimId);
      setHistoryByClaim((prev) => ({ ...prev, [claimId]: rows ?? [] }));
    });
  };

  const compareSelectedSources = async (sessionId: string): Promise<void> => {
    await run(async () => {
      const result = await compareResearchSources(sessionId, compareSourceIds);
      setSourceCompare(result);
    });
  };

  const addFinding = async (id: string): Promise<void> => {
    if (!findingStatement.trim()) return;
    await run(async () => {
      await addResearchFinding(id, {
        statement: findingStatement.trim(),
        status: findingStatus,
        notes: findingNotes.trim() || undefined,
        sourceIds: findingSourceIds,
        claimIds: findingClaimIds,
      });
      setFindingStatement("");
      setFindingNotes("");
      setFindingSourceIds([]);
      setFindingClaimIds([]);
      await refresh(id);
      setNotice("Finding saved.");
    });
  };

  const saveToBrain = async (id: string, findingId: string): Promise<void> => {
    await run(async () => {
      const updated = await saveFindingToBrain(id, findingId);
      await loadActive(id);
      setNotice(
        updated.brainEntityId
          ? "Finding saved to Product Brain as a DRAFT insight."
          : "Finding saved.",
      );
    });
  };

  const filteredSources = useMemo(() => {
    const q = sourceFilter.trim().toLowerCase();
    return sources.filter((source) => {
      if (trustFilter && source.trust !== trustFilter) return false;
      if (!q) return true;
      return (
        source.title.toLowerCase().includes(q) ||
        (source.url ?? "").toLowerCase().includes(q) ||
        (source.publisher ?? "").toLowerCase().includes(q) ||
        (source.excerpt ?? "").toLowerCase().includes(q)
      );
    });
  }, [sources, sourceFilter, trustFilter]);

  const loadCompare = async (aId: string, bId: string): Promise<void> => {
    await run(async () => {
      const loadBundle = async (id: string): Promise<SessionBundle | null> => {
        if (!id) return null;
        const [sessionDetail, sourceRows, findingRows] = await Promise.all([
          getResearchSession(id),
          listResearchSources(id),
          listResearchFindings(id),
        ]);
        return { detail: sessionDetail, sources: sourceRows ?? [], findings: findingRows ?? [] };
      };
      const [a, b] = await Promise.all([loadBundle(aId), loadBundle(bId)]);
      setCompareData({ a, b });
    });
  };

  const exportResults = (): void => {
    if (!active) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      session: active,
      plan: detail?.latestPlan ?? active.latestPlan ?? null,
      sources,
      findings,
      runs,
    };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `research-${active.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice("Research results exported as JSON.");
    } catch {
      setError("Could not export results.");
    }
  };

  const sourceTitleById = useMemo(
    () => new Map(sources.map((source) => [source.id, source.title])),
    [sources],
  );
  const claims = useMemo(() => evidence?.claims ?? [], [evidence]);
  const claimById = useMemo(() => new Map(claims.map((claim) => [claim.id, claim])), [claims]);

  const followUps = useMemo(() => {
    if (!active) return [];
    const items: string[] = [];
    const plan = detail?.latestPlan ?? active.latestPlan;
    for (const missing of plan?.missingInformation ?? []) {
      items.push(`Clarify: ${missing}`);
    }
    for (const finding of findings) {
      if (finding.status === "UNVERIFIED" || finding.status === "ASSUMPTION") {
        items.push(`Find evidence for: ${finding.statement.slice(0, 80)}`);
      }
    }
    return items.slice(0, 5);
  }, [active, detail, findings]);

  return (
    <section
      aria-label="Research workspace"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Research Studio</h2>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Persistent investigations with explicit sources, evidence status, and human approval.
          </p>
        </div>
        <button
          type="button"
          className="rounded border px-2 py-1 text-xs"
          style={{ borderColor: "var(--border)" }}
          onClick={() => setCompareOpen((open) => !open)}
        >
          {compareOpen ? "Close compare" : "Compare investigations"}
        </button>
      </div>

      {error ? (
        <p role="alert" className="mt-2 rounded border border-red-300 p-2 text-sm text-red-600">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="mt-2 rounded border p-2 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          {notice}
        </p>
      ) : null}

      {compareOpen ? (
        <section
          aria-label="Compare investigations"
          className="mt-3 rounded border p-3"
          style={{ borderColor: "var(--border)" }}
        >
          <h3 className="text-sm font-semibold">Compare investigations</h3>
          <div className="mt-2 flex flex-wrap items-end gap-2 text-xs">
            <label className="flex flex-col gap-1">
              Compare session A
              <select
                aria-label="Compare session A"
                value={compareA}
                onChange={(event) => setCompareA(event.target.value)}
                className="rounded border px-2 py-1"
              >
                <option value="">Choose</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Compare session B
              <select
                aria-label="Compare session B"
                value={compareB}
                onChange={(event) => setCompareB(event.target.value)}
                className="rounded border px-2 py-1"
              >
                <option value="">Choose</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={busy || !compareA || !compareB}
              className="rounded border px-2 py-1"
              style={{ borderColor: "var(--border)" }}
              onClick={() => void loadCompare(compareA, compareB)}
            >
              Compare
            </button>
          </div>
          {compareData.a || compareData.b ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {[compareData.a, compareData.b].map((bundle, index) =>
                bundle ? (
                  <div
                    key={bundle.detail.id}
                    className="rounded border p-2 text-xs"
                    style={{ borderColor: "var(--border)" }}
                    data-compare-column={index}
                  >
                    <p className="font-semibold">{bundle.detail.title}</p>
                    <p className="mt-1">Status: {bundle.detail.status}</p>
                    <p>Type: {CAPABILITY_LABELS[bundle.detail.capability]}</p>
                    <p>Plan steps: {bundle.detail.latestPlan?.steps.length ?? 0}</p>
                    <p>Sources: {bundle.sources.length}</p>
                    <p>Findings: {bundle.findings.length}</p>
                    <p className="mt-2 font-medium">Question</p>
                    <p>{bundle.detail.question}</p>
                    <p className="mt-2 font-medium">Findings</p>
                    <ul className="mt-1 list-disc pl-4">
                      {bundle.findings.map((f) => (
                        <li key={f.id}>
                          [{f.status}] {f.statement}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="mt-3 grid min-h-0 flex-1 gap-3 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_240px]">
        {/* Left: Research Navigator */}
        <aside
          aria-label="Research navigator"
          className="min-h-0 overflow-y-auto rounded border p-2"
          style={{ borderColor: "var(--border)" }}
        >
          <h3 className="text-xs font-semibold tracking-wide">RESEARCH NAVIGATOR</h3>
          <form
            className="mt-2 flex flex-col gap-1 text-xs"
            onSubmit={(event) => {
              event.preventDefault();
              void createSession();
            }}
          >
            <input
              aria-label="Research title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Title (optional)"
              className="rounded border px-2 py-1"
            />
            <textarea
              aria-label="Research question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Research question or objective"
              rows={2}
              className="rounded border px-2 py-1"
            />
            <select
              aria-label="Research capability"
              value={capability}
              onChange={(event) => setCapability(event.target.value as ResearchCapability)}
              className="rounded border px-2 py-1"
            >
              {CAPABILITIES.map((item) => (
                <option key={item} value={item}>
                  {CAPABILITY_LABELS[item]}
                </option>
              ))}
            </select>
            <input
              aria-label="Geographic scope"
              value={geographicScope}
              onChange={(event) => setGeographicScope(event.target.value)}
              placeholder="Geographic scope"
              className="rounded border px-2 py-1"
            />
            <input
              aria-label="Industry scope"
              value={industryScope}
              onChange={(event) => setIndustryScope(event.target.value)}
              placeholder="Industry scope"
              className="rounded border px-2 py-1"
            />
            <input
              aria-label="Time scope"
              value={timeScope}
              onChange={(event) => setTimeScope(event.target.value)}
              placeholder="Time scope"
              className="rounded border px-2 py-1"
            />
            <input
              aria-label="Research scope boundaries"
              value={scopeNotes}
              onChange={(event) => setScopeNotes(event.target.value)}
              placeholder="Boundaries (optional)"
              className="rounded border px-2 py-1"
            />
            <button
              type="submit"
              disabled={busy || !question.trim()}
              className="rounded bg-neutral-900 px-2 py-1 font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
            >
              Create investigation
            </button>
          </form>

          <h4 className="mt-3 text-xs font-semibold">INVESTIGATION SESSIONS ({sessions.length})</h4>
          {sessions.length === 0 ? (
            <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
              No research sessions yet.
            </p>
          ) : (
            <ul className="mt-1 space-y-1">
              {sessions.map((session) => (
                <li key={session.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!tabSessionId) setSelectedId(session.id);
                    }}
                    onDoubleClick={() => openSessionTab(session.id, session.title)}
                    aria-current={session.id === activeId ? "true" : undefined}
                    className={cn(
                      "w-full rounded border px-2 py-1 text-left text-xs",
                      session.id === activeId
                        ? "bg-neutral-200 dark:bg-neutral-800"
                        : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
                    )}
                    style={{ borderColor: "var(--border)" }}
                  >
                    <span className="block font-medium">{session.title}</span>
                    <span className="mt-0.5 flex items-center gap-1">
                      <StatusChip status={session.status} />
                      <span style={{ color: "var(--muted)" }}>
                        {CAPABILITY_LABELS[session.capability]}
                      </span>
                    </span>
                    <span className="block" style={{ color: "var(--muted)" }}>
                      S{session.counts.sources} · F{session.counts.findings} · R
                      {session.counts.runs}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px]" style={{ color: "var(--muted)" }}>
            Double-click a session to open it in its own tab. Collections, competitor profiles, and
            saved reports arrive with 3.5.16/3.5.19.
          </p>
        </aside>

        {/* Center: Research Workbench */}
        <section
          aria-label="Research workbench"
          className="min-h-0 min-w-0 overflow-y-auto rounded border p-3"
          style={{ borderColor: "var(--border)" }}
        >
          {!active ? (
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Create an investigation in the Research Navigator to begin. Saved sessions stay in
              this project and reopen after a reload.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">{active.title}</h3>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    {CAPABILITY_LABELS[active.capability]} · depth {active.depth}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip status={active.status} />
                  <button
                    type="button"
                    className="rounded border px-2 py-1 text-xs"
                    style={{ borderColor: "var(--border)" }}
                    onClick={() => openSessionTab(active.id, active.title)}
                  >
                    Open in tab
                  </button>
                  <button
                    type="button"
                    className="rounded border px-2 py-1 text-xs"
                    style={{ borderColor: "var(--border)" }}
                    onClick={exportResults}
                  >
                    Export results
                  </button>
                </div>
              </div>

              <p className="mt-2 text-sm">{active.question}</p>
              <dl className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                {active.geographicScope ? (
                  <>
                    <dt className="font-medium">Geographic scope</dt>
                    <dd>{active.geographicScope}</dd>
                  </>
                ) : null}
                {active.industryScope ? (
                  <>
                    <dt className="font-medium">Industry scope</dt>
                    <dd>{active.industryScope}</dd>
                  </>
                ) : null}
                {active.timeScope ? (
                  <>
                    <dt className="font-medium">Time scope</dt>
                    <dd>{active.timeScope}</dd>
                  </>
                ) : null}
                {active.scope ? (
                  <>
                    <dt className="font-medium">Boundaries</dt>
                    <dd>{active.scope}</dd>
                  </>
                ) : null}
              </dl>

              <div className="mt-3 flex flex-wrap gap-2">
                {active.status === "DRAFT" || active.status === "PLANNED" ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                    onClick={() => void generatePlan(active.id)}
                  >
                    {active.latestPlan ? "Regenerate plan" : "Generate plan"}
                  </button>
                ) : null}
                {active.status === "PLANNED" ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded border px-2 py-1 text-xs"
                    style={{ borderColor: "var(--border)" }}
                    onClick={() => void approvePlan(active.id)}
                  >
                    Approve plan
                  </button>
                ) : null}
                {active.status === "APPROVED" ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                    onClick={() => void queueRun(active.id)}
                  >
                    Queue run
                  </button>
                ) : null}
                {!TERMINAL.includes(active.status) ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded border px-2 py-1 text-xs text-red-600"
                    style={{ borderColor: "var(--border)" }}
                    onClick={() => void cancelSession(active.id)}
                  >
                    Cancel investigation
                  </button>
                ) : null}
              </div>

              {/* Plan */}
              <div className="mt-4">
                <h4 className="text-sm font-semibold">Investigation plan</h4>
                {active.latestPlan ? (
                  <div className="mt-2 text-xs">
                    <p style={{ color: "var(--muted)" }}>
                      Plan v{active.latestPlan.version}: {active.latestPlan.summary}
                    </p>
                    <p className="mt-1 text-[11px]" style={{ color: "var(--muted)" }}>
                      AI investigation plan. It is a proposal until a person approves it.
                    </p>
                    {active.latestPlan.budget ? (
                      <p className="mt-1">
                        <span className="font-medium">Budget:</span> up to{" "}
                        {active.latestPlan.budget.estimatedSources} sources,{" "}
                        {active.latestPlan.budget.estimatedToolCalls} tool calls,{" "}
                        {Math.round(active.latestPlan.budget.timeLimitMs / 1000)}s
                      </p>
                    ) : null}
                    {active.latestPlan.searchQueries.length > 0 ? (
                      <p className="mt-1">
                        <span className="font-medium">Search queries:</span>{" "}
                        {active.latestPlan.searchQueries.join("; ")}
                      </p>
                    ) : null}
                    {active.latestPlan.coverageCriteria.length > 0 ? (
                      <p className="mt-1">
                        <span className="font-medium">Coverage:</span>{" "}
                        {active.latestPlan.coverageCriteria.join("; ")}
                      </p>
                    ) : null}
                    {active.latestPlan.inScope.length > 0 ? (
                      <p className="mt-2">
                        <span className="font-medium">In scope:</span>{" "}
                        {active.latestPlan.inScope.join("; ")}
                      </p>
                    ) : null}
                    {active.latestPlan.outOfScope.length > 0 ? (
                      <p className="mt-1">
                        <span className="font-medium">Out of scope:</span>{" "}
                        {active.latestPlan.outOfScope.join("; ")}
                      </p>
                    ) : null}
                    {active.latestPlan.missingInformation.length > 0 ? (
                      <p className="mt-1">
                        <span className="font-medium">Missing information:</span>{" "}
                        {active.latestPlan.missingInformation.join("; ")}
                      </p>
                    ) : null}
                    {editingPlan ? (
                      <div className="mt-2 space-y-2">
                        {active.latestPlan.steps.map((step, index) => (
                          <div
                            key={step.id}
                            className="rounded border p-2"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <p className="text-[11px] font-medium">
                              {step.id} (depends on: {step.dependencies.join(", ") || "nothing"})
                            </p>
                            <input
                              aria-label={`Step ${index + 1} objective`}
                              value={planStepEdits[step.id]?.objective ?? step.objective}
                              onChange={(event) =>
                                setPlanStepEdits((prev) => ({
                                  ...prev,
                                  [step.id]: {
                                    objective: event.target.value,
                                    questions:
                                      prev[step.id]?.questions ?? step.questions.join("; "),
                                    completionCriteria:
                                      prev[step.id]?.completionCriteria ??
                                      step.completionCriteria.join("; "),
                                  },
                                }))
                              }
                              className="mt-1 w-full rounded border px-2 py-1"
                            />
                            <input
                              aria-label={`Step ${index + 1} questions`}
                              value={planStepEdits[step.id]?.questions ?? step.questions.join("; ")}
                              onChange={(event) =>
                                setPlanStepEdits((prev) => ({
                                  ...prev,
                                  [step.id]: {
                                    objective: prev[step.id]?.objective ?? step.objective,
                                    questions: event.target.value,
                                    completionCriteria:
                                      prev[step.id]?.completionCriteria ??
                                      step.completionCriteria.join("; "),
                                  },
                                }))
                              }
                              placeholder="Questions (semicolon separated)"
                              className="mt-1 w-full rounded border px-2 py-1"
                            />
                            <input
                              aria-label={`Step ${index + 1} completion criteria`}
                              value={
                                planStepEdits[step.id]?.completionCriteria ??
                                step.completionCriteria.join("; ")
                              }
                              onChange={(event) =>
                                setPlanStepEdits((prev) => ({
                                  ...prev,
                                  [step.id]: {
                                    objective: prev[step.id]?.objective ?? step.objective,
                                    questions:
                                      prev[step.id]?.questions ?? step.questions.join("; "),
                                    completionCriteria: event.target.value,
                                  },
                                }))
                              }
                              placeholder="Completion criteria (semicolon separated)"
                              className="mt-1 w-full rounded border px-2 py-1"
                            />
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            className="rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                            onClick={() => void savePlanEdit(active.id)}
                          >
                            Save plan
                          </button>
                          <button
                            type="button"
                            className="rounded border px-2 py-1 text-xs"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => setEditingPlan(false)}
                          >
                            Cancel edit
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {active.status === "DRAFT" ||
                        active.status === "PLANNED" ||
                        active.status === "APPROVED" ? (
                          <button
                            type="button"
                            className="mt-2 rounded border px-2 py-1 text-xs"
                            style={{ borderColor: "var(--border)" }}
                            onClick={startPlanEdit}
                          >
                            Edit plan
                          </button>
                        ) : null}
                        <ol className="mt-2 space-y-1">
                          {active.latestPlan.steps.map((step) => (
                            <li
                              key={step.id}
                              className="rounded border p-2"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <p className="font-medium">{step.objective}</p>
                              <p>Tools: {step.requiredTools.join(", ")}</p>
                              {step.questions.length > 0 ? (
                                <p>Questions: {step.questions.join("; ")}</p>
                              ) : null}
                              {step.sourceTypes.length > 0 ? (
                                <p>Source types: {step.sourceTypes.join(", ")}</p>
                              ) : null}
                              {step.dependencies.length > 0 ? (
                                <p>Depends on: {step.dependencies.join(", ")}</p>
                              ) : null}
                              <p>Output: {step.expectedOutput}</p>
                              {step.expectedOutputs.length > 0 ? (
                                <p>Expected outputs: {step.expectedOutputs.join("; ")}</p>
                              ) : null}
                              <p style={{ color: "var(--muted)" }}>
                                Done when: {step.completionCondition}
                              </p>
                              {step.completionCriteria.length > 0 ? (
                                <p style={{ color: "var(--muted)" }}>
                                  Completion criteria: {step.completionCriteria.join("; ")}
                                </p>
                              ) : null}
                            </li>
                          ))}
                        </ol>
                      </>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    No plan yet. Generate a plan to make this investigation reviewable.
                  </p>
                )}
              </div>

              {/* Sources */}
              <div className="mt-4">
                <h4 className="text-sm font-semibold">Sources ({sources.length})</h4>
                <form
                  aria-label="Capture source from URL"
                  className="mt-2 grid gap-1 text-xs sm:grid-cols-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void acquireSource(active.id);
                  }}
                >
                  <input
                    aria-label="Capture URL"
                    value={acquireUrl}
                    onChange={(event) => setAcquireUrl(event.target.value)}
                    placeholder="https://... (fetch, extract, hash, index)"
                    className="rounded border px-2 py-1 sm:col-span-2"
                  />
                  <select
                    aria-label="Capture trust"
                    value={acquireTrust}
                    onChange={(event) => setAcquireTrust(event.target.value as ResearchTrust)}
                    className="rounded border px-2 py-1"
                  >
                    {TRUST_LEVELS.map((trust) => (
                      <option key={trust} value={trust}>
                        {trust}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={busy || !acquireUrl.trim()}
                    className="rounded border px-2 py-1 text-xs sm:col-span-3"
                    style={{ borderColor: "var(--border)" }}
                  >
                    Capture source
                  </button>
                </form>
                {compareSourceIds.length >= 2 ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-1 rounded border px-2 py-1 text-xs"
                    style={{ borderColor: "var(--border)" }}
                    onClick={() => void compareSelectedSources(active.id)}
                  >
                    Compare selected sources ({compareSourceIds.length})
                  </button>
                ) : null}
                {sourceCompare ? (
                  <div
                    aria-label="Source comparison"
                    className="mt-2 rounded border p-2 text-xs"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-medium">Source comparison</p>
                      <button
                        type="button"
                        className="text-[11px] underline"
                        onClick={() => setSourceCompare(null)}
                      >
                        Close comparison
                      </button>
                    </div>
                    <div className="mt-1 grid gap-2 sm:grid-cols-2">
                      {sourceCompare.sources.map((entry) => (
                        <div
                          key={entry.source.id}
                          className="rounded border p-2"
                          style={{ borderColor: "var(--border)" }}
                        >
                          <p className="font-medium">{entry.source.title}</p>
                          <p style={{ color: "var(--muted)" }}>
                            {entry.source.publisher ?? "Unknown publisher"} ·{" "}
                            {entry.source.extractionStatus} · v{entry.source.sourceVersion}
                          </p>
                          {entry.claims.length === 0 ? (
                            <p style={{ color: "var(--muted)" }}>No claims for this source.</p>
                          ) : (
                            <ul className="mt-1 space-y-0.5">
                              {entry.claims.map((claim) => (
                                <li key={claim.id}>
                                  {claim.status}: {claim.text}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                <form
                  className="mt-2 grid gap-1 text-xs sm:grid-cols-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void addSource(active.id);
                  }}
                >
                  <select
                    aria-label="Source kind"
                    value={sourceKind}
                    onChange={(event) => setSourceKind(event.target.value as ResearchSourceKind)}
                    className="rounded border px-2 py-1"
                  >
                    {SOURCE_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {kind}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Source trust"
                    value={sourceTrust}
                    onChange={(event) => setSourceTrust(event.target.value as ResearchTrust)}
                    className="rounded border px-2 py-1"
                  >
                    {TRUST_LEVELS.map((trust) => (
                      <option key={trust} value={trust}>
                        {trust}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Source title"
                    value={sourceTitle}
                    onChange={(event) => setSourceTitle(event.target.value)}
                    placeholder="Source title"
                    className="rounded border px-2 py-1"
                  />
                  <input
                    aria-label="Source URL"
                    value={sourceUrl}
                    onChange={(event) => setSourceUrl(event.target.value)}
                    placeholder="https://..."
                    className="rounded border px-2 py-1"
                  />
                  <input
                    aria-label="Source publisher"
                    value={sourcePublisher}
                    onChange={(event) => setSourcePublisher(event.target.value)}
                    placeholder="Publisher (optional)"
                    className="rounded border px-2 py-1"
                  />
                  <input
                    aria-label="Source excerpt"
                    value={sourceExcerpt}
                    onChange={(event) => setSourceExcerpt(event.target.value)}
                    placeholder="Captured excerpt (optional)"
                    className="rounded border px-2 py-1"
                  />
                  <button
                    type="submit"
                    disabled={busy || !sourceTitle.trim()}
                    className="rounded border px-2 py-1 text-xs sm:col-span-2"
                    style={{ borderColor: "var(--border)" }}
                  >
                    Add source
                  </button>
                </form>

                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  <input
                    aria-label="Filter sources"
                    value={sourceFilter}
                    onChange={(event) => setSourceFilter(event.target.value)}
                    placeholder="Filter sources"
                    className="rounded border px-2 py-1"
                  />
                  <select
                    aria-label="Filter by trust"
                    value={trustFilter}
                    onChange={(event) => setTrustFilter(event.target.value)}
                    className="rounded border px-2 py-1"
                  >
                    <option value="">All trust levels</option>
                    {TRUST_LEVELS.map((trust) => (
                      <option key={trust} value={trust}>
                        {trust}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredSources.length === 0 ? (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    {sources.length === 0
                      ? "No sources captured yet."
                      : "No sources match this filter."}
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {filteredSources.map((source) => (
                      <li
                        key={source.id}
                        className="rounded border p-2 text-xs"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <p className="font-medium">
                          {source.title} · {source.trust} · {source.kind}
                        </p>
                        {source.url ? (
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="underline"
                          >
                            {source.url}
                          </a>
                        ) : null}
                        {source.excerpt ? <p className="mt-1">{source.excerpt}</p> : null}
                        <p className="mt-1" style={{ color: "var(--muted)" }}>
                          Captured {formatTime(source.retrievedAt)} · hash{" "}
                          {source.contentHash.slice(0, 12)}
                        </p>
                        <p className="mt-1" style={{ color: "var(--muted)" }}>
                          Extraction: {source.extractionStatus} · v{source.sourceVersion}
                          {source.knowledgeChunkCount > 0
                            ? ` · indexed ${source.knowledgeChunkCount} chunks`
                            : ""}
                          {source.author ? ` · author ${source.author}` : ""}
                          {source.publishedAt
                            ? ` · published ${formatTime(source.publishedAt)}`
                            : ""}
                          {source.contentType ? ` · ${source.contentType}` : ""}
                        </p>
                        {source.canonicalUrl && source.canonicalUrl !== source.url ? (
                          <p style={{ color: "var(--muted)" }}>Canonical: {source.canonicalUrl}</p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {(source.snapshot ?? source.excerpt) &&
                          source.extractionStatus !== "FAILED" &&
                          source.extractionStatus !== "BLOCKED" ? (
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Extract claims from ${source.title}`}
                              className="rounded border px-2 py-0.5 text-[11px]"
                              style={{ borderColor: "var(--border)" }}
                              onClick={() => void extractClaims(active.id, source.id)}
                            >
                              Extract claims
                            </button>
                          ) : null}
                          {source.snapshot || source.excerpt ? (
                            <button
                              type="button"
                              aria-label={`Inspect source ${source.title}`}
                              className="rounded border px-2 py-0.5 text-[11px]"
                              style={{ borderColor: "var(--border)" }}
                              onClick={() =>
                                setInspectedSourceId((prev) =>
                                  prev === source.id ? "" : source.id,
                                )
                              }
                            >
                              {inspectedSourceId === source.id ? "Hide source" : "Inspect source"}
                            </button>
                          ) : null}
                          <label className="flex items-center gap-1 text-[11px]">
                            <input
                              type="checkbox"
                              aria-label={`Compare source ${source.title}`}
                              checked={compareSourceIds.includes(source.id)}
                              onChange={(event) =>
                                setCompareSourceIds((prev) =>
                                  event.target.checked
                                    ? [...prev, source.id]
                                    : prev.filter((id) => id !== source.id),
                                )
                              }
                            />
                            <span>Compare</span>
                          </label>
                        </div>
                        {inspectedSourceId === source.id ? (
                          <div
                            aria-label={`Source content ${source.title}`}
                            className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap rounded bg-neutral-100 p-2 dark:bg-neutral-900"
                          >
                            {source.snapshot ?? source.excerpt}
                            {source.snapshot ? null : (
                              <span style={{ color: "var(--muted)" }}>
                                {" "}
                                (excerpt only; full snapshot not stored)
                              </span>
                            )}
                          </div>
                        ) : null}
                        {source.injectionFlags.length > 0 ? (
                          <p className="mt-1" style={{ color: "var(--muted)" }}>
                            Prompt-injection flags: {source.injectionFlags.join(", ")}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 3.5.7 Evidence repository: claims, review, duplicates, conflicts */}
              <div className="mt-4">
                <h4 className="text-sm font-semibold">Evidence repository</h4>
                <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                  Claims ({claims.length}) · Duplicate groups {evidence?.duplicates.length ?? 0} ·
                  Conflicts {evidence?.conflicts.length ?? 0}
                </p>
                {evidence && evidence.conflicts.length > 0 ? (
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {evidence.conflicts.map((conflict, index) => (
                      <li key={conflict.claimId ?? conflict.findingId ?? index}>
                        Conflict: {conflict.summary}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {evidence && evidence.duplicates.length > 0 ? (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    Duplicate claims:{" "}
                    {evidence.duplicates
                      .map((d) => `"${d.normalizedText}" (${d.claimIds.length})`)
                      .join("; ")}
                  </p>
                ) : null}
                <form
                  className="mt-2 grid gap-1 text-xs"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void addClaim(active.id);
                  }}
                >
                  <select
                    aria-label="Claim source"
                    value={claimSourceId}
                    onChange={(event) => setClaimSourceId(event.target.value)}
                    className="rounded border px-2 py-1"
                  >
                    <option value="">Select a source</option>
                    {sources.map((source) => (
                      <option key={source.id} value={source.id}>
                        {source.title}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Claim text"
                    value={claimText}
                    onChange={(event) => setClaimText(event.target.value)}
                    placeholder="Claim statement"
                    className="rounded border px-2 py-1"
                  />
                  <input
                    aria-label="Claim quote"
                    value={claimQuote}
                    onChange={(event) => setClaimQuote(event.target.value)}
                    placeholder="Exact supporting quote from the source (optional)"
                    className="rounded border px-2 py-1"
                  />
                  <button
                    type="submit"
                    disabled={busy || !claimSourceId || !claimText.trim()}
                    className="rounded border px-2 py-1 text-xs"
                    style={{ borderColor: "var(--border)" }}
                  >
                    Add claim
                  </button>
                </form>
                {claims.length === 0 ? (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    No claims yet. Add a claim or extract claims from a captured source.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {claims.map((claim) => (
                      <li
                        key={claim.id}
                        className="rounded border p-2 text-xs"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <p>
                          <span className="rounded bg-neutral-200 px-1 py-0.5 text-[11px] font-medium dark:bg-neutral-800">
                            {claim.status}
                          </span>{" "}
                          {claim.origin === "AI_EXTRACTED" ? "AI extracted" : "User"} · {claim.text}
                        </p>
                        {claim.quote ? (
                          <p className="mt-1 italic" style={{ color: "var(--muted)" }}>
                            “{claim.quote}”
                          </p>
                        ) : null}
                        <p className="mt-1" style={{ color: "var(--muted)" }}>
                          Source: {sourceTitleById.get(claim.sourceId) ?? "Unknown source"}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <select
                            aria-label={`Claim status ${claim.text}`}
                            value={reviewStatusByClaim[claim.id] ?? claim.status}
                            onChange={(event) =>
                              setReviewStatusByClaim((prev) => ({
                                ...prev,
                                [claim.id]: event.target.value as ResearchClaimStatus,
                              }))
                            }
                            className="rounded border px-1 py-0.5 text-[11px]"
                          >
                            {CLAIM_STATUSES.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </select>
                          <input
                            aria-label={`Review note ${claim.text}`}
                            value={reviewNotes[claim.id] ?? ""}
                            onChange={(event) =>
                              setReviewNotes((prev) => ({
                                ...prev,
                                [claim.id]: event.target.value,
                              }))
                            }
                            placeholder="Review note"
                            className="rounded border px-1 py-0.5 text-[11px]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Review claim ${claim.text}`}
                            className="rounded border px-2 py-0.5 text-[11px]"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void reviewClaim(active.id, claim)}
                          >
                            Review claim
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Claim history ${claim.text}`}
                            className="rounded border px-2 py-0.5 text-[11px]"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void loadClaimHistory(active.id, claim.id)}
                          >
                            History
                          </button>
                        </div>
                        {historyByClaim[claim.id] ? (
                          <ul
                            className="mt-1 space-y-0.5 text-[11px]"
                            style={{ color: "var(--muted)" }}
                          >
                            {historyByClaim[claim.id]?.map((entry) => (
                              <li key={entry.id}>
                                {formatTime(entry.createdAt)} · {entry.action}
                                {entry.toStatus ? ` → ${entry.toStatus}` : ""}
                                {entry.note ? ` · ${entry.note}` : ""}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 3.5.9 Market engine: typed sizing with provenance + sections */}
              {active.capability === "MARKET" ? (
                <div className="mt-4" aria-label="Market analysis">
                  <h4 className="text-sm font-semibold">
                    Market analysis ({marketAnalyses.length})
                  </h4>
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    Synthesized only from grounded claims. Every sizing figure is typed; figures
                    without provenance are downgraded to UNSUPPORTED by the server.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                    onClick={() => void generateMarket(active.id)}
                  >
                    Generate market analysis
                  </button>
                  {marketAnalyses.length > 1 ? (
                    <div className="mt-2 flex flex-wrap gap-1 text-xs">
                      {marketAnalyses.map((analysis) => (
                        <button
                          key={analysis.id}
                          type="button"
                          className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                          style={{
                            borderColor: "var(--border)",
                            fontWeight: selectedMarket?.id === analysis.id ? 600 : 400,
                          }}
                          onClick={() => setMarketAnalysisId(analysis.id)}
                        >
                          {formatTime(analysis.createdAt)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {selectedMarket ? (
                    <div className="mt-2 text-xs">
                      <p>{selectedMarket.report.landscape}</p>
                      <table className="mt-2 w-full border-collapse" aria-label="Market sizing">
                        <thead>
                          <tr>
                            <th
                              className="border px-1 py-0.5 text-left"
                              style={{ borderColor: "var(--border)" }}
                            >
                              Tier
                            </th>
                            <th
                              className="border px-1 py-0.5 text-left"
                              style={{ borderColor: "var(--border)" }}
                            >
                              Figure
                            </th>
                            <th
                              className="border px-1 py-0.5 text-left"
                              style={{ borderColor: "var(--border)" }}
                            >
                              Type
                            </th>
                            <th
                              className="border px-1 py-0.5 text-left"
                              style={{ borderColor: "var(--border)" }}
                            >
                              Amount
                            </th>
                            <th
                              className="border px-1 py-0.5 text-left"
                              style={{ borderColor: "var(--border)" }}
                            >
                              Provenance
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {[
                            selectedMarket.report.sizing.tam,
                            selectedMarket.report.sizing.sam,
                            selectedMarket.report.sizing.som,
                          ].map((figure) => (
                            <tr key={figure?.tier ?? "none"}>
                              <td
                                className="border px-1 py-0.5 font-medium"
                                style={{ borderColor: "var(--border)" }}
                              >
                                {figure?.tier ?? "—"}
                              </td>
                              <td
                                className="border px-1 py-0.5"
                                style={{ borderColor: "var(--border)" }}
                              >
                                {figure?.label ?? "Not estimated"}
                              </td>
                              <td
                                className="border px-1 py-0.5"
                                style={{ borderColor: "var(--border)" }}
                              >
                                {figure?.type ?? "—"}
                              </td>
                              <td
                                className="border px-1 py-0.5"
                                style={{ borderColor: "var(--border)" }}
                              >
                                {formatFigureAmount(figure)}
                              </td>
                              <td
                                className="border px-1 py-0.5"
                                style={{ borderColor: "var(--border)" }}
                              >
                                {figure?.type === "PUBLISHED" ? (
                                  <>
                                    {figure.claimId
                                      ? `Claim ${figure.claimId.slice(0, 8)}${claimTextById.get(figure.claimId) ? `: “${claimTextById.get(figure.claimId)}”` : ""}`
                                      : ""}
                                    {figure.sourceId
                                      ? ` · Source ${figure.sourceId.slice(0, 8)}`
                                      : ""}
                                  </>
                                ) : figure?.type === "CALCULATED" ? (
                                  <>
                                    {figure.formula ? `${figure.formula} · ` : ""}
                                    {figure.inputs
                                      .map(
                                        (input) =>
                                          `${input.label} = ${input.value} (${input.kind.toLowerCase()})`,
                                      )
                                      .join("; ")}
                                  </>
                                ) : figure?.type === "ASSUMPTION" ? (
                                  "Assumption — unverified"
                                ) : (
                                  (figure?.note ?? "No provenance")
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {selectedMarket.report.segments.length > 0 ? (
                        <div className="mt-2">
                          <p className="font-medium">Segments</p>
                          <ul className="mt-0.5 list-disc pl-4">
                            {selectedMarket.report.segments.map((segment) => (
                              <li key={segment.name}>
                                {segment.name} — {segment.description}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {selectedMarket.report.geography.length > 0 ? (
                        <div className="mt-2">
                          <p className="font-medium">Geography</p>
                          <ul className="mt-0.5 list-disc pl-4">
                            {selectedMarket.report.geography.map((segment) => (
                              <li key={segment.name}>
                                {segment.name} — {segment.description}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {[
                        ["Trends", selectedMarket.report.trends],
                        ["Growth drivers", selectedMarket.report.growthDrivers],
                        ["Barriers", selectedMarket.report.barriers],
                        ["Regulatory", selectedMarket.report.regulatory],
                      ].map(([title, items]) =>
                        (items as typeof selectedMarket.report.trends).length > 0 ? (
                          <div className="mt-2" key={title as string}>
                            <p className="font-medium">{title as string}</p>
                            <ul className="mt-0.5 list-disc pl-4">
                              {(items as typeof selectedMarket.report.trends).map((item) => (
                                <li key={item.statement}>{item.statement}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null,
                      )}
                      <p className="mt-2">
                        <span className="font-medium">Opportunity:</span>{" "}
                        {selectedMarket.report.opportunity}
                      </p>
                      <p className="mt-1" style={{ color: "var(--muted)" }}>
                        Generated {formatTime(selectedMarket.createdAt)}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      No market analysis yet. Capture sources, extract claims, then generate one.
                    </p>
                  )}
                </div>
              ) : null}

              {/* 3.5.10 Competitor engine: grounded profiles + snapshot compare */}
              {active.capability === "COMPETITOR" ? (
                <div className="mt-4" aria-label="Competitor analysis">
                  <h4 className="text-sm font-semibold">
                    Competitor analysis ({competitorAnalyses.length})
                  </h4>
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    Profiles synthesized only from grounded claims. VERIFIED means evidence was
                    checked against the cited claim; UNVERIFIED and NOT_MENTIONED mean the evidence
                    does not say — absence of evidence is never presented as absence of a feature.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                    onClick={() => void generateCompetitor(active.id)}
                  >
                    Generate competitor analysis
                  </button>
                  {competitorAnalyses.length > 1 ? (
                    <div className="mt-2 flex flex-wrap gap-1 text-xs">
                      {competitorAnalyses.map((analysis) => (
                        <button
                          key={analysis.id}
                          type="button"
                          className="rounded border px-1.5 py-0.5"
                          style={{
                            borderColor: "var(--border)",
                            fontWeight: selectedCompetitor?.id === analysis.id ? 600 : 400,
                          }}
                          onClick={() => setCompetitorAnalysisId(analysis.id)}
                        >
                          {formatTime(analysis.createdAt)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {selectedCompetitor ? (
                    <div className="mt-2 space-y-3 text-xs">
                      {selectedCompetitor.report.profiles.map((profile) => (
                        <div
                          key={profile.company}
                          className="rounded border p-2"
                          style={{ borderColor: "var(--border)" }}
                          aria-label={`Competitor profile ${profile.company}`}
                        >
                          <p className="text-sm font-semibold">{profile.company}</p>
                          {profile.product ? <p>Product: {profile.product}</p> : null}
                          {profile.website ? <p>Website: {profile.website}</p> : null}
                          {profile.targetAudience ? (
                            <p>Audience: {profile.targetAudience}</p>
                          ) : null}
                          {profile.positioning ? <p>Positioning: {profile.positioning}</p> : null}
                          {profile.capabilities.length > 0 ? (
                            <table
                              className="mt-2 w-full border-collapse"
                              aria-label={`Capabilities of ${profile.company}`}
                            >
                              <thead>
                                <tr>
                                  <th
                                    className="border px-1 py-0.5 text-left"
                                    style={{ borderColor: "var(--border)" }}
                                  >
                                    Capability
                                  </th>
                                  <th
                                    className="border px-1 py-0.5 text-left"
                                    style={{ borderColor: "var(--border)" }}
                                  >
                                    Status
                                  </th>
                                  <th
                                    className="border px-1 py-0.5 text-left"
                                    style={{ borderColor: "var(--border)" }}
                                  >
                                    Evidence
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {profile.capabilities.map((capability) => (
                                  <tr key={capability.name}>
                                    <td
                                      className="border px-1 py-0.5"
                                      style={{ borderColor: "var(--border)" }}
                                    >
                                      {capability.name}
                                    </td>
                                    <td
                                      className="border px-1 py-0.5 font-medium"
                                      style={{
                                        borderColor: "var(--border)",
                                        color:
                                          capability.status === "VERIFIED"
                                            ? "var(--success, #15803d)"
                                            : capability.status === "UNVERIFIED"
                                              ? "var(--warning, #b45309)"
                                              : "var(--muted)",
                                        fontStyle:
                                          capability.status === "NOT_MENTIONED"
                                            ? "italic"
                                            : "normal",
                                      }}
                                    >
                                      {capability.status}
                                    </td>
                                    <td
                                      className="border px-1 py-0.5"
                                      style={{ borderColor: "var(--border)" }}
                                    >
                                      {capability.evidence.length === 0
                                        ? "—"
                                        : capability.evidence.map((item) => (
                                            <span key={item.claimId} className="block">
                                              “{item.quote}” · retrieved{" "}
                                              {formatTime(item.retrievedAt)}
                                            </span>
                                          ))}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : null}
                          {profile.pricing.length > 0 ? (
                            <div className="mt-2">
                              <p className="font-medium">Pricing</p>
                              <ul className="mt-0.5 list-disc pl-4">
                                {profile.pricing.map((row) => (
                                  <li key={row.label}>
                                    {row.label}:{" "}
                                    {row.amount === null
                                      ? "amount not stated"
                                      : `${row.currency ?? ""} ${row.amount.toLocaleString()}`.trim()}
                                    {row.retrievedAt
                                      ? ` · retrieved ${formatTime(row.retrievedAt)}`
                                      : ""}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {profile.integrations.length > 0 ? (
                            <p className="mt-2">
                              <span className="font-medium">Integrations:</span>{" "}
                              {profile.integrations.join(", ")}
                            </p>
                          ) : null}
                          {profile.strengths.length > 0 ? (
                            <div className="mt-2">
                              <p className="font-medium">Strengths</p>
                              <ul className="mt-0.5 list-disc pl-4">
                                {profile.strengths.map((strength) => (
                                  <li key={strength}>{strength}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {profile.weaknesses.length > 0 ? (
                            <div className="mt-2">
                              <p className="font-medium">Weaknesses</p>
                              <ul className="mt-0.5 list-disc pl-4">
                                {profile.weaknesses.map((weakness) => (
                                  <li key={weakness}>{weakness}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          <p className="mt-2" style={{ color: "var(--muted)" }}>
                            Sources: {profile.sourceIds.length}
                            {profile.lastVerifiedAt
                              ? ` · Last verified ${formatTime(profile.lastVerifiedAt)}`
                              : " · Not yet verified against a source"}
                          </p>
                        </div>
                      ))}
                      {selectedCompetitor.report.profiles.length === 0 ? (
                        <p style={{ color: "var(--muted)" }}>
                          No competitor profiles in this snapshot.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      No competitor analysis yet. Capture sources, extract claims, then generate
                      one.
                    </p>
                  )}
                  {competitorAnalyses.length >= 2 ? (
                    <div className="mt-3 text-xs" aria-label="Compare competitor snapshots">
                      <p className="font-medium">Compare snapshots (on-demand monitoring)</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <select
                          aria-label="Compare from snapshot"
                          value={compareFromId}
                          onChange={(event) => setCompareFromId(event.target.value)}
                          className="rounded border px-1 py-0.5"
                        >
                          <option value="">From…</option>
                          {competitorAnalyses.map((analysis) => (
                            <option key={analysis.id} value={analysis.id}>
                              {formatTime(analysis.createdAt)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Compare to snapshot"
                          value={compareToId}
                          onChange={(event) => setCompareToId(event.target.value)}
                          className="rounded border px-1 py-0.5"
                        >
                          <option value="">To…</option>
                          {competitorAnalyses.map((analysis) => (
                            <option key={analysis.id} value={analysis.id}>
                              {formatTime(analysis.createdAt)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy || !compareFromId || !compareToId}
                          className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                          style={{ borderColor: "var(--border)" }}
                          onClick={() => void runCompetitorCompare(active.id)}
                        >
                          Compare snapshots
                        </button>
                      </div>
                      {competitorCompare ? (
                        <div className="mt-2 space-y-1">
                          {competitorCompare.profilesAdded.length > 0 ? (
                            <p>Profiles added: {competitorCompare.profilesAdded.join(", ")}</p>
                          ) : null}
                          {competitorCompare.profilesRemoved.length > 0 ? (
                            <p>Profiles removed: {competitorCompare.profilesRemoved.join(", ")}</p>
                          ) : null}
                          {competitorCompare.capabilityChanges.length > 0 ? (
                            <ul className="list-disc pl-4">
                              {competitorCompare.capabilityChanges.map((change) => (
                                <li key={`${change.company}-${change.capability}`}>
                                  {change.company} · {change.capability}: {change.from ?? "—"} →{" "}
                                  {change.to ?? "—"}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {competitorCompare.pricingChanges.length > 0 ? (
                            <ul className="list-disc pl-4">
                              {competitorCompare.pricingChanges.map((change) => (
                                <li key={`${change.company}-${change.label}`}>
                                  {change.company} · {change.label}: {change.fromAmount ?? "—"}{" "}
                                  {change.fromCurrency ?? ""} → {change.toAmount ?? "—"}{" "}
                                  {change.toCurrency ?? ""}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {competitorCompare.profilesAdded.length === 0 &&
                          competitorCompare.profilesRemoved.length === 0 &&
                          competitorCompare.capabilityChanges.length === 0 &&
                          competitorCompare.pricingChanges.length === 0 ? (
                            <p style={{ color: "var(--muted)" }}>
                              No changes between these snapshots.
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* 3.5.11 Customer engine: verbatim quotes, recomputed counts */}
              {active.capability === "CUSTOMER" ? (
                <div className="mt-4" aria-label="Customer analysis">
                  <h4 className="text-sm font-semibold">
                    Customer analysis ({customerAnalyses.length})
                  </h4>
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    Themes are linked to verbatim customer quotes with server-recomputed supporting
                    counts. Participants are shown only when a source attributes them.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                    onClick={() => void generateCustomer(active.id)}
                  >
                    Generate customer analysis
                  </button>
                  {customerAnalyses.length > 1 ? (
                    <div className="mt-2 flex flex-wrap gap-1 text-xs">
                      {customerAnalyses.map((analysis) => (
                        <button
                          key={analysis.id}
                          type="button"
                          className="rounded border px-1.5 py-0.5"
                          style={{
                            borderColor: "var(--border)",
                            fontWeight: selectedCustomer?.id === analysis.id ? 600 : 400,
                          }}
                          onClick={() => setCustomerAnalysisId(analysis.id)}
                        >
                          {formatTime(analysis.createdAt)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {selectedCustomer ? (
                    <div className="mt-2 text-xs">
                      <p style={{ color: "var(--muted)" }}>
                        Sample: {selectedCustomer.report.sampleSize.claims} claim(s) ·{" "}
                        {selectedCustomer.report.sampleSize.sources} source(s) ·{" "}
                        {selectedCustomer.report.sampleSize.participantsReported} participant(s)
                        reported
                      </p>
                      {selectedCustomer.report.generalizationWarning ? (
                        <p className="mt-1 font-medium text-amber-600" role="status">
                          {selectedCustomer.report.generalizationWarning}
                        </p>
                      ) : null}
                      {selectedCustomer.report.themes.length > 0 ? (
                        <div className="mt-2 space-y-2">
                          {selectedCustomer.report.themes.map((theme) => (
                            <div
                              key={theme.name}
                              className="rounded border p-2"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <p className="font-medium">
                                {theme.name} · {theme.sentiment} · {theme.supportingObservations}{" "}
                                supporting observation(s)
                              </p>
                              <p className="mt-0.5">{theme.statement}</p>
                              {theme.quotes.length > 0 ? (
                                <ul className="mt-1 list-disc pl-4">
                                  {theme.quotes.map((quote) => (
                                    <li key={quote.claimId}>
                                      “{quote.quote}”
                                      {quote.participantName ? ` — ${quote.participantName}` : ""}
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {[
                        ["Pain points", selectedCustomer.report.painPoints],
                        ["Jobs-to-be-done", selectedCustomer.report.jobsToBeDone],
                        ["Contradictory feedback", selectedCustomer.report.contradictions],
                      ].map(([title, items]) =>
                        (items as typeof selectedCustomer.report.painPoints).length > 0 ? (
                          <div className="mt-2" key={title as string}>
                            <p className="font-medium">{title as string}</p>
                            <ul className="mt-0.5 list-disc pl-4">
                              {(items as typeof selectedCustomer.report.painPoints).map((item) => (
                                <li key={item.statement}>{item.statement}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null,
                      )}
                      {selectedCustomer.report.segments.length > 0 ? (
                        <div className="mt-2">
                          <p className="font-medium">Segments</p>
                          <ul className="mt-0.5 list-disc pl-4">
                            {selectedCustomer.report.segments.map((segment) => (
                              <li key={segment.name}>
                                {segment.name} · {segment.sentiment} · {segment.claimIds.length}{" "}
                                claim(s)
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {selectedCustomer.report.gaps.length > 0 ? (
                        <div className="mt-2">
                          <p className="font-medium">Research gaps</p>
                          <ul className="mt-0.5 list-disc pl-4">
                            {selectedCustomer.report.gaps.map((gap) => (
                              <li key={gap.area}>
                                {gap.area}: {gap.reason} ({gap.observations} observation(s))
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      No customer analysis yet. Capture interview/feedback sources and extract
                      claims first.
                    </p>
                  )}
                </div>
              ) : null}

              {active.capability === "PRODUCT_DISCOVERY" ? (
                <div className="mt-4" aria-label="Opportunity analysis">
                  <h4 className="text-sm font-semibold">
                    Opportunity analysis ({opportunityAnalyses.length})
                  </h4>
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    Ranked by server-computed score. Evidence strength and scores are never taken
                    from the model — they are recomputed from typed inputs. Opportunities without
                    evidence, an assumption, a risk, and a validation experiment are dropped.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                    onClick={() => void generateOpportunity(active.id)}
                  >
                    Generate opportunity analysis
                  </button>
                  {opportunityAnalyses.length > 1 ? (
                    <div className="mt-2 flex flex-wrap gap-1 text-xs">
                      {opportunityAnalyses.map((analysis) => (
                        <button
                          key={analysis.id}
                          type="button"
                          className="rounded border px-2 py-0.5"
                          style={{
                            borderColor: "var(--border)",
                            fontWeight: selectedOpportunity?.id === analysis.id ? 600 : 400,
                          }}
                          onClick={() => setOpportunityAnalysisId(analysis.id)}
                        >
                          {new Date(analysis.createdAt).toLocaleTimeString()}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {selectedOpportunity ? (
                    <div className="mt-2 text-xs">
                      <p style={{ color: "var(--muted)" }}>
                        {selectedOpportunity.report.opportunities.length} ranked ·{" "}
                        {selectedOpportunity.report.droppedCount} dropped by the evidence gate
                      </p>
                      {selectedOpportunity.report.opportunities.length > 0 ? (
                        <div className="mt-2 space-y-2">
                          {selectedOpportunity.report.opportunities.map((opp, index) => (
                            <div
                              key={opp.title}
                              className="rounded border p-2"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <p className="font-medium">
                                #{index + 1} {opp.title}
                                <span
                                  className="ml-2 font-normal"
                                  style={{ color: "var(--muted)" }}
                                >
                                  score:{" "}
                                  {opp.score === null
                                    ? "not scored — inputs incomplete"
                                    : opp.score}
                                  {" · "}framework: {opp.scoreInputs.framework}
                                </span>
                              </p>
                              <p className="mt-1">
                                Evidence strength: {opp.evidenceStrength.score}/100 (
                                {opp.evidenceStrength.supportingClaims} supporting ·{" "}
                                {opp.evidenceStrength.contradictingClaims} contradicting)
                              </p>
                              <p className="mt-1">{opp.problem}</p>
                              <p className="mt-0.5" style={{ color: "var(--muted)" }}>
                                Segment: {opp.targetSegment} · Direction: {opp.solutionDirection}
                              </p>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {opp.scoreInputs.inputs.map((input) => (
                                  <span
                                    key={input.key}
                                    className="rounded border px-1.5 py-0.5"
                                    style={{
                                      borderColor: "var(--border)",
                                      background:
                                        input.origin === "HUMAN_ENTERED"
                                          ? "rgba(59,130,246,0.15)"
                                          : "transparent",
                                    }}
                                  >
                                    {input.key}: {input.value}{" "}
                                    <span style={{ color: "var(--muted)" }}>
                                      {input.origin === "HUMAN_ENTERED" ? "· yours" : "· AI"}
                                    </span>
                                  </span>
                                ))}
                              </div>
                              {opp.assumptions.length > 0 ? (
                                <div className="mt-1">
                                  <p className="font-medium">Assumptions</p>
                                  <ul className="mt-0.5 list-disc pl-4">
                                    {opp.assumptions.map((a) => (
                                      <li key={a.statement}>{a.statement}</li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}
                              {opp.risks.length > 0 ? (
                                <div className="mt-1">
                                  <p className="font-medium">Risks</p>
                                  <ul className="mt-0.5 list-disc pl-4">
                                    {opp.risks.map((risk) => (
                                      <li key={risk}>{risk}</li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}
                              {opp.alternatives.length > 0 ? (
                                <div className="mt-1">
                                  <p className="font-medium">Alternatives considered</p>
                                  <ul className="mt-0.5 list-disc pl-4">
                                    {opp.alternatives.map((alt) => (
                                      <li key={alt}>{alt}</li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}
                              {opp.validationExperiments.length > 0 ? (
                                <div className="mt-1">
                                  <p className="font-medium">Validation experiments</p>
                                  <ul className="mt-0.5 list-disc pl-4">
                                    {opp.validationExperiments.map((exp) => (
                                      <li key={exp.name}>
                                        {exp.name}: {exp.hypothesis} (measure: {exp.metric})
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}
                              <p className="mt-1" style={{ color: "var(--muted)" }}>
                                Differentiation: {opp.differentiationHypothesis}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                          No opportunity passed the evidence gate.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      No opportunity analysis yet. Capture evidence sources and extract claims
                      first.
                    </p>
                  )}
                </div>
              ) : null}

              {active.capability === "TECHNICAL" ? (
                <div className="mt-4" aria-label="Technical feasibility analysis">
                  <h4 className="text-sm font-semibold">
                    Technical feasibility ({technicalAnalyses.length})
                  </h4>
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    Options compared across the same criteria with claim-linked assessments.
                    Uncertainties without supporting evidence require a benchmark; workload facts
                    without a real claim are demoted to assumptions server-side.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                    onClick={() => void generateTechnical(active.id)}
                  >
                    Generate technical analysis
                  </button>
                  {technicalAnalyses.length > 1 ? (
                    <div className="mt-2 flex flex-wrap gap-1 text-xs">
                      {technicalAnalyses.map((analysis) => (
                        <button
                          key={analysis.id}
                          type="button"
                          className="rounded border px-2 py-0.5"
                          style={{
                            borderColor: "var(--border)",
                            fontWeight: selectedTechnical?.id === analysis.id ? 600 : 400,
                          }}
                          onClick={() => setTechnicalAnalysisId(analysis.id)}
                        >
                          {new Date(analysis.createdAt).toLocaleTimeString()}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {selectedTechnical ? (
                    <div className="mt-2 text-xs">
                      {selectedTechnical.report.recommendation ? (
                        <p className="font-medium" role="status">
                          Recommendation: {selectedTechnical.report.recommendation.optionName} —{" "}
                          {selectedTechnical.report.recommendation.rationale} (
                          {selectedTechnical.report.recommendation.claimIds.length} evidence
                          claim(s))
                        </p>
                      ) : (
                        <p className="font-medium text-amber-600" role="status">
                          No recommendation — the evidence did not support one yet.
                        </p>
                      )}
                      {selectedTechnical.report.workloadAssumptions.length > 0 ? (
                        <div className="mt-2">
                          <p className="font-medium">Workload assumptions</p>
                          <ul className="mt-0.5 list-disc pl-4">
                            {selectedTechnical.report.workloadAssumptions.map((w) => (
                              <li key={w.statement}>
                                {w.statement}{" "}
                                <span style={{ color: "var(--muted)" }}>
                                  · {w.origin === "CLAIM" ? "from evidence" : "assumption"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {selectedTechnical.report.options.length > 0 ? (
                        <div className="mt-2 space-y-2">
                          {selectedTechnical.report.options.map((option) => (
                            <div
                              key={option.name}
                              className="rounded border p-2"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <p className="font-medium">{option.name}</p>
                              <p className="mt-0.5" style={{ color: "var(--muted)" }}>
                                {option.summary}
                              </p>
                              {option.criteria.length > 0 ? (
                                <div className="mt-1 space-y-1">
                                  {option.criteria.map((criterion) => (
                                    <div key={criterion.criterion}>
                                      <p className="font-medium">{criterion.criterion}</p>
                                      <p>{criterion.assessment}</p>
                                      <p style={{ color: "var(--muted)" }}>
                                        Complexity: {criterion.operationalComplexity} · Licensing:{" "}
                                        {criterion.licensingNotes} · Security:{" "}
                                        {criterion.securityNotes} · Evidence:{" "}
                                        {criterion.claimIds.length} claim(s)
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                              {option.costEstimates.length > 0 ? (
                                <ul className="mt-1 list-disc pl-4">
                                  {option.costEstimates.map((cost) => (
                                    <li key={cost.label}>
                                      {cost.label}: {cost.amount} {cost.currency} — {cost.basis}
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                          No options compared yet.
                        </p>
                      )}
                      {selectedTechnical.report.uncertainties.length > 0 ? (
                        <div className="mt-2">
                          <p className="font-medium">Uncertainties</p>
                          <ul className="mt-0.5 list-disc pl-4">
                            {selectedTechnical.report.uncertainties.map((u) => (
                              <li key={u.statement}>
                                {u.statement}
                                {u.requiresBenchmark ? (
                                  <span className="font-medium text-amber-600">
                                    {" "}
                                    · requires benchmark
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {selectedTechnical.report.benchmarks.length > 0 ? (
                        <div className="mt-2">
                          <p className="font-medium">Benchmarks</p>
                          <ul className="mt-0.5 list-disc pl-4">
                            {selectedTechnical.report.benchmarks.map((b) => (
                              <li key={b.name}>
                                {b.name}: {b.setup} (measures: {b.measures})
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                      No technical analysis yet. Capture capability/documentation sources and
                      extract claims first.
                    </p>
                  )}
                </div>
              ) : null}

              {/* 3.5.14: deterministic verification panel (all sessions). */}
              <div className="mt-4" aria-label="Verification">
                <h4 className="text-sm font-semibold">
                  Verification ({verificationAnalyses.length})
                </h4>
                <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                  Deterministic re-check of every claim and finding against its cited source:
                  citation exists, quote matches, numbers appear in the source, source freshness,
                  contradictions. No model is involved.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                  onClick={() => void runVerificationNow(active.id)}
                >
                  Run verification
                </button>
                {verificationAnalyses.length > 1 ? (
                  <div className="mt-2 flex flex-wrap gap-1 text-xs">
                    {verificationAnalyses.map((analysis) => (
                      <button
                        key={analysis.id}
                        type="button"
                        className="rounded border px-2 py-0.5"
                        style={{
                          borderColor: "var(--border)",
                          fontWeight: selectedVerification?.id === analysis.id ? 600 : 400,
                        }}
                        onClick={() => setVerificationAnalysisId(analysis.id)}
                      >
                        {new Date(analysis.createdAt).toLocaleTimeString()}
                      </button>
                    ))}
                  </div>
                ) : null}
                {selectedVerification ? (
                  <div className="mt-2 text-xs">
                    <p style={{ color: "var(--muted)" }}>
                      Checked {selectedVerification.report.scope.claimsChecked} claim(s) ·{" "}
                      {selectedVerification.report.scope.findingsChecked} finding(s) · Verified{" "}
                      {selectedVerification.report.counts.VERIFIED} · Partial{" "}
                      {selectedVerification.report.counts.PARTIALLY_SUPPORTED} · Conflicting{" "}
                      {selectedVerification.report.counts.CONFLICTING} · Unsupported{" "}
                      {selectedVerification.report.counts.UNSUPPORTED} · Needs review{" "}
                      {selectedVerification.report.counts.REQUIRES_REVIEW}
                    </p>
                    {(
                      [
                        ["FINDING", "Findings"],
                        ["CLAIM", "Claims"],
                      ] as const
                    ).map(([subjectType, title]) => {
                      const rows = selectedVerification.report.results.filter(
                        (result) => result.subjectType === subjectType,
                      );
                      return rows.length > 0 ? (
                        <div className="mt-2" key={subjectType}>
                          <p className="font-medium">{title}</p>
                          <ul className="mt-0.5 space-y-1">
                            {rows.map((result) => (
                              <li
                                key={`${result.subjectType}-${result.subjectId}`}
                                className="rounded border p-2"
                                style={{ borderColor: "var(--border)" }}
                              >
                                <p>
                                  <span className="font-medium">{result.status}</span>{" "}
                                  <span style={{ color: "var(--muted)" }}>{result.summary}</span>
                                </p>
                                {result.checks
                                  .filter((check) => check.outcome !== "PASS")
                                  .map((check, index) => (
                                    <p
                                      key={`${check.kind}-${check.claimId ?? ""}-${index}`}
                                      className={
                                        check.outcome === "FAIL"
                                          ? "font-medium text-red-600"
                                          : "text-amber-600"
                                      }
                                    >
                                      {check.kind} ({check.outcome}): {check.detail}
                                    </p>
                                  ))}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null;
                    })}
                  </div>
                ) : (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    No verification run yet. Run one after capturing sources and claims.
                  </p>
                )}
              </div>

              {/* 3.5.15: critic & challenge panel (all sessions). */}
              <div className="mt-4" aria-label="Critic challenges">
                <h4 className="text-sm font-semibold">
                  Critic challenges ({criticAnalyses.length})
                </h4>
                <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                  An independent challenge pass over the same evidence: thin samples, unsupported
                  assumptions, contradictions, missing competitor coverage, and overreach are
                  flagged with severity and a recommended experiment. It mutates nothing, and an
                  empty result is not an approval.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                  onClick={() => void generateCritic(active.id)}
                >
                  Run critic
                </button>
                {criticAnalyses.length > 1 ? (
                  <div className="mt-2 flex flex-wrap gap-1 text-xs">
                    {criticAnalyses.map((analysis) => (
                      <button
                        key={analysis.id}
                        type="button"
                        className="rounded border px-2 py-0.5"
                        style={{
                          borderColor: "var(--border)",
                          fontWeight: selectedCritic?.id === analysis.id ? 600 : 400,
                        }}
                        onClick={() => setCriticAnalysisId(analysis.id)}
                      >
                        {new Date(analysis.createdAt).toLocaleTimeString()}
                      </button>
                    ))}
                  </div>
                ) : null}
                {selectedCritic ? (
                  <div className="mt-2 text-xs">
                    <p style={{ color: "var(--muted)" }}>
                      Examined {selectedCritic.report.coverage.claimsExamined} claim(s) ·{" "}
                      {selectedCritic.report.coverage.findingsExamined} finding(s) ·{" "}
                      {selectedCritic.report.coverage.analysesExamined} analysis snapshot(s) ·
                      unsupported share{" "}
                      {Math.round(selectedCritic.report.coverage.unsupportedShare * 100)}%
                      {selectedCritic.report.coverage.smallSample ? (
                        <span className="font-medium text-amber-600"> · small sample</span>
                      ) : null}
                    </p>
                    <p className="mt-1 font-medium" role="status">
                      {selectedCritic.report.summary}
                    </p>
                    {[...new Set(selectedCritic.report.challenges.map((c) => c.kind))].map(
                      (kind) => (
                        <div className="mt-2" key={kind}>
                          <p className="font-medium">{kind}</p>
                          <ul className="mt-0.5 space-y-1">
                            {selectedCritic.report.challenges
                              .filter((challenge) => challenge.kind === kind)
                              .map((challenge, index) => (
                                <li
                                  key={`${challenge.targetType}-${challenge.targetId ?? "session"}-${index}`}
                                  className="rounded border p-2"
                                  style={{ borderColor: "var(--border)" }}
                                >
                                  <p>
                                    <span
                                      className={
                                        challenge.severity === "HIGH"
                                          ? "font-medium text-red-600"
                                          : challenge.severity === "MEDIUM"
                                            ? "font-medium text-amber-600"
                                            : "font-medium"
                                      }
                                    >
                                      {challenge.severity}
                                    </span>{" "}
                                    <span style={{ color: "var(--muted)" }}>
                                      {challenge.targetType}
                                      {challenge.targetId ? ` · ${challenge.targetId}` : ""} ·
                                      evidence {challenge.evidenceClaimIds.length} claim(s)
                                    </span>
                                  </p>
                                  <p className="mt-0.5">{challenge.statement}</p>
                                  {challenge.recommendedExperiment ? (
                                    <p className="mt-0.5" style={{ color: "var(--muted)" }}>
                                      Experiment: {challenge.recommendedExperiment}
                                    </p>
                                  ) : null}
                                </li>
                              ))}
                          </ul>
                        </div>
                      ),
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    No critic run yet. Run one after capturing evidence and drafting findings.
                  </p>
                )}
              </div>

              {/* Findings */}
              <div className="mt-4">
                <h4 className="text-sm font-semibold">Findings ({findings.length})</h4>
                <form
                  className="mt-2 grid gap-1 text-xs"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void addFinding(active.id);
                  }}
                >
                  <textarea
                    aria-label="Finding statement"
                    value={findingStatement}
                    onChange={(event) => setFindingStatement(event.target.value)}
                    placeholder="Finding statement"
                    rows={2}
                    className="rounded border px-2 py-1"
                  />
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Finding status"
                      value={findingStatus}
                      onChange={(event) =>
                        setFindingStatus(event.target.value as ResearchFindingStatus)
                      }
                      className="rounded border px-2 py-1"
                    >
                      {FINDING_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="Finding notes"
                      value={findingNotes}
                      onChange={(event) => setFindingNotes(event.target.value)}
                      placeholder="Notes (optional)"
                      className="flex-1 rounded border px-2 py-1"
                    />
                  </div>
                  {sources.length > 0 ? (
                    <fieldset
                      className="rounded border p-2"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <legend className="px-1 text-[11px]">Evidence sources</legend>
                      <div className="flex flex-wrap gap-2">
                        {sources.map((source) => (
                          <label key={source.id} className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              aria-label={`Link source ${source.title}`}
                              checked={findingSourceIds.includes(source.id)}
                              onChange={(event) =>
                                setFindingSourceIds((prev) =>
                                  event.target.checked
                                    ? [...prev, source.id]
                                    : prev.filter((id) => id !== source.id),
                                )
                              }
                            />
                            <span>{source.title}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ) : null}
                  {claims.length > 0 ? (
                    <fieldset
                      className="rounded border p-2"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <legend className="px-1 text-[11px]">Evidence claims</legend>
                      <div className="flex flex-wrap gap-2">
                        {claims.map((claim) => (
                          <label key={claim.id} className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              aria-label={`Link claim ${claim.text}`}
                              checked={findingClaimIds.includes(claim.id)}
                              onChange={(event) =>
                                setFindingClaimIds((prev) =>
                                  event.target.checked
                                    ? [...prev, claim.id]
                                    : prev.filter((id) => id !== claim.id),
                                )
                              }
                            />
                            <span>{claim.text}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ) : null}
                  <button
                    type="submit"
                    disabled={busy || !findingStatement.trim()}
                    className="rounded border px-2 py-1 text-xs"
                    style={{ borderColor: "var(--border)" }}
                  >
                    Add finding
                  </button>
                </form>

                {findings.length === 0 ? (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    No findings yet. Supported findings need at least one linked source.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {findings.map((finding) => (
                      <li
                        key={finding.id}
                        className="rounded border p-2 text-xs"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <p>
                          <span className="rounded bg-neutral-200 px-1 py-0.5 text-[11px] font-medium dark:bg-neutral-800">
                            {finding.status}
                          </span>{" "}
                          {finding.statement}
                        </p>
                        {finding.notes ? (
                          <p className="mt-1" style={{ color: "var(--muted)" }}>
                            {finding.notes}
                          </p>
                        ) : null}
                        {finding.sourceIds.length > 0 ? (
                          <p className="mt-1" style={{ color: "var(--muted)" }}>
                            Evidence:{" "}
                            {finding.sourceIds
                              .map((id) => sourceTitleById.get(id) ?? "Source in another session")
                              .join("; ")}
                          </p>
                        ) : (
                          <p className="mt-1" style={{ color: "var(--muted)" }}>
                            No linked sources.
                          </p>
                        )}
                        {finding.claimIds.length > 0 ? (
                          <ul className="mt-1 space-y-0.5" style={{ color: "var(--muted)" }}>
                            {finding.claimIds.map((claimId) => {
                              const claim = claimById.get(claimId);
                              if (!claim) return null;
                              return (
                                <li key={claimId}>
                                  Claim evidence: “{claim.quote ?? claim.text}” —{" "}
                                  {sourceTitleById.get(claim.sourceId) ?? "Unknown source"}
                                </li>
                              );
                            })}
                          </ul>
                        ) : null}
                        {finding.sourceIds.length > 0 || finding.claimIds.length > 0 ? (
                          <button
                            type="button"
                            className="mt-1 rounded border px-2 py-0.5 text-[11px]"
                            style={{ borderColor: "var(--border)" }}
                            aria-label={`Inspect evidence for ${finding.statement.slice(0, 40)}`}
                            onClick={() => {
                              const sourceId =
                                claimById.get(finding.claimIds[0] ?? "")?.sourceId ??
                                finding.sourceIds[0];
                              if (sourceId) setInspectedSourceId(sourceId);
                            }}
                          >
                            Inspect evidence
                          </button>
                        ) : null}
                        <div className="mt-1 flex items-center gap-2">
                          {finding.brainEntityId ? (
                            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                              Saved to Product Brain (DRAFT)
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              className="rounded border px-2 py-0.5 text-[11px]"
                              style={{ borderColor: "var(--border)" }}
                              onClick={() => void saveToBrain(active.id, finding.id)}
                            >
                              Save to Product Brain
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>

        {/* Right: Research Agent */}
        <aside
          aria-label="Research agent"
          className="min-h-0 overflow-y-auto rounded border p-2 xl:col-auto"
          style={{ borderColor: "var(--border)" }}
        >
          <h3 className="text-xs font-semibold tracking-wide">RESEARCH AGENT</h3>
          {!active ? (
            <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
              The research agent panel shows the active investigation, progress, and follow-up
              questions.
            </p>
          ) : (
            <div className="mt-1 space-y-2 text-xs">
              <div className="rounded border p-2" style={{ borderColor: "var(--border)" }}>
                <p className="font-medium">Active investigation</p>
                <p className="mt-1">{active.title}</p>
                <p className="mt-1" style={{ color: "var(--muted)" }}>
                  Status: {active.status}
                </p>
                <p style={{ color: "var(--muted)" }}>
                  Sources {sources.length}/{active.limits.maxSources} · Findings {findings.length}/
                  {active.limits.maxFindings} · Runs {runs.length}
                </p>
              </div>
              <div className="rounded border p-2" style={{ borderColor: "var(--border)" }}>
                <p className="font-medium">Tool activity</p>
                <p className="mt-1" style={{ color: "var(--muted)" }}>
                  Autonomous research execution arrives in 3.5.8. Plans name the registered tools
                  each step needs.
                </p>
                {active.latestPlan ? (
                  <ul className="mt-1 list-disc pl-4">
                    {active.latestPlan.steps.map((step) => (
                      <li key={step.id}>
                        {step.objective} — {step.requiredTools.join(", ")}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <div className="rounded border p-2" style={{ borderColor: "var(--border)" }}>
                <p className="font-medium">Follow-up questions (suggested)</p>
                {followUps.length === 0 ? (
                  <p className="mt-1" style={{ color: "var(--muted)" }}>
                    No open follow-ups yet. Missing scopes and unverified findings appear here.
                  </p>
                ) : (
                  <ul className="mt-1 list-disc pl-4">
                    {followUps.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Bottom: Execution Activity */}
      <section
        aria-label="Execution activity"
        className="mt-3 rounded border p-2"
        style={{ borderColor: "var(--border)" }}
      >
        <h3 className="text-xs font-semibold tracking-wide">EXECUTION ACTIVITY</h3>
        {active ? (
          <div className="mt-1 grid gap-2 text-xs md:grid-cols-2">
            <div>
              <p className="font-medium">Runs ({runs.length})</p>
              {runs.length === 0 ? (
                <p style={{ color: "var(--muted)" }}>
                  No runs yet. Approve a plan, then queue a run.
                </p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {runs.map((run) => {
                    const terminal =
                      run.status === "COMPLETED" ||
                      run.status === "CANCELLED" ||
                      run.status === "FAILED";
                    const steps = runStepsByRun[run.id] ?? [];
                    const coverageStep = [...steps].reverse().find((s) => s.kind === "COVERAGE");
                    const coverageCriteria = Array.isArray(coverageStep?.detail.criteria)
                      ? (coverageStep.detail.criteria as Array<Record<string, unknown>>)
                      : [];
                    const coverageSatisfied = coverageStep?.detail.satisfied === true;
                    return (
                      <li
                        key={run.id}
                        className="rounded border p-1"
                        style={{ borderColor: "var(--border)" }}
                        aria-label={`Run ${run.id.slice(0, 8)}`}
                      >
                        <p>
                          Run {run.id.slice(0, 8)} · {run.status} · limits {run.limits.maxSources}{" "}
                          sources / {run.limits.maxToolCalls} calls · queued{" "}
                          {formatTime(run.createdAt)}
                          {run.stepCount ? ` · ${run.stepCount} steps` : ""}
                        </p>
                        {run.stopReason ? (
                          <p className="mt-0.5 font-medium" role="status">
                            Stopped: {run.stopReason.replace(/_/g, " ")}
                          </p>
                        ) : null}
                        {coverageCriteria.length > 0 ? (
                          <p className="mt-0.5" style={{ color: "var(--muted)" }}>
                            Coverage: {coverageCriteria.filter((c) => c.met).length}/
                            {coverageCriteria.length} criteria met
                            {coverageSatisfied ? " — satisfied" : ""}
                          </p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap gap-1">
                          <button
                            type="button"
                            disabled={busy || terminal || run.status === "PAUSED"}
                            className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void runtimeStep(active.id, run.id)}
                          >
                            Execute step
                          </button>
                          <button
                            type="button"
                            disabled={busy || terminal || run.status === "PAUSED"}
                            className="rounded bg-neutral-900 px-1.5 py-0.5 font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                            onClick={() => void runtimeExecuteAll(active.id, run.id)}
                          >
                            Run to completion
                          </button>
                          <button
                            type="button"
                            disabled={
                              busy || !(run.status === "QUEUED" || run.status === "RUNNING")
                            }
                            className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void runtimePause(active.id, run.id)}
                          >
                            Pause run
                          </button>
                          <button
                            type="button"
                            disabled={busy || run.status !== "PAUSED"}
                            className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void runtimeResume(active.id, run.id)}
                          >
                            Resume run
                          </button>
                          <button
                            type="button"
                            disabled={busy || terminal}
                            className="rounded border px-1.5 py-0.5 text-red-600 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void runtimeCancel(active.id, run.id)}
                          >
                            Cancel run
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void toggleRunSteps(active.id, run.id)}
                          >
                            {expandedRunId === run.id ? "Hide steps" : "Steps"}
                          </button>
                        </div>
                        {expandedRunId === run.id ? (
                          <ol
                            className="mt-1 space-y-0.5"
                            aria-label={`Steps for run ${run.id.slice(0, 8)}`}
                          >
                            {steps.length === 0 ? (
                              <li style={{ color: "var(--muted)" }}>No steps executed yet.</li>
                            ) : (
                              steps.map((step) => (
                                <li key={step.id}>
                                  #{step.seq} {step.kind} · {step.status}
                                  <span style={{ color: "var(--muted)" }}>
                                    {" "}
                                    {summarizeStepDetail(step.detail)}
                                  </span>
                                </li>
                              ))
                            )}
                          </ol>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div>
              <p className="font-medium">Source extraction and usage</p>
              <p style={{ color: "var(--muted)" }}>
                Captured sources: {sources.length}. Findings: {findings.length}. Errors:{" "}
                {error ? 1 : 0}.
              </p>
              <p style={{ color: "var(--muted)" }}>
                Usage and cost: not measured yet (test provider only). Automated extraction,
                indexing, and evidence review are active.
              </p>
              <div className="mt-2" aria-label="Research connectors">
                <p className="font-medium">External connectors</p>
                <ul className="mt-1 space-y-0.5">
                  {connectors.map((connector) => (
                    <li key={connector.id}>
                      {connector.label} · {connector.configured ? "ready" : "not configured"}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            Select or create an investigation to see run activity.
          </p>
        )}
      </section>
    </section>
  );
}
