import { BadRequestException, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  analyzeImpactInputSchema,
  canDecisionsAgentToolRun,
  challengeInputSchema,
  compareAlternativesInputSchema,
  createChangeRequestInputSchema,
  createDecisionRecordInputSchema,
  decisionsAgentInvokeRequestSchema,
  generateOperationsInputSchema,
  simulateChangeInputSchema,
  type DecisionsAgentCallDto,
  type DecisionsAgentInvokeRequest,
  type DecisionsAgentInvokeResult,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ChangeRequestsService } from "./decisions-changes.service.js";
import { DecisionsChallengeService } from "./decisions-challenge.service.js";
import { DecisionsEvidenceService } from "./decisions-evidence.service.js";
import { DecisionsImpactService } from "./decisions-impact.service.js";
import { DecisionsProposalService } from "./decisions-proposal.service.js";
import { DecisionsService } from "./decisions.service.js";
import { DecisionsSimulationService } from "./decisions-simulation.service.js";
import { DecisionsTradeoffService } from "./decisions-tradeoff.service.js";

/**
 * Stage 3.11.20 AI agent decision operations. Mirrors the execution
 * agent precedent: mode-gated tools (ASK/PLAN/AGENT), every call
 * recorded + audited, writes limited to drafts and pre-approval
 * artifacts. There is deliberately NO approve/apply tool — agents
 * analyze and propose; humans govern.
 */

type Bag = Record<string, unknown>;

function reqStr(bag: Bag, key: string): string {
  const v = bag[key];
  if (typeof v !== "string" || v.length === 0) {
    throw new BadRequestException(`Tool input requires "${key}"`);
  }
  return v;
}

function optStr(bag: Bag, key: string): string | undefined {
  const v = bag[key];
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function without(bag: Bag, ...keys: string[]): Bag {
  const out: Bag = { ...bag };
  for (const k of keys) delete out[k];
  return out;
}

async function writeAgentAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "decisions_agent",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function safeRecord(raw: string): Bag {
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Bag) : {};
  } catch {
    return {};
  }
}

type DispatchResult = { applied: boolean; summary: string; data: unknown };

