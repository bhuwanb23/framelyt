import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseEntityPayload,
  parseJsonSafe,
  type CreateEntityInput,
  type CreateSourceReferenceInput,
  type EntityStatus,
  type ProductEntityDto,
  type ProductEntityType,
  type SourceReferenceDto,
  type UpdateEntityInput,
  type UpdateSourceReferenceInput,
  type VerificationStatus,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service";
import { ChangesService } from "../changes/changes.service.js";
import { TasksService } from "../tasks/tasks.service.js";
import { diffEntity } from "../changes/diff.engine.js";
import {
  PRODUCT_BRAIN_REPOSITORY,
  type EntityRow,
  type ProductBrainRepository,
  type SourceRefRow,
} from "./product-brain.repository.js";
import { analyzeChanges, versionConflictError } from "../collaboration/structured-concurrency.js";

// Stage 3.15.10: status transitions and payload edits are
// consequential — they never merge on a version mismatch (no LWW).
const ENTITY_CONSEQUENTIAL_FIELDS: ReadonlySet<string> = new Set(["status", "payload"]);

/** Normalized field values of an entity row, for conflict analysis. */
function entityFieldValues(row: EntityRow): Record<string, unknown> {
  return {
    title: row.title,
    status: row.status,
    payload: parseJsonSafe<Record<string, unknown>>(row.payloadJson, {}),
  };
}

