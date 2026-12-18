import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Logger } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  researchLimitsSchema,
  parseJsonSafe,
  type AcquireResearchSourceRequestInput,
  type DiscoveredResearchSource,
  type ResearchSource,
} from "@onesource/shared";
import { WebResearchService } from "../agent/web-research.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { KnowledgeService } from "../knowledge/knowledge.service.js";
import { ResearchConnectorsService } from "./research-connectors.service.js";
import { toSourceDto, type SourceRow } from "./research.mappers.js";
import {
  canonicalizeUrl,
  deriveExcerpt,
  hashContent,
  normalizeSourceText,
  publisherFromUrl,
  snapshotMode,
} from "./source-text.js";

export interface AcquireResult {
  source: ResearchSource;
  deduplicated: boolean;
}

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity,
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

/**
 * Stage 3.5.6: source acquisition pipeline.
 * Discover -> validate URL/access policy -> guarded fetch -> metadata ->
 * sanitize/normalize -> hash -> dedupe -> store snapshot/excerpt -> index.
 * Failed fetches store metadata and status only; they never store or index
 * fabricated content.
 */
@Injectable()
export class ResearchAcquisitionService {
  private readonly logger = new Logger(ResearchAcquisitionService.name);

  constructor(
    @Inject(WebResearchService) private readonly web: WebResearchService,
    @Inject(KnowledgeService) private readonly knowledge: KnowledgeService,
    @Inject(ResearchConnectorsService) private readonly connectors: ResearchConnectorsService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  private async loadSession(userId: string, sessionId: string, write: boolean) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    if (write) this.authz.assertRole(role, "member", "capture research sources");
    return { session, project };
  }

  private async assertSourceLimit(session: { id: string; limitsJson: string }): Promise<void> {
    const limits = researchLimitsSchema.parse(
      parseJsonSafe<Record<string, unknown>>(session.limitsJson, {}),
    );
    const count = await prisma.researchSource.count({ where: { sessionId: session.id } });
    if (count >= limits.maxSources) {
      throw new BadRequestException(`Source limit reached (${limits.maxSources}).`);
    }
  }

  private async nextVersion(sessionId: string, canonicalUrl: string): Promise<number> {
    const latest = await prisma.researchSource.findFirst({
      where: { sessionId, canonicalUrl },
      orderBy: { sourceVersion: "desc" },
      select: { sourceVersion: true },
    });
    return (latest?.sourceVersion ?? 0) + 1;
  }

  /** Discover candidate URLs through the configured web-search connector. */
  async discover(
    userId: string,
    sessionId: string,
    query: string,
    limit: number,
  ): Promise<DiscoveredResearchSource[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const found = await this.connectors.search(userId, "web-search", query, limit);
    const existing = await prisma.researchSource.findMany({
      where: { sessionId: session.id },
      select: { canonicalUrl: true, url: true, originalUrl: true },
    });
    const captured = new Set<string>();
    for (const row of existing) {
      for (const value of [row.canonicalUrl, row.url, row.originalUrl]) {
        if (value) captured.add(canonicalizeUrl(value));
      }
    }
    return found.results.map((item) => {
      const canonicalUrl = canonicalizeUrl(item.url);
      return {
        title: item.title,
        url: item.url,
        snippet: item.snippet,
        retrievedAt: item.retrievedAt,
        canonicalUrl,
        alreadyCaptured: captured.has(canonicalUrl),
      };
    });
  }

  /** Fetch, extract, normalize, hash, dedupe, store, and index one URL source. */
  async acquireUrl(
    userId: string,
    sessionId: string,
    input: AcquireResearchSourceRequestInput & { trust?: ResearchSource["trust"] },
  ): Promise<AcquireResult> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    await this.assertSourceLimit(session);

    // Step 1: URL and access-policy validation. Policy failures throw 400 and
    // create no source row (the URL is refused, not captured).
    const originalUrl = input.url.trim();
    let safeUrl: URL;
    try {
      safeUrl = await this.web.assertUrlSafe(originalUrl);
    } catch (error) {
      throw error;
    }
    const robotsAllowed = await this.web.checkRobots(safeUrl.toString());
    if (!robotsAllowed) {
      throw new BadRequestException({
        code: "SOURCE_ROBOTS_DISALLOWED",
        message: "The site's robots.txt does not allow automated retrieval of this URL.",
      });
    }

    const trust = input.trust ?? "UNVERIFIED";
    const canonicalOriginal = canonicalizeUrl(safeUrl.toString());

