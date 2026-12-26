import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  diffPresentations,
  parsePresentationSnapshot,
  presentationPayloadSchema,
  slidePayloadSchema,
  type CreatePresentationBranchInput,
  type MergeSlidesInput,
  type NameRevisionInput,
  type PresentationDiff,
  type PresentationDiffQuery,
  type PresentationDto,
  type PresentationRevisionDto,
  type RestorePresentationInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  snapshotOf,
  toPresentationDto,
  type PresentationEntityRow,
} from "./presentations.mappers.js";

/**
 * Stage 3.13.18: versioning, branches, diffs, selective merge.
 *
 * Revisions capture full v2 snapshots (deck + slides) at every
 * deck bump. Named versions are labels on revision rows. Restore
 * replaces the deck payload and the whole slide set from a
 * snapshot (v1 legacy snapshots restore deck metadata only).
 * Branches are deck clones sharing a `branchGroupId`; diffs run
 * the shared pure engine over two snapshots; merge-slides copies
 * selected snapshot slides into the live deck. Every mutation is
 * version-checked against the deck and records a revision+audit.
 */

const DECK_CONFLICT = "Presentation changed since it was loaded; reload and retry";
const SLIDE_CONFLICT = "Slide changed since it was loaded; reload and retry";

@Injectable()
export class PresentationsVersionsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadDeck(deckId: string, userId: string, write: boolean) {
    const row = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!row) throw new NotFoundException("Presentation not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify presentation versions");
    return row;
  }

  private async writeRevisionAndAudit(
    deckRow: PresentationEntityRow,
    changeReason: string,
    actorId: string,
    metadata: Record<string, unknown> = {},
    action = "presentation.updated",
  ): Promise<void> {
    await prisma.presentationRevision.create({
      data: {
        presentationId: deckRow.id,
        projectId: deckRow.projectId,
        version: deckRow.version,
        snapshotJson: JSON.stringify(await snapshotOf(deckRow)),
        changeReason,
        actorId,
      },
    });
    await prisma.auditEvent.create({
      data: {
        action,
        entity: "presentation",
        entityId: deckRow.id,
        workspaceId: deckRow.workspaceId,
        actorId,
        metadata: JSON.stringify({ changeReason, version: deckRow.version, ...metadata }),
      },
    });
  }

  /** Version-checked deck write + revision + audit. Caller supplies the guard version. */
  private async bumpDeckWith(
    deckRow: PresentationEntityRow,
    data: { payloadJson: string; title?: string },
    actorId: string,
    changeReason: string,
    metadata: Record<string, unknown> = {},
    action = "presentation.updated",
  ): Promise<PresentationEntityRow> {
    const result = await prisma.productEntity.updateMany({
      where: { id: deckRow.id, version: deckRow.version },
      data: {
        payloadJson: data.payloadJson,
        version: { increment: 1 },
        updatedBy: actorId,
        ...(data.title !== undefined ? { title: data.title } : {}),
      },
    });
    if (result.count === 0) throw new ConflictException(DECK_CONFLICT);
    const fresh = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;
    await this.writeRevisionAndAudit(fresh, changeReason, actorId, metadata, action);
    return fresh;
  }

  private parseVersionParam(raw: string): number {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1) {
      throw new BadRequestException(`Invalid revision version: ${raw}`);
    }
    return n;
  }

  private async loadRevision(deckId: string, version: number) {
    const revision = await prisma.presentationRevision.findFirst({
      where: { presentationId: deckId, version },
    });
    if (!revision) throw new NotFoundException(`Revision v${version} not found`);
    return revision;
  }

  private parseSnapshotSafely(snapshotJson: string) {
    try {
      return parsePresentationSnapshot(snapshotJson);
    } catch {
      throw new BadRequestException("Revision snapshot is unreadable");
    }
  }

  private toRevisionDto(r: {
    id: string;
    presentationId: string;
    version: number;
    changeReason: string | null;
    createdAt: Date;
    label: string | null;
    branchId: string | null;
  }): PresentationRevisionDto {
    return {
      id: r.id,
      presentationId: r.presentationId,
      version: r.version,
      summary: r.changeReason,
      createdAt: r.createdAt.toISOString(),
      label: r.label ?? null,
      branchId: r.branchId ?? null,
    };
  }

  async nameRevision(
    userId: string,
    deckId: string,
    rawVersion: string,
    input: NameRevisionInput,
  ): Promise<PresentationRevisionDto> {
    const deckRow = await this.loadDeck(deckId, userId, true);
    const version = this.parseVersionParam(rawVersion);
    const revision = await this.loadRevision(deckRow.id, version);
    const updated = await prisma.presentationRevision.update({
      where: { id: revision.id },
      data: { label: input.label },
    });
    return this.toRevisionDto(updated);
  }

  async restorePresentation(
    userId: string,
    deckId: string,
    input: RestorePresentationInput,
  ): Promise<PresentationDto> {
    const deckRow = await this.loadDeck(deckId, userId, true);
    if (deckRow.version !== input.expectedVersion) {
      throw new ConflictException(DECK_CONFLICT);
    }
    const revision = await this.loadRevision(deckRow.id, input.version);
    const snapshot = this.parseSnapshotSafely(revision.snapshotJson);
    const currentPayload = presentationPayloadOf(deckRow);

    let restoredSlideIds = currentPayload.slideIds;
    if (snapshot.format === 2 && snapshot.slides) {
      restoredSlideIds = await this.replaceSlideSet(deckRow, snapshot.slides, userId);
    }

    const restoredPayload = presentationPayloadSchema.parse({
      ...snapshot.deck,
      slideIds: restoredSlideIds,
    });
    const fresh = await this.bumpDeckWith(
      deckRow,
      {
        payloadJson: JSON.stringify(restoredPayload),
        title: snapshot.title || undefined,
      },
      userId,
      "restored",
      { fromVersion: input.version, snapshotFormat: snapshot.format },
    );
    return toPresentationDto(fresh);
  }

  /** Make the deck's slide set exactly match the snapshot slides. Returns ordered ids. */
  private async replaceSlideSet(
    deckRow: PresentationEntityRow,
    slides: NonNullable<ReturnType<typeof parsePresentationSnapshot>["slides"]>,
    userId: string,
  ): Promise<string[]> {
    const currentRows = (await prisma.productEntity.findMany({
      where: { id: { in: presentationPayloadOf(deckRow).slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];
    const currentById = new Map(currentRows.map((r) => [r.id, r]));
    const snapshotIds = new Set(slides.map((s) => s.id));

    for (const row of currentRows) {
      if (!snapshotIds.has(row.id)) {
        await prisma.productEntity.delete({ where: { id: row.id } });
      }
    }

    const orderedIds: string[] = [];
    for (let i = 0; i < slides.length; i++) {
      const snapSlide = slides[i]!;
      const payload = slidePayloadSchema.parse({
        ...snapSlide.payload,
        presentationId: deckRow.id,
        order: i,
      });
      orderedIds.push(snapSlide.id);
      const existing = currentById.get(snapSlide.id);
      if (existing) {
        const result = await prisma.productEntity.updateMany({
          where: { id: existing.id, version: existing.version },
          data: {
            payloadJson: JSON.stringify(payload),
            version: { increment: 1 },
            updatedBy: userId,
            updatedAt: new Date(),
          },
        });
        if (result.count === 0) throw new ConflictException(SLIDE_CONFLICT);
      } else {
        await prisma.productEntity.create({
          data: {
            id: snapSlide.id,
            workspaceId: deckRow.workspaceId,
            projectId: deckRow.projectId,
            type: "SLIDE",
            title: deckRow.title,
            status: "ACTIVE",
            payloadJson: JSON.stringify(payload),
            createdBy: userId,
            updatedBy: userId,
          },
        });
      }
    }
    return orderedIds;
  }

  async createBranch(
    userId: string,
    deckId: string,
    input: CreatePresentationBranchInput,
  ): Promise<PresentationDto> {
    const sourceRow = await this.loadDeck(deckId, userId, true);
    const sourcePayload = presentationPayloadOf(sourceRow);
    const groupId = sourcePayload.branchGroupId ?? sourceRow.id;

    const sourceSlides = (await prisma.productEntity.findMany({
      where: { id: { in: sourcePayload.slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];
    const byId = new Map(sourceSlides.map((r) => [r.id, r]));
    const orderedSource = sourcePayload.slideIds.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });

    const branchPayload = presentationPayloadSchema.parse({
      ...sourcePayload,
      slideIds: [],
      generationKeys: [],
      branchGroupId: groupId,
      branchOfId: sourceRow.id,
      branchName: input.name,
    });
    const branchDeck = (await prisma.productEntity.create({
      data: {
        workspaceId: sourceRow.workspaceId,
        projectId: sourceRow.projectId,
        type: "PRESENTATION",
        title: input.name,
        status: sourceRow.status,
        payloadJson: JSON.stringify(branchPayload),
        createdBy: userId,
        updatedBy: userId,
      },
    })) as unknown as PresentationEntityRow;

    const newSlideIds: string[] = [];
    for (let i = 0; i < orderedSource.length; i++) {
      const sourceSlide = orderedSource[i]!;
      const payload = slidePayloadSchema.parse({
        ...slidePayloadOf(sourceSlide),
        presentationId: branchDeck.id,
        order: i,
      });
      const created = await prisma.productEntity.create({
        data: {
          workspaceId: sourceRow.workspaceId,
          projectId: sourceRow.projectId,
          type: "SLIDE",
          title: input.name,
          status: "ACTIVE",
          payloadJson: JSON.stringify(payload),
          createdBy: userId,
          updatedBy: userId,
        },
      });
      newSlideIds.push(created.id);
    }

    const finalPayload = presentationPayloadSchema.parse({
      ...branchPayload,
      slideIds: newSlideIds,
    });
    const updated = (await prisma.productEntity.update({
      where: { id: branchDeck.id },
      data: { payloadJson: JSON.stringify(finalPayload), updatedBy: userId },
    })) as unknown as PresentationEntityRow;

    await this.writeRevisionAndAudit(
      updated,
      "branch-created",
      userId,
      {
        branchOfId: sourceRow.id,
        branchGroupId: groupId,
      },
      "presentation.created",
    );
    return toPresentationDto(updated);
  }

  async listBranches(userId: string, deckId: string): Promise<PresentationDto[]> {
    const deckRow = await this.loadDeck(deckId, userId, false);
    const groupId = presentationPayloadOf(deckRow).branchGroupId ?? deckRow.id;
    const rows = (await prisma.productEntity.findMany({
      where: { projectId: deckRow.projectId, type: "PRESENTATION" },
      orderBy: { createdAt: "asc" },
    })) as unknown as PresentationEntityRow[];
    return rows
      .filter((r) => {
        if (r.id === groupId) return true;
        try {
          return presentationPayloadOf(r).branchGroupId === groupId;
        } catch {
          return false;
        }
      })
      .map((r) => toPresentationDto(r));
  }

  async getDiff(
    userId: string,
    deckId: string,
    query: PresentationDiffQuery,
  ): Promise<PresentationDiff> {
    const deckRow = await this.loadDeck(deckId, userId, false);
    const [fromRevision, toRevision] = await Promise.all([
      this.loadRevision(deckRow.id, query.fromVersion),
      this.loadRevision(deckRow.id, query.toVersion),
    ]);
    const from = this.parseSnapshotSafely(fromRevision.snapshotJson);
    const to = this.parseSnapshotSafely(toRevision.snapshotJson);
    const incomplete = from.format === 1 || to.format === 1;
    return diffPresentations({
      fromVersion: query.fromVersion,
      toVersion: query.toVersion,
      incomplete,
      from: {
        title: from.title,
        deck: from.deck,
        slides: (from.slides ?? []).map((s) => ({ id: s.id, payload: s.payload })),
      },
      to: {
        title: to.title,
        deck: to.deck,
        slides: (to.slides ?? []).map((s) => ({ id: s.id, payload: s.payload })),
      },
    });
  }

  async mergeSlides(
    userId: string,
    deckId: string,
    input: MergeSlidesInput,
  ): Promise<PresentationDto> {
    const deckRow = await this.loadDeck(deckId, userId, true);
    if (deckRow.version !== input.expectedVersion) {
      throw new ConflictException(DECK_CONFLICT);
    }
    const revision = await this.loadRevision(deckRow.id, input.fromVersion);
    const snapshot = this.parseSnapshotSafely(revision.snapshotJson);
    if (snapshot.format !== 2 || !snapshot.slides) {
      throw new BadRequestException(
        "Revision snapshot has no slides (legacy v1); merge needs a v2 snapshot",
      );
    }
    const snapshotById = new Map(snapshot.slides.map((s) => [s.id, s]));
    const missing = input.slideIds.filter((id) => !snapshotById.has(id));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Slides not in revision v${input.fromVersion}: ${missing.join(", ")}`,
      );
    }

    const deckPayload = presentationPayloadOf(deckRow);
    const currentRows = (await prisma.productEntity.findMany({
      where: { id: { in: deckPayload.slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];
    const currentById = new Map(currentRows.map((r) => [r.id, r]));
    const mergedSlideIds = [...deckPayload.slideIds];

    for (const slideId of input.slideIds) {
      const snapSlide = snapshotById.get(slideId)!;
      const position = mergedSlideIds.indexOf(slideId);
      const payload = slidePayloadSchema.parse({
        ...snapSlide.payload,
        presentationId: deckRow.id,
        order: position >= 0 ? position : mergedSlideIds.length,
      });
      const existing = currentById.get(slideId);
      if (existing) {
        const result = await prisma.productEntity.updateMany({
          where: { id: existing.id, version: existing.version },
          data: {
            payloadJson: JSON.stringify(payload),
            version: { increment: 1 },
            updatedBy: userId,
            updatedAt: new Date(),
          },
        });
        if (result.count === 0) throw new ConflictException(SLIDE_CONFLICT);
      } else {
        await prisma.productEntity.create({
          data: {
            id: slideId,
            workspaceId: deckRow.workspaceId,
            projectId: deckRow.projectId,
            type: "SLIDE",
            title: deckRow.title,
            status: "ACTIVE",
            payloadJson: JSON.stringify(payload),
            createdBy: userId,
            updatedBy: userId,
          },
        });
        mergedSlideIds.push(slideId);
      }
    }

    const fresh = await this.bumpDeckWith(
      deckRow,
      {
        payloadJson: JSON.stringify(
          presentationPayloadSchema.parse({ ...deckPayload, slideIds: mergedSlideIds }),
        ),
      },
      userId,
      "slides-merged",
      { fromVersion: input.fromVersion, slideIds: input.slideIds },
    );
    return toPresentationDto(fresh);
  }
}
