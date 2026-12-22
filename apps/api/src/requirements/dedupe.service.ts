import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import type {
  DedupeKind,
  DedupePair,
  DedupeScan,
  RequirementDto,
  ResolvePairInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RequirementsAiService } from "./requirements-ai.service.js";
import { RequirementsService } from "./requirements.service.js";

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "to",
  "of",
  "in",
  "on",
  "for",
  "with",
  "is",
  "are",
  "be",
  "can",
  "must",
  "should",
  "will",
  "user",
  "users",
  "system",
  "application",
  "app",
  "when",
  "after",
  "before",
  "this",
  "that",
  "it",
  "as",
  "at",
  "by",
]);

export function tokenize(text: string): Set<string> {
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(tokens.filter((t) => t.length >= 4 && !STOPWORDS.has(t)));
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

function wordSet(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
}

const OBLIGATION = new Set(["must", "required", "shall", "always", "only"]);
const NEGATION = new Set(["without", "never", "immediately", "optional", "unnecessary"]);

/** Deterministic pre-classification; null lets the AI verdict stand. */
export function presetKind(a: RequirementDto, b: RequirementDto): DedupeKind | null {
  const normalize = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");
  if (normalize(a.title) === normalize(b.title)) return "DUPLICATE";
  const aWords = wordSet(a.description);
  const bWords = wordSet(b.description);
  const aObligates = [...OBLIGATION].some((w) => aWords.has(w));
  const bObligates = [...OBLIGATION].some((w) => bWords.has(w));
  const aNegates = [...NEGATION].some((w) => aWords.has(w));
  const bNegates = [...NEGATION].some((w) => bWords.has(w));
  if ((aObligates && bNegates) || (bObligates && aNegates)) return "CONFLICT";
  return null;
}

export interface CandidatePair {
  a: RequirementDto;
  b: RequirementDto;
  similarity: number;
}

export function candidatePairs(reqs: RequirementDto[], cap = 20): CandidatePair[] {
  const prepared = reqs.map((r) => ({
    req: r,
    titleTokens: tokenize(r.title),
    allTokens: tokenize(`${r.title} ${r.description}`),
  }));
  const out: CandidatePair[] = [];
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const a = prepared[i]!;
      const b = prepared[j]!;
      const titleSim = jaccard(a.titleTokens, b.titleTokens);
      const allSim = jaccard(a.allTokens, b.allTokens);
      let sharedSignificant = 0;
      for (const t of a.allTokens) if (b.allTokens.has(t) && t.length >= 5) sharedSignificant++;
      const isCandidate = titleSim >= 0.5 || allSim >= 0.3 || sharedSignificant >= 3;
      if (!isCandidate) continue;
      out.push({
        a: a.req,
        b: b.req,
        similarity: Math.round(Math.max(titleSim, allSim) * 100) / 100,
      });
    }
  }
  out.sort((x, y) => y.similarity - x.similarity);
  return out.slice(0, cap);
}

/** Order-independent key for an unordered pair of requirement ids. */
export function pairKey(x: string, y: string): string {
  return x < y ? `${x}|${y}` : `${y}|${x}`;
}

/**
 * Deterministic-preset pairs over ALL pairs (3.8.22 golden-dataset fix):
 * identical titles and obligation/negation clashes are certain findings,
 * so they must surface even when fuzzy near-matches crowd them out of the
 * capped AI candidate list. Same candidacy bar as candidatePairs
 * (titleSim ≥ 0.5 or allSim ≥ 0.3), but no cap and no AI cost.
 */
export function presetPairs(reqs: RequirementDto[]): CandidatePair[] {
  const prepared = reqs.map((r) => ({
    req: r,
    titleTokens: tokenize(r.title),
    allTokens: tokenize(`${r.title} ${r.description}`),
  }));
  const out: CandidatePair[] = [];
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const a = prepared[i]!;
      const b = prepared[j]!;
      if (presetKind(a.req, b.req) === null) continue;
      const titleSim = jaccard(a.titleTokens, b.titleTokens);
      const allSim = jaccard(a.allTokens, b.allTokens);
      if (!(titleSim >= 0.5 || allSim >= 0.3)) continue;
      out.push({
        a: a.req,
        b: b.req,
        similarity: Math.round(Math.max(titleSim, allSim) * 100) / 100,
      });
    }
  }
  return out;
}

interface StoredScan {
  pairs: DedupePair[];
}

