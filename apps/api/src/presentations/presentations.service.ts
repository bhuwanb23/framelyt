import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  PRESENTATION_TRANSITION_TARGETS,
  PRESENTATION_STATUS_TRANSITIONS,
  instantiatePresentationTemplate,
  parseEntityPayload,
  presentationPayloadSchema,
  reorderSlideIds,
  slidePayloadSchema,
  type CreateFromTemplateInput,
  type CreatePresentationInput,
  type CreateSlideInput,
  type DeleteSlideElementInput,
  type DeleteSlideInput,
  type PresentationDto,
  type PresentationListQuery,
  type PresentationPayload,
  type PresentationRevisionDto,
  type PresentationTransitionInput,
  type ReorderSlidesInput,
  type SlideSummaryDto,
  type UpdatePresentationInput,
  type UpdateSlideInput,
  type UpsertSlideElementInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  snapshotOf,
  toPresentationDto,
  toPresentationSlideDto,
  toSlideSummaryDto,
  type PresentationEntityRow,
  type PresentationSlideDto,
} from "./presentations.mappers.js";

/**
 * Stage 3.13.2: hybrid presentation domain service. PRESENTATION and
 * SLIDE rows are canonical ProductEntity rows; deck structure lives
 * in the deck payload slideIds, slide content in slide payloads.
 * Deck mutations are optimistic-version-checked and write a
 * PresentationRevision snapshot; slide content edits bump slide
 * versions. Slide `order` is a cache of deck slideIds position.
 */

const DECK_CONFLICT = "Presentation was modified by someone else. Reload and retry.";
const SLIDE_CONFLICT = "Slide was modified by someone else. Reload and retry.";

// 3.13.23: payload byte caps on every user-driven write path.
// Generous for real decks (100 slides x rich elements stays well
// under the slide cap) while bounding DB row growth / abuse.
const MAX_DECK_PAYLOAD_BYTES = 256_000;
const MAX_SLIDE_PAYLOAD_BYTES = 512_000;

function assertPayloadWithinCap(json: string, maxBytes: number, label: string): void {
  if (Buffer.byteLength(json, "utf8") > maxBytes) {
    throw new PayloadTooLargeException(`${label} payload exceeds the ${maxBytes}-byte limit`);
  }
}

function setOrDelete(obj: Record<string, unknown>, key: string, val: unknown): void {
  if (val === undefined) return;
  if (val === null) delete obj[key];
  else obj[key] = val;
}

