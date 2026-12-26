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
  slideElementSchema,
  slidePayloadSchema,
  slideReferenceDtoSchema,
  type ApplyRefreshInput,
  type ApplyRefreshResult,
  type PresentationStaleReport,
  type PresentationStaleSlide,
  type RefreshProposalsResult,
  type SlidePayload,
  type SlideReference,
  type SlideReferenceDto,
} from "@onesource/shared";
import { z } from "zod";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  snapshotOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import {
  aiRefreshOutputSchema,
  buildRefreshProposalsPrompt,
} from "./presentations-living-prompt.js";

/**
 * Stage 3.13.17: Living Presentations.
 *
 * `getStaleReport` sweeps every slide reference against its live
 * source version. `requestRefreshProposals` asks the AI for
 * corrected elements per stale slide and returns before/after
 * pairs for human review — it writes nothing. `applyRefresh`
 * re-validates each accepted proposal (before-image must still
 * match, 409 otherwise), rewrites only the accepted slides
 * (version-checked), restamps their references to the live
 * versions, and records one revision + audit event. Unrelated
 * slides are never touched.
 */

const DECK_CONFLICT = "Presentation changed since it was loaded; reload and retry";
const SLIDE_CONFLICT = "Slide changed since it was loaded; reload and retry";

interface StructuredSchema<T> {
  safeParse(data: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: Array<{ path: Array<string | number>; message: string }> };
      };
}

function providerErrorCode(error: unknown): string {
  if (error && typeof error === "object") {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && code.trim()) return code.slice(0, 80);
    const name = (error as { name?: unknown }).name;
    if (typeof name === "string" && name.trim()) return name.slice(0, 80);
  }
  return "unknown";
}

interface LiveSource {
  id: string;
  type: string;
  title: string;
  version: number;
  digest: string;
}

interface SlideEntry {
  row: PresentationEntityRow;
  payload: SlidePayload;
}

