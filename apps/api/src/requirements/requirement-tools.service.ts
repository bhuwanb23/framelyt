import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  REQUIREMENT_EVENT,
  REQUIREMENT_TOOL_INPUT_SCHEMAS,
  requirementToolResultSchema,
  type AgentMode,
  type DedupeKind,
  type RequirementDto,
  type RequirementQualityFinding,
  type RequirementToolCall,
  type RequirementToolName,
  type RequirementToolResult,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { DedupeService, candidatePairs, presetKind } from "./dedupe.service.js";
import { DependenciesService } from "./dependencies.service.js";
import { deterministicQualityFindings, QualityService } from "./quality.service.js";
import { RequirementsAiService } from "./requirements-ai.service.js";
import { RequirementsService } from "./requirements.service.js";

// Stage 3.8.14: AI agent requirements operations on the existing
// Ask/Plan/Agent modes. Ask = read-only tools; Plan = proposals and
// previews only (nothing persisted); Agent = drafts/proposals, applying
// updates/criteria only to DRAFT requirements. Approved state is never
// modified by a tool call. Every call (applied or rejected) is audited.

const READ_TOOLS: ReadonlySet<RequirementToolName> = new Set([
  "requirement.search",
  "requirement.read",
  "requirement.get_dependencies",
]);

