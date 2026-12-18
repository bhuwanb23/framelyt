import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  opportunityReportSchema,
  parseJsonSafe,
  type LinkFindingRequestInput,
  type LinkFindingResponse,
  type ResearchFinding,
  type SaveFindingsToBrainResponse,
} from "@onesource/shared";
import { ProductBrainService } from "../../product-brain/product-brain.service.js";
import { RelationshipsService } from "../../relationships/relationships.service.js";
import { AuthorizationService } from "../../common/authorization.service.js";
import { toFindingDto, type FindingRow } from "../research.mappers.js";
import { findDedupeMatch, normalizeBrainTitle } from "./brain-dedupe.js";

/**
 * 3.5.17 Product Brain integration.
 *
 * Approved findings become DRAFT INSIGHT entities with full provenance:
 * every evidence source is attached as a Brain source reference, duplicates
 * (same normalized statement) resolve to the existing entity instead of a
 * second copy, and findings can link back from REQUIREMENT/DECISION entities.
 * Nothing here creates an approved DECISION — that stays a human Brain act.
 */

type SessionRow = {
  id: string;
  workspaceId: string;
  projectId: string;
  title: string;
  capability: string;
};

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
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
      entity: "research_finding",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class FindingBrainService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ProductBrainService) private readonly brain: ProductBrainService,
    @Inject(RelationshipsService) private readonly relationships: RelationshipsService,
  ) {}

  private async loadSessionForWrite(userId: string, sessionId: string) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    this.authz.assertRole(role, "member", "modify research sessions");
    return { session: session as SessionRow, project };
  }

  private async attachEvidenceSources(
    userId: string,
    entityId: string,
    findingId: string,
  ): Promise<number> {
    const evidence = await prisma.researchEvidence.findMany({
      where: { findingId },
      include: {
        source: { select: { title: true, url: true, trust: true, excerpt: true } },
        claim: { select: { quote: true, text: true } },
      },
    });
    if (evidence.length === 0) return 0;
    const existing = await this.brain.listSources(userId, entityId).catch(() => []);
    const attachedLocations = new Set(existing.map((r) => r.sourceLocation));
    let attached = 0;
    for (const e of evidence) {
      const location = e.source.url ? `${e.source.title} (${e.source.url})` : e.source.title;
      if (attachedLocations.has(location)) continue;
      const excerpt = e.excerpt ?? e.claim?.quote ?? e.source.excerpt ?? undefined;
      const verificationStatus =
        e.source.trust !== "UNVERIFIED" && excerpt && excerpt.trim().length > 0
          ? ("SUPPORTED" as const)
          : ("UNVERIFIED" as const);
      await this.brain.attachSource(userId, entityId, {
        sourceLocation: truncate(location, 300),
        excerpt: excerpt ? truncate(excerpt, 4000) : undefined,
        verificationStatus,
      });
      attached++;
    }
    return attached;
  }

  /** Save one finding (moved from ResearchService.saveFindingToBrain in 3.5.17, plus dedupe/provenance). */
  async saveFinding(
    userId: string,
    sessionId: string,
    findingId: string,
  ): Promise<ResearchFinding> {
    const saved = await this.saveOne(userId, sessionId, findingId, null);
    const row = await prisma.researchFinding.findUnique({
      where: { id: findingId },
      include: { evidence: { select: { sourceId: true, claimId: true, excerpt: true } } },
    });
    if (!row) throw new NotFoundException("Finding not found");
    void saved;
    return toFindingDto(row as unknown as FindingRow);
  }

  private async saveOne(
    userId: string,
    sessionId: string,
    findingId: string,
    supersedesEntityId: string | null,
  ): Promise<{ entityId: string; outcome: "CREATED" | "EXISTING" }> {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const finding = await prisma.researchFinding.findUnique({
      where: { id: findingId },
      include: {
        evidence: {
          include: {
            source: { select: { title: true, url: true, trust: true, excerpt: true } },
            claim: { select: { quote: true } },
          },
        },
      },
    });
    if (!finding || finding.sessionId !== session.id) {
      throw new NotFoundException("Finding not found");
    }
    if (finding.brainEntityId) {
      return { entityId: finding.brainEntityId, outcome: "EXISTING" };
    }

    const title = truncate(finding.statement, 140);
    const existingInsights = await this.brain.listEntities(userId, session.projectId, {
      type: "INSIGHT",
    });
    const dupId = findDedupeMatch(title, existingInsights);
    if (dupId) {
      await this.attachEvidenceSources(userId, dupId, finding.id);
      await prisma.researchFinding.update({
        where: { id: finding.id },
        data: { brainEntityId: dupId },
      });
      await writeAudit(userId, "research.finding.saved_to_brain", finding.id, project.workspaceId, {
        sessionId: session.id,
        entityId: dupId,
        outcome: "EXISTING_DEDUPE",
      });
      return { entityId: dupId, outcome: "EXISTING" };
    }

    const sourceLines = finding.evidence.map((e) => {
      const quote = e.excerpt ?? e.claim?.quote ?? null;
      return `- ${e.source.title}${e.source.url ? ` (${e.source.url})` : ""}${quote ? ` — "${truncate(quote, 200)}"` : ""}`;
    });
    const evidenceSummary = truncate(
      [
        finding.statement,
        finding.notes ? `Notes: ${finding.notes}` : "",
        `From research session "${session.title}" (${session.capability}, status ${finding.status}).`,
        sourceLines.length > 0 ? `Sources:\n${sourceLines.join("\n")}` : "No sources linked.",
      ]
        .filter((p) => p.length > 0)
        .join("\n\n"),
      4000,
    );
    const entity = await this.brain.createEntity(userId, session.projectId, {
      type: "INSIGHT",
      title,
      status: "DRAFT",
      payload: { evidenceSummary },
    });
    const attached = await this.attachEvidenceSources(userId, entity.id, finding.id);

    const noteExtra = supersedesEntityId
      ? `Supersedes Brain entity ${supersedesEntityId} (recorded 3.5.17; INSIGHT->INSIGHT SUPERSEDES edges are not allowed by Brain rules).`
      : null;
    await prisma.researchFinding.update({
      where: { id: finding.id },
      data: {
        brainEntityId: entity.id,
        ...(noteExtra
          ? { notes: `${finding.notes ?? ""} ${noteExtra}`.trim().slice(0, 2000) }
          : {}),
      },
    });
    await writeAudit(userId, "research.finding.saved_to_brain", finding.id, project.workspaceId, {
      sessionId: session.id,
      entityId: entity.id,
      outcome: "CREATED",
      attachedSources: attached,
      supersedesEntityId,
    });
    return { entityId: entity.id, outcome: "CREATED" };
  }

  async saveFindingsToBrain(
    userId: string,
    sessionId: string,
    findingIds: string[],
    supersedesEntityId?: string,
  ): Promise<SaveFindingsToBrainResponse> {
    const saved: SaveFindingsToBrainResponse["saved"] = [];
    for (const findingId of findingIds) {
      const result = await this.saveOne(userId, sessionId, findingId, supersedesEntityId ?? null);
      saved.push({ findingId, entityId: result.entityId, outcome: result.outcome });
    }
    return { saved };
  }

  async linkFinding(
    userId: string,
    sessionId: string,
    findingId: string,
    input: LinkFindingRequestInput,
  ): Promise<LinkFindingResponse> {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const saved = await this.saveOne(userId, sessionId, findingId, null);
    const findingRow = await prisma.researchFinding.findUnique({
      where: { id: findingId },
      include: { evidence: { select: { sourceId: true, claimId: true, excerpt: true } } },
    });
    if (!findingRow || findingRow.sessionId !== session.id) {
      throw new NotFoundException("Finding not found");
    }
    const target = await prisma.productEntity.findUnique({ where: { id: input.targetEntityId } });
    if (
      !target ||
      target.projectId !== session.projectId ||
      target.workspaceId !== session.workspaceId
    ) {
      throw new NotFoundException("Target entity not found in this project");
    }
    if (target.type !== input.kind) {
      throw new BadRequestException(`Target entity is ${target.type}, not ${input.kind}.`);
    }
    let relationshipId: string | null = null;
    let alreadyLinked = false;
    try {
      const rel = await this.relationships.createRelationship(userId, target.id, {
        targetId: saved.entityId,
        type: "DERIVED_FROM",
        verificationStatus: "UNVERIFIED",
        explanation: `Informed by research finding ${findingId} from session ${session.id}.`,
      });
      relationshipId = rel.id;
    } catch (err) {
      // Only a true duplicate link is idempotent; rule violations surface.
      if (err instanceof ConflictException) {
        alreadyLinked = true;
      } else {
        throw err;
      }
    }
    await writeAudit(userId, "research.finding.linked", findingId, project.workspaceId, {
      sessionId: session.id,
      entityId: saved.entityId,
      targetEntityId: target.id,
      targetType: input.kind,
      alreadyLinked,
    });
    return {
      finding: toFindingDto(findingRow as unknown as FindingRow),
      relationshipId,
      alreadyLinked,
    };
  }

  /** Import the latest opportunity analysis snapshot as DRAFT OPPORTUNITY entities (deduped by title). */
  async importOpportunities(userId: string, sessionId: string) {
    const { session, project } = await this.loadSessionForWrite(userId, sessionId);
    const row = await prisma.researchAnalysis.findFirst({
      where: { sessionId: session.id, kind: "OPPORTUNITY" },
      orderBy: { createdAt: "desc" },
    });
    if (!row)
      throw new BadRequestException(
        "No opportunity analysis snapshot exists for this session yet.",
      );
    const parsed = opportunityReportSchema.safeParse(parseJsonSafe(row.reportJson, null));
    if (!parsed.success) {
      throw new BadRequestException(
        "Latest opportunity analysis is invalid. Nothing was imported.",
      );
    }
    const existing = await this.brain.listEntities(userId, session.projectId, {
      type: "OPPORTUNITY",
    });
    const created: { title: string; entityId: string; outcome: "CREATED" | "EXISTING" }[] = [];
    for (const opp of parsed.data.opportunities) {
      const dup = findDedupeMatch(opp.title, existing);
      if (dup) {
        created.push({ title: opp.title, entityId: dup, outcome: "EXISTING" });
        continue;
      }
      const entity = await this.brain.createEntity(userId, session.projectId, {
        type: "OPPORTUNITY",
        title: truncate(opp.title, 140),
        status: "DRAFT",
        payload: {
          problem: truncate(opp.problem, 2000),
          upside:
            truncate(
              [opp.solutionDirection, opp.differentiationHypothesis].filter(Boolean).join(" "),
              2000,
            ) || undefined,
        },
      });
      existing.push(entity);
      created.push({ title: opp.title, entityId: entity.id, outcome: "CREATED" });
    }
    await writeAudit(
      userId,
      "research.opportunities.imported_to_brain",
      session.id,
      project.workspaceId,
      {
        sessionId: session.id,
        count: created.length,
        createdCount: created.filter((c) => c.outcome === "CREATED").length,
      },
    );
    return { created };
  }
}

export { normalizeBrainTitle };