@Injectable()
export class PresentationsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async writeAudit(
    actorId: string,
    action: string,
    entityId: string,
    workspaceId: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await prisma.auditEvent.create({
      data: {
        action,
        entity: "presentation",
        entityId,
        workspaceId,
        actorId,
        metadata: JSON.stringify(metadata),
      },
    });
  }

  private async writeRevision(
    deckRow: PresentationEntityRow,
    changeReason: string,
    actorId: string,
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
  }

  private async loadDeckRow(deckId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: deckId } });
    if (!row || row.type !== "PRESENTATION") {
      throw new NotFoundException("Presentation not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify presentations");
    return { row: row as unknown as PresentationEntityRow, project, role };
  }

  private async loadSlideRow(slideId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: slideId } });
    if (!row || row.type !== "SLIDE") {
      throw new NotFoundException("Slide not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify presentations");
    const typed = row as unknown as PresentationEntityRow;
    const deck = await prisma.productEntity.findUnique({
      where: { id: slidePayloadOf(typed).presentationId },
    });
    if (!deck || deck.type !== "PRESENTATION") {
      throw new NotFoundException("Presentation not found");
    }
    return {
      row: typed,
      deckRow: deck as unknown as PresentationEntityRow,
      project,
      role,
    };
  }

  /** Version-checked deck mutation: bump, revision snapshot, audit. */
  private async bumpDeck(
    deckRow: PresentationEntityRow,
    payload: PresentationPayload,
    actorId: string,
    changeReason: string,
    title?: string,
  ): Promise<PresentationEntityRow> {
    const normalized = presentationPayloadSchema.parse(payload);
    const deckJson = JSON.stringify(normalized);
    assertPayloadWithinCap(deckJson, MAX_DECK_PAYLOAD_BYTES, "Presentation");
    const result = await prisma.productEntity.updateMany({
      where: { id: deckRow.id, version: deckRow.version },
      data: {
        payloadJson: deckJson,
        version: { increment: 1 },
        updatedBy: actorId,
        ...(title !== undefined ? { title } : {}),
      },
    });
    if (result.count === 0) throw new ConflictException(DECK_CONFLICT);
    const fresh = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;
    await this.writeRevision(fresh, changeReason, actorId);
    await this.writeAudit(
      actorId,
      changeReason.startsWith("transition:approve")
        ? "presentation.approved"
        : changeReason === "created"
          ? "presentation.created"
          : "presentation.updated",
      fresh.id,
      fresh.workspaceId,
      { changeReason, version: fresh.version },
    );
    return fresh;
  }

  /** Version-checked slide payload write (content edits). */
  private async saveSlidePayload(
    slideRow: PresentationEntityRow,
    payload: ReturnType<typeof slidePayloadOf>,
    actorId: string,
  ): Promise<PresentationEntityRow> {
    const normalized = slidePayloadSchema.parse(payload);
    const slideJson = JSON.stringify(normalized);
    assertPayloadWithinCap(slideJson, MAX_SLIDE_PAYLOAD_BYTES, "Slide");
    const result = await prisma.productEntity.updateMany({
      where: { id: slideRow.id, version: slideRow.version },
      data: {
        payloadJson: slideJson,
        version: { increment: 1 },
        updatedBy: actorId,
      },
    });
    if (result.count === 0) throw new ConflictException(SLIDE_CONFLICT);
    const fresh = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: slideRow.id },
    })) as unknown as PresentationEntityRow;
    await this.writeAudit(actorId, "presentation.updated", fresh.id, fresh.workspaceId, {
      slideId: fresh.id,
      version: fresh.version,
    });
    return fresh;
  }

  /** Keep slide.order cache aligned with deck slideIds (no version bump). */
  private async renumberSlides(slideIds: string[], actorId: string): Promise<void> {
    for (let i = 0; i < slideIds.length; i++) {
      const row = await prisma.productEntity.findUnique({
        where: { id: slideIds[i] },
      });
      if (!row || row.type !== "SLIDE") continue;
      const typed = row as unknown as PresentationEntityRow;
      const payload = slidePayloadOf(typed);
      if (payload.order === i) continue;
      await prisma.productEntity.updateMany({
        where: { id: typed.id },
        data: {
          payloadJson: JSON.stringify({ ...payload, order: i }),
          updatedBy: actorId,
        },
      });
    }
  }

  async createPresentation(
    userId: string,
    projectId: string,
    input: CreatePresentationInput,
  ): Promise<PresentationDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create presentations");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating presentations.",
      );
    }
    const base: Record<string, unknown> = {
      lifecycleStatus: "DRAFT",
      slideIds: [],
    };
    setOrDelete(base, "description", input.description);
    setOrDelete(base, "themeId", input.themeId);
    setOrDelete(base, "templateId", input.templateId);
    const payload = parseEntityPayload("PRESENTATION", base);
    const row = await prisma.productEntity.create({
      data: {
        workspaceId: project.workspaceId,
        projectId,
        type: "PRESENTATION",
        title: input.title,
        status: "ACTIVE",
        payloadJson: JSON.stringify(payload),
        createdBy: userId,
        updatedBy: userId,
      },
    });
    const typed = row as unknown as PresentationEntityRow;
    await this.writeRevision(typed, "created", userId);
    await this.writeAudit(userId, "presentation.created", typed.id, typed.workspaceId, {
      version: typed.version,
    });
    return toPresentationDto(typed);
  }

  /**
   * Stage 3.13.7: create a deck from a shared template skeleton.
   * Slides are instantiated (layout-applied) server-side; the deck
   * is born DRAFT with the template theme and a single revision
   * bump recording the full slide list.
   */
  async createPresentationFromTemplate(
    userId: string,
    projectId: string,
    input: CreateFromTemplateInput,
  ): Promise<PresentationDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create presentations from templates");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating presentations.",
      );
    }
    const instantiated = instantiatePresentationTemplate(input.templateId);
    const payload = parseEntityPayload("PRESENTATION", {
      lifecycleStatus: "DRAFT",
      slideIds: [],
      themeId: instantiated.themeId,
      templateId: instantiated.templateId,
    });
    const row = await prisma.productEntity.create({
      data: {
        workspaceId: project.workspaceId,
        projectId,
        type: "PRESENTATION",
        title: input.title,
        status: "ACTIVE",
        payloadJson: JSON.stringify(payload),
        createdBy: userId,
        updatedBy: userId,
      },
    });
    const typed = row as unknown as PresentationEntityRow;
    await this.writeRevision(typed, "created", userId);
    const deckPayload = presentationPayloadOf(typed);

    const slideIds: string[] = [];
    for (const [index, slideSpec] of instantiated.slides.entries()) {
      const slidePayload = parseEntityPayload("SLIDE", {
        presentationId: typed.id,
        order: index,
        layoutId: slideSpec.layoutId,
        elements: slideSpec.elements,
        speakerNotes: slideSpec.speakerNotes,
        references: [],
      });
      const slide = await prisma.productEntity.create({
        data: {
          workspaceId: project.workspaceId,
          projectId,
          type: "SLIDE",
          title: input.title,
          status: "ACTIVE",
          payloadJson: JSON.stringify(slidePayload),
          createdBy: userId,
          updatedBy: userId,
        },
      });
      slideIds.push(slide.id);
    }

    const fresh = await this.bumpDeck(
      typed,
      { ...deckPayload, slideIds },
      userId,
      "template-instantiated",
    );
    await this.writeAudit(userId, "presentation.created", typed.id, typed.workspaceId, {
      version: fresh.version,
      templateId: instantiated.templateId,
      slideCount: slideIds.length,
    });
    return toPresentationDto(fresh);
  }

  async listPresentations(
    userId: string,
    projectId: string,
    query: PresentationListQuery,
  ): Promise<PresentationDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = (await prisma.productEntity.findMany({
      where: { projectId, type: "PRESENTATION" },
      orderBy: { updatedAt: "desc" },
      take: 500,
    })) as unknown as PresentationEntityRow[];
    const q = query.q?.toLowerCase();
    return rows
      .map((r) => toPresentationDto(r))
      .filter((d) => (query.status ? d.status === query.status : true))
      .filter((d) => (q ? d.title.toLowerCase().includes(q) : true))
      .slice(0, query.limit ?? 100);
  }

  async getPresentation(userId: string, deckId: string): Promise<PresentationDto> {
    const { row } = await this.loadDeckRow(deckId, userId, false);
    return toPresentationDto(row);
  }

  async updatePresentation(
    userId: string,
    deckId: string,
    input: UpdatePresentationInput,
  ): Promise<PresentationDto> {
    const { row } = await this.loadDeckRow(deckId, userId, true);
    if (row.version !== input.expectedVersion) {
      throw new ConflictException(DECK_CONFLICT);
    }
    const current = presentationPayloadOf(row);
    const next: PresentationPayload = {
      ...current,
      description: input.description !== undefined ? input.description : current.description,
      themeId: input.themeId !== undefined ? input.themeId : current.themeId,
      themeOverrides:
        input.themeOverrides !== undefined ? input.themeOverrides : current.themeOverrides,
    };
    const fresh = await this.bumpDeck(row, next, userId, "updated", input.title);
    return toPresentationDto(fresh);
  }

  async transitionPresentation(
    userId: string,
    deckId: string,
    input: PresentationTransitionInput,
  ): Promise<PresentationDto> {
    const { row } = await this.loadDeckRow(deckId, userId, true);
    if (row.version !== input.expectedVersion) {
      throw new ConflictException(DECK_CONFLICT);
    }
    const current = presentationPayloadOf(row);
    const target = PRESENTATION_TRANSITION_TARGETS[input.action];
    if (!PRESENTATION_STATUS_TRANSITIONS[current.lifecycleStatus].includes(target)) {
      throw new ConflictException(
        `Cannot ${input.action} a presentation in ${current.lifecycleStatus} status`,
      );
    }
    const fresh = await this.bumpDeck(
      row,
      { ...current, lifecycleStatus: target },
      userId,
      `transition:${input.action}`,
    );
    return toPresentationDto(fresh);
  }

  async getHistory(userId: string, deckId: string): Promise<PresentationRevisionDto[]> {
    await this.loadDeckRow(deckId, userId, false);
    const rows = await prisma.presentationRevision.findMany({
      where: { presentationId: deckId },
      orderBy: { version: "asc" },
      take: 200,
    });
    return rows.map((r) => ({
      id: r.id,
      presentationId: r.presentationId,
      version: r.version,
      summary: r.changeReason,
      createdAt: r.createdAt.toISOString(),
      label: r.label ?? null,
      branchId: r.branchId ?? null,
    }));
  }

  async listSlides(userId: string, deckId: string): Promise<SlideSummaryDto[]> {
    const { row } = await this.loadDeckRow(deckId, userId, false);
    const payload = presentationPayloadOf(row);
    if (payload.slideIds.length === 0) return [];
    const rows = (await prisma.productEntity.findMany({
      where: { id: { in: payload.slideIds } },
    })) as unknown as PresentationEntityRow[];
    const byId = new Map(rows.map((r) => [r.id, r]));
    return payload.slideIds
      .map((id) => byId.get(id))
      .filter((r): r is PresentationEntityRow => Boolean(r))
      .map((r) => toSlideSummaryDto(r));
  }

  async addSlide(
    userId: string,
    deckId: string,
    input: CreateSlideInput,
  ): Promise<PresentationSlideDto> {
    const { row: deckRow, project } = await this.loadDeckRow(deckId, userId, true);
    if (deckRow.version !== input.expectedVersion) {
      throw new ConflictException(DECK_CONFLICT);
    }
    const deckPayload = presentationPayloadOf(deckRow);
    const slidePayload = parseEntityPayload("SLIDE", {
      presentationId: deckId,
      order: deckPayload.slideIds.length,
      layoutId: input.layoutId ?? null,
      elements: input.elements ?? [],
      speakerNotes: input.speakerNotes ?? null,
      references: [],
    });
    assertPayloadWithinCap(JSON.stringify(slidePayload), MAX_SLIDE_PAYLOAD_BYTES, "Slide");
    const slide = await prisma.productEntity.create({
      data: {
        workspaceId: project.workspaceId,
        projectId: deckRow.projectId,
        type: "SLIDE",
        title: deckRow.title,
        status: "ACTIVE",
        payloadJson: JSON.stringify(slidePayload),
        createdBy: userId,
        updatedBy: userId,
      },
    });
    const typedSlide = slide as unknown as PresentationEntityRow;
    await this.bumpDeck(
      deckRow,
      { ...deckPayload, slideIds: [...deckPayload.slideIds, typedSlide.id] },
      userId,
      "slide-added",
    );
    return toPresentationSlideDto(typedSlide);
  }

  async getSlide(userId: string, slideId: string): Promise<PresentationSlideDto> {
    const { row } = await this.loadSlideRow(slideId, userId, false);
    return toPresentationSlideDto(row);
  }

  async updateSlide(
    userId: string,
    slideId: string,
    input: UpdateSlideInput,
  ): Promise<PresentationSlideDto> {
    const { row } = await this.loadSlideRow(slideId, userId, true);
    if (row.version !== input.expectedVersion) {
      throw new ConflictException(SLIDE_CONFLICT);
    }
    const current = slidePayloadOf(row);
    const fresh = await this.saveSlidePayload(
      row,
      {
        ...current,
        layoutId: input.layoutId !== undefined ? input.layoutId : current.layoutId,
        speakerNotes: input.speakerNotes !== undefined ? input.speakerNotes : current.speakerNotes,
        elements: input.elements ?? current.elements,
      },
      userId,
    );
    return toPresentationSlideDto(fresh);
  }

  async deleteSlide(
    userId: string,
    slideId: string,
    input: DeleteSlideInput,
  ): Promise<{ deleted: boolean }> {
    const { row: slideRow, deckRow } = await this.loadSlideRow(slideId, userId, true);
    if (deckRow.version !== input.expectedVersion) {
      throw new ConflictException(DECK_CONFLICT);
    }
    const deckPayload = presentationPayloadOf(deckRow);
    const remaining = deckPayload.slideIds.filter((id) => id !== slideId);
    await this.bumpDeck(deckRow, { ...deckPayload, slideIds: remaining }, userId, "slide-removed");
    await prisma.productEntity.delete({ where: { id: slideRow.id } });
    await this.renumberSlides(remaining, userId);
    return { deleted: true };
  }

  async reorderSlides(
    userId: string,
    deckId: string,
    input: ReorderSlidesInput,
  ): Promise<PresentationDto> {
    const { row } = await this.loadDeckRow(deckId, userId, true);
    const current = presentationPayloadOf(row);
    const ordered = reorderSlideIds(current.slideIds, input.slideIds);
    if (!ordered) {
      throw new BadRequestException("slideIds must be an exact permutation of the current slides");
    }
    const fresh = await this.bumpDeck(
      row,
      { ...current, slideIds: ordered },
      userId,
      "slides-reordered",
    );
    await this.renumberSlides(ordered, userId);
    return toPresentationDto(fresh);
  }

  async addElement(
    userId: string,
    slideId: string,
    input: UpsertSlideElementInput,
  ): Promise<PresentationSlideDto> {
    const { row } = await this.loadSlideRow(slideId, userId, true);
    if (row.version !== input.expectedVersion) {
      throw new ConflictException(SLIDE_CONFLICT);
    }
    const current = slidePayloadOf(row);
    if (current.elements.some((el) => el.id === input.element.id)) {
      throw new ConflictException(`Slide element ${input.element.id} already exists`);
    }
    const payload = slidePayloadSchema.parse({
      ...current,
      elements: [...current.elements, input.element],
    });
    const fresh = await this.saveSlidePayload(row, payload, userId);
    return toPresentationSlideDto(fresh);
  }

  async updateElement(
    userId: string,
    slideId: string,
    elementId: string,
    input: UpsertSlideElementInput,
  ): Promise<PresentationSlideDto> {
    const { row } = await this.loadSlideRow(slideId, userId, true);
    if (row.version !== input.expectedVersion) {
      throw new ConflictException(SLIDE_CONFLICT);
    }
    if (input.element.id !== elementId) {
      throw new BadRequestException("Element id in body must match the route element id");
    }
    const current = slidePayloadOf(row);
    const index = current.elements.findIndex((el) => el.id === elementId);
    if (index === -1) throw new NotFoundException("Slide element not found");
    const elements = [...current.elements];
    elements[index] = input.element;
    const payload = slidePayloadSchema.parse({ ...current, elements });
    const fresh = await this.saveSlidePayload(row, payload, userId);
    return toPresentationSlideDto(fresh);
  }

  async deleteElement(
    userId: string,
    slideId: string,
    elementId: string,
    input: DeleteSlideElementInput,
  ): Promise<PresentationSlideDto> {
    const { row } = await this.loadSlideRow(slideId, userId, true);
    if (row.version !== input.expectedVersion) {
      throw new ConflictException(SLIDE_CONFLICT);
    }
    const current = slidePayloadOf(row);
    if (!current.elements.some((el) => el.id === elementId)) {
      throw new NotFoundException("Slide element not found");
    }
    const payload = slidePayloadSchema.parse({
      ...current,
      elements: current.elements.filter((el) => el.id !== elementId),
    });
    const fresh = await this.saveSlidePayload(row, payload, userId);
    return toPresentationSlideDto(fresh);
  }
}