async function writeAudit(
  actorId: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action: REQUIREMENT_EVENT.agentTool,
      entity: "requirement",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class RequirementToolsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
    @Inject(RequirementsAiService) private readonly ai: RequirementsAiService,
    @Inject(QualityService) private readonly quality: QualityService,
    @Inject(DedupeService) private readonly dedupe: DedupeService,
    @Inject(DependenciesService) private readonly dependencies: DependenciesService,
  ) {}

  async runTool(
    userId: string,
    projectId: string,
    call: RequirementToolCall,
  ): Promise<RequirementToolResult> {
    const { tool, mode } = call;
    const rawId: unknown = (call.input as { requirementId?: unknown }).requirementId;
    const auditEntityId = typeof rawId === "string" ? rawId : projectId;
    let workspaceId = projectId;
    try {
      const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
      workspaceId = project.workspaceId;
      if (mode === "ASK" && !READ_TOOLS.has(tool)) {
        throw new ForbiddenException(
          `ASK mode is read-only; ${tool} requires PLAN (proposals) or AGENT (drafts).`,
        );
      }
      if (mode !== "ASK") {
        this.authz.assertRole(role, "member", "use requirement agent tools");
      }
      if (tool === "requirement.create_draft" && mode !== "AGENT") {
        throw new ForbiddenException(
          "requirement.create_draft requires AGENT mode; PLAN mode cannot create requirements.",
        );
      }
      const result = await this.dispatch(userId, projectId, tool, mode, call.input ?? {});
      const validated = requirementToolResultSchema.parse(result);
      await writeAudit(userId, auditEntityId, workspaceId, {
        tool,
        mode,
        applied: validated.applied,
      });
      return validated;
    } catch (e) {
      await writeAudit(userId, auditEntityId, workspaceId, {
        tool,
        mode,
        applied: false,
        error: e instanceof Error ? e.message : "failed",
      }).catch(() => undefined);
      throw e;
    }
  }

  /** Requirement must exist and belong to the path project (else 404, outsider-safe). */
  private async loadInProject(
    userId: string,
    projectId: string,
    requirementId: string,
  ): Promise<RequirementDto> {
    const dto = await this.requirements.getRequirement(userId, requirementId);
    if (dto.projectId !== projectId) {
      throw new NotFoundException("Requirement not found in this project");
    }
    return dto;
  }

  private async dispatch(
    userId: string,
    projectId: string,
    tool: RequirementToolName,
    mode: AgentMode,
    raw: Record<string, unknown>,
  ): Promise<RequirementToolResult> {
    const base = { tool, mode } as const;
    switch (tool) {
      case "requirement.search": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const requirements = await this.requirements.listRequirements(userId, projectId, {
          search: inp.query,
          scope: inp.scope,
          lifecycle: inp.lifecycle,
          reqType: inp.reqType,
        });
        return { ...base, applied: false, result: { requirements } };
      }
      case "requirement.read": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const requirement = await this.loadInProject(userId, projectId, inp.requirementId);
        return { ...base, applied: false, result: { requirement } };
      }
      case "requirement.get_dependencies": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        await this.loadInProject(userId, projectId, inp.requirementId);
        const dependencies = await this.dependencies.listDependencies(userId, inp.requirementId);
        return { ...base, applied: false, result: { dependencies } };
      }
      case "requirement.create_draft": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const requirement = await this.requirements.createRequirement(userId, projectId, {
          title: inp.title,
          description: inp.description,
          reqType: inp.reqType,
          rationale: inp.rationale,
          parentId: inp.parentId ?? undefined,
          origin: "SUGGESTED",
        });
        return { ...base, applied: true, result: { requirement } };
      }
      case "requirement.propose_update": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const dto = await this.loadInProject(userId, projectId, inp.requirementId);
        const proposal = {
          ...(inp.title !== undefined ? { title: inp.title } : {}),
          ...(inp.description !== undefined ? { description: inp.description } : {}),
          ...(inp.rationale !== undefined ? { rationale: inp.rationale } : {}),
          ...(inp.scope !== undefined ? { scope: inp.scope } : {}),
          ...(inp.priority !== undefined ? { priority: inp.priority } : {}),
        };
        if (Object.keys(proposal).length === 0) {
          throw new BadRequestException("propose_update needs at least one field to change.");
        }
        if (mode === "AGENT" && dto.lifecycle === "DRAFT") {
          const requirement = await this.requirements.updateRequirement(userId, dto.id, {
            ...proposal,
            changeReason: "Agent update via requirement.propose_update",
            expectedVersion: dto.version,
          });
          return { ...base, applied: true, result: { requirement, proposal } };
        }
        return { ...base, applied: false, result: { requirement: dto, proposal } };
      }
      case "requirement.generate_criteria": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const dto = await this.loadInProject(userId, projectId, inp.requirementId);
        const out = await this.ai.revisePreview(userId, dto.id, { action: "GENERATE_CRITERIA" });
        const criteria = (out.criteria ?? []).map((c) => ({
          id: randomUUID(),
          format: c.format,
          text: c.text,
        }));
        const fits = dto.acceptanceCriteria.length + criteria.length <= 50;
        if (mode === "AGENT" && dto.lifecycle === "DRAFT" && criteria.length > 0 && fits) {
          const requirement = await this.requirements.updateRequirement(userId, dto.id, {
            acceptanceCriteria: [...dto.acceptanceCriteria, ...criteria],
            changeReason: "Agent-generated acceptance criteria (3.8.14)",
            expectedVersion: dto.version,
          });
          return { ...base, applied: true, result: { criteria, requirement } };
        }
        return { ...base, applied: false, result: { criteria, requirement: dto } };
      }
      case "requirement.analyze_quality": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const dto = await this.loadInProject(userId, projectId, inp.requirementId);
        if (mode === "AGENT") {
          const a = await this.quality.runQualityAnalysis(userId, dto.id);
          return {
            ...base,
            applied: true,
            result: {
              findings: a.findings,
              deterministicCount: a.deterministicCount,
              aiCount: a.aiCount,
              summary: a.summary,
            },
          };
        }
        return { ...base, applied: false, result: await this.previewQuality(dto) };
      }
      case "requirement.detect_duplicates":
      case "requirement.detect_conflicts": {
        REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const want: DedupeKind =
          tool === "requirement.detect_duplicates" ? "DUPLICATE" : "CONFLICT";
        if (mode === "AGENT") {
          const scan = await this.dedupe.runDedupeScan(userId, projectId);
          const pairs = scan.pairs
            .filter((p) => p.kind === want)
            .map((p) => ({
              aKey: p.aKey,
              bKey: p.bKey,
              aTitle: p.aTitle,
              bTitle: p.bTitle,
              kind: p.kind,
              confidence: p.confidence,
              similarity: p.similarity,
              explanation: p.explanation,
            }));
          return { ...base, applied: true, result: { pairs } };
        }
        return {
          ...base,
          applied: false,
          result: { pairs: await this.previewDedupe(userId, projectId, want) },
        };
      }
      case "requirement.propose_relationship": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const src = await this.loadInProject(userId, projectId, inp.requirementId);
        const dst = await this.loadInProject(userId, projectId, inp.targetId);
        return {
          ...base,
          applied: false,
          result: {
            proposal: {
              sourceKey: src.key,
              targetKey: dst.key,
              type: inp.type,
              explanation: inp.explanation ?? null,
            },
          },
        };
      }
      case "requirement.request_review": {
        const inp = REQUIREMENT_TOOL_INPUT_SCHEMAS[tool].parse(raw);
        const dto = await this.loadInProject(userId, projectId, inp.requirementId);
        if (mode === "AGENT" && dto.lifecycle === "DRAFT") {
          const requirement = await this.requirements.updateRequirement(userId, dto.id, {
            lifecycle: "SUBMITTED",
            changeReason: inp.rationale ?? "Agent requested review (3.8.14)",
            expectedVersion: dto.version,
          });
          return { ...base, applied: true, result: { requirement } };
        }
        return { ...base, applied: false, result: { requirement: dto } };
      }
    }
  }

  /** PLAN-mode quality preview: same merge as the persisted analysis, nothing written. */
  private async previewQuality(dto: RequirementDto) {
    const deterministic = deterministicQualityFindings(dto);
    const aiOut = await this.ai.qualityPreview(dto);
    const seen = new Set(
      deterministic.map((f) => `${f.dimension}:${f.title.trim().toLowerCase()}`),
    );
    const merged: RequirementQualityFinding[] = deterministic.map((f) => ({
      ...f,
      id: randomUUID(),
      status: "OPEN" as const,
    }));
    for (const f of aiOut.findings) {
      const key = `${f.dimension}:${f.title.trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push({
        id: randomUUID(),
        dimension: f.dimension,
        title: f.title,
        detail: f.detail,
        severity: f.severity,
        source: "AI" as const,
        suggestion: f.suggestion ?? null,
        status: "OPEN" as const,
      });
    }
    const findings = merged.slice(0, 40);
    return {
      findings,
      deterministicCount: findings.filter((f) => f.source === "DETERMINISTIC").length,
      aiCount: findings.filter((f) => f.source === "AI").length,
      summary: aiOut.summary,
    };
  }

  /** PLAN-mode dedupe preview: same candidates/presets as the persisted scan, nothing written. */
  private async previewDedupe(userId: string, projectId: string, want: DedupeKind) {
    const all = await this.requirements.listRequirements(userId, projectId, {});
    const candidates = candidatePairs(all.slice(-200));
    const labelled = candidates.map((c, i) => ({ ...c, label: `P${i + 1}` }));
    const verdicts = new Map<
      string,
      { kind: DedupeKind; confidence: number; explanation: string }
    >();
    if (labelled.length > 0) {
      const out = await this.ai.dedupeCompare(
        labelled.map((c) => ({ label: c.label, a: c.a, b: c.b })),
      );
      for (const v of out.verdicts) {
        verdicts.set(v.pair, {
          kind: v.kind,
          confidence: v.confidence,
          explanation: v.explanation,
        });
      }
    }
    return labelled
      .map((c) => {
        const preset = presetKind(c.a, c.b);
        const verdict = verdicts.get(c.label);
        return {
          aKey: c.a.key,
          bKey: c.b.key,
          aTitle: c.a.title,
          bTitle: c.b.title,
          kind: preset ?? verdict?.kind ?? ("RELATED" as DedupeKind),
          confidence: preset ? 1 : (verdict?.confidence ?? 0.5),
          similarity: c.similarity,
          explanation:
            preset === "DUPLICATE"
              ? "Identical normalized titles (deterministic)."
              : preset === "CONFLICT"
                ? "One statement obligates what the other negates (deterministic heuristic)."
                : (verdict?.explanation ?? "Overlapping wording; needs human review."),
        };
      })
      .filter((p) => p.kind === want);
  }
}
