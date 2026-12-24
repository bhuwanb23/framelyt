import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  aiProposalOutputSchema,
  proposalOperationKinds,
  type ChangeOperation,
  type ChangeRequestDto,
  toDecisionLifecycleStatus,
  type GenerateOperationsInput,
  type ProposalResult,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { delimitUntrusted, UNTRUSTED_DATA_GUIDANCE } from "./decisions-prompt.js";

/**
 * Stage 3.11.16 AI proposal generation: the model drafts
 * operations for a change request; this service is the authority —
 * it validates targets against the live project graph, stamps
 * expectedVersions, flags APPROVED-decision targets as protected
 * (requiresApproval), drops foreign/unknown ids, and persists the
 * surviving operations onto the draft CR. Nothing is applied.
 */

const PROPOSE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "operations": [
    { "kind": "UPDATE | SCOPE_REMOVE | DEFER | CANCEL | CREATE_DECISION | REVIEW_FLAG", "targetEntityId": "id from the candidate list or null", "summary": "what changes and why", "payload": { "reason": "supporting rationale" } }
  ],
  "rationale": "how the operations fulfill the goal, grounded only in the context provided"
}
Rules: targetEntityId MUST come from the candidate list (or null for CREATE_DECISION). Preserve unrelated fields. Never propose editing an APPROVED decision directly — propose CREATE_DECISION (superseding) instead.`;

const GENERATABLE_STATUSES = new Set(["DRAFT", "ANALYZING", "REJECTED"]);

@Injectable()
export class DecisionsProposalService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  private async loadChangeRow(crId: string, userId: string) {
    const row = await prisma.changeRequest.findUnique({ where: { id: crId } });
    if (!row) throw new NotFoundException("Change request not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.authz.assertRole(role, "member", "generate change operations");
    return row;
  }

  private async runPropose(context: string) {
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      let data: unknown;
      try {
        const result = await this.ai.generateStructured({
          maxTokens: 2000,
          messages: [
            {
              role: "system",
              content:
                "You draft structured change operations for human review. Use only candidate ids provided. You never apply changes.",
            },
            {
              role: "user",
              content:
                feedback.length > 0
                  ? `${context}\n\nYour previous reply was invalid:\n${feedback.join("\n")}\nReturn corrected JSON only.`
                  : context,
            },
          ],
        });
        data = result.data;
      } catch (error) {
        if (attempt >= 2) throw error;
        feedback = [
          "Previous reply was not usable. Return ONLY the JSON object matching the shape.",
        ];
        continue;
      }
      const parsed = aiProposalOutputSchema.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    }
    throw new Error("decision-propose failed after repair rounds");
  }

  async generate(
    userId: string,
    crId: string,
    input: GenerateOperationsInput,
  ): Promise<ProposalResult> {
    const cr = await this.loadChangeRow(crId, userId);
    if (!GENERATABLE_STATUSES.has(cr.status)) {
      throw new ConflictException(
        `Operations can only be generated while the change request is DRAFT, ANALYZING, or REJECTED (now ${cr.status})`,
      );
    }

    const entities = await prisma.productEntity.findMany({
      where: { projectId: cr.projectId },
      select: { id: true, type: true, title: true, version: true, payloadJson: true, status: true },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    const byId = new Map(entities.map((e) => [e.id, e]));

    const impactLine = cr.impactReportJson
      ? "An impact analysis exists for this change request; prefer its DIRECT/CONFIRMED entities."
      : "No impact analysis has been run yet for this change request.";
    const candidateLines = entities
      .slice(0, 80)
      .map((e) => `Candidate: ${e.id} — ${e.type} "${e.title.slice(0, 120)}" v${e.version}`)
      .join("\n");
    const facts = [
      `Change request: ${cr.title}`,
      `Reason: ${cr.reason}`,
      input.goal ? `Goal: ${input.goal}` : "",
      "Candidate entities:",
      candidateLines || "(none)",
    ]
      .filter(Boolean)
      .join("\n");
    const context = [
      PROPOSE_SHAPE,
      UNTRUSTED_DATA_GUIDANCE,
      delimitUntrusted("CHANGE_FACTS", facts),
      impactLine,
      "",
      "DECISION_PROPOSE_JSON_REQUEST",
    ].join("\n");

    const proposal = await this.runPropose(context);

    const operations: ChangeOperation[] = [];
    const droppedTargetIds: string[] = [];
    const protectedTargetIds: string[] = [];
    const expectedVersions: Record<string, number> = {};
    try {
      const existing: unknown = JSON.parse(cr.expectedVersionsJson);
      if (existing && typeof existing === "object" && !Array.isArray(existing)) {
        for (const [k, v] of Object.entries(existing as Record<string, unknown>)) {
          if (typeof v === "number") expectedVersions[k] = v;
        }
      }
    } catch {
      // start fresh
    }

    const kindSet = new Set<string>(proposalOperationKinds);
    for (const op of proposal.operations) {
      const targetId = op.targetEntityId ?? null;
      if (targetId !== null && !byId.has(targetId)) {
        droppedTargetIds.push(targetId);
        continue;
      }
      const kind = kindSet.has(op.kind) ? op.kind : "UPDATE";
      const payload: Record<string, unknown> = {
        ...(op.payload && typeof op.payload === "object" ? op.payload : {}),
      };
      if (targetId) {
        const entity = byId.get(targetId)!;
        expectedVersions[targetId] = entity.version;
        if (entity.type === "DECISION") {
          // Lifecycle status lives in the payload (lifecycleStatus);
          // derive directly — toDecisionDto needs full rows.
          let status: string | null = null;
          try {
            const p = JSON.parse(entity.payloadJson) as Record<string, unknown>;
            const raw = p.lifecycleStatus ?? p.decisionStatus;
            status = typeof raw === "string" ? toDecisionLifecycleStatus(raw) : null;
          } catch {
            status = null;
          }
          if (status === "APPROVED") {
            payload.requiresApproval = true;
            payload.protectedTarget = true;
            protectedTargetIds.push(targetId);
          }
        }
      }
      operations.push({
        kind,
        targetEntityId: targetId,
        summary: op.summary,
        payload,
      });
    }

    const updated = await prisma.changeRequest.update({
      where: { id: crId },
      data: {
        operationsJson: JSON.stringify(operations),
        expectedVersionsJson: JSON.stringify(expectedVersions),
        version: { increment: 1 },
      },
    });

    const dto: ChangeRequestDto = {
      id: updated.id,
      changeKey: updated.changeKey,
      projectId: updated.projectId,
      workspaceId: updated.workspaceId,
      title: updated.title,
      description: updated.description,
      reason: updated.reason,
      initiatingDecisionId: updated.initiatingDecisionId,
      status: updated.status as ChangeRequestDto["status"],
      requesterId: updated.requesterId,
      reviewerId: updated.reviewerId,
      targetEntityIds: JSON.parse(updated.targetEntityIdsJson) as string[],
      operations,
      impactAssessment: updated.impactAssessmentJson
        ? (JSON.parse(updated.impactAssessmentJson) as ChangeRequestDto["impactAssessment"])
        : null,
      expectedVersions,
      version: updated.version,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
    return { changeRequest: dto, operations, droppedTargetIds, protectedTargetIds };
  }
}
