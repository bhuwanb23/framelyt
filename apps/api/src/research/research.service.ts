import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  researchLimitsSchema,
  researchPlanBudgetSchema,
  researchPlanSchema,
  type CreateResearchFindingInput,
  type CreateResearchRequestInput,
  type CreateResearchSourceInput,
  type ResearchCapability,
  type ResearchFinding,
  type ResearchLimits,
  type ResearchPlan,
  type ResearchPlanBudget,
  type ResearchPlanDto,
  type ResearchPlanEditRequestInput,
  type ResearchPlanStep,
  type ResearchRunDto,
  type ResearchSessionDetail,
  type ResearchSessionDto,
  type ResearchSessionStatus,
  type ResearchSource,
  type UpdateResearchRequestInput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { KnowledgeService } from "../knowledge/knowledge.service.js";
import { ProductBrainService } from "../product-brain/product-brain.service.js";
import { FindingBrainService } from "./brain/finding-brain.service.js";
import { concurrentCapExceeded } from "./runtime/budget-enforcer.js";
import { toFindingDto, toSourceDto, type FindingRow, type SourceRow } from "./research.mappers.js";
import { canonicalizeUrl, hashContent, normalizeSourceText, snapshotMode } from "./source-text.js";

type SessionRow = {
  id: string;
  workspaceId: string;
  projectId: string;
  title: string;
  question: string;
  capability: string;
  depth: string;
  scope: string | null;
  geographicScope: string | null;
  industryScope: string | null;
  timeScope: string | null;
  status: string;
  limitsJson: string;
  parentSessionId: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

type PlanRow = {
  id: string;
  sessionId: string;
  version: number;
  summary: string;
  planJson: string;
  createdBy: string;
  createdAt: Date;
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

const TERMINAL: ResearchSessionStatus[] = ["COMPLETED", "FAILED", "CANCELLED"];

/** Allowed status changes through PATCH (everything else is a 400). */
const STATUS_TRANSITIONS: Partial<Record<ResearchSessionStatus, ResearchSessionStatus[]>> = {
  DRAFT: ["CANCELLED"],
  PLANNED: ["APPROVED", "CANCELLED"],
  APPROVED: ["CANCELLED"],
  RUNNING: ["PAUSED", "CANCELLED"],
  PAUSED: ["RUNNING", "CANCELLED"],
};

function toLimits(json: string): ResearchLimits {
  return researchLimitsSchema.parse(parseJsonSafe<Record<string, unknown>>(json, {}));
}

function toSessionDto(row: SessionRow): ResearchSessionDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    parentSessionId: row.parentSessionId,
    title: row.title,
    question: row.question,
    capability: row.capability as ResearchCapability,
    depth: row.depth as ResearchSessionDto["depth"],
    scope: row.scope,
    geographicScope: row.geographicScope,
    industryScope: row.industryScope,
    timeScope: row.timeScope,
    status: row.status as ResearchSessionStatus,
    limits: toLimits(row.limitsJson),
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toPlanDto(row: PlanRow): ResearchPlanDto {
  const raw = parseJsonSafe<Record<string, unknown>>(row.planJson, {});
  const parsed = researchPlanSchema.safeParse({
    summary: row.summary,
    inScope: [],
    outOfScope: [],
    missingInformation: [],
    ...raw,
  });
  const plan: ResearchPlan = parsed.success
    ? parsed.data
    : {
        summary: row.summary,
        inScope: [],
        outOfScope: [],
        missingInformation: [],
        steps: [],
        searchQueries: [],
        coverageCriteria: [],
        budget: null,
      };
  return {
    id: row.id,
    sessionId: row.sessionId,
    version: row.version,
    ...plan,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function toRunDto(row: RunRow, stepCount = 0): ResearchRunDto {
  return {
    id: row.id,
    sessionId: row.sessionId,
    status: row.status as ResearchRunDto["status"],
    limits: toLimits(row.limitsJson),
    // 3.5.8: stopReason/stepCount ride the DTO; the runtime service owns
    // setting them, listRuns supplies real counts via groupBy.
    stopReason: (row.stopReason ?? null) as ResearchRunDto["stopReason"],
    stepCount,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

const PLAN_TOOL_HINT =
  "knowledge.search, product_entity.search, artifact.read, web.search, web.fetch_page, research_summary.create_draft";

/**
 * 3.5.9: deterministic MARKET blueprint. Replaces gateway free-form steps
 * with the §12 coverage areas; gateway summary/scope/budget/queries stay.
 */
function applyMarketBlueprint(plan: ResearchPlan): ResearchPlan {
  const step = (
    n: number,
    objective: string,
    questions: string[],
    dependencies: string[],
    outputs: string[],
    criteria: string[],
  ): ResearchPlanStep => ({
    id: `step-${n}`,
    objective,
    capability: "MARKET",
    requiredTools: ["knowledge.search", "web.search", "web.fetch_page"],
    expectedOutput: outputs[0] ?? "Step output",
    completionCondition: criteria[0] ?? "Step criteria met",
    questions,
    sourceTypes: ["PRODUCT_BRAIN", "WEB"],
    dependencies,
    expectedOutputs: outputs,
    completionCriteria: criteria,
  });
  const steps: ResearchPlanStep[] = [
    step(
      1,
      "Map the market landscape and definitions",
      ["How is this market defined and bounded?", "Who are the major participants?"],
      [],
      ["Landscape summary"],
      ["Landscape described with cited claims"],
    ),
    step(
      2,
      "Segment the market by customer type and geography",
      ["Which segments exist?", "How large is each segment?"],
      ["step-1"],
      ["Segment and geography breakdown"],
      ["Segments enumerated with evidence"],
    ),
    step(
      3,
      "Size the market (TAM, SAM, SOM) with typed provenance",
      ["What is the total addressable market?", "What is serviceable and obtainable?"],
      ["step-2"],
      ["TAM/SAM/SOM figures with provenance"],
      ["Every figure typed PUBLISHED, CALCULATED, ASSUMPTION, or UNSUPPORTED"],
    ),
    step(
      4,
      "Identify growth drivers and trends",
      ["What is driving growth?", "Which trends matter now?"],
      ["step-1"],
      ["Growth drivers and trends"],
      ["Drivers and trends cited from evidence"],
    ),
    step(
      5,
      "Assess barriers and regulation",
      ["What blocks entry or growth?", "Which regulations apply?"],
      ["step-1"],
      ["Barriers and regulatory notes"],
      ["Barriers and regulation documented or marked unknown"],
    ),
    step(
      6,
      "Synthesize the opportunity",
      ["Where is the opportunity?", "What should be pursued first?"],
      ["step-3", "step-4", "step-5"],
      ["Opportunity statement"],
      ["Opportunity statement grounded in cited claims"],
    ),
  ];
  const blueprintQueries = [
    "market landscape segments",
    "TAM SAM SOM market sizing",
    "market growth drivers barriers regulation",
  ];
  const searchQueries = [...new Set([...plan.searchQueries, ...blueprintQueries])].slice(0, 30);
  const coverageCriteria = [
    ...new Set([
      ...plan.coverageCriteria,
      "Sizing figures typed with provenance",
      "Segments and geographies covered",
    ]),
  ].slice(0, 20);
  return { ...plan, steps, searchQueries, coverageCriteria };
}

/**
 * 3.5.10: deterministic COMPETITOR blueprint (§13 areas): discovery +
 * classification, positioning/audience, capabilities, pricing,
 * integrations, differentiation, monitoring via snapshot compares.
 */
function applyCompetitorBlueprint(plan: ResearchPlan): ResearchPlan {
  const step = (
    n: number,
    objective: string,
    questions: string[],
    dependencies: string[],
    outputs: string[],
    criteria: string[],
  ): ResearchPlanStep => ({
    id: `step-${n}`,
    objective,
    capability: "COMPETITOR",
    requiredTools: ["knowledge.search", "web.search", "web.fetch_page"],
    expectedOutput: outputs[0] ?? "Step output",
    completionCondition: criteria[0] ?? "Step criteria met",
    questions,
    sourceTypes: ["PRODUCT_BRAIN", "WEB"],
    dependencies,
    expectedOutputs: outputs,
    completionCriteria: criteria,
  });
  const steps: ResearchPlanStep[] = [
    step(
      1,
      "Discover competitors and classify direct vs indirect rivals",
      ["Who competes directly?", "Which indirect alternatives matter?"],
      [],
      ["Classified competitor set"],
      ["Direct and indirect competitors classified with evidence"],
    ),
    step(
      2,
      "Map positioning and target audience",
      ["How does each competitor position itself?", "Whom do they target?"],
      ["step-1"],
      ["Positioning and audience notes"],
      ["Positioning recorded or marked unverified"],
    ),
    step(
      3,
      "Inventory product capabilities and features",
      ["Which capabilities are evidenced?", "What is not mentioned anywhere?"],
      ["step-1"],
      ["Capability inventory"],
      ["Capabilities resolved as VERIFIED, UNVERIFIED, or NOT_MENTIONED"],
    ),
    step(
      4,
      "Capture pricing and packaging evidence",
      ["What does each competitor charge?", "When was pricing retrieved?"],
      ["step-3"],
      ["Pricing rows with retrieved-at stamps"],
      ["Every pricing row cites a claim with a retrieval date"],
    ),
    step(
      5,
      "Catalog integrations and ecosystem",
      ["Which integrations are evidenced?", "Which partners matter?"],
      ["step-3"],
      ["Integration catalog"],
      ["Integrations listed only where evidenced"],
    ),
    step(
      6,
      "Assess differentiation, strengths, and weaknesses",
      ["Where do competitors differentiate?", "What are their strengths and weaknesses?"],
      ["step-2", "step-3", "step-4"],
      ["Differentiation assessment"],
      ["Strengths/weaknesses grounded in cited claims"],
    ),
    step(
      7,
      "Monitor competitors with snapshot compares",
      ["What changed since the last snapshot?", "Which capabilities changed status?"],
      ["step-6"],
      ["Monitoring baseline"],
      ["Baseline snapshot generated for future compares"],
    ),
  ];
  const blueprintQueries = [
    "competitor pricing packaging",
    "competitor features integrations",
    "competitor strengths weaknesses differentiation",
  ];
  const searchQueries = [...new Set([...plan.searchQueries, ...blueprintQueries])].slice(0, 30);
  const coverageCriteria = [
    ...new Set([
      ...plan.coverageCriteria,
      "Competitor capabilities resolved as VERIFIED, UNVERIFIED, or NOT_MENTIONED",
      "Pricing rows cite claims with retrieved-at dates",
    ]),
  ].slice(0, 20);
  return { ...plan, steps, searchQueries, coverageCriteria };
}

/**
 * 3.5.11: deterministic CUSTOMER blueprint (§14 areas): segments, evidence
 * collection, jobs-to-be-done, pain-point themes + sentiment, contradictory
 * feedback, research gaps. Quotes stay verbatim; small samples are flagged.
 */
function applyCustomerBlueprint(plan: ResearchPlan): ResearchPlan {
  const step = (
    n: number,
    objective: string,
    questions: string[],
    dependencies: string[],
    outputs: string[],
    criteria: string[],
  ): ResearchPlanStep => ({
    id: `step-${n}`,
    objective,
    capability: "CUSTOMER",
    requiredTools: ["knowledge.search", "web.search", "web.fetch_page"],
    expectedOutput: outputs[0] ?? "Step output",
    completionCondition: criteria[0] ?? "Step criteria met",
    questions,
    sourceTypes: ["PRODUCT_BRAIN", "WEB"],
    dependencies,
    expectedOutputs: outputs,
    completionCriteria: criteria,
  });
  const steps: ResearchPlanStep[] = [
    step(
      1,
      "Identify customer segments in the evidence",
      ["Which segments appear in the evidence?", "How are they represented?"],
      [],
      ["Segment map"],
      ["Segments named only where evidence exists"],
    ),
    step(
      2,
      "Collect customer evidence (interviews, reviews, tickets, notes)",
      ["What verbatim feedback exists?", "Whose words are preserved?"],
      ["step-1"],
      ["Collected customer evidence"],
      ["Quotes preserved verbatim with source attribution"],
    ),
    step(
      3,
      "Extract jobs-to-be-done",
      ["What job is the customer hiring the product for?", "What progress defines success?"],
      ["step-2"],
      ["JTBD statements"],
      ["Jobs linked to supporting observations"],
    ),
    step(
      4,
      "Extract pain-point themes with sentiment",
      ["Which pain points recur?", "What is the sentiment per segment?"],
      ["step-2"],
      ["Themes with supporting counts"],
      ["Every theme reports its supporting observation count"],
    ),
    step(
      5,
      "Detect contradictory feedback",
      ["Where do customers disagree?", "Which segments conflict?"],
      ["step-4"],
      ["Contradictions documented"],
      ["Contradictory statements cited side by side"],
    ),
    step(
      6,
      "Identify research gaps and sample limits",
      ["Which segments or questions lack evidence?", "Is the sample large enough to generalize?"],
      ["step-3", "step-4"],
      ["Gap list with sample-size assessment"],
      ["Small samples flagged instead of generalized"],
    ),
  ];
  const blueprintQueries = [
    "customer interview pain points verbatim",
    "jobs to be done customer feedback",
    "customer complaints reviews tickets themes",
  ];
  const searchQueries = [...new Set([...plan.searchQueries, ...blueprintQueries])].slice(0, 30);
  const coverageCriteria = [
    ...new Set([
      ...plan.coverageCriteria,
      "Themes linked to verbatim customer quotes",
      "Supporting observation counts reported per theme",
      "Small samples flagged instead of generalized",
    ]),
  ].slice(0, 20);
  return { ...plan, steps, searchQueries, coverageCriteria };
}

/**
 * 3.5.12: deterministic PRODUCT_DISCOVERY blueprint for the Opportunity
 * Engine: unmet needs → problem/segment mapping → alternatives → solution
 * directions → evidence strength → validation experiments → ranking.
 */
function applyOpportunityBlueprint(plan: ResearchPlan): ResearchPlan {
  const step = (
    n: number,
    objective: string,
    questions: string[],
    dependencies: string[],
    outputs: string[],
    criteria: string[],
  ): ResearchPlanStep => ({
    id: `step-${n}`,
    objective,
    capability: "PRODUCT_DISCOVERY",
    requiredTools: ["knowledge.search", "web.search", "web.fetch_page"],
    expectedOutput: outputs[0] ?? "Step output",
    completionCondition: criteria[0] ?? "Step criteria met",
    questions,
    sourceTypes: ["PRODUCT_BRAIN", "WEB"],
    dependencies,
    expectedOutputs: outputs,
    completionCriteria: criteria,
  });
  const steps: ResearchPlanStep[] = [
    step(
      1,
      "Review existing evidence for unmet needs",
      ["Where is evidence of unmet need strongest?", "Which problems recur?"],
      [],
      ["Unmet-need shortlist"],
      ["Needs grounded in cited claims"],
    ),
    step(
      2,
      "Map problems to segments and jobs",
      ["Who has each problem?", "What job are they trying to complete?"],
      ["step-1"],
      ["Problem-segment map"],
      ["Each problem names its segment and job"],
    ),
    step(
      3,
      "Survey existing alternatives and workarounds",
      ["What do customers use today?", "Where do alternatives fall short?"],
      ["step-1"],
      ["Alternatives analysis"],
      ["Alternatives listed with evidence"],
    ),
    step(
      4,
      "Draft solution directions and differentiation hypotheses",
      ["What could solve this?", "Why would it win?"],
      ["step-2", "step-3"],
      ["Solution directions"],
      ["Each direction states a differentiation hypothesis"],
    ),
    step(
      5,
      "Assess evidence strength per opportunity",
      ["How strong is the supporting evidence?", "What contradicts it?"],
      ["step-2"],
      ["Evidence-strength assessment"],
      ["Strength computed from claim statuses, not asserted"],
    ),
    step(
      6,
      "Draft validation experiments",
      ["How could each hypothesis be tested cheaply?", "What metric decides?"],
      ["step-4"],
      ["Validation plans"],
      ["Every opportunity has a concrete experiment and metric"],
    ),
    step(
      7,
      "Rank opportunities with transparent scoring",
      ["How do opportunities compare?", "Which inputs are inferred vs human?"],
      ["step-5", "step-6"],
      ["Ranked opportunities"],
      ["Scores computed server-side with input origins shown"],
    ),
  ];
  const blueprintQueries = [
    "unmet customer needs product opportunities",
    "existing alternatives workarounds complaints",
    "product validation experiments hypotheses",
  ];
  const searchQueries = [...new Set([...plan.searchQueries, ...blueprintQueries])].slice(0, 30);
  const coverageCriteria = [
    ...new Set([
      ...plan.coverageCriteria,
      "Every opportunity cites supporting evidence claims",
      "Every opportunity has assumptions, risks, and validation experiments",
      "Scores computed server-side with input origins shown",
    ]),
  ].slice(0, 20);
  return { ...plan, steps, searchQueries, coverageCriteria };
}

function applyTechnicalBlueprint(plan: ResearchPlan): ResearchPlan {
  const step = (
    n: number,
    objective: string,
    questions: string[],
    dependencies: string[],
    outputs: string[],
    criteria: string[],
  ): ResearchPlanStep => ({
    id: `step-${n}`,
    objective,
    capability: "TECHNICAL",
    requiredTools: ["knowledge.search", "web.search", "web.fetch_page"],
    expectedOutput: outputs[0] ?? "Step output",
    completionCondition: criteria[0] ?? "Step criteria met",
    questions,
    sourceTypes: ["PRODUCT_BRAIN", "WEB"],
    dependencies,
    expectedOutputs: outputs,
    completionCriteria: criteria,
  });
  const steps: ResearchPlanStep[] = [
    step(
      1,
      "Define the workload and operating assumptions",
      ["What data volume, query patterns, and consistency needs does the workload have?"],
      [],
      ["Workload assumptions"],
      ["Assumptions separated into claim-grounded facts and open assumptions"],
    ),
    step(
      2,
      "Investigate candidate capabilities and documentation",
      ["Which options plausibly meet the workload?", "What do docs and references claim?"],
      ["step-1"],
      ["Candidate options"],
      ["Each candidate cites evidence claims"],
    ),
    step(
      3,
      "Assess API and integration feasibility",
      ["How do drivers, ORMs, and ecosystem tooling fit the existing stack?"],
      ["step-2"],
      ["Integration assessment"],
      ["Integration effort and risks stated per option"],
    ),
    step(
      4,
      "Build the options comparison matrix",
      ["How does each option fare on operational complexity, licensing, and security?"],
      ["step-2", "step-3"],
      ["Comparison matrix"],
      ["Criteria assessed per option with claim links"],
    ),
    step(
      5,
      "Identify performance uncertainties",
      ["Which claims are unproven for this workload?", "What could only a benchmark resolve?"],
      ["step-4"],
      ["Uncertainties"],
      ["Unsupported performance claims flagged as requiring benchmarks"],
    ),
    step(
      6,
      "Recommend benchmarks or proof-of-concept",
      ["Which benchmark settles the open questions?", "What setup and metric decide?"],
      ["step-5"],
      ["Benchmark plan and recommendation"],
      ["Recommendation names an option present in the matrix with claim support"],
    ),
  ];
  const blueprintQueries = [
    "workload data model query patterns requirements",
    "database capability documentation benchmarks",
    "integration feasibility drivers operational complexity",
  ];
  const searchQueries = [...new Set([...plan.searchQueries, ...blueprintQueries])].slice(0, 30);
  const coverageCriteria = [
    ...new Set([
      ...plan.coverageCriteria,
      "Options compared across the same criteria with claim links",
      "Uncertainties without evidence require benchmarks",
      "Recommendation cites evidence and names a compared option",
    ]),
  ].slice(0, 20);
  return { ...plan, steps, searchQueries, coverageCriteria };
}

/** 3.5.4: session-derived scope fields. Never invented by the model. */
function sessionScopeFields(
  session: SessionRow,
): Pick<ResearchPlan, "inScope" | "outOfScope" | "missingInformation"> {
  const inScope = [truncate(session.question, 300)];
  if (session.geographicScope) inScope.push(`Geography: ${session.geographicScope}`);
  if (session.industryScope) inScope.push(`Industry: ${session.industryScope}`);
  if (session.timeScope) inScope.push(`Time frame: ${session.timeScope}`);
  if (session.scope) inScope.push(truncate(session.scope, 300));
  const missingInformation: string[] = [];
  if (!session.geographicScope) missingInformation.push("Geographic scope not stated");
  if (!session.industryScope) missingInformation.push("Industry scope not stated");
  if (!session.timeScope) missingInformation.push("Time scope not stated");
  return {
    inScope: inScope.slice(0, 20),
    outOfScope: [
      "External actions such as purchases, outreach, or messages",
      "Figures presented as measured facts without a captured source",
    ],
    missingInformation: missingInformation.slice(0, 20),
  };
}

/** 3.5.4: duplicate ids, unknown/self dependencies, and cycles are 400. */
function validatePlanGraph(steps: ResearchPlanStep[]): void {
  const ids = new Set<string>();
  for (const step of steps) {
    if (ids.has(step.id)) {
      throw new BadRequestException(`Duplicate plan step id: ${step.id}`);
    }
    ids.add(step.id);
  }
  for (const step of steps) {
    for (const dep of step.dependencies) {
      if (dep === step.id) {
        throw new BadRequestException(`Plan step ${step.id} cannot depend on itself.`);
      }
      if (!ids.has(dep)) {
        throw new BadRequestException(`Plan step ${step.id} depends on unknown step ${dep}.`);
      }
    }
  }
  const visiting = new Set<string>();
  const done = new Set<string>();
  const byId = new Map(steps.map((s) => [s.id, s]));
  const visit = (id: string): void => {
    if (done.has(id)) return;
    if (visiting.has(id)) {
      throw new BadRequestException("Plan step dependencies must not form a cycle.");
    }
    visiting.add(id);
    const step = byId.get(id);
    for (const dep of step?.dependencies ?? []) visit(dep);
    visiting.delete(id);
    done.add(id);
  };
  for (const step of steps) visit(step.id);
}

/** 3.5.4: clamp the model budget estimate to the session limits. */
function clampPlanBudget(
  budget: ResearchPlanBudget | null | undefined,
  session: SessionRow,
): ResearchPlanBudget {
  const limits = toLimits(session.limitsJson);
  const fallback: ResearchPlanBudget = {
    estimatedSources: Math.min(limits.maxSources, session.depth === "quick" ? 5 : 12),
    estimatedToolCalls: Math.min(limits.maxToolCalls, session.depth === "quick" ? 10 : 24),
    tokenBudget: limits.tokenBudget,
    timeLimitMs: Math.min(limits.maxDurationMs, session.depth === "quick" ? 120_000 : 600_000),
  };
  const base = researchPlanBudgetSchema.safeParse(budget ?? {});
  const raw = base.success ? base.data : fallback;
  return {
    estimatedSources: Math.min(limits.maxSources, raw.estimatedSources),
    estimatedToolCalls: Math.min(limits.maxToolCalls, raw.estimatedToolCalls),
    tokenBudget: Math.min(limits.tokenBudget, raw.tokenBudget),
    timeLimitMs: Math.min(limits.maxDurationMs, raw.timeLimitMs),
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

/**
 * Stage 3.5.3: research session persistence. The service owns sessions,
 * plans, runs, sources, findings, and evidence links only. Model calls,
 * tool execution, entities, reports, approvals, and jobs belong to
 * existing platform services (docs/03-architecture/research-studio-architecture.md).
 */
@Injectable()
export class ResearchService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ProductBrainService) private readonly brain: ProductBrainService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(KnowledgeService) private readonly knowledge: KnowledgeService,
    @Inject(FindingBrainService) private readonly findingBrain: FindingBrainService,
  ) {}

  private async loadSessionForRead(userId: string, sessionId: string) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    return { session: session as SessionRow, role, project };
  }

  private async loadSessionForWrite(userId: string, sessionId: string) {
    const loaded = await this.loadSessionForRead(userId, sessionId);
    this.authz.assertRole(loaded.role, "member", "modify research sessions");
    return loaded;
  }

  private async detailFor(session: SessionRow): Promise<ResearchSessionDetail> {
    const [plan, sources, findings, runs] = await Promise.all([
      prisma.researchPlan.findFirst({
        where: { sessionId: session.id },
        orderBy: { version: "desc" },
      }),
      prisma.researchSource.count({ where: { sessionId: session.id } }),
      prisma.researchFinding.count({ where: { sessionId: session.id } }),
      prisma.researchRun.count({ where: { sessionId: session.id } }),
    ]);
    return {
      ...toSessionDto(session),
      latestPlan: plan ? toPlanDto(plan as PlanRow) : null,
      counts: { sources, findings, runs },
    };
  }

  async createSession(
    userId: string,
    projectId: string,
    input: CreateResearchRequestInput,
  ): Promise<ResearchSessionDetail> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create research sessions");
    if (project.status === "ARCHIVED") {
      throw new BadRequestException(
        "This project is archived. Restore it before creating research.",
      );
    }
    const limits = researchLimitsSchema.parse(input.limits ?? {});
    const title = input.title ?? truncate(input.question, 80);
    const created = await prisma.researchSession.create({
      data: {
        workspaceId: project.workspaceId,
        projectId: project.id,
        title,
        question: input.question,
        capability: input.capability,
        depth: input.depth ?? "standard",
        scope: input.scope ?? null,
        geographicScope: input.geographicScope ?? null,
        industryScope: input.industryScope ?? null,
        timeScope: input.timeScope ?? null,
        status: "DRAFT",
        limitsJson: JSON.stringify(limits),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.session.created",
      "research_session",
      created.id,
      project.workspaceId,
      {
        projectId: project.id,
        capability: created.capability,
      },
    );
    return this.detailFor(created as SessionRow);
  }

  async listSessions(userId: string, projectId: string): Promise<ResearchSessionDetail[]> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.researchSession.findMany({
      where: { projectId, workspaceId: project.workspaceId },
      orderBy: { updatedAt: "desc" },
      take: 100,
    });
    return Promise.all(rows.map((row) => this.detailFor(row as SessionRow)));
  }

  async getSession(userId: string, sessionId: string): Promise<ResearchSessionDetail> {
    const { session } = await this.loadSessionForRead(userId, sessionId);
    return this.detailFor(session);
  }

  async updateSession(
    userId: string,
    sessionId: string,
    input: UpdateResearchRequestInput,
  ): Promise<ResearchSessionDetail> {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const currentStatus = session.status as ResearchSessionStatus;
    if (input.status !== undefined && input.status !== currentStatus) {
      if (TERMINAL.includes(currentStatus)) {
        throw new BadRequestException("This research session is already finished.");
      }
      const allowed = STATUS_TRANSITIONS[currentStatus] ?? [];
      if (!allowed.includes(input.status)) {
        throw new BadRequestException(
          `Cannot move a research session from ${currentStatus} to ${input.status}.`,
        );
      }
    }
    const data: Record<string, unknown> = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.question !== undefined) data.question = input.question;
    if (input.capability !== undefined) data.capability = input.capability;
    if (input.depth !== undefined) data.depth = input.depth;
    if (input.scope !== undefined) data.scope = input.scope;
    if (input.geographicScope !== undefined) data.geographicScope = input.geographicScope;
    if (input.industryScope !== undefined) data.industryScope = input.industryScope;
    if (input.timeScope !== undefined) data.timeScope = input.timeScope;
    if (input.status !== undefined) data.status = input.status;
    const updated = await prisma.researchSession.update({ where: { id: session.id }, data });
    await writeAudit(
      userId,
      "research.session.updated",
      "research_session",
      session.id,
      project.workspaceId,
      {
        fields: Object.keys(data),
      },
    );
    if (input.status === "APPROVED" && input.status !== currentStatus) {
      await writeAudit(
        userId,
        "research.plan.approved",
        "research_session",
        session.id,
        project.workspaceId,
      );
    }
    return this.detailFor(updated as SessionRow);
  }

  /** 3.5.4: AI planning with strict schema validation and session limits. */
  private async generatePlan(session: SessionRow): Promise<ResearchPlan> {
    const limits = toLimits(session.limitsJson);
    const scopeFields = sessionScopeFields(session);
    const systemPrompt =
      "You are a product research planner. Return ONLY JSON for a bounded investigation plan. " +
      "Each step names only allowed tools, questions to answer, source types, dependencies, " +
      "expected outputs, and completion criteria. Never invent facts or metrics.";
    const userPrompt = [
      `Research session: ${session.title}`,
      `Research question: ${session.question}`,
      `Capability: ${session.capability}`,
      `Depth: ${session.depth}`,
      `Geography scope: ${session.geographicScope ?? "not stated"}`,
      `Industry scope: ${session.industryScope ?? "not stated"}`,
      `Time scope: ${session.timeScope ?? "not stated"}`,
      `Boundaries: ${session.scope ?? "none stated"}`,
      `Limits: maxSources=${limits.maxSources}, maxToolCalls=${limits.maxToolCalls}, maxFindings=${limits.maxFindings}, maxDurationMs=${limits.maxDurationMs}, tokenBudget=${limits.tokenBudget}`,
      `Allowed tools: ${PLAN_TOOL_HINT}`,
      "RESEARCH_PLAN_SHAPE: return exactly one JSON object with this shape and no extra keys:",
      [
        "{",
        '  "summary": "1-2 sentence plan summary",',
        '  "inScope": ["..."],',
        '  "outOfScope": ["..."],',
        '  "missingInformation": [],',
        '  "steps": [',
        "    {",
        '      "id": "step-1",',
        '      "objective": "short step goal",',
        `      "capability": "${session.capability}",`,
        '      "requiredTools": ["knowledge.search"],',
        '      "expectedOutput": "short result",',
        '      "completionCondition": "short done-when",',
        '      "questions": ["question this step answers"],',
        '      "sourceTypes": ["WEB"],',
        '      "dependencies": [],',
        '      "expectedOutputs": ["..."],',
        '      "completionCriteria": ["..."]',
        "    }",
        "  ],",
        '  "searchQueries": ["web search query one", "web search query two"],',
        '  "coverageCriteria": ["criterion one", "criterion two"],',
        '  "budget": {"estimatedSources": 20, "estimatedToolCalls": 30, "tokenBudget": 4000, "timeLimitMs": 600000}',
        "}",
      ].join("\n"),
      "Rules: 2-4 steps; step ids step-1, step-2, ...; dependencies only earlier step ids; " +
        "requiredTools entries must come only from the Allowed tools list; capability is the session capability " +
        "shown above; keep every string short (objective under 200 characters); budget numbers are integers " +
        "within the stated limits. Copy the brackets exactly: inScope, outOfScope, missingInformation, " +
        "searchQueries, coverageCriteria, questions, sourceTypes, dependencies, expectedOutputs and " +
        'completionCriteria are JSON ARRAYS of strings like ["..."], never one bare string. ' +
        "searchQueries and coverageCriteria are TOP-LEVEL keys beside steps, never inside a step. " +
        "Every step has its own objective. Never invent facts or metrics.",
      "RESEARCH_PLAN_JSON_REQUEST",
    ].join("\n");
    // Local 9B-class models often miss the strict shape on the first pass;
    // bounded repair rounds with the validator feedback are strictly
    // better than failing the whole plan (Ollama E2E hardening, 3.5).
    let parsed: ReturnType<typeof researchPlanSchema.safeParse> | null = null;
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3 && !parsed?.success; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[research-plan] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let result: Awaited<ReturnType<typeof this.ai.generateStructured>>;
      try {
        result = await this.ai.generateStructured({
          // Cap completion tokens: an uncapped local model can ramble past
          // the provider timeout on a repair round (observed in Ollama E2E).
          maxTokens: 6000,
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content:
                feedback.length > 0
                  ? `${userPrompt}\n\nYour previous reply was invalid:\n${feedback.join("\n")}\nReturn corrected JSON only.`
                  : userPrompt,
            },
          ],
        });
      } catch (error) {
        // Transport-level structured failures (unparseable reply, provider
        // error) never reach schema validation; treat them as a repair
        // round with compactness guidance instead of failing the plan.
        const code =
          error !== null &&
          typeof error === "object" &&
          "code" in error &&
          typeof (error as { code?: unknown }).code === "string"
            ? (error as { code: string }).code
            : "AI_PROVIDER_ERROR";
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${code}). Return ONLY one compact JSON object: ` +
            "2-3 steps, every string under 200 characters, arrays where the shape shows arrays.",
        ];
        continue;
      }
      const raw =
        result.data && typeof result.data === "object"
          ? { ...(result.data as Record<string, unknown>), ...scopeFields }
          : null;
      parsed = researchPlanSchema.safeParse(raw);
      if (!parsed.success) {
        feedback = parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        );
        continue;
      }
      try {
        validatePlanGraph(parsed.data.steps);
      } catch (error) {
        feedback = [error instanceof Error ? error.message : "invalid step graph"];
        parsed = null;
      }
    }
    if (!parsed?.success) {
      throw new BadRequestException("AI planning returned an invalid plan. Nothing was saved.");
    }
    validatePlanGraph(parsed.data.steps);
    const plan: ResearchPlan = {
      ...parsed.data,
      ...scopeFields,
      budget: clampPlanBudget(parsed.data.budget, session),
    };
    // 3.5.9: MARKET sessions get the deterministic market blueprint scaffold
    // (landscape → segmentation → sizing → drivers → barriers/regulation →
    // opportunity) instead of free-form gateway steps. Summary, scope,
    // budget, and gateway queries/criteria are preserved.
    if (session.capability === "MARKET") return applyMarketBlueprint(plan);
    // 3.5.10: COMPETITOR sessions get the deterministic competitor blueprint.
    if (session.capability === "COMPETITOR") return applyCompetitorBlueprint(plan);
    // 3.5.11: CUSTOMER sessions get the deterministic customer blueprint.
    if (session.capability === "CUSTOMER") return applyCustomerBlueprint(plan);
    // 3.5.12: PRODUCT_DISCOVERY sessions get the opportunity blueprint.
    if (session.capability === "PRODUCT_DISCOVERY") return applyOpportunityBlueprint(plan);
    if (session.capability === "TECHNICAL") return applyTechnicalBlueprint(plan);
    return plan;
  }

  private async storePlan(
    userId: string,
    session: SessionRow,
    workspaceId: string,
    plan: ResearchPlan,
    action: string,
  ): Promise<ResearchPlanDto> {
    const latest = await prisma.researchPlan.findFirst({
      where: { sessionId: session.id },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const version = (latest?.version ?? 0) + 1;
    const created = await prisma.researchPlan.create({
      data: {
        sessionId: session.id,
        version,
        summary: plan.summary,
        planJson: JSON.stringify(plan),
        createdBy: userId,
      },
    });
    await prisma.researchSession.update({
      where: { id: session.id },
      data: { status: "PLANNED" },
    });
    await writeAudit(userId, action, "research_session", session.id, workspaceId, {
      version,
      stepCount: plan.steps.length,
    });
    return toPlanDto(created as PlanRow);
  }

  async planSession(userId: string, sessionId: string): Promise<ResearchPlanDto> {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const status = session.status as ResearchSessionStatus;
    if (status !== "DRAFT" && status !== "PLANNED") {
      throw new BadRequestException(
        "A plan can only be generated while the session is DRAFT or PLANNED.",
      );
    }
    const plan = await this.generatePlan(session);
    return this.storePlan(userId, session, project.workspaceId, plan, "research.plan.created");
  }

  /** 3.5.4: editable investigation plan. Saving edits stores a new version. */
  async editPlanSession(
    userId: string,
    sessionId: string,
    input: ResearchPlanEditRequestInput,
  ): Promise<ResearchPlanDto> {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const status = session.status as ResearchSessionStatus;
    if (status !== "DRAFT" && status !== "PLANNED" && status !== "APPROVED") {
      throw new BadRequestException(
        "The plan can only be edited before the session starts running.",
      );
    }
    validatePlanGraph(input.steps);
    const latest = await prisma.researchPlan.findFirst({
      where: { sessionId: session.id },
      orderBy: { version: "desc" },
    });
    const previous = latest ? toPlanDto(latest as PlanRow) : null;
    const scopeFields = sessionScopeFields(session);
    const plan: ResearchPlan = {
      summary:
        input.summary ??
        previous?.summary ??
        `Investigation plan for: ${truncate(session.question, 240)}`,
      ...scopeFields,
      steps: input.steps,
      searchQueries: input.searchQueries ?? previous?.searchQueries ?? [],
      coverageCriteria: input.coverageCriteria ?? previous?.coverageCriteria ?? [],
      budget: clampPlanBudget(input.budget ?? previous?.budget ?? null, session),
    };
    return this.storePlan(userId, session, project.workspaceId, plan, "research.plan.edited");
  }

  async createRun(userId: string, sessionId: string): Promise<ResearchRunDto> {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const plan = await prisma.researchPlan.findFirst({
      where: { sessionId: session.id },
      orderBy: { version: "desc" },
    });
    if (!plan) {
      throw new BadRequestException("Generate a plan before creating a run.");
    }
    if (session.status !== "APPROVED") {
      throw new BadRequestException("Approve the plan before creating a run.");
    }
    // 3.5.21: concurrent-run cap per project (QUEUED + RUNNING).
    const activeRuns = await prisma.researchRun.count({
      where: {
        status: { in: ["QUEUED", "RUNNING"] },
        session: { projectId: session.projectId },
      },
    });
    if (concurrentCapExceeded(activeRuns)) {
      throw new BadRequestException(
        "Too many active research runs in this project. Pause or cancel one before queueing another.",
      );
    }
    // 3.5.3 persists the execution instance only. The autonomous research
    // agent runtime that picks up queued runs arrives in 3.5.8.
    const run = await prisma.researchRun.create({
      data: {
        sessionId: session.id,
        planId: plan.id,
        status: "QUEUED",
        limitsJson: session.limitsJson,
        createdBy: userId,
      },
    });
    await writeAudit(userId, "research.run.queued", "research_run", run.id, project.workspaceId, {
      sessionId: session.id,
      planId: plan.id,
    });
    return toRunDto(run as RunRow);
  }

  async listRuns(userId: string, sessionId: string): Promise<ResearchRunDto[]> {
    const { session } = await this.loadSessionForRead(userId, sessionId);
    const rows = await prisma.researchRun.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    // 3.5.8: real step counts for the run DTOs.
    const grouped = rows.length
      ? await prisma.researchRunStep.groupBy({
          by: ["runId"],
          where: { runId: { in: rows.map((r) => r.id) } },
          _count: { _all: true },
        })
      : [];
    const counts = new Map(grouped.map((g) => [g.runId, g._count._all]));
    return rows.map((row) => toRunDto(row as RunRow, counts.get(row.id) ?? 0));
  }

  async listSources(userId: string, sessionId: string): Promise<ResearchSource[]> {
    const { session } = await this.loadSessionForRead(userId, sessionId);
    const rows = await prisma.researchSource.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    return rows.map((row) => toSourceDto(row as SourceRow));
  }

  async addSource(
    userId: string,
    sessionId: string,
    input: CreateResearchSourceInput,
  ): Promise<ResearchSource> {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const limits = toLimits(session.limitsJson);
    const count = await prisma.researchSource.count({ where: { sessionId: session.id } });
    if (count >= limits.maxSources) {
      throw new BadRequestException(`Source limit reached (${limits.maxSources}).`);
    }
    const kind = input.kind ?? "UPLOAD";
    if (kind === "EXTERNAL_URL" && !input.url) {
      throw new BadRequestException("An EXTERNAL_URL source needs a url.");
    }
    const normalizedExcerpt = normalizeSourceText(input.excerpt ?? "");
    // 3.5.6: manual captures go through the same hash and snapshot rules.
    const contentHash = normalizedExcerpt
      ? hashContent(normalizedExcerpt)
      : createHash("sha256")
          .update(`${input.title}\n${input.url ?? ""}`, "utf8")
          .digest("hex");
    const snapshot =
      snapshotMode() === "snapshot" && normalizedExcerpt
        ? normalizedExcerpt.slice(0, 20_000)
        : null;
    let chunkCount = 0;
    if (normalizedExcerpt.length > 0) {
      try {
        const ingested = await this.knowledge.ingest(userId, session.projectId, {
          sourceKind: "TEXT",
          title: input.title.slice(0, 300),
          text: normalizedExcerpt,
        });
        chunkCount = ingested.chunkCount;
      } catch {
        // Indexing failure keeps the capture; the UI shows 0 indexed chunks.
      }
    }
    const created = await prisma.researchSource.create({
      data: {
        sessionId: session.id,
        kind,
        url: input.url ?? null,
        originalUrl: input.url ?? null,
        canonicalUrl: input.url ? canonicalizeUrl(input.url) : null,
        title: input.title,
        publisher: input.publisher ?? null,
        author: input.author ?? null,
        contentType: null,
        extractionStatus: "MANUAL",
        sourceVersion: 1,
        contentHash,
        trust: input.trust ?? "UNVERIFIED",
        excerpt: input.excerpt ?? null,
        snapshot,
        knowledgeChunkCount: chunkCount,
        injectionFlagsJson: "[]",
        knowledgeSourceId: input.knowledgeSourceId ?? null,
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.source.captured",
      "research_source",
      created.id,
      project.workspaceId,
      {
        sessionId: session.id,
        kind,
        trust: created.trust,
      },
    );
    return toSourceDto(created as SourceRow);
  }

  async listFindings(userId: string, sessionId: string): Promise<ResearchFinding[]> {
    const { session } = await this.loadSessionForRead(userId, sessionId);
    const rows = await prisma.researchFinding.findMany({
      where: { sessionId: session.id },
      include: { evidence: { select: { sourceId: true, claimId: true, excerpt: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    return rows.map((row) => toFindingDto(row as FindingRow));
  }

  async addFinding(
    userId: string,
    sessionId: string,
    input: CreateResearchFindingInput,
  ): Promise<ResearchFinding> {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const limits = toLimits(session.limitsJson);
    const count = await prisma.researchFinding.count({ where: { sessionId: session.id } });
    if (count >= limits.maxFindings) {
      throw new BadRequestException(`Finding limit reached (${limits.maxFindings}).`);
    }
    const sourceIds = [...new Set(input.sourceIds ?? [])];
    if (sourceIds.length > 0) {
      const found = await prisma.researchSource.findMany({
        where: { id: { in: sourceIds }, sessionId: session.id },
        select: { id: true },
      });
      if (found.length !== sourceIds.length) {
        throw new BadRequestException("Every evidence source must belong to this session.");
      }
    }
    // 3.5.7: findings can link specific claims; the claim's source and quote
    // become evidence so every finding navigates to its exact evidence.
    const claimIds = [...new Set(input.claimIds ?? [])];
    const claims =
      claimIds.length > 0
        ? await prisma.researchClaim.findMany({
            where: { id: { in: claimIds }, sessionId: session.id },
          })
        : [];
    if (claims.length !== claimIds.length) {
      throw new BadRequestException("Every linked claim must belong to this session.");
    }
    const evidenceKeys = new Set<string>();
    const evidenceData: { sourceId: string; claimId: string | null; excerpt: string | null }[] = [];
    for (const sourceId of sourceIds) {
      const key = `${sourceId}|`;
      if (evidenceKeys.has(key)) continue;
      evidenceKeys.add(key);
      evidenceData.push({ sourceId, claimId: null, excerpt: null });
    }
    for (const claim of claims) {
      const key = `${claim.sourceId}|${claim.id}`;
      if (evidenceKeys.has(key)) continue;
      evidenceKeys.add(key);
      evidenceData.push({
        sourceId: claim.sourceId,
        claimId: claim.id,
        excerpt: claim.quote ?? claim.text.slice(0, 500),
      });
    }
    const status = input.status ?? "UNVERIFIED";
    const evidenceSourceCount = new Set(evidenceData.map((e) => e.sourceId)).size;
    if ((status === "SUPPORTED" || status === "CONTRADICTED") && evidenceSourceCount === 0) {
      throw new BadRequestException(
        "A supported or contradicted finding needs at least one evidence source.",
      );
    }
    const created = await prisma.researchFinding.create({
      data: {
        sessionId: session.id,
        capability: session.capability,
        statement: input.statement,
        status,
        notes: input.notes ?? null,
        createdBy: userId,
        evidence: { create: evidenceData },
      },
      include: { evidence: { select: { sourceId: true, claimId: true, excerpt: true } } },
    });
    for (const claim of claims) {
      await prisma.researchClaimHistory.create({
        data: {
          claimId: claim.id,
          actorId: userId,
          action: "LINKED",
          fromStatus: null,
          toStatus: null,
          note: `Linked to finding: ${truncate(input.statement, 80)}`,
        },
      });
    }
    await writeAudit(
      userId,
      "research.finding.created",
      "research_finding",
      created.id,
      project.workspaceId,
      {
        sessionId: session.id,
        status,
        sourceCount: evidenceSourceCount,
        claimCount: claims.length,
      },
    );
    return toFindingDto(created as FindingRow);
  }

  // 3.5.17: single-finding save delegates to FindingBrainService (dedupe +
  // provenance source attachment); behaviour preserved for the legacy route.
  async saveFindingToBrain(
    userId: string,
    sessionId: string,
    findingId: string,
  ): Promise<ResearchFinding> {
    return this.findingBrain.saveFinding(userId, sessionId, findingId);
  }
}