    // Step 2: guarded fetch. Failure is recorded honestly with no content.
    let page: Awaited<ReturnType<WebResearchService["fetchPage"]>> | null = null;
    let failureStatus: "FAILED" | "BLOCKED" = "FAILED";
    let failureReason = "fetch failed";
    try {
      page = await this.web.fetchPage(userId, safeUrl.toString());
    } catch (error) {
      const message = error instanceof Error ? error.message : "fetch failed";
      if (/got 40[123]\b/.test(message)) {
        failureStatus = "BLOCKED";
        failureReason = "site refused access (authentication or paywall)";
      } else if (error instanceof HttpException) {
        failureReason = "fetch failed";
      }
      this.logger.warn(
        `source acquisition failed url-host=${safeUrl.hostname} status=${failureStatus} reason=${failureReason}`,
      );
    }

    if (!page) {
      const version = await this.nextVersion(session.id, canonicalOriginal);
      const failed = await prisma.researchSource.create({
        data: {
          sessionId: session.id,
          kind: "EXTERNAL_URL",
          url: safeUrl.toString(),
          originalUrl,
          canonicalUrl: canonicalOriginal,
          title: input.title ?? safeUrl.hostname,
          publisher: publisherFromUrl(safeUrl.toString()),
          contentType: null,
          extractionStatus: failureStatus,
          sourceVersion: version,
          contentHash: hashContent(""),
          trust,
          excerpt: null,
          snapshot: null,
          knowledgeChunkCount: 0,
          injectionFlagsJson: "[]",
          createdBy: userId,
        },
      });
      await writeAudit(
        userId,
        "research.source.acquisition_failed",
        "research_source",
        failed.id,
        project.workspaceId,
        { sessionId: session.id, host: safeUrl.hostname, extractionStatus: failureStatus },
      );
      return { source: toSourceDto(failed as unknown as SourceRow), deduplicated: false };
    }

    // Step 3: normalize text, hash, and dedupe within the session.
    const normalized = normalizeSourceText(page.text ?? "");
    const contentHash = hashContent(normalized);
    if (normalized.length > 0) {
      const existing = await prisma.researchSource.findFirst({
        where: {
          sessionId: session.id,
          contentHash,
          extractionStatus: { in: ["EXTRACTED", "TRUNCATED"] },
        },
      });
      if (existing) {
        return { source: toSourceDto(existing as unknown as SourceRow), deduplicated: true };
      }
    }

    const finalUrl = page.url;
    const canonicalCandidate =
      page.canonicalUrl && /^https:\/\//i.test(page.canonicalUrl) ? page.canonicalUrl : finalUrl;
    const canonicalUrl = canonicalizeUrl(canonicalCandidate);
    const title = (input.title?.trim() || page.title || safeUrl.hostname).slice(0, 300);
    const extractionStatus = page.truncated ? "TRUNCATED" : "EXTRACTED";
    const excerpt = deriveExcerpt(normalized);
    const snapshot =
      snapshotMode() === "snapshot" && normalized.length > 0 ? normalized.slice(0, 20_000) : null;

    // Step 4: index the normalized content (knowledge base, keyword searchable).
    let chunkCount = 0;
    if (normalized.length > 0) {
      try {
        const ingested = await this.knowledge.ingest(userId, project.id, {
          sourceKind: "TEXT",
          title: title.slice(0, 300),
          text: normalized.slice(0, 200_000),
        });
        chunkCount = ingested.chunkCount;
      } catch (error) {
        this.logger.warn(
          `source indexing skipped source-host=${safeUrl.hostname} reason=${
            error instanceof Error ? error.message.slice(0, 120) : "ingest failed"
          }`,
        );
      }
    }

    const version = await this.nextVersion(session.id, canonicalUrl);
    let publishedAt: Date | null = null;
    if (page.publishedAt) {
      const parsed = new Date(page.publishedAt);
      if (!Number.isNaN(parsed.getTime())) publishedAt = parsed;
    }
    const created = await prisma.researchSource.create({
      data: {
        sessionId: session.id,
        kind: "EXTERNAL_URL",
        url: finalUrl,
        originalUrl,
        canonicalUrl,
        title,
        publisher: page.siteName ?? publisherFromUrl(finalUrl),
        author: page.author ?? null,
        publishedAt,
        contentType: page.contentType ?? "unknown",
        extractionStatus,
        sourceVersion: version,
        contentHash,
        trust,
        excerpt,
        snapshot,
        knowledgeChunkCount: chunkCount,
        injectionFlagsJson: JSON.stringify(page.injectionFlags ?? []),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.source.captured",
      "research_source",
      created.id,
      project.workspaceId,
      {
        sessionId: session.id,
        host: publisherFromUrl(finalUrl),
        extractionStatus,
        sourceVersion: version,
        chunkCount,
        contentHashPrefix: contentHash.slice(0, 12),
        injectionFlagCount: page.injectionFlags?.length ?? 0,
      },
    );
    return { source: toSourceDto(created as unknown as SourceRow), deduplicated: false };
  }
}