@Injectable()
export class PresentationsLivingService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  private async loadDeck(deckId: string): Promise<PresentationEntityRow> {
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    return deckRow;
  }

  private async loadSlides(deckRow: PresentationEntityRow): Promise<SlideEntry[]> {
    const deckPayload = presentationPayloadOf(deckRow);
    const slideRows = (await prisma.productEntity.findMany({
      where: { id: { in: deckPayload.slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];
    const byId = new Map(slideRows.map((r) => [r.id, r]));
    return deckPayload.slideIds.flatMap((slideId) => {
      const row = byId.get(slideId);
      return row ? [{ row, payload: slidePayloadOf(row) }] : [];
    });
  }

  private async loadLiveSources(
    projectId: string,
    entityIds: string[],
  ): Promise<Map<string, LiveSource>> {
    if (entityIds.length === 0) return new Map();
    const rows = await prisma.productEntity.findMany({
      where: { projectId, id: { in: entityIds } },
      select: { id: true, type: true, title: true, version: true, payloadJson: true },
    });
    return new Map(
      rows.map((r) => {
        let digest = "";
        try {
          digest = JSON.stringify(JSON.parse(r.payloadJson ?? "{}") as unknown)
            .replace(/\s+/g, " ")
            .slice(0, 600);
        } catch {
          digest = "";
        }
        return [
          r.id,
          { id: r.id, type: r.type, title: r.title, version: r.version, digest },
        ] as const;
      }),
    );
  }

  /** Resolve one slide's references against live sources, keep the stale ones. */
  private staleDtosFor(
    references: SlideReference[],
    liveById: Map<string, LiveSource>,
  ): SlideReferenceDto[] {
    const dtos = references.map((ref) => {
      const live = liveById.get(ref.entityId);
      const currentVersion = live?.version ?? null;
      return slideReferenceDtoSchema.parse({
        entityId: ref.entityId,
        entityType: ref.entityType,
        capturedVersion: ref.capturedVersion ?? undefined,
        title: live?.title ?? null,
        currentVersion,
        stale: isSlideReferenceStale(ref.capturedVersion, currentVersion),
      });
    });
    return dtos.filter((d) => d.stale);
  }

  private async sweep(
    deckRow: PresentationEntityRow,
  ): Promise<{
    entries: SlideEntry[];
    liveById: Map<string, LiveSource>;
    stale: Map<string, SlideReferenceDto[]>;
  }> {
    const entries = await this.loadSlides(deckRow);
    const entityIds = [
      ...new Set(entries.flatMap((e) => (e.payload.references ?? []).map((r) => r.entityId))),
    ];
    const liveById = await this.loadLiveSources(deckRow.projectId, entityIds);
    const stale = new Map<string, SlideReferenceDto[]>();
    for (const entry of entries) {
      const dtos = this.staleDtosFor(entry.payload.references ?? [], liveById);
      if (dtos.length > 0) stale.set(entry.row.id, dtos);
    }
    return { entries, liveById, stale };
  }

  private slideTitle(payload: SlidePayload): string {
    const firstText = payload.elements.find((e) => e.kind === "TEXT");
    return firstText && firstText.kind === "TEXT" ? firstText.text : "";
  }

  async getStaleReport(userId: string, deckId: string): Promise<PresentationStaleReport> {
    const deckRow = await this.loadDeck(deckId);
    await this.authz.assertProjectAccess(userId, deckRow.projectId);
    const { stale } = await this.sweep(deckRow);
    const staleSlides: PresentationStaleSlide[] = [...stale.entries()].map(
      ([slideId, staleReferences]) => ({ slideId, staleReferences }),
    );
    return {
      presentationId: deckRow.id,
      staleSlides,
      staleSlideCount: staleSlides.length,
    };
  }

  async requestRefreshProposals(userId: string, deckId: string): Promise<RefreshProposalsResult> {
    const deckRow = await this.loadDeck(deckId);
    const { role } = await this.authz.assertProjectAccess(userId, deckRow.projectId);
    this.authz.assertRole(role, "member", "request living refresh proposals");

    const { entries, liveById, stale } = await this.sweep(deckRow);
    if (stale.size === 0) return { proposals: [] };

    const entryById = new Map(entries.map((e) => [e.row.id, e]));
    const { systemPrompt, userPrompt } = buildRefreshProposalsPrompt({
      deckTitle: deckRow.title,
      staleSlides: [...stale.entries()].map(([slideId, dtos]) => {
        const entry = entryById.get(slideId)!;
        return {
          slideId,
          slideTitle: this.slideTitle(entry.payload),
          staleReferences: dtos.map((dto) => ({
            entityId: dto.entityId,
            entityType: dto.entityType,
            capturedVersion: dto.capturedVersion ?? null,
            // stale implies a live source with a newer version.
            currentVersion: dto.currentVersion ?? 0,
            title: dto.title,
            digest: liveById.get(dto.entityId)?.digest ?? "",
          })),
          elementsJson: JSON.stringify(entry.payload.elements),
        };
      }),
    });
    const aiOutput = await this.runStructured(
      "presentation-refresh-proposals",
      systemPrompt,
      userPrompt,
      aiRefreshOutputSchema,
      4000,
    );

    const unknown = aiOutput.proposals.map((p) => p.slideId).filter((id) => !stale.has(id));
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Refresh proposals cite slides that are not stale: ${[...new Set(unknown)].join(", ")}`,
      );
    }

    const seen = new Set<string>();
    const proposals: RefreshProposalsResult["proposals"] = [];
    for (const proposal of aiOutput.proposals) {
      if (seen.has(proposal.slideId)) continue;
      seen.add(proposal.slideId);
      const entry = entryById.get(proposal.slideId)!;
      proposals.push({
        slideId: proposal.slideId,
        reason: proposal.reason,
        before: entry.payload.elements,
        after: proposal.elements,
        staleReferences: stale.get(proposal.slideId)!,
      });
    }
    return { proposals };
  }

  async applyRefresh(
    userId: string,
    deckId: string,
    input: ApplyRefreshInput,
  ): Promise<ApplyRefreshResult> {
    const deckRow = await this.loadDeck(deckId);
    const { role } = await this.authz.assertProjectAccess(userId, deckRow.projectId);
    this.authz.assertRole(role, "member", "apply living refresh proposals");

    const seen = new Set<string>();
    for (const item of input.accepted) {
      if (seen.has(item.slideId)) {
        throw new BadRequestException(`Duplicate slide in refresh: ${item.slideId}`);
      }
      seen.add(item.slideId);
    }

    const { entries, liveById } = await this.sweep(deckRow);
    const entryById = new Map(entries.map((e) => [e.row.id, e]));

    // Phase 1: validate every accepted slide before writing anything,
    // so a stale before-image never half-applies a refresh batch.
    const writes: Array<{ entry: SlideEntry; payload: SlidePayload }> = [];
    for (const item of input.accepted) {
      const entry = entryById.get(item.slideId);
      if (!entry) {
        throw new BadRequestException(`Unknown slide in deck: ${item.slideId}`);
      }
      const currentElements = slidePayloadSchema.parse(entry.payload).elements;
      const beforeElements = z.array(slideElementSchema).parse(item.before);
      if (JSON.stringify(currentElements) !== JSON.stringify(beforeElements)) {
        throw new ConflictException(
          `Slide ${item.slideId} changed since the proposal was generated; request fresh proposals`,
        );
      }
      const restamped = (entry.payload.references ?? []).map((ref) => {
        const live = liveById.get(ref.entityId);
        return live ? { ...ref, capturedVersion: live.version } : ref;
      });
      writes.push({
        entry,
        payload: slidePayloadSchema.parse({
          ...entry.payload,
          elements: item.elements,
          references: restamped,
        }),
      });
    }

    // Phase 2: version-checked writes, then one deck bump.
    for (const write of writes) {
      const result = await prisma.productEntity.updateMany({
        where: { id: write.entry.row.id, version: write.entry.row.version },
        data: {
          payloadJson: JSON.stringify(write.payload),
          version: { increment: 1 },
          updatedBy: userId,
          updatedAt: new Date(),
        },
      });
      if (result.count === 0) throw new ConflictException(SLIDE_CONFLICT);
    }

    const freshDeck = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;
    const deckPayload = presentationPayloadSchema.parse(presentationPayloadOf(freshDeck));
    const bumped = await prisma.productEntity.updateMany({
      where: { id: freshDeck.id, version: freshDeck.version },
      data: {
        payloadJson: JSON.stringify(deckPayload),
        version: { increment: 1 },
        updatedBy: userId,
        updatedAt: new Date(),
      },
    });
    if (bumped.count === 0) throw new ConflictException(DECK_CONFLICT);
    const finalDeck = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;

    const appliedSlideIds = writes.map((w) => w.entry.row.id);
    await prisma.presentationRevision.create({
      data: {
        presentationId: finalDeck.id,
        projectId: finalDeck.projectId,
        version: finalDeck.version,
        snapshotJson: JSON.stringify(snapshotOf(finalDeck)),
        changeReason: "living-refresh",
        actorId: userId,
      },
    });
    await prisma.auditEvent.create({
      data: {
        action: "presentation.updated",
        entity: "presentation",
        entityId: finalDeck.id,
        workspaceId: finalDeck.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({
          changeReason: "living-refresh",
          version: finalDeck.version,
          appliedSlideIds,
        }),
      },
    });

    return { appliedSlideIds, deckVersion: finalDeck.version };
  }

  private async runStructured<T>(
    label: string,
    systemPrompt: string,
    userPrompt: string,
    schema: StructuredSchema<T>,
    maxTokens: number,
  ): Promise<T> {
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[${label}] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let data: unknown;
      try {
        const result = await this.ai.generateStructured({
          maxTokens,
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content:
                feedback.length > 0
                  ? `${userPrompt}\n\nYour previous reply was invalid:\n${feedback.join("\n")}\nReturn corrected JSON only.`
                  : userPrompt,
            },
          ],
        });
        data = result.data;
      } catch (error) {
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${providerErrorCode(error)}). Return ONLY one compact JSON object matching the shape exactly, with arrays where the shape shows arrays.`,
        ];
        continue;
      }
      const parsed = schema.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      );
    }
    throw new BadRequestException(`${label} failed after repair rounds`);
  }
}
