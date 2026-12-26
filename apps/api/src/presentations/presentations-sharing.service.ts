import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CreatePresentationShareInput,
  PresentationPublicBundle,
  PresentationShareCreated,
  PresentationShareDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import { PresentationsVisualsService } from "./presentations-visuals.service.js";

/**
 * Stage 3.13.21: presentation share links + public bundle.
 *
 * Mirrors RoadmapShare: 32-byte random tokens, SHA-256 hashes at
 * rest, optional expiry, soft revoke. The public bundle is
 * served without auth (the token is the credential; invalid,
 * revoked, and expired links all answer a uniform 404) and
 * excludes speaker notes. Writes audit
 * `presentation.share.created` / `.revoked`.
 */

const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

interface ShareRow {
  id: string;
  presentationId: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function shareStatus(row: ShareRow, now = new Date()): PresentationShareDto["status"] {
  if (row.revokedAt) return "REVOKED";
  if (row.expiresAt && row.expiresAt <= now) return "EXPIRED";
  return "ACTIVE";
}

function toDto(row: ShareRow): PresentationShareDto {
  return {
    id: row.id,
    presentationId: row.presentationId,
    status: shareStatus(row),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class PresentationsSharingService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(PresentationsVisualsService)
    private readonly visuals: PresentationsVisualsService,
  ) {}

  private async loadDeck(deckId: string, userId: string, write: boolean) {
    const row = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!row) throw new NotFoundException("Presentation not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "share presentations");
    return row;
  }

  private async audit(
    deckRow: PresentationEntityRow,
    actorId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await prisma.auditEvent.create({
      data: {
        action,
        entity: "presentation",
        entityId: deckRow.id,
        workspaceId: deckRow.workspaceId,
        actorId,
        metadata: JSON.stringify(metadata),
      },
    });
  }

  async createShare(
    userId: string,
    deckId: string,
    input: CreatePresentationShareInput,
  ): Promise<PresentationShareCreated> {
    const deckRow = await this.loadDeck(deckId, userId, true);
    const token = randomBytes(32).toString("base64url");
    const expiresAt =
      input.expiresInDays === undefined
        ? null
        : new Date(Date.now() + input.expiresInDays * 86_400_000);
    const row = await prisma.presentationShare.create({
      data: {
        presentationId: deckId,
        projectId: deckRow.projectId,
        tokenHash: hashToken(token),
        expiresAt,
        createdById: userId,
      },
    });
    await this.audit(deckRow, userId, "presentation.share.created", {
      shareId: row.id,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    });
    return {
      id: row.id,
      presentationId: deckId,
      token,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listShares(userId: string, deckId: string): Promise<PresentationShareDto[]> {
    await this.loadDeck(deckId, userId, false);
    const rows = (await prisma.presentationShare.findMany({
      where: { presentationId: deckId },
      orderBy: { createdAt: "desc" },
      take: 100,
    })) as unknown as ShareRow[];
    return rows.map(toDto);
  }

  async revokeShare(
    userId: string,
    deckId: string,
    shareId: string,
  ): Promise<PresentationShareDto> {
    const deckRow = await this.loadDeck(deckId, userId, true);
    const existing = await prisma.presentationShare.findFirst({
      where: { id: shareId, presentationId: deckId },
    });
    if (!existing) throw new NotFoundException("Presentation share not found");
    if (existing.revokedAt) return toDto(existing as unknown as ShareRow);
    const updated = await prisma.presentationShare.update({
      where: { id: shareId },
      data: { revokedAt: new Date() },
    });
    await this.audit(deckRow, userId, "presentation.share.revoked", { shareId });
    return toDto(updated as unknown as ShareRow);
  }

  /** Unauthenticated read: uniform 404 for invalid/revoked/expired tokens. */
  async getPublicBundle(token: string): Promise<PresentationPublicBundle> {
    const notFound = (): never => {
      throw new NotFoundException("Share link not found");
    };
    if (!token || token.length > 500) notFound();
    const share = await prisma.presentationShare.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!share || share.revokedAt) notFound();
    const active = share as NonNullable<typeof share>;
    if (active.expiresAt && active.expiresAt <= new Date()) notFound();

    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: active.presentationId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) notFound();
    const deck = deckRow as PresentationEntityRow;
    const deckPayload = presentationPayloadOf(deck);

    const slideRows = (await prisma.productEntity.findMany({
      where: { id: { in: deckPayload.slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];
    const byId = new Map(slideRows.map((r) => [r.id, r]));

    const slides: PresentationPublicBundle["slides"] = [];
    for (let i = 0; i < deckPayload.slideIds.length; i++) {
      const slideId = deckPayload.slideIds[i]!;
      const row = byId.get(slideId);
      if (!row) continue;
      const payload = slidePayloadOf(row);
      slides.push({
        id: row.id,
        order: i,
        layoutId: payload.layoutId ?? null,
        elements: payload.elements,
        visuals: await this.visuals.resolveVisualsForSlide(deck.projectId, payload),
      });
    }

    return {
      deck: {
        id: deck.id,
        title: deck.title,
        status: deckPayload.lifecycleStatus,
        themeId: deckPayload.themeId ?? null,
        themeOverrides: deckPayload.themeOverrides ?? null,
      },
      slides,
      generatedAt: new Date().toISOString(),
    };
  }
}
