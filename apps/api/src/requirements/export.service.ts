import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  assignBlockIds,
  generatedOutputToProseMirrorDocString,
  requirementIntegrationListSchema,
  type CreateHandoffDocumentInput,
  type DocumentDto,
  type DocumentType,
  type HandoffKind,
  type ProseMirrorNode,
  type RequirementDto,
  type RequirementExportInput,
  type RequirementExportResult,
  type RequirementIntegrationList,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { DocumentsService } from "../documents/documents.service.js";
import {
  buildRequirementsCsv,
  buildRequirementsJson,
  buildRequirementsMarkdown,
  handoffSections,
  type ChangeReportData,
  type ExportMeta,
  type ExportRow,
} from "./export-builders.js";
import { RequirementsService } from "./requirements.service.js";

const HANDOFF_DOCUMENT_TYPES: Record<HandoffKind, DocumentType> = {
  REQUIREMENTS_SPECIFICATION: "TECHNICAL_SPEC",
  FEATURE_SPECIFICATION: "FEATURE_SPEC",
  USER_STORY_COLLECTION: "USER_STORIES",
  ACCEPTANCE_CRITERIA_CHECKLIST: "FEATURE_SPEC",
  TRACEABILITY_MATRIX: "TECHNICAL_SPEC",
  ENGINEERING_HANDOFF: "TECHNICAL_SPEC",
  CHANGE_REPORT: "CUSTOM",
  APPROVED_BASELINE_REPORT: "RELEASE_PLAN",
};

const HANDOFF_TITLES: Record<HandoffKind, string> = {
  REQUIREMENTS_SPECIFICATION: "Requirements specification",
  FEATURE_SPECIFICATION: "Feature specification",
  USER_STORY_COLLECTION: "User story collection",
  ACCEPTANCE_CRITERIA_CHECKLIST: "Acceptance criteria checklist",
  TRACEABILITY_MATRIX: "Traceability matrix",
  ENGINEERING_HANDOFF: "Engineering handoff",
  CHANGE_REPORT: "Requirements change report",
  APPROVED_BASELINE_REPORT: "Approved baseline report",
};

const LIFECYCLES = [
  "DRAFT",
  "SUBMITTED",
  "IN_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "SUPERSEDED",
  "ARCHIVED",
] as const;

