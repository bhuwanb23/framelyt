import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  isSlideReferenceStale,
  presentationPayloadSchema,
  slidePayloadSchema,
  type AddSlideReferenceInput,
  type DeckSourceIndexResponse,
  type RemoveSlideReferenceInput,
  type SlideReference,
  type SlideReferenceDto,
  type SlideReferencesResponse,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  snapshotOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";

/**
 * Stage 3.13.12: Product Brain evidence integration.
 *
 * Per-slide `SlideReference` management: attach stamps the source
 * entity's current version (grounding: the entity must exist in
 * the same project, and a supplied type must match — fabricated or
 * cross-project citations are rejected), remove detaches, and list
 * resolves titles + freshness (stale when the source version has
 * moved since capture). Writes are slide version-checked and bump
 * the deck once (revision + audit), like generation/editing.
 * Reads are viewer-level.
 */

const DECK_CONFLICT = "This presentation changed since you loaded it. Reload and try again.";
const SLIDE_CONFLICT = "This slide changed since you loaded it. Reload and try again.";

interface LiveEntity {
  id: string;
  type: string;
  title: string | null;
  version: number;
}

@Injectable()
export class PresentationsEvidenceService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadDeck(deckId: string): Promise<PresentationEntityRow> {
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    return deckRow;
  }

  private async loadSlideInDeck(
    deckRow: PresentationEntityRow,
    slideId: string,
  ): Promise<{ row: PresentationEntityRow; payload: ReturnType<typeof slidePayloadOf> }> {
    const deckPayload = presentationPayloadOf(deckRow);
    if (!deckPayload.slideIds.includes(slideId)) {
      throw new NotFoundException("Slide not found in this presentation");
    }
    const row = (await prisma.productEntity.findFirst({
      where: { id: slideId, type: "SLIDE" },
    })) as unknown as PresentationEntityRow | null;
    if (!row) throw new NotFoundException("Slide not found");
    return { row, payload: slidePayloadOf(row) };
  }

  private async loadEntities(
    projectId: string,
    entityIds: string[],
  ): Promise<Map<string, LiveEntity>> {
    if (entityIds.length === 0) return new Map();
    const rows = await prisma.productEntity.findMany({
      where: { projectId, id: { in: entityIds } },
      select: { id: true, type: true, title: true, version: true },
    });
    return new Map(
      rows.map((r) => [r.id, { id: r.id, type: r.type, title: r.title, version: r.version }]),
    );
  }

  private resolveReferences(
    references: SlideReference[],
    liveById: Map<string, LiveEntity>,
  ): SlideReferenceDto[] {
    return references.map((ref) => {
      const live = liveById.get(ref.entityId);
      const currentVersion = live?.version ?? null;
      return {
        entityId: ref.entityId,
        entityType: ref.entityType,
        capturedVersion: ref.capturedVersion ?? undefined,
        title: live?.title ?? null,
        currentVersion,
        stale: isSlideReferenceStale(ref.capturedVersion, currentVersion),
      };
    });
  }

  private async writeSlidePayload(
    slideRow: PresentationEntityRow,
    payload: ReturnType<typeof slidePayloadOf>,
    userId: string,
  ): Promise<void> {
    const normalized = slidePayloadSchema.parse(payload);
    const result = await prisma.productEntity.updateMany({
      where: { id: slideRow.id, version: slideRow.version },
      data: {
        payloadJson: JSON.stringify(normalized),
        version: { increment: 1 },
        updatedBy: userId,
        updatedAt: new Date(),
      },
    });
    if (result.count === 0) throw new ConflictException(SLIDE_CONFLICT);
  }

  private async bumpDeck(
    deckRow: PresentationEntityRow,
    userId: string,
    changeReason: string,
    metadata: Record<string, unknown>,
  ): Promise<PresentationEntityRow> {
    const deckPayload = presentationPayloadOf(deckRow);
    const normalized = presentationPayloadSchema.parse(deckPayload);
    const bumped = await prisma.productEntity.updateMany({
      where: { id: deckRow.id, version: deckRow.version },
      data: {
        payloadJson: JSON.stringify(normalized),
        version: { increment: 1 },
        updatedBy: userId,
        updatedAt: new Date(),
      },
    });
    if (bumped.count === 0) throw new ConflictException(DECK_CONFLICT);
    const fresh = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;
    await prisma.presentationRevision.create({
      data: {
        presentationId: fresh.id,
        projectId: fresh.projectId,
        version: fresh.version,
        snapshotJson: JSON.stringify(await snapshotOf(fresh)),
        changeReason,
        actorId: userId,
      },
    });
    await prisma.auditEvent.create({
      data: {
        action: "presentation.updated",
        entity: "presentation",
        entityId: fresh.id,
        workspaceId: fresh.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({ changeReason, version: fresh.version, ...metadata }),
      },
    });
    return fresh;
  }

  async listSlideReferences(
    userId: string,
    deckId: string,
    slideId: string,
  ): Promise<SlideReferencesResponse> {
    const deckRow = await this.loadDeck(deckId);
    await this.authz.assertProjectAccess(userId, deckRow.projectId);
    const { payload } = await this.loadSlideInDeck(deckRow, slideId);
    const references = payload.references ?? [];
    const liveById = await this.loadEntities(
      deckRow.projectId,
      references.map((r) => r.entityId),
    );
    return { references: this.resolveReferences(references, liveById) };
  }

  async addSlideReference(
    userId: string,
    deckId: string,
    slideId: string,
    input: AddSlideReferenceInput,
  ): Promise<SlideReferencesResponse> {
    const deckRow = await this.loadDeck(deckId);
    const { role } = await this.authz.assertProjectAccess(userId, deckRow.projectId);
    this.authz.assertRole(role, "member", "attach slide evidence");
    const { row, payload } = await this.loadSlideInDeck(deckRow, slideId);
    if (row.version !== input.expectedVersion) throw new ConflictException(SLIDE_CONFLICT);

    const liveById = await this.loadEntities(deckRow.projectId, [input.entityId]);
    const entity = liveById.get(input.entityId);
    if (!entity) {
      throw new BadRequestException(`Unknown evidence entity: ${input.entityId}`);
    }
    if (input.entityType && input.entityType !== entity.type) {
      throw new BadRequestException(
        `Entity ${input.entityId} is a ${entity.type}, not ${input.entityType}`,
      );
    }

    const stamped: SlideReference = {
      entityId: entity.id,
      entityType: entity.type,
      capturedVersion: entity.version,
    };
    const existing = payload.references ?? [];
    const references = existing.some((r) => r.entityId === entity.id)
      ? existing.map((r) => (r.entityId === entity.id ? stamped : r))
      : [...existing, stamped];

    await this.writeSlidePayload(row, { ...payload, references }, userId);
    await this.bumpDeck(deckRow, userId, "reference-added", {
      slideId,
      entityId: entity.id,
    });
    return { references: this.resolveReferences(references, liveById) };
  }

  async removeSlideReference(
    userId: string,
    deckId: string,
    slideId: string,
    input: RemoveSlideReferenceInput,
  ): Promise<SlideReferencesResponse> {
    const deckRow = await this.loadDeck(deckId);
    const { role } = await this.authz.assertProjectAccess(userId, deckRow.projectId);
    this.authz.assertRole(role, "member", "detach slide evidence");
    const { row, payload } = await this.loadSlideInDeck(deckRow, slideId);
    if (row.version !== input.expectedVersion) throw new ConflictException(SLIDE_CONFLICT);

    const existing = payload.references ?? [];
    if (!existing.some((r) => r.entityId === input.entityId)) {
      throw new BadRequestException(`No reference to ${input.entityId} on this slide`);
    }
    const references = existing.filter((r) => r.entityId !== input.entityId);

    await this.writeSlidePayload(row, { ...payload, references }, userId);
    await this.bumpDeck(deckRow, userId, "reference-removed", {
      slideId,
      entityId: input.entityId,
    });
    const liveById = await this.loadEntities(
      deckRow.projectId,
      references.map((r) => r.entityId),
    );
    return { references: this.resolveReferences(references, liveById) };
  }

  async getDeckSourceIndex(userId: string, deckId: string): Promise<DeckSourceIndexResponse> {
    const deckRow = await this.loadDeck(deckId);
    await this.authz.assertProjectAccess(userId, deckRow.projectId);
    const deckPayload = presentationPayloadOf(deckRow);

    const slideRows = (await prisma.productEntity.findMany({
      where: { id: { in: deckPayload.slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];

    interface Aggregate {
      entityId: string;
      entityType: string;
      slideIds: string[];
      capturedVersions: Array<number | null | undefined>;
    }
    const aggregates = new Map<string, Aggregate>();
    for (const slideId of deckPayload.slideIds) {
      const row = slideRows.find((r) => r.id === slideId);
      if (!row) continue;
      for (const ref of slidePayloadOf(row).references ?? []) {
        const agg = aggregates.get(ref.entityId) ?? {
          entityId: ref.entityId,
          entityType: ref.entityType,
          slideIds: [],
          capturedVersions: [],
        };
        if (!agg.slideIds.includes(slideId)) agg.slideIds.push(slideId);
        agg.capturedVersions.push(ref.capturedVersion);
        aggregates.set(ref.entityId, agg);
      }
    }

    const liveById = await this.loadEntities(deckRow.projectId, [...aggregates.keys()]);
    return {
      sources: [...aggregates.values()].map((agg) => {
        const live = liveById.get(agg.entityId);
        const currentVersion = live?.version ?? null;
        return {
          entityId: agg.entityId,
          entityType: live?.type ?? agg.entityType,
          title: live?.title ?? null,
          currentVersion,
          stale: agg.capturedVersions.some((c) => isSlideReferenceStale(c, currentVersion)),
          slideIds: agg.slideIds,
        };
      }),
    };
  }
}
