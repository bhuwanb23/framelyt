import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  SOURCE_KIND_DEFAULT_GOALS,
  SOURCE_KIND_ENTITY_TYPES,
  presentationPayloadSchema,
  type GenerateFromSourceInput,
  type GenerateFromSourceResult,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  toPresentationDto,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import { PresentationsNarrativeService } from "./presentations-narrative.service.js";
import { PresentationsService } from "./presentations.service.js";

/**
 * Stage 3.13.14: cross-studio presentation generation.
 *
 * Assembles a bounded context set per source studio (anchor-first,
 * same-kind peers; roadmap items for a roadmap anchor; relationship
 * neighbours for the impact graph), creates a DRAFT deck, then runs
 * the existing narrative pipeline over the generic `entityIds`
 * input so grounding and validation match goal-driven outlines.
 * Cross-project anchors and wrong-kind anchors are 404s.
 */

const DECK_CONFLICT = "This presentation changed since you loaded it. Reload and try again.";
const MAX_CONTEXT = 30;

function payloadRecord(payloadJson: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(payloadJson) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

@Injectable()
export class PresentationsSourceService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(PresentationsService) private readonly presentations: PresentationsService,
    @Inject(PresentationsNarrativeService)
    private readonly narrative: PresentationsNarrativeService,
  ) {}

  private async assembleTaskContext(
    projectId: string,
    input: GenerateFromSourceInput,
  ): Promise<{ anchorTitle: string | null; entityIds: string[]; goalSuffix: string }> {
    // Execution Studio tasks live in the dedicated Task table, not
    // product_entities: cite their source-linked product entities
    // and carry the task digest inside the narrative goal text.
    const tasks = await prisma.task.findMany({
      where: { projectId, archivedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 30,
      select: { id: true, title: true, status: true, sourceLinksJson: true },
    });
    let anchorTask: (typeof tasks)[number] | null = null;
    if (input.sourceId) {
      anchorTask = tasks.find((t) => t.id === input.sourceId) ?? null;
      if (!anchorTask) {
        const found = await prisma.task.findFirst({
          where: { id: input.sourceId, projectId, archivedAt: null },
          select: { id: true, title: true, status: true, sourceLinksJson: true },
        });
        if (!found) throw new NotFoundException("Source entity not found in this project");
        anchorTask = found;
      }
    }
    const ordered = anchorTask
      ? [anchorTask, ...tasks.filter((t) => t.id !== anchorTask!.id)]
      : tasks;
    const digest = ordered
      .map((t) => `"${t.title}" [${t.status}]`)
      .join("; ")
      .slice(0, 1200);

    const linkedIds: string[] = [];
    for (const task of ordered) {
      try {
        const links = JSON.parse(task.sourceLinksJson) as Array<{ kind?: unknown; id?: unknown }>;
        if (Array.isArray(links)) {
          for (const link of links) {
            if (
              typeof link?.id === "string" &&
              link.kind !== "PRESENTATION" &&
              link.kind !== "SLIDE" &&
              !linkedIds.includes(link.id)
            ) {
              linkedIds.push(link.id);
            }
          }
        }
      } catch {
        // Malformed sourceLinksJson contributes no citations.
      }
    }
    const liveRows =
      linkedIds.length > 0
        ? await prisma.productEntity.findMany({
            where: { projectId, id: { in: linkedIds } },
            select: { id: true, type: true },
          })
        : [];
    const liveIds = new Set(
      liveRows.filter((r) => r.type !== "PRESENTATION" && r.type !== "SLIDE").map((r) => r.id),
    );
    return {
      anchorTitle: anchorTask?.title ?? null,
      entityIds: linkedIds.filter((id) => liveIds.has(id)).slice(0, MAX_CONTEXT),
      goalSuffix: digest ? ` Tasks: ${digest}` : "",
    };
  }

  private async assembleContext(
    projectId: string,
    input: GenerateFromSourceInput,
  ): Promise<{ anchorTitle: string | null; entityIds: string[]; goalSuffix: string }> {
    if (input.sourceKind === "TASKS") {
      return this.assembleTaskContext(projectId, input);
    }
    const allowedTypes = SOURCE_KIND_ENTITY_TYPES[input.sourceKind];

    let anchor: { id: string; type: string; title: string } | null = null;
    if (input.sourceId) {
      const row = await prisma.productEntity.findFirst({
        where: { id: input.sourceId, projectId },
        select: { id: true, type: true, title: true },
      });
      const typeOk =
        row !== null &&
        row.type !== "PRESENTATION" &&
        row.type !== "SLIDE" &&
        allowedTypes.includes(row.type);
      if (!row || !typeOk) {
        throw new NotFoundException("Source entity not found in this project");
      }
      anchor = row;
    }

    const ids: string[] = [];
    const push = (id: string) => {
      if (!ids.includes(id) && ids.length < MAX_CONTEXT) ids.push(id);
    };
    if (anchor) {
      push(anchor.id);

      if (input.sourceKind === "ROADMAP" && anchor.type === "ROADMAP") {
        const itemRows = await prisma.productEntity.findMany({
          where: { projectId, type: "ROADMAP_ITEM" },
          orderBy: { createdAt: "asc" },
          take: 100,
          select: { id: true, payloadJson: true },
        });
        for (const item of itemRows) {
          if (payloadRecord(item.payloadJson).roadmapId === anchor.id) push(item.id);
          if (ids.length >= MAX_CONTEXT) break;
        }
      }

      if (input.sourceKind === "GRAPH") {
        const edges = await prisma.relationship.findMany({
          where: { OR: [{ sourceId: anchor.id }, { targetId: anchor.id }] },
          select: { sourceId: true, targetId: true },
          take: 60,
        });
        const neighbourIds = edges
          .flatMap((e) => [e.sourceId, e.targetId])
          .filter((id) => id !== anchor.id);
        if (neighbourIds.length > 0) {
          const neighbours = await prisma.productEntity.findMany({
            where: { projectId, id: { in: [...new Set(neighbourIds)] } },
            select: { id: true, type: true },
          });
          for (const n of neighbours) {
            if (n.type !== "PRESENTATION" && n.type !== "SLIDE") push(n.id);
            if (ids.length >= MAX_CONTEXT) break;
          }
        }
      }
    }

    const peers = await prisma.productEntity.findMany({
      where: { projectId, type: { in: allowedTypes } },
      orderBy: { updatedAt: "desc" },
      take: MAX_CONTEXT,
      select: { id: true },
    });
    for (const peer of peers) push(peer.id);

    return { anchorTitle: anchor?.title ?? null, entityIds: ids, goalSuffix: "" };
  }

  async generateFromSource(
    userId: string,
    projectId: string,
    input: GenerateFromSourceInput,
  ): Promise<GenerateFromSourceResult> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "generate presentations from sources");

    const { anchorTitle, entityIds, goalSuffix } = await this.assembleContext(projectId, input);
    const title = (anchorTitle ?? `${input.sourceKind} presentation`).slice(0, 200);

    const deck = await this.presentations.createPresentation(userId, projectId, { title });
    const outline = await this.narrative.generateOutline(userId, deck.id, {
      goal: `${input.goal ?? SOURCE_KIND_DEFAULT_GOALS[input.sourceKind]}${goalSuffix}`.slice(
        0,
        2000,
      ),
      audience: input.audience,
      slideCount: input.slideCount,
      entityIds,
    });

    // Stamp cross-studio provenance (version-checked).
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deck.id, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    const payload = presentationPayloadOf(deckRow);
    const normalized = presentationPayloadSchema.parse({
      ...payload,
      sourceKind: input.sourceKind,
      sourceAnchorId: input.sourceId ?? null,
    });
    const stamped = await prisma.productEntity.updateMany({
      where: { id: deckRow.id, version: deckRow.version },
      data: {
        payloadJson: JSON.stringify(normalized),
        version: { increment: 1 },
        updatedBy: userId,
        updatedAt: new Date(),
      },
    });
    if (stamped.count === 0) throw new ConflictException(DECK_CONFLICT);
    const fresh = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;

    return { deck: toPresentationDto(fresh), outline, contextEntityIds: entityIds };
  }
}
