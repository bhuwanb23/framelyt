import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  researchLimitsSchema,
  researchPlanSchema,
  researchRefinementSchema,
  researchRuntimeLimitsSchema,
  researchSynthesisSchema,
  type ResearchCoverageSummary,
  type ResearchLimits,
  type ResearchPlan,
  type ResearchRunDto,
  type ResearchRunStep,
  type ResearchRuntimeLimits,
  type ResearchStopReason,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { ConnectorError, ResearchConnectorsService } from "./research-connectors.service.js";
import { ResearchAcquisitionService } from "./research-acquisition.service.js";
import { ResearchEvidenceService } from "./research-evidence.service.js";
import { ResearchService } from "./research.service.js";
import { normalizeSourceText } from "./source-text.js";
import { decideLimitStop } from "./runtime/budget-enforcer.js";
import { summarizeRunUsage } from "./runtime/usage-recorder.js";

type SessionRow = {
  id: string;
  workspaceId: string;
  projectId: string;
  question: string;
  limitsJson: string;
};

type RunRow = {
  id: string;
  sessionId: string;
  planId: string | null;
  status: string;
  limitsJson: string;
  stopReason: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdBy: string;
  createdAt: Date;
};

type StepRow = {
  id: string;
  runId: string;
  seq: number;
  kind: string;
  status: string;
  detailJson: string;
  createdAt: Date;
};

type Detail = Record<string, unknown>;

const TERMINAL_RUN_STATUSES = ["COMPLETED", "FAILED", "CANCELLED"];

function toLimits(json: string): ResearchLimits {
  return researchLimitsSchema.parse(parseJsonSafe<Record<string, unknown>>(json, {}));
}

/** Effective runtime caps: session limits clamped to the §11 spec caps. */
function effectiveLimits(sessionLimitsJson: string): ResearchRuntimeLimits {
  const session = toLimits(sessionLimitsJson);
  const spec = researchRuntimeLimitsSchema.parse({});
  return {
    maxSteps: spec.maxSteps,
    maxSources: Math.min(session.maxSources, spec.maxSources),
    maxDurationMs: Math.min(session.maxDurationMs, spec.maxDurationMs),
    maxConcurrentFetches: spec.maxConcurrentFetches,
    maxRefinementRounds: spec.maxRefinementRounds,
  };
}