@Injectable()
export class DecisionsAgentService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DecisionsService) private readonly decisions: DecisionsService,
    @Inject(DecisionsEvidenceService) private readonly evidence: DecisionsEvidenceService,
    @Inject(DecisionsTradeoffService) private readonly tradeoff: DecisionsTradeoffService,
    @Inject(DecisionsChallengeService) private readonly challenge: DecisionsChallengeService,
    @Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService,
    @Inject(DecisionsImpactService) private readonly impact: DecisionsImpactService,
    @Inject(DecisionsSimulationService) private readonly simulation: DecisionsSimulationService,
    @Inject(DecisionsProposalService) private readonly proposal: DecisionsProposalService,
  ) {}

  private async record(
    userId: string,
    projectId: string,
    workspaceId: string,
    input: DecisionsAgentInvokeRequest,
    status: string,
    output: Record<string, unknown>,
  ) {
    return prisma.decisionsAgentCall.create({
      data: {
        projectId,
        workspaceId,
        actorId: userId,
        mode: input.mode,
        tool: input.tool,
        inputJson: JSON.stringify(input.input),
        outputJson: JSON.stringify(output),
        status,
      },
    });
  }

  async invoke(
    userId: string,
    projectId: string,
    rawInput: DecisionsAgentInvokeRequest,
  ): Promise<DecisionsAgentInvokeResult> {
    const input = decisionsAgentInvokeRequestSchema.parse(rawInput);
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    if (input.mode !== "ASK") {
      this.authz.assertRole(role, "member", "run the decisions agent");
    }
    if (!canDecisionsAgentToolRun(input.mode, input.tool)) {
      await this.record(userId, projectId, project.workspaceId, input, "REJECTED", {
        error: `Tool ${input.tool} is not available in ${input.mode} mode`,
      });
      await writeAgentAudit(userId, "agent.tool_rejected", projectId, project.workspaceId, {
        tool: input.tool,
        mode: input.mode,
      });
      throw new ForbiddenException(`Tool ${input.tool} is not available in ${input.mode} mode`);
    }
    try {
      const partial = await this.dispatch(userId, projectId, input);
      const call = await this.record(userId, projectId, project.workspaceId, input, "COMPLETED", {
        applied: partial.applied,
        summary: partial.summary,
        data: partial.data,
      });
      await writeAgentAudit(userId, "agent.tool_called", call.id, project.workspaceId, {
        tool: input.tool,
        mode: input.mode,
        applied: partial.applied,
      });
      return {
        invocationId: call.id,
        tool: input.tool,
        mode: input.mode,
        applied: partial.applied,
        summary: partial.summary,
        data: partial.data,
      };
    } catch (err) {
      await this.record(userId, projectId, project.workspaceId, input, "REJECTED", {
        error: err instanceof Error ? err.message : "agent tool failed",
      }).catch(() => undefined);
      throw err;
    }
  }

  async listCalls(userId: string, projectId: string): Promise<DecisionsAgentCallDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.decisionsAgentCall.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map((r) => ({
      id: r.id,
      projectId: r.projectId,
      actorId: r.actorId,
      mode: r.mode as DecisionsAgentCallDto["mode"],
      tool: r.tool as DecisionsAgentCallDto["tool"],
      input: safeRecord(r.inputJson),
      output: safeRecord(r.outputJson),
      status: r.status as DecisionsAgentCallDto["status"],
      createdAt: r.createdAt.toISOString(),
    }));
  }

  private async dispatch(
    userId: string,
    projectId: string,
    input: DecisionsAgentInvokeRequest,
  ): Promise<DispatchResult> {
    const bag = input.input;
    switch (input.tool) {
      case "decision.search": {
        const query = optStr(bag, "query");
        const decisions = await this.decisions.listDecisions(userId, projectId, {
          ...(query ? { search: query } : {}),
        });
        return {
          applied: false,
          summary: `Found ${decisions.length} decision(s)${query ? ` matching "${query}"` : ""}`,
          data: { decisions },
        };
      }
      case "decision.read": {
        const dto = await this.decisions.getDecision(userId, reqStr(bag, "decisionId"));
        return {
          applied: false,
          summary: `Decision ${dto.decisionKey ?? dto.id}: ${dto.title}`,
          data: dto,
        };
      }
      case "decision.create_draft": {
        const parsed = createDecisionRecordInputSchema.parse(without(bag));
        const dto = await this.decisions.createDecision(userId, projectId, parsed);
        return {
          applied: true,
          summary: `Draft decision created: ${dto.decisionKey ?? dto.id} (not approved)`,
          data: dto,
        };
      }
      case "decision.get_history": {
        const history = await this.decisions.getDecisionHistory(userId, reqStr(bag, "decisionId"));
        return {
          applied: false,
          summary: `${history.length} recorded revision(s)`,
          data: { versions: history.map((h) => h.version), history },
        };
      }
      case "decision.get_evidence": {
        const items = await this.evidence.listEvidence(userId, reqStr(bag, "decisionId"));
        return {
          applied: false,
          summary: `${items.length} evidence item(s)`,
          data: { evidence: items },
        };
      }
      case "decision.compare_alternatives": {
        const parsed = compareAlternativesInputSchema.parse(without(bag, "decisionId"));
        const out = await this.tradeoff.compare(userId, reqStr(bag, "decisionId"), parsed);
        return { applied: false, summary: "Alternatives compared", data: out };
      }
      case "decision.challenge": {
        const parsed = challengeInputSchema.parse(without(bag, "decisionId"));
        const out = await this.challenge.challenge(userId, reqStr(bag, "decisionId"), parsed);
        return { applied: false, summary: "Decision challenged", data: out };
      }
      case "decision.propose_change": {
        const decisionId = reqStr(bag, "decisionId");
        const cr = await this.changes.createChangeRequest(userId, projectId, {
          title: optStr(bag, "title") ?? "Decision change proposal",
          reason: optStr(bag, "reason") ?? "Agent change proposal",
          initiatingDecisionId: decisionId,
          targetEntityIds: [decisionId],
        });
        return {
          applied: true,
          summary: `Change proposal drafted: ${cr.changeKey ?? cr.id} — requires human review and approval`,
          data: cr,
        };
      }
      case "change.create_request": {
        const parsed = createChangeRequestInputSchema.parse(without(bag));
        const cr = await this.changes.createChangeRequest(userId, projectId, parsed);
        return {
          applied: true,
          summary: `Change request created: ${cr.changeKey ?? cr.id} (${cr.status})`,
          data: cr,
        };
      }
      case "change.analyze_impact": {
        const parsed = analyzeImpactInputSchema.parse(without(bag, "changeRequestId"));
        const report = await this.impact.analyze(userId, reqStr(bag, "changeRequestId"), parsed);
        return {
          applied: true,
          summary: "Impact analyzed and frozen on the change request",
          data: report,
        };
      }
      case "change.simulate": {
        const parsed = simulateChangeInputSchema.parse(without(bag, "changeRequestId"));
        const sim = await this.simulation.simulate(userId, reqStr(bag, "changeRequestId"), parsed);
        return {
          applied: true,
          summary: `Simulation recorded: ${sim.id} (${sim.kind})`,
          data: sim,
        };
      }
      case "change.generate_operations": {
        const parsed = generateOperationsInputSchema.parse(without(bag, "changeRequestId"));
        const out = await this.proposal.generate(userId, reqStr(bag, "changeRequestId"), parsed);
        return { applied: true, summary: "Operations generated for review", data: out };
      }
      case "change.submit_review": {
        const crId = reqStr(bag, "changeRequestId");
        const expected = bag.expectedVersion;
        if (typeof expected !== "number") {
          throw new BadRequestException('Tool input requires numeric "expectedVersion"');
        }
        const cr = await this.changes.transitionChangeRequest(userId, crId, {
          action: "SUBMITTED",
          expectedVersion: expected,
        });
        return {
          applied: true,
          summary: `Change ${cr.changeKey ?? cr.id} submitted for review (approval remains a human action)`,
          data: cr,
        };
      }
      case "change.get_status": {
        const crId = reqStr(bag, "changeRequestId");
        const cr = await this.changes.getChangeRequest(userId, crId);
        const application = await prisma.changeApplication.findFirst({
          where: { changeRequestId: crId },
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true },
        });
        return {
          applied: false,
          summary: `Change ${cr.changeKey ?? cr.id} is ${cr.status}${application ? `; latest application ${application.status}` : ""}`,
          data: { changeRequest: cr, application },
        };
      }
      default:
        throw new BadRequestException(`Unknown tool ${input.tool}`);
    }
  }
}
