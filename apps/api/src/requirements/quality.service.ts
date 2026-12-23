import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import type {
  RequirementDto,
  RequirementQualityAnalysis,
  RequirementQualityFinding,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RequirementsAiService } from "./requirements-ai.service.js";
import { RequirementsService } from "./requirements.service.js";

const VAGUE_TERMS =
  /\b(very fast|fast|quickly|user-friendly|easy to use|intuitive|robust|seamless|scalable|flexible|appropriate|reasonable)\b/i;

type DraftFinding = Omit<RequirementQualityFinding, "id" | "status">;

/**
 * Deterministic structural quality checks (3.8.9) — reproducible, no model.
 * Merged with the AI critique by runQualityAnalysis (deterministic wins ties,
 * the Challenge Mode rule from 3.7.9).
 */
export function deterministicQualityFindings(req: RequirementDto): DraftFinding[] {
  const findings: DraftFinding[] = [];
  const add = (f: DraftFinding) => findings.push(f);
  if (!req.rationale) {
    add({
      dimension: "TRACEABILITY",
      title: "No rationale recorded",
      detail:
        "The requirement does not say why it exists; reviewers cannot judge scope or priority without it.",
      severity: "HIGH",
      source: "DETERMINISTIC",
      suggestion: "Record the business objective or user need behind this requirement.",
    });
  }
  if (req.acceptanceCriteria.length === 0 && !req.criteriaException) {
    add({
      dimension: "TESTABILITY",
      title: "No acceptance criteria",
      detail:
        "Nothing defines when this requirement is done, so completion cannot be verified objectively.",
      severity: "HIGH",
      source: "DETERMINISTIC",
      suggestion: "Add Given/When/Then or checklist criteria, or record an explicit exception.",
    });
  }
  if (!req.verificationMethod) {
    add({
      dimension: "TESTABILITY",
      title: "No verification method",
      detail: "No verification method (test, inspection, analysis, demonstration) is recorded.",
      severity: "MEDIUM",
      source: "DETERMINISTIC",
      suggestion: "Choose how this requirement will be verified.",
    });
  }
  const vague = `${req.title} ${req.description}`.match(VAGUE_TERMS);
  if (vague) {
    add({
      dimension: "AMBIGUITY",
      title: "Vague or subjective term",
      detail: `The wording uses the subjective term "${vague[0]}", which different readers will judge differently.`,
      severity: "HIGH",
      source: "DETERMINISTIC",
      suggestion:
        "Replace it with a measurable condition (operation, conditions, threshold) chosen by the team.",
    });
  }
  if (!req.targetUser) {
    add({
      dimension: "COMPLETENESS",
      title: "Target user not named",
      detail: "The requirement does not say who it serves; scope and UX decisions need this.",
      severity: "MEDIUM",
      source: "DETERMINISTIC",
      suggestion: "Name the target user or actor.",
    });
  }
  if (req.description.trim().length < 30) {
    add({
      dimension: "CLARITY",
      title: "Description too thin to verify",
      detail: "The description is very short; essential conditions are probably missing.",
      severity: "MEDIUM",
      source: "DETERMINISTIC",
      suggestion: "Expand the description with actor, behavior, and conditions.",
    });
  }
  const conjunctions = (req.description.toLowerCase().match(/\band\b/g) ?? []).length;
  if (conjunctions >= 3) {
    add({
      dimension: "ATOMICITY",
      title: "May bundle multiple behaviors",
      detail:
        "The description joins many clauses with 'and'; it may be several testable requirements in one.",
      severity: "LOW",
      source: "DETERMINISTIC",
      suggestion: "Consider splitting into independently testable requirements.",
    });
  }
  return findings;
}

interface StoredQuality {
  summary: string;
  findings: RequirementQualityFinding[];
}

function toAnalysisDto(row: {
  id: string;
  entityId: string | null;
  resultJson: string;
  createdById: string;
  createdAt: Date;
}): RequirementQualityAnalysis {
  const stored = JSON.parse(row.resultJson) as StoredQuality;
  return {
    id: row.id,
    requirementId: row.entityId ?? "",
    summary: stored.summary,
    findings: stored.findings,
    deterministicCount: stored.findings.filter((f) => f.source === "DETERMINISTIC").length,
    aiCount: stored.findings.filter((f) => f.source === "AI").length,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "requirement",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

/** Stage 3.8.9 quality intelligence service. */
@Injectable()
export class QualityService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
    @Inject(RequirementsAiService) private readonly ai: RequirementsAiService,
  ) {}

  async runQualityAnalysis(userId: string, entityId: string): Promise<RequirementQualityAnalysis> {
    const req = await this.requirements.getRequirement(userId, entityId);
    const deterministic = deterministicQualityFindings(req);
    const aiOut = await this.ai.qualityPreview(req);
    const seen = new Set(
      deterministic.map((f) => `${f.dimension}:${f.title.trim().toLowerCase()}`),
    );
    const merged: RequirementQualityFinding[] = deterministic.map((f) => ({
      ...f,
      id: randomUUID(),
      status: "OPEN",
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
        source: "AI",
        suggestion: f.suggestion ?? null,
        status: "OPEN",
      });
    }
    const findings = merged.slice(0, 40);
    const row = await prisma.requirementAnalysis.create({
      data: {
        entityId,
        projectId: req.projectId,
        kind: "QUALITY",
        resultJson: JSON.stringify({ summary: aiOut.summary, findings } satisfies StoredQuality),
        createdById: userId,
      },
    });
    await writeAudit(userId, "requirement.quality_analyzed", entityId, req.workspaceId, {
      findings: findings.length,
    });
    return toAnalysisDto(row);
  }

  async listQualityAnalyses(
    userId: string,
    entityId: string,
  ): Promise<RequirementQualityAnalysis[]> {
    await this.requirements.getRequirement(userId, entityId);
    const rows = await prisma.requirementAnalysis.findMany({
      where: { entityId, kind: "QUALITY" },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    return rows.map(toAnalysisDto);
  }

  async resolveFinding(
    userId: string,
    entityId: string,
    analysisId: string,
    findingId: string,
    resolved: boolean,
  ): Promise<RequirementQualityAnalysis> {
    const req = await this.requirements.getRequirement(userId, entityId);
    const { role } = await this.authz.assertProjectAccess(userId, req.projectId);
    this.authz.assertRole(role, "member", "resolve quality findings");
    const row = await prisma.requirementAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.kind !== "QUALITY" || row.entityId !== entityId) {
      throw new NotFoundException("Quality analysis not found");
    }
    const stored = JSON.parse(row.resultJson) as StoredQuality;
    const finding = stored.findings.find((f) => f.id === findingId);
    if (!finding) throw new NotFoundException("Quality finding not found");
    finding.status = resolved ? "RESOLVED" : "OPEN";
    const updated = await prisma.requirementAnalysis.update({
      where: { id: analysisId },
      data: { resultJson: JSON.stringify(stored) },
    });
    return toAnalysisDto(updated);
  }
}