function toRunDto(row: RunRow, stepCount: number): ResearchRunDto {
  return {
    id: row.id,
    sessionId: row.sessionId,
    status: row.status as ResearchRunDto["status"],
    limits: toLimits(row.limitsJson),
    stopReason: (row.stopReason ?? null) as ResearchRunDto["stopReason"],
    stepCount,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function toStepDto(row: StepRow): ResearchRunStep {
  return {
    id: row.id,
    runId: row.runId,
    seq: row.seq,
    kind: row.kind as ResearchRunStep["kind"],
    status: row.status as ResearchRunStep["status"],
    detail: parseJsonSafe<Detail>(row.detailJson, {}),
    createdAt: row.createdAt.toISOString(),
  };
}

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity,
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function connectorCode(error: unknown): string {
  if (error instanceof ConnectorError) {
    const body = error.getResponse() as { code?: string };
    return body.code ?? "CONNECTOR_ERROR";
  }
  return "CONNECTOR_ERROR";
}

const COVERAGE_STOPWORDS = new Set([
  "least",
  "each",
  "every",
  "with",
  "from",
  "that",
  "this",
  "have",
  "has",
  "are",
  "sources",
  "source",
  "covering",
  "cover",
  "evidence",
  "recorded",
  "answer",
  "answers",
  "explicit",
  "gap",
  "named",
  "supported",
  "finding",
  "findings",
  "captured",
  "notes",
  "note",
  "should",
  "must",
]);

function criterionKeywords(criterion: string): string[] {
  return criterion
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3 && !COVERAGE_STOPWORDS.has(word));
}

function requiredCount(criterion: string): number {
  const match = /\b(\d+)\b/.exec(criterion);
  const parsed = match ? Number.parseInt(match[1] ?? "1", 10) : 1;
  return Math.min(Math.max(Number.isFinite(parsed) ? parsed : 1, 1), 50);
}

interface DerivedState {
  searchedQueries: string[];
  refineQueries: string[];
  refineRounds: number;
  fetchedUrls: string[];
  fetchedSourceIds: string[];
  pendingFetchUrls: string[];
  extractedSourceIds: string[];
  runClaimIds: string[];
  coverage: ResearchCoverageSummary | null;
  coverageFresh: boolean;
  verifiedDone: boolean;
  synthesized: boolean;
}

/**
 * All runtime progress is derived from durable step rows — the executor
 * keeps no in-memory cursor, so pause/resume and reload-resume are the
 * same code path as a fresh step call.
 */
export function deriveState(steps: StepRow[]): DerivedState {
  const searchedQueries: string[] = [];
  const refineQueries: string[] = [];
  const fetchedUrls: string[] = [];
  const fetchedSourceIds: string[] = [];
  const extractedSourceIds: string[] = [];
  const runClaimIds: string[] = [];
  const pendingFetchUrls: string[] = [];
  const handledFetchUrls = new Set<string>();
  let refineRounds = 0;
  let coverage: ResearchCoverageSummary | null = null;
  let coverageSeq = 0;
  let lastWorkSeq = 0;
  let verifiedDone = false;
  let synthesized = false;

  for (const row of steps) {
    const detail = parseJsonSafe<Detail>(row.detailJson, {});
    if (row.kind === "SEARCH") {
      lastWorkSeq = Math.max(lastWorkSeq, row.seq);
      if (typeof detail.query === "string" && row.status === "COMPLETED") {
        searchedQueries.push(detail.query);
      }
      const urls = Array.isArray(detail.resultUrls) ? detail.resultUrls : [];
      for (const url of urls) {
        if (typeof url === "string" && !pendingFetchUrls.includes(url)) {
          pendingFetchUrls.push(url);
        }
      }
    } else if (row.kind === "FETCH") {
      lastWorkSeq = Math.max(lastWorkSeq, row.seq);
      if (typeof detail.url === "string") {
        fetchedUrls.push(detail.url);
        handledFetchUrls.add(detail.url);
      }
      if (typeof detail.sourceId === "string" && !fetchedSourceIds.includes(detail.sourceId)) {
        fetchedSourceIds.push(detail.sourceId);
      }
    } else if (row.kind === "EXTRACT") {
      lastWorkSeq = Math.max(lastWorkSeq, row.seq);
      if (typeof detail.sourceId === "string") {
        extractedSourceIds.push(detail.sourceId);
      }
      const ids = Array.isArray(detail.claimIds) ? detail.claimIds : [];
      for (const id of ids) {
        if (typeof id === "string" && !runClaimIds.includes(id)) runClaimIds.push(id);
      }
    } else if (row.kind === "REFINE") {
      lastWorkSeq = Math.max(lastWorkSeq, row.seq);
      refineRounds += 1;
      const queries = Array.isArray(detail.queries) ? detail.queries : [];
      for (const q of queries) {
        if (typeof q === "string" && !refineQueries.includes(q)) refineQueries.push(q);
      }
    } else if (row.kind === "COVERAGE") {
      coverage = detail as unknown as ResearchCoverageSummary;
      coverageSeq = row.seq;
    } else if (row.kind === "VERIFY") {
      verifiedDone = true;
    } else if (row.kind === "SYNTHESIZE") {
      synthesized = true;
    }
  }

  return {
    searchedQueries,
    refineQueries,
    refineRounds,
    fetchedUrls,
    fetchedSourceIds,
    pendingFetchUrls: pendingFetchUrls.filter((url) => !handledFetchUrls.has(url)),
    extractedSourceIds,
    runClaimIds,
    coverage,
    coverageFresh: coverage !== null && coverageSeq > lastWorkSeq,
    verifiedDone,
    synthesized,
  };
}

/**
 * Stage 3.5.8: bounded research agent runtime. Executes an approved plan
 * stepwise (SEARCH → FETCH → EXTRACT → COVERAGE → REFINE → VERIFY →
 * SYNTHESIZE) with durable per-step checkpoints, §11 limits, and explicit
 * termination reasons. Synchronous and step-bounded by design — no queue
 * infrastructure; progress is step-list polling.
 */
@Injectable()
export class ResearchRuntimeService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(ResearchService) private readonly research: ResearchService,
    @Inject(ResearchConnectorsService) private readonly connectors: ResearchConnectorsService,
    @Inject(ResearchAcquisitionService) private readonly acquisition: ResearchAcquisitionService,
    @Inject(ResearchEvidenceService) private readonly evidence: ResearchEvidenceService,
  ) {}

  private async loadSession(userId: string, sessionId: string, write: boolean) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    if (write) this.authz.assertRole(role, "member", "execute research runs");
    return { session: session as SessionRow, project };
  }

  private async loadRun(sessionId: string, runId: string): Promise<RunRow> {
    const run = await prisma.researchRun.findUnique({ where: { id: runId } });
    if (!run || run.sessionId !== sessionId) {
      throw new NotFoundException("Research run not found in this session.");
    }
    return run as RunRow;
  }

  private async loadPlan(run: RunRow): Promise<ResearchPlan> {
    const row = run.planId
      ? await prisma.researchPlan.findUnique({ where: { id: run.planId } })
      : await prisma.researchPlan.findFirst({
          where: { sessionId: run.sessionId },
          orderBy: { version: "desc" },
        });
    if (!row) throw new BadRequestException("This run has no plan to execute.");
    const raw = parseJsonSafe<Record<string, unknown>>(row.planJson, {});
    const parsed = researchPlanSchema.safeParse({
      summary: row.summary,
      inScope: [],
      outOfScope: [],
      missingInformation: [],
      ...raw,
    });
    if (parsed.success) return parsed.data;
    return {
      summary: row.summary,
      inScope: [],
      outOfScope: [],
      missingInformation: [],
      steps: [],
      searchQueries: [],
      coverageCriteria: [],
      budget: null,
    };
  }

  private async listStepRows(runId: string): Promise<StepRow[]> {
    const rows = await prisma.researchRunStep.findMany({
      where: { runId },
      orderBy: { seq: "asc" },
    });
    return rows as StepRow[];
  }

  private async recordStep(
    runId: string,
    seq: number,
    kind: string,
    status: string,
    detail: Detail,
  ): Promise<ResearchRunStep> {
    const row = await prisma.researchRunStep.create({
      data: { runId, seq, kind, status, detailJson: JSON.stringify(detail) },
    });
    return toStepDto(row as StepRow);
  }

  private async finishRun(
    userId: string,
    workspaceId: string,
    run: RunRow,
    status: "COMPLETED" | "FAILED" | "CANCELLED",
    stopReason: ResearchStopReason,
    stepCount: number,
  ): Promise<ResearchRunDto> {
    const updated = await prisma.researchRun.update({
      where: { id: run.id },
      data: { status, stopReason, completedAt: new Date() },
    });
    await writeAudit(
      userId,
      status === "FAILED"
        ? "research.run.failed"
        : status === "CANCELLED"
          ? "research.run.cancelled"
          : "research.run.completed",
      "research_run",
      run.id,
      workspaceId,
      { sessionId: run.sessionId, stopReason, stepCount },
    );
    return toRunDto(updated as RunRow, stepCount);
  }

  private evaluateCoverage(
    plan: ResearchPlan,
    state: DerivedState,
    claims: { text: string; quote: string | null }[],
    allQueries: string[],
  ): ResearchCoverageSummary {
    const criteria = (plan.coverageCriteria ?? []).map((criterion) => {
      const required = requiredCount(criterion);
      const keywords = criterionKeywords(criterion);
      const evidenceCount =
        keywords.length === 0
          ? claims.length
          : claims.filter((claim) => {
              const words = new Set(
                `${claim.text} ${claim.quote ?? ""}`
                  .toLowerCase()
                  .split(/[^a-z0-9]+/)
                  .filter(Boolean),
              );
              return keywords.some((keyword) => words.has(keyword));
            }).length;
      return { criterion, met: evidenceCount >= required, required, evidenceCount };
    });
    const satisfied =
      criteria.length > 0
        ? criteria.every((entry) => entry.met)
        : claims.length >= 1 && state.fetchedSourceIds.length >= 1;
    return {
      criteria,
      queriesTotal: allQueries.length,
      queriesDone: allQueries.filter((q) => state.searchedQueries.includes(q)).length,
      sourcesAcquired: state.fetchedSourceIds.length,
      claimsExtracted: claims.length,
      satisfied,
    };
  }

  /**
   * Execute exactly one runtime step (or finish the run when a limit or
   * terminal condition applies). Returns the updated run DTO and the step
   * that was recorded (null when the run finished without a new step).
   */
  async executeNextStep(
    userId: string,
    sessionId: string,
    runId: string,
  ): Promise<{ run: ResearchRunDto; step: ResearchRunStep | null }> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    let run = await this.loadRun(session.id, runId);
    if (TERMINAL_RUN_STATUSES.includes(run.status)) {
      throw new ConflictException("This run is already finished.");
    }
    if (run.status === "PAUSED") {
      throw new ConflictException("This run is paused. Resume it before executing steps.");
    }
    if (run.status === "QUEUED") {
      run = (await prisma.researchRun.update({
        where: { id: run.id },
        data: { status: "RUNNING", startedAt: new Date() },
      })) as RunRow;
      await writeAudit(
        userId,
        "research.run.started",
        "research_run",
        run.id,
        project.workspaceId,
        {
          sessionId: session.id,
        },
      );
    }

    const plan = await this.loadPlan(run);
    const limits = effectiveLimits(session.limitsJson);
    const steps = await this.listStepRows(run.id);
    const state = deriveState(steps);
    const seq = steps.length + 1;

    const startedMs = run.startedAt ? new Date(run.startedAt).getTime() : Date.now();
    const sourceCount = await prisma.researchSource.count({
      where: { sessionId: session.id },
    });
    // 3.5.21: unified budget enforcement — duration/steps/sources plus the
    // session tool-call cap and token budget from recorded step usage.
    // Partial results are preserved: a limit finishes the run with what
    // was collected (see the finish sites below).
    const usage = summarizeRunUsage(
      steps.map((row) => ({
        kind: row.kind,
        detail: parseJsonSafe<Record<string, unknown>>(row.detailJson, {}),
      })),
    );
    const sessionLimits = toLimits(session.limitsJson);
    const limitReason: ResearchStopReason | null = decideLimitStop({
      elapsedMs: Date.now() - startedMs,
      maxDurationMs: limits.maxDurationMs,
      stepsDone: steps.length,
      maxSteps: limits.maxSteps,
      sourceCount,
      maxSources: limits.maxSources,
      toolCallsUsed: usage.toolCalls,
      maxToolCalls: sessionLimits.maxToolCalls,
      tokensUsed: usage.tokensUsed,
      tokenBudget: sessionLimits.tokenBudget,
    });

    const finish = async (
      status: "COMPLETED" | "FAILED",
      stopReason: ResearchStopReason,
      step: ResearchRunStep | null,
    ): Promise<{ run: ResearchRunDto; step: ResearchRunStep | null }> => ({
      run: await this.finishRun(
        userId,
        project.workspaceId,
        run,
        status,
        stopReason,
        steps.length + (step ? 1 : 0),
      ),
      step,
    });

    // Synthesis already recorded (e.g. finish was interrupted): just close.
    if (state.synthesized) {
      const stopReason: ResearchStopReason = state.coverage?.satisfied
        ? "COVERAGE_SATISFIED"
        : (limitReason ?? "BUDGET_EXHAUSTED");
      return finish("COMPLETED", stopReason, null);
    }

    // Budget/time/step limits: synthesize what was collected, else stop.
    if (limitReason && state.runClaimIds.length === 0) {
      return finish("COMPLETED", limitReason, null);
    }

    // 1) EXTRACT: auto-extract claims from the next unextracted source.
    const pendingExtract = state.fetchedSourceIds.find(
      (sourceId) => !state.extractedSourceIds.includes(sourceId),
    );
    if (!limitReason && pendingExtract) {
      try {
        const result = await this.evidence.extractClaims(userId, session.id, pendingExtract);
        const step = await this.recordStep(run.id, seq, "EXTRACT", "COMPLETED", {
          sourceId: pendingExtract,
          created: result.claims.length,
          skipped: result.skipped,
          claimIds: result.claims.map((claim) => claim.id),
        });
        return { run: toRunDto(run, steps.length + 1), step };
      } catch (error) {
        if (error instanceof BadRequestException) {
          const step = await this.recordStep(run.id, seq, "EXTRACT", "COMPLETED", {
            sourceId: pendingExtract,
            created: 0,
            skipped: 0,
            note: "source has no extractable text",
          });
          return { run: toRunDto(run, steps.length + 1), step };
        }
        throw error;
      }
    }

    // 2) SEARCH: next unsearched plan/refinement query.
    const allQueries = [...new Set([...(plan.searchQueries ?? []), ...state.refineQueries])];
    const nextQuery = allQueries.find((q) => !state.searchedQueries.includes(q));
    if (!limitReason && nextQuery) {
      try {
        const found = await this.connectors.search(userId, "web-search", nextQuery, 5);
        const step = await this.recordStep(run.id, seq, "SEARCH", "COMPLETED", {
          query: nextQuery,
          resultUrls: found.results.map((r) => r.url),
          resultCount: found.results.length,
          connectorId: "web-search",
        });
        return { run: toRunDto(run, steps.length + 1), step };
      } catch (error) {
        const code = connectorCode(error);
        const step = await this.recordStep(run.id, seq, "SEARCH", "FAILED", {
          query: nextQuery,
          code,
        });
        if (code === "CONNECTOR_NOT_CONFIGURED") {
          return finish("COMPLETED", "TOOLS_UNAVAILABLE", step);
        }
        return finish("FAILED", "FAILED", step);
      }
    }

    // 3) FETCH: acquire the next pending search result.
    const nextFetchUrl = state.pendingFetchUrls[0];
    if (!limitReason && nextFetchUrl) {
      try {
        const acquired = await this.acquisition.acquireUrl(userId, session.id, {
          url: nextFetchUrl,
        });
        const step = await this.recordStep(run.id, seq, "FETCH", "COMPLETED", {
          url: nextFetchUrl,
          sourceId: acquired.source.id,
          deduplicated: acquired.deduplicated,
        });
        return { run: toRunDto(run, steps.length + 1), step };
      } catch (error) {
        if (error instanceof BadRequestException) {
          const body = error.getResponse() as { code?: string; message?: string };
          const step = await this.recordStep(run.id, seq, "FETCH", "COMPLETED", {
            url: nextFetchUrl,
            skipped: true,
            reason: body.code ?? body.message ?? "refused by acquisition policy",
          });
          return { run: toRunDto(run, steps.length + 1), step };
        }
        const step = await this.recordStep(run.id, seq, "FETCH", "FAILED", {
          url: nextFetchUrl,
          error: error instanceof Error ? error.message : "fetch failed",
        });
        return finish("FAILED", "FAILED", step);
      }
    }

    // Claims extracted by this run (coverage + later steps reason over these).
    const runClaims =
      state.runClaimIds.length > 0
        ? await prisma.researchClaim.findMany({
            where: { id: { in: state.runClaimIds }, sessionId: session.id },
            select: { id: true, text: true, quote: true, status: true, sourceId: true },
          })
        : [];

    // 4) COVERAGE: evaluate plan criteria deterministically.
    if (!limitReason && !state.coverageFresh) {
      const summary = this.evaluateCoverage(plan, state, runClaims, allQueries);
      const step = await this.recordStep(run.id, seq, "COVERAGE", "COMPLETED", {
        ...(summary as unknown as Detail),
      });
      return { run: toRunDto(run, steps.length + 1), step };
    }

    const coverage = state.coverage;
    const coverageSatisfied = coverage?.satisfied ?? false;

    // 5) REFINE: gateway follow-up queries for unmet criteria (bounded).
    if (
      !limitReason &&
      !coverageSatisfied &&
      coverage &&
      state.refineRounds < limits.maxRefinementRounds
    ) {
      const unmet = coverage.criteria.filter((entry) => !entry.met).map((entry) => entry.criterion);
      try {
        const result = await this.ai.generateStructured({
          messages: [
            {
              role: "system",
              content:
                "You refine a product research investigation. Return ONLY JSON: " +
                '{"queries":["follow-up search query"]}. Queries must target the unmet criteria. Never invent facts.',
            },
            {
              role: "user",
              content: [
                "RESEARCH_REFINE_JSON_REQUEST",
                `Research question: ${session.question}`,
                "UNMET CRITERIA:",
                ...unmet.map((criterion) => `- ${criterion}`),
              ].join("\n"),
            },
          ],
        });
        const parsed = researchRefinementSchema.safeParse(result.data);
        if (!parsed.success) throw new BadRequestException("refinement output invalid");
        const step = await this.recordStep(run.id, seq, "REFINE", "COMPLETED", {
          round: state.refineRounds + 1,
          queries: parsed.data.queries,
          basedOn: unmet,
        });
        return { run: toRunDto(run, steps.length + 1), step };
      } catch (error) {
        const step = await this.recordStep(run.id, seq, "REFINE", "FAILED", {
          error: error instanceof Error ? error.message : "refinement failed",
        });
        return finish("FAILED", "FAILED", step);
      }
    }

    // 6) VERIFY: re-check this run's claim quotes against captured text.
    // (Skipped under an active limit: synthesis of what exists comes first.)
    if (!limitReason && !state.verifiedDone) {
      let drifted = 0;
      const outdatedIds: string[] = [];
      for (const claim of runClaims) {
        if (!claim.quote) continue;
        const source = await prisma.researchSource.findUnique({
          where: { id: claim.sourceId },
          select: { snapshot: true, excerpt: true },
        });
        const text = normalizeSourceText(source?.snapshot ?? source?.excerpt ?? "");
        if (text && !text.includes(normalizeSourceText(claim.quote))) {
          drifted += 1;
          outdatedIds.push(claim.id);
          try {
            await this.evidence.reviewClaim(userId, session.id, claim.id, {
              status: "OUTDATED",
              note: "Runtime verification (3.5.8): quoted text no longer present in the captured source.",
            });
          } catch {
            // Claim changed concurrently; the drift count still records it.
          }
        }
      }
      const step = await this.recordStep(run.id, seq, "VERIFY", "COMPLETED", {
        checked: runClaims.filter((claim) => claim.quote).length,
        drifted,
        outdatedIds,
      });
      return { run: toRunDto(run, steps.length + 1), step };
    }

    // 7) SYNTHESIZE: draft findings from this run's surviving claims only.
    const catalog = runClaims.filter((claim) => claim.status !== "OUTDATED").slice(0, 30);
    if (catalog.length === 0) {
      const step = await this.recordStep(run.id, seq, "SYNTHESIZE", "COMPLETED", {
        drafted: 0,
        dropped: 0,
        note: "no surviving claims to synthesize",
      });
      const stopReason: ResearchStopReason = coverageSatisfied
        ? "COVERAGE_SATISFIED"
        : (limitReason ?? "BUDGET_EXHAUSTED");
      return finish("COMPLETED", stopReason, step);
    }
    try {
      const result = await this.ai.generateStructured({
        messages: [
          {
            role: "system",
            content:
              "You synthesize research findings from catalogued claims. Return ONLY JSON: " +
              '{"findings":[{"statement":"...","claimIds":["..."],"confidence":"HIGH|MEDIUM|LOW"}]}. ' +
              "Cite only claim ids from the catalog. Never invent facts.",
          },
          {
            role: "user",
            content: [
              "RESEARCH_SYNTHESIS_JSON_REQUEST",
              ...catalog.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
            ].join("\n"),
          },
        ],
      });
      const parsed = researchSynthesisSchema.safeParse(result.data);
      if (!parsed.success) throw new BadRequestException("synthesis output invalid");
      const catalogIds = new Set(catalog.map((claim) => claim.id));
      let drafted = 0;
      let dropped = 0;
      for (const finding of parsed.data.findings) {
        const claimIds = finding.claimIds.filter((id) => catalogIds.has(id));
        if (claimIds.length === 0) {
          dropped += 1;
          continue;
        }
        try {
          await this.research.addFinding(userId, session.id, {
            statement: finding.statement,
            status: "UNVERIFIED",
            claimIds,
            sourceIds: [],
            notes: "Drafted by research runtime synthesis (3.5.8); human review required.",
          });
          drafted += 1;
        } catch {
          dropped += 1;
        }
      }
      const step = await this.recordStep(run.id, seq, "SYNTHESIZE", "COMPLETED", {
        drafted,
        dropped,
      });
      const stopReason: ResearchStopReason = coverageSatisfied
        ? "COVERAGE_SATISFIED"
        : (limitReason ?? "BUDGET_EXHAUSTED");
      return finish("COMPLETED", stopReason, step);
    } catch (error) {
      const step = await this.recordStep(run.id, seq, "SYNTHESIZE", "FAILED", {
        error: error instanceof Error ? error.message : "synthesis failed",
      });
      return finish("FAILED", "FAILED", step);
    }
  }

  /** Loop executeNextStep until the run reaches a terminal status. */
  async executeAll(userId: string, sessionId: string, runId: string): Promise<ResearchRunDto> {
    const limits = effectiveLimits(
      (await this.loadSession(userId, sessionId, true)).session.limitsJson,
    );
    let current: { run: ResearchRunDto; step: ResearchRunStep | null } | null = null;
    const maxIterations = limits.maxSteps + 8;
    for (let i = 0; i < maxIterations; i++) {
      current = await this.executeNextStep(userId, sessionId, runId);
      if (TERMINAL_RUN_STATUSES.includes(current.run.status) || !current.step) break;
    }
    if (!current) throw new BadRequestException("Run could not be executed.");
    return current.run;
  }

  async pauseRun(userId: string, sessionId: string, runId: string): Promise<ResearchRunDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const run = await this.loadRun(session.id, runId);
    if (run.status !== "RUNNING" && run.status !== "QUEUED") {
      throw new ConflictException(`Cannot pause a run in status ${run.status}.`);
    }
    const updated = await prisma.researchRun.update({
      where: { id: run.id },
      data: { status: "PAUSED" },
    });
    await writeAudit(userId, "research.run.paused", "research_run", run.id, project.workspaceId, {
      sessionId: session.id,
    });
    return toRunDto(updated as RunRow, await this.stepCount(run.id));
  }

  async resumeRun(userId: string, sessionId: string, runId: string): Promise<ResearchRunDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const run = await this.loadRun(session.id, runId);
    if (run.status !== "PAUSED") {
      throw new ConflictException(`Cannot resume a run in status ${run.status}.`);
    }
    const updated = await prisma.researchRun.update({
      where: { id: run.id },
      data: { status: "RUNNING", startedAt: run.startedAt ?? new Date() },
    });
    await writeAudit(userId, "research.run.resumed", "research_run", run.id, project.workspaceId, {
      sessionId: session.id,
    });
    return toRunDto(updated as RunRow, await this.stepCount(run.id));
  }

  async cancelRun(userId: string, sessionId: string, runId: string): Promise<ResearchRunDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const run = await this.loadRun(session.id, runId);
    if (TERMINAL_RUN_STATUSES.includes(run.status)) {
      throw new ConflictException("This run is already finished.");
    }
    return this.finishRun(
      userId,
      project.workspaceId,
      run,
      "CANCELLED",
      "USER_CANCELLED",
      await this.stepCount(run.id),
    );
  }

  async listSteps(userId: string, sessionId: string, runId: string): Promise<ResearchRunStep[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const run = await this.loadRun(session.id, runId);
    const rows = await this.listStepRows(run.id);
    return rows.map(toStepDto);
  }

  private async stepCount(runId: string): Promise<number> {
    return prisma.researchRunStep.count({ where: { runId } });
  }
}