function toEntityDto(row: EntityRow): ProductEntityDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    type: row.type as ProductEntityType,
    title: row.title,
    status: row.status as EntityStatus,
    version: row.version,
    payload: parseJsonSafe<Record<string, unknown>>(row.payloadJson, {}),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toSourceDto(row: SourceRefRow): SourceReferenceDto {
  return {
    id: row.id,
    entityId: row.entityId,
    sourceId: row.sourceId,
    sourceLocation: row.sourceLocation,
    excerpt: row.excerpt,
    verificationStatus: row.verificationStatus as VerificationStatus,
    retrievedAt: row.retrievedAt?.toISOString() ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  // Stage 2 final check: link audit rows to the workspace for the read route.
  let workspaceId = typeof metadata.workspaceId === "string" ? metadata.workspaceId : undefined;
  if (!workspaceId && entityId) {
    const entity = await prisma.productEntity.findUnique({
      where: { id: entityId },
      select: { workspaceId: true },
    });
    workspaceId = entity?.workspaceId;
  }
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "product_entity",
      entityId,
      workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

/**
 * Phase 2.2 Product Brain service.
 * Lifecycle: DRAFT/ACTIVE edit freely; ARCHIVED only via archive/restore.
 * Every write needs member role. Archived project rejects writes.
 * Version increments on every change; stale expectedVersion returns 409.
 */
@Injectable()
export class ProductBrainService {
  constructor(
    @Inject(PRODUCT_BRAIN_REPOSITORY) private readonly repo: ProductBrainRepository,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ChangesService) private readonly changes: ChangesService,
    @Inject(TasksService) private readonly tasks: TasksService,
  ) {}

  private async loadProjectForWrite(userId: string, projectId: string) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "modify product knowledge");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before editing knowledge.");
    }
    return { project, role };
  }

  async createEntity(
    userId: string,
    projectId: string,
    input: CreateEntityInput,
  ): Promise<ProductEntityDto> {
    const { project } = await this.loadProjectForWrite(userId, projectId);
    // Strict per-type validation (2.2.2). ZodError becomes 400 in the API filter.
    const payload = parseEntityPayload(input.type, input.payload ?? {});
    const row = await this.repo.createEntity({
      workspaceId: project.workspaceId,
      projectId: project.id,
      type: input.type,
      title: input.title,
      status: input.status ?? "DRAFT",
      payloadJson: JSON.stringify(payload),
      createdBy: userId,
      updatedBy: userId,
    });
    await writeAudit(userId, "entity.created", row.id, { type: row.type });
    return toEntityDto(row);
  }

  async listEntities(
    userId: string,
    projectId: string,
    opts: { type?: string; status?: string; includeArchived?: boolean } = {},
  ): Promise<ProductEntityDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await this.repo.listEntities({
      projectId,
      type: opts.type,
      status: opts.status,
      includeArchived: opts.includeArchived,
      limit: 200,
      offset: 0,
    });
    return rows.map(toEntityDto);
  }

  async getEntity(userId: string, entityId: string): Promise<ProductEntityDto> {
    const row = await this.repo.findEntityById(entityId);
    if (!row) throw new NotFoundException("Entity not found");
    await this.authz.assertEntityAccess(userId, row);
    return toEntityDto(row);
  }

  private async loadEntityForWrite(userId: string, entityId: string) {
    const row = await this.repo.findEntityById(entityId);
    if (!row) throw new NotFoundException("Entity not found");
    const { project } = await this.loadProjectForWrite(userId, row.projectId);
    if (row.workspaceId !== project.workspaceId) {
      throw new NotFoundException("Entity not found");
    }
    return row;
  }

  async updateEntity(
    userId: string,
    entityId: string,
    input: UpdateEntityInput,
  ): Promise<ProductEntityDto> {
    const row = await this.loadEntityForWrite(userId, entityId);
    if (row.status === "ARCHIVED") {
      throw new ConflictException("This entity is archived. Restore it before editing.");
    }
    if (input.status === "ARCHIVED") {
      throw new BadRequestException("Use POST /entities/:id/archive to archive.");
    }
    let payloadJson: string | undefined;
    if (input.payload !== undefined) {
      const payload = parseEntityPayload(row.type as ProductEntityType, input.payload);
      payloadJson = JSON.stringify(payload);
    }
    // Stage 3.15.10: on version mismatch, merge disjoint fields when
    // `base` proves they were untouched; consequential fields
    // (status, payload) always conflict instead of last-write-wins.
    const submitted: Record<string, unknown> = {};
    if (input.title !== undefined) submitted.title = input.title;
    if (input.status !== undefined) submitted.status = input.status;
    if (input.payload !== undefined) {
      submitted.payload = parseJsonSafe<Record<string, unknown>>(payloadJson ?? "{}", {});
    }
    let updated = await this.repo.updateEntityVersioned(entityId, input.expectedVersion, {
      title: input.title,
      status: input.status,
      payloadJson,
      updatedBy: userId,
    });
    let baseRow = row;
    if (!updated) {
      const fresh = await this.loadEntityForWrite(userId, entityId);
      const analysis = analyzeChanges({
        submitted,
        current: entityFieldValues(fresh),
        base: input.base,
        consequentialFields: ENTITY_CONSEQUENTIAL_FIELDS,
      });
      if (analysis.conflicts.length > 0) {
        throw versionConflictError({
          currentVersion: fresh.version,
          conflicts: analysis.conflicts,
          mergedFields: analysis.mergedFields,
        });
      }
      updated = await this.repo.updateEntityVersioned(entityId, fresh.version, {
        title: analysis.applicableFields.includes("title") ? input.title : undefined,
        status: analysis.applicableFields.includes("status") ? input.status : undefined,
        payloadJson: analysis.applicableFields.includes("payload") ? payloadJson : undefined,
        updatedBy: userId,
      });
      if (!updated) {
        throw versionConflictError({
          currentVersion: fresh.version,
          conflicts: analysis.conflicts,
          mergedFields: analysis.mergedFields,
        });
      }
      baseRow = fresh;
    }
    const before = {
      title: baseRow.title,
      status: baseRow.status,
      payload: parseJsonSafe<Record<string, unknown>>(baseRow.payloadJson, {}),
    };
    const after = {
      title: updated.title,
      status: updated.status,
      payload: parseJsonSafe<Record<string, unknown>>(updated.payloadJson, {}),
    };
    const fields = diffEntity(before, after);
    if (fields.length > 0) {
      await this.changes.record({
        subject: "ENTITY",
        subjectId: entityId,
        projectId: baseRow.projectId,
        versionFrom: baseRow.version,
        versionTo: updated.version,
        fields,
        actorId: userId,
        reason: input.reason ?? null,
      });
    }
    await writeAudit(userId, "entity.updated", entityId, { version: updated.version });
    // 3.10.19 Living Tasks: a REQUIREMENT statement change with linked tasks
    // records a PENDING change impact for human review. Never blocks the
    // entity update, and never writes tasks by itself.
    if (baseRow.type === "REQUIREMENT" && input.payload !== undefined) {
      const beforeStatement =
        typeof before.payload.statement === "string" ? before.payload.statement : "";
      const afterStatement =
        typeof after.payload.statement === "string" ? after.payload.statement : "";
      if (beforeStatement && afterStatement && beforeStatement !== afterStatement) {
        try {
          await this.tasks.recordRequirementStatementChange(
            userId,
            baseRow.projectId,
            entityId,
            beforeStatement,
            afterStatement,
            true,
          );
        } catch {
          // Impact recording is best-effort; the entity update already committed.
        }
      }
    }
    return toEntityDto(updated);
  }

  async archiveEntity(userId: string, entityId: string): Promise<ProductEntityDto> {
    const row = await this.loadEntityForWrite(userId, entityId);
    if (row.status === "ARCHIVED") return toEntityDto(row);
    const updated = await this.repo.updateEntityVersioned(entityId, row.version, {
      status: "ARCHIVED",
      archivedAt: new Date(),
      updatedBy: userId,
    });
    if (!updated) throw new ConflictException("Version conflict. Reload and try again.");
    await this.changes.record({
      subject: "ENTITY",
      subjectId: entityId,
      projectId: row.projectId,
      versionFrom: row.version,
      versionTo: updated.version,
      fields: diffEntity(
        { title: row.title, status: row.status, payload: parseJsonSafe(row.payloadJson, {}) },
        {
          title: updated.title,
          status: updated.status,
          payload: parseJsonSafe(updated.payloadJson, {}),
        },
      ),
      actorId: userId,
    });
    await writeAudit(userId, "entity.archived", entityId, {});
    return toEntityDto(updated);
  }

  async restoreEntity(userId: string, entityId: string): Promise<ProductEntityDto> {
    const row = await this.loadEntityForWrite(userId, entityId);
    if (row.status !== "ARCHIVED") {
      throw new BadRequestException("Only archived entities can be restored.");
    }
    const updated = await this.repo.updateEntityVersioned(entityId, row.version, {
      status: "ACTIVE",
      archivedAt: null,
      updatedBy: userId,
    });
    if (!updated) throw new ConflictException("Version conflict. Reload and try again.");
    await this.changes.record({
      subject: "ENTITY",
      subjectId: entityId,
      projectId: row.projectId,
      versionFrom: row.version,
      versionTo: updated.version,
      fields: diffEntity(
        { title: row.title, status: row.status, payload: parseJsonSafe(row.payloadJson, {}) },
        {
          title: updated.title,
          status: updated.status,
          payload: parseJsonSafe(updated.payloadJson, {}),
        },
      ),
      actorId: userId,
    });
    await writeAudit(userId, "entity.restored", entityId, {});
    return toEntityDto(updated);
  }

  // ---- Source references (2.2.4) ----

  async listSources(userId: string, entityId: string): Promise<SourceReferenceDto[]> {
    const row = await this.repo.findEntityById(entityId);
    if (!row) throw new NotFoundException("Entity not found");
    await this.authz.assertEntityAccess(userId, row);
    const refs = await this.repo.listSourceReferences(entityId);
    return refs.map(toSourceDto);
  }

  async attachSource(
    userId: string,
    entityId: string,
    input: CreateSourceReferenceInput,
  ): Promise<SourceReferenceDto> {
    const row = await this.loadEntityForWrite(userId, entityId);
    if (row.status === "ARCHIVED") {
      throw new ConflictException("This entity is archived. Restore it before adding sources.");
    }
    if (input.verificationStatus === "SUPPORTED" && !(input.excerpt ?? "").trim()) {
      throw new BadRequestException(
        "SUPPORTED requires an evidence excerpt. A reference alone does not prove support.",
      );
    }
    let sourceId: string | null = null;
    if (input.sourceId) {
      const source = await this.repo.findEntityById(input.sourceId);
      if (!source || source.type !== "SOURCE" || source.projectId !== row.projectId) {
        throw new NotFoundException("Source entity not found in this project");
      }
      sourceId = source.id;
    }
    const created = await this.repo.createSourceReference({
      entityId,
      sourceId,
      sourceLocation: input.sourceLocation,
      excerpt: input.excerpt ?? null,
      verificationStatus: input.verificationStatus,
      retrievedAt: input.retrievedAt ? new Date(input.retrievedAt) : null,
      createdBy: userId,
    });
    await writeAudit(userId, "entity.source_attached", entityId, {
      sourceRefId: created.id,
      verificationStatus: created.verificationStatus,
    });
    return toSourceDto(created);
  }

  async updateSource(
    userId: string,
    entityId: string,
    sourceRefId: string,
    input: UpdateSourceReferenceInput,
  ): Promise<SourceReferenceDto> {
    const row = await this.loadEntityForWrite(userId, entityId);
    const existing = await this.repo.findSourceReference(sourceRefId);
    if (!existing || existing.entityId !== row.id) {
      throw new NotFoundException("Source reference not found");
    }
    const nextStatus = input.verificationStatus ?? existing.verificationStatus;
    const nextExcerpt = input.excerpt !== undefined ? input.excerpt : existing.excerpt;
    if (nextStatus === "SUPPORTED" && !(nextExcerpt ?? "").trim()) {
      throw new BadRequestException(
        "SUPPORTED requires an evidence excerpt. A reference alone does not prove support.",
      );
    }
    const updated = await this.repo.updateSourceReference(sourceRefId, {
      sourceLocation: input.sourceLocation,
      excerpt: input.excerpt,
      verificationStatus: input.verificationStatus,
      retrievedAt: input.retrievedAt ? new Date(input.retrievedAt) : undefined,
    });
    await writeAudit(userId, "entity.source_updated", entityId, {
      sourceRefId,
      verificationStatus: updated.verificationStatus,
    });
    return toSourceDto(updated);
  }
}