function toScanDto(row: {
  id: string;
  resultJson: string;
  createdById: string;
  createdAt: Date;
}): DedupeScan {
  const stored = JSON.parse(row.resultJson) as StoredScan;
  return {
    id: row.id,
    pairs: stored.pairs,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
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
      entity: "requirement",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

/** Stage 3.8.10 duplicate & conflict detection service. */
@Injectable()
export class DedupeService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
    @Inject(RequirementsAiService) private readonly ai: RequirementsAiService,
  ) {}

  private async loadLatestScan(projectId: string) {
    return prisma.requirementAnalysis.findFirst({
      where: { projectId, kind: "DEDUPE" },
      orderBy: { createdAt: "desc" },
    });
  }

  async runDedupeScan(userId: string, projectId: string): Promise<DedupeScan> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "run duplicate detection");
    const all = await this.requirements.listRequirements(userId, projectId, {});
    const scoped = all.slice(-200);
    const candidates = candidatePairs(scoped);
    // Certain (preset) findings always surface, even past the AI cap.
    const candidateKeys = new Set(candidates.map((c) => pairKey(c.a.id, c.b.id)));
    const presetExtras = presetPairs(scoped).filter(
      (c) => !candidateKeys.has(pairKey(c.a.id, c.b.id)),
    );
    const labelled = candidates.map((c, i) => ({ ...c, label: `P${i + 1}` }));

    const verdicts = new Map<
      string,
      { kind: DedupeKind; confidence: number; explanation: string }
    >();
    if (labelled.length > 0) {
      const out = await this.ai.dedupeCompare(
        labelled.map((c) => ({ label: c.label, a: c.a, b: c.b })),
      );
      for (const v of out.verdicts) {
        verdicts.set(v.pair, {
          kind: v.kind,
          confidence: v.confidence,
          explanation: v.explanation,
        });
      }
    }

    const pairs: DedupePair[] = labelled.map((c) => {
      const preset = presetKind(c.a, c.b);
      const verdict = verdicts.get(c.label);
      return {
        id: randomUUID(),
        aId: c.a.id,
        bId: c.b.id,
        aKey: c.a.key,
        bKey: c.b.key,
        aTitle: c.a.title,
        bTitle: c.b.title,
        similarity: c.similarity,
        kind: preset ?? verdict?.kind ?? "RELATED",
        confidence: preset ? 1 : (verdict?.confidence ?? 0.5),
        explanation:
          preset === "DUPLICATE"
            ? "Identical normalized titles (deterministic)."
            : preset === "CONFLICT"
              ? "One statement obligates what the other negates (deterministic heuristic)."
              : (verdict?.explanation ?? "Overlapping wording; needs human review."),
        resolution: "PENDING",
        mergedIntoId: null,
      };
    });
    for (const c of presetExtras) {
      const preset = presetKind(c.a, c.b);
      if (preset === null) continue;
      pairs.push({
        id: randomUUID(),
        aId: c.a.id,
        bId: c.b.id,
        aKey: c.a.key,
        bKey: c.b.key,
        aTitle: c.a.title,
        bTitle: c.b.title,
        similarity: c.similarity,
        kind: preset,
        confidence: 1,
        explanation:
          preset === "DUPLICATE"
            ? "Identical normalized titles (deterministic)."
            : "One statement obligates what the other negates (deterministic heuristic).",
        resolution: "PENDING",
        mergedIntoId: null,
      });
    }
    pairs.sort((x, y) => y.similarity - x.similarity);

    const row = await prisma.requirementAnalysis.create({
      data: {
        entityId: null,
        projectId,
        kind: "DEDUPE",
        resultJson: JSON.stringify({ pairs } satisfies StoredScan),
        createdById: userId,
      },
    });
    return toScanDto(row);
  }

  async getLatestScan(userId: string, projectId: string): Promise<DedupeScan | null> {
    await this.authz.assertProjectAccess(userId, projectId);
    const row = await this.loadLatestScan(projectId);
    return row ? toScanDto(row) : null;
  }

  /**
   * Human-controlled resolution (3.8.10). MERGED copies the loser's criteria
   * into the earlier requirement, archives the loser, and stamps a
   * SUPERSEDES relationship — copy-forward, nothing rewritten in place
   * beyond the documented merge.
   */
  async resolvePair(
    userId: string,
    projectId: string,
    pairId: string,
    input: ResolvePairInput,
  ): Promise<DedupeScan> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "resolve duplicate pairs");
    const row = await this.loadLatestScan(projectId);
    if (!row) throw new NotFoundException("No dedupe scan found. Run a scan first.");
    const stored = JSON.parse(row.resultJson) as StoredScan;
    const pair = stored.pairs.find((p) => p.id === pairId);
    if (!pair) throw new NotFoundException("Dedupe pair not found in the latest scan");

    if (input.resolution === "MERGED") {
      const [dtoA, dtoB] = await Promise.all([
        this.requirements.getRequirement(userId, pair.aId),
        this.requirements.getRequirement(userId, pair.bId),
      ]);
      const winner = dtoA.createdAt <= dtoB.createdAt ? dtoA : dtoB;
      const loser = winner.id === dtoA.id ? dtoB : dtoA;
      const normalize = (t: string) => t.trim().toLowerCase();
      const winnerTexts = new Set(winner.acceptanceCriteria.map((c) => normalize(c.text)));
      const extra = loser.acceptanceCriteria.filter((c) => !winnerTexts.has(normalize(c.text)));
      if (extra.length > 0) {
        await this.requirements.updateRequirement(userId, winner.id, {
          acceptanceCriteria: [...winner.acceptanceCriteria, ...extra],
          changeReason: `Merged duplicate ${loser.key} (3.8.10)`,
          expectedVersion: winner.version,
        });
      }
      await this.requirements.updateRequirement(userId, loser.id, {
        lifecycle: "ARCHIVED",
        changeReason: `Merged into ${winner.key} (3.8.10)`,
        expectedVersion: loser.version,
      });
      await prisma.relationship
        .create({
          data: {
            sourceId: winner.id,
            targetId: loser.id,
            type: "SUPERSEDES",
            explanation: `Merged duplicate pair ${pair.aKey}/${pair.bKey}`,
            createdBy: userId,
          },
        })
        .catch(() => undefined);
      pair.mergedIntoId = winner.id;
      await writeAudit(userId, "requirement.duplicate_merged", winner.id, project.workspaceId, {
        loserId: loser.id,
        loserKey: loser.key,
      });
    }

    pair.resolution = input.resolution;
    if (input.rationale) {
      pair.explanation = `${pair.explanation} [Resolution: ${input.rationale}]`;
    }
    const updated = await prisma.requirementAnalysis.update({
      where: { id: row.id },
      data: { resultJson: JSON.stringify(stored) },
    });
    return toScanDto(updated);
  }
}