function parseJson(text: string): Record<string, unknown> {
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/**
 * Stage 3.8.18/3.8.19: cross-studio read contract + deterministic exports +
 * Document Studio handoffs. Structured exports write nothing (viewer-safe);
 * handoff documents are real Documents (member-only via DocumentsService),
 * so PDF/DOCX come from the Document Studio exporter, not new renderers.
 */
@Injectable()
export class ExportService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  private async currentDtos(
    userId: string,
    projectId: string,
    includeArchived: boolean,
  ): Promise<RequirementDto[]> {
    const active = await this.requirements.listRequirements(userId, projectId, {});
    const all = includeArchived
      ? [
          ...active,
          ...(await this.requirements.listRequirements(userId, projectId, {
            lifecycle: "ARCHIVED",
          })),
        ]
      : active;
    return [...new Map(all.map((d) => [d.id, d])).values()].sort((a, b) =>
      a.key.localeCompare(b.key),
    );
  }

  private async joinRows(dtos: RequirementDto[]): Promise<ExportRow[]> {
    const ids = dtos.map((d) => d.id);
    const keyById = new Map(dtos.map((d) => [d.id, d.key]));
    const [rels, refs] = ids.length
      ? await Promise.all([
          prisma.relationship.findMany({
            where: {
              type: { in: ["DEPENDS_ON", "BLOCKS"] },
              OR: [{ sourceId: { in: ids } }, { targetId: { in: ids } }],
            },
            take: 2000,
          }),
          prisma.sourceReference.findMany({
            where: { entityId: { in: ids } },
            orderBy: { createdAt: "desc" },
            take: 2000,
          }),
        ])
      : ([[], []] as const);
    const deps = new Map<string, string[]>();
    const dependents = new Map<string, string[]>();
    for (const rel of rels) {
      const sourceKey = keyById.get(rel.sourceId);
      const targetKey = keyById.get(rel.targetId);
      if (sourceKey && targetKey) {
        deps.set(sourceKey, [...(deps.get(sourceKey) ?? []), targetKey]);
        dependents.set(targetKey, [...(dependents.get(targetKey) ?? []), sourceKey]);
      }
    }
    const evidence = new Map<string, string[]>();
    for (const ref of refs) {
      const key = keyById.get(ref.entityId);
      if (key) evidence.set(key, [...(evidence.get(key) ?? []), ref.sourceLocation]);
    }
    return dtos.map((d) => ({
      id: d.id,
      key: d.key,
      title: d.title,
      lifecycle: d.lifecycle,
      scope: d.scope,
      priority: d.priority ?? null,
      reqType: d.reqType,
      version: d.version,
      statement: d.description,
      rationale: d.rationale,
      targetUser: d.targetUser,
      businessObjective: d.businessObjective,
      origin: d.origin,
      parentKey: d.parentId ? (keyById.get(d.parentId) ?? null) : null,
      criteria: d.acceptanceCriteria.map((c) => ({
        format: c.format,
        text: c.text,
        status: c.status,
      })),
      criteriaException: d.criteriaException,
      openQuestions: d.openQuestions,
      dependencyKeys: deps.get(d.key) ?? [],
      dependentKeys: dependents.get(d.key) ?? [],
      evidenceLocations: [...new Set(evidence.get(d.key) ?? [])].slice(0, 10),
    }));
  }

  private async baselineRows(
    userId: string,
    projectId: string,
    baselineId: string,
  ): Promise<{ rows: ExportRow[]; name: string; versionLabel: string }> {
    const baseline = await prisma.requirementBaseline.findUnique({ where: { id: baselineId } });
    if (!baseline || baseline.projectId !== projectId) {
      throw new NotFoundException("Baseline not found in this project");
    }
    await this.authz.assertProjectAccess(userId, projectId);
    const items = await prisma.requirementBaselineItem.findMany({
      where: { baselineId },
      orderBy: { reqKey: "asc" },
    });
    // Dependency/evidence joins reflect export time (baselines freeze the
    // requirement payloads, not the relationship graph).
    const current = await this.currentDtos(userId, projectId, true);
    const joined = new Map((await this.joinRows(current)).map((r) => [r.id, r]));
    const byId = new Map(current.map((d) => [d.id, d]));
    const rows: ExportRow[] = items.map((item) => {
      const snapshot = parseJson(item.snapshotJson);
      const payload = parseJson(
        typeof snapshot.payload === "string"
          ? snapshot.payload
          : JSON.stringify(snapshot.payload ?? {}),
      );
      const live = joined.get(item.entityId);
      const dto = byId.get(item.entityId);
      const lifecycleRaw = str(payload.lifecycle);
      const criteria = Array.isArray(payload.acceptanceCriteria)
        ? (payload.acceptanceCriteria as Array<Record<string, unknown>>)
            .filter((c) => typeof c?.text === "string")
            .map((c) => ({
              format: str(c.format) || "CHECKLIST",
              text: str(c.text),
              status: typeof c.status === "string" ? c.status : undefined,
            }))
        : [];
      return {
        id: item.entityId,
        key: item.reqKey,
        title: str(snapshot.title) || dto?.title || item.reqKey,
        lifecycle: (LIFECYCLES as readonly string[]).includes(lifecycleRaw)
          ? lifecycleRaw
          : "APPROVED",
        scope: str(payload.scope) || "CANDIDATE",
        priority: typeof payload.priority === "string" ? payload.priority : null,
        reqType: str(payload.reqType) || dto?.reqType || "FUNCTIONAL",
        version: item.entityVersion,
        statement: str(payload.statement),
        rationale: typeof payload.rationale === "string" ? payload.rationale : null,
        targetUser: typeof payload.targetUser === "string" ? payload.targetUser : null,
        businessObjective:
          typeof payload.businessObjective === "string" ? payload.businessObjective : null,
        origin: str(payload.origin) || "EXPLICIT",
        parentKey: live?.parentKey ?? null,
        criteria,
        criteriaException: payload.criteriaException === true,
        openQuestions: Array.isArray(payload.openQuestions)
          ? (payload.openQuestions as unknown[]).filter((q): q is string => typeof q === "string")
          : [],
        dependencyKeys: live?.dependencyKeys ?? [],
        dependentKeys: live?.dependentKeys ?? [],
        evidenceLocations: live?.evidenceLocations ?? [],
      };
    });
    return { rows, name: baseline.name, versionLabel: baseline.versionLabel };
  }

  private async audit(
    userId: string,
    projectId: string,
    action: string,
    entityId: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    await prisma.auditEvent.create({
      data: {
        action,
        entity: "requirement",
        entityId,
        workspaceId: project?.workspaceId ?? "",
        actorId: userId,
        metadata: JSON.stringify(metadata),
      },
    });
  }

  async exportRequirements(
    userId: string,
    projectId: string,
    input: RequirementExportInput,
  ): Promise<RequirementExportResult> {
    let rows: ExportRow[];
    let baselineName: string | null = null;
    let baselineVersionLabel: string | null = null;
    if (input.baselineId) {
      const ctx = await this.baselineRows(userId, projectId, input.baselineId);
      rows = ctx.rows;
      baselineName = ctx.name;
      baselineVersionLabel = ctx.versionLabel;
    } else {
      rows = await this.joinRows(
        await this.currentDtos(userId, projectId, input.includeArchived ?? false),
      );
    }
    const meta: ExportMeta = {
      generatedAt: new Date().toISOString(),
      baselineName,
      baselineVersionLabel,
    };
    const stamp = meta.generatedAt.slice(0, 10);
    const content =
      input.format === "MARKDOWN"
        ? buildRequirementsMarkdown(rows, meta)
        : input.format === "CSV"
          ? buildRequirementsCsv(rows)
          : buildRequirementsJson(rows, meta);
    await this.audit(userId, projectId, "requirement.exported", input.baselineId ?? projectId, {
      format: input.format,
      itemCount: rows.length,
      baselineId: input.baselineId ?? null,
    });
    return {
      filename: `requirements-${stamp}.${input.format === "MARKDOWN" ? "md" : input.format.toLowerCase()}`,
      contentType:
        input.format === "MARKDOWN"
          ? "text/markdown; charset=utf-8"
          : input.format === "CSV"
            ? "text/csv; charset=utf-8"
            : "application/json; charset=utf-8",
      content,
      itemCount: rows.length,
      baselineId: input.baselineId ?? null,
      generatedAt: meta.generatedAt,
    };
  }

  private changeReport(baseline: ExportRow[], current: RequirementDto[]): ChangeReportData {
    const baseByKey = new Map(baseline.map((r) => [r.key, r]));
    const currentKeys = new Set(current.map((d) => d.key));
    const added: ChangeReportData["added"] = [];
    const changed: ChangeReportData["changed"] = [];
    let unchangedCount = 0;
    for (const dto of current) {
      const base = baseByKey.get(dto.key);
      if (!base) added.push({ key: dto.key, title: dto.title });
      else if (base.version !== dto.version)
        changed.push({
          key: dto.key,
          title: base.title,
          baselineVersion: base.version,
          currentVersion: dto.version,
        });
      else unchangedCount++;
    }
    const removed = baseline
      .filter((r) => !currentKeys.has(r.key))
      .map((r) => ({ key: r.key, title: r.title, baselineVersion: r.version }));
    return { added, removed, changed, unchangedCount };
  }

  async createHandoffDocument(
    userId: string,
    projectId: string,
    input: CreateHandoffDocumentInput,
  ): Promise<DocumentDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create handoff documents");
    const needsBaseline =
      input.kind === "CHANGE_REPORT" || input.kind === "APPROVED_BASELINE_REPORT";
    if (needsBaseline && !input.baselineId) {
      throw new BadRequestException(`${input.kind} requires a baselineId.`);
    }
    let rows: ExportRow[];
    let baselineName: string | null = null;
    let baselineVersionLabel: string | null = null;
    if (input.baselineId) {
      const ctx = await this.baselineRows(userId, projectId, input.baselineId);
      rows = ctx.rows;
      baselineName = ctx.name;
      baselineVersionLabel = ctx.versionLabel;
    } else {
      rows = await this.joinRows(await this.currentDtos(userId, projectId, false));
    }
    if (input.requirementIds?.length) {
      const wanted = new Set(input.requirementIds);
      rows = rows.filter((r) => wanted.has(r.id));
    }
    const meta: ExportMeta = {
      generatedAt: new Date().toISOString(),
      baselineName,
      baselineVersionLabel,
    };
    const report =
      input.kind === "CHANGE_REPORT" && input.baselineId
        ? this.changeReport(rows, await this.currentDtos(userId, projectId, false))
        : null;
    const sections = handoffSections(input.kind, rows, meta, {
      baselineName,
      baselineVersionLabel,
      changeReport: report,
    });
    const doc = JSON.parse(
      generatedOutputToProseMirrorDocString(sections, randomUUID),
    ) as ProseMirrorNode;
    // Live reference blocks for non-baseline scopes: the document points at
    // canonical requirement entities (versions stamped by Document Studio).
    // Baseline-scoped reports stay frozen text — never live references.
    if (!input.baselineId && rows.length > 0) {
      const content = doc.content ?? [];
      content.push({
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Canonical requirements" }],
      });
      for (const row of rows.slice(0, 500)) {
        content.push({
          type: "reference",
          attrs: { entityId: row.id, entityType: "REQUIREMENT", label: `${row.key} ${row.title}` },
        });
      }
      doc.content = content;
    }
    const stamped = assignBlockIds(doc, randomUUID);
    const created = await this.documents.createDocument(userId, projectId, {
      title: input.title?.trim() || HANDOFF_TITLES[input.kind],
      content: JSON.stringify(stamped),
      documentType: HANDOFF_DOCUMENT_TYPES[input.kind],
    });
    await this.audit(userId, projectId, "requirement.handoff_created", created.id, {
      kind: input.kind,
      itemCount: rows.length,
      baselineId: input.baselineId ?? null,
      documentId: created.id,
    });
    return created;
  }

  /** 3.8.18 stable read contract for future Roadmap/Task stages. */
  async getIntegration(userId: string, projectId: string): Promise<RequirementIntegrationList> {
    const dtos = await this.currentDtos(userId, projectId, false);
    const rows = await this.joinRows(dtos);
    const updatedAt = new Map(dtos.map((d) => [d.id, d.updatedAt]));
    return requirementIntegrationListSchema.parse({
      projectId,
      generatedAt: new Date().toISOString(),
      items: rows.map((r) => ({
        id: r.id,
        key: r.key,
        title: r.title,
        lifecycle: r.lifecycle,
        scope: r.scope,
        priority: r.priority,
        version: r.version,
        parentId: dtos.find((d) => d.id === r.id)?.parentId ?? null,
        parentKey: r.parentKey,
        dependencyKeys: r.dependencyKeys,
        dependentKeys: r.dependentKeys,
        criteriaCount: r.criteria.length,
        evidenceCount: r.evidenceLocations.length,
        sourceLocations: r.evidenceLocations,
        updatedAt: updatedAt.get(r.id) ?? new Date().toISOString(),
      })),
    });
  }
}
