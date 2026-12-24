import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  aiClassificationSchema,
  detectChange,
  isQueueWorthy,
  type AiClassification,
  type ChangeDetectionDto,
  type ConfirmDetectionInput,
  type DismissDetectionInput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { delimitUntrusted, UNTRUSTED_DATA_GUIDANCE } from "./decisions-prompt.js";

/**
 * Stage 3.11.13 change detection: deterministic scan over recorded
 * DecisionRevision snapshot pairs → review queue. AI classification
 * is a stored suggestion only; the deterministic verdict stands
 * until a reviewer confirms/overrides or dismisses it.
 */

const CLASSIFY_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "materiality": "COSMETIC | MINOR | MATERIAL | CRITICAL",
  "category": "SCOPE | REQUIREMENT | PRIORITY | SCHEDULE | RESOURCE | TECHNICAL_DECISION | PRODUCT_STRATEGY | EVIDENCE | DEPENDENCY | null",
  "note": "one-sentence justification grounded only in the recorded diff"
}
Rules: judge only the recorded field changes provided. COSMETIC = formatting/wording without meaning change. MATERIAL = approved scope, behavior, dependencies, or commitments affected. CRITICAL = major commitments, security, compliance, or release feasibility. This is a suggestion for human review.`;

interface StructuredSchema<T> {
  safeParse(data: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: Array<{ path: Array<string | number>; message: string }> };
      };
}

type ChangeDetectionRow = {
  id: string;
  projectId: string;
  entityType: string | null;
  entityId: string | null;
  materiality: string;
  category: string | null;
  fieldChangesJson: string;
  relationshipDeltaJson: string;
  reasonsJson: string;
  aiClassificationJson: string | null;
  status: string;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function parseJsonArray(raw: string): unknown[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Recorded snapshots are `{ title, version, payload }` (see
 * decisions.mappers snapshotOf). Diff the effective entity state:
 * payload fields lifted to top level, volatile `version` excluded —
 * otherwise every revision pair looks changed.
 */
function effectiveSnapshot(raw: Record<string, unknown>): Record<string, unknown> {
  const payload = parseJsonObject(JSON.stringify(raw.payload ?? {}));
  const effective: Record<string, unknown> = { ...payload };
  if (typeof raw.title === "string") effective.title = raw.title;
  delete effective.version;
  return effective;
}

function brief(value: unknown): string {
  const s = typeof value === "string" ? value : JSON.stringify(value ?? null);
  return s.length > 300 ? `${s.slice(0, 300)}…` : s;
}

@Injectable()
export class DecisionsDetectionService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  private mapDetection(row: ChangeDetectionRow): ChangeDetectionDto {
    return {
      id: row.id,
      projectId: row.projectId,
      entityType: row.entityType,
      entityId: row.entityId,
      materiality: row.materiality as ChangeDetectionDto["materiality"],
      category: (row.category ?? null) as ChangeDetectionDto["category"],
      fieldChanges: parseJsonArray(row.fieldChangesJson) as ChangeDetectionDto["fieldChanges"],
      relationshipDelta: parseJsonObject(
        row.relationshipDeltaJson,
      ) as unknown as ChangeDetectionDto["relationshipDelta"],
      aiClassification: row.aiClassificationJson
        ? (parseJsonObject(row.aiClassificationJson) as unknown as AiClassification)
        : null,
      status: row.status as ChangeDetectionDto["status"],
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async loadDetectionRow(detectionId: string, userId: string, write: boolean) {
    const row = await prisma.changeDetection.findUnique({ where: { id: detectionId } });
    if (!row) throw new NotFoundException("Change detection not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "review change detections");
    return row as unknown as ChangeDetectionRow;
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
        const code =
          error && typeof error === "object" && "code" in error
            ? String((error as { code: unknown }).code)
            : "unknown";
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${code}). Return ONLY one compact JSON object matching the shape exactly.`,
        ];
        continue;
      }
      const parsed = schema.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    }
    throw new Error(`${label} failed after repair rounds`);
  }

  /** Scan consecutive DecisionRevision pairs; persist non-cosmetic verdicts. Idempotent. */
  async scan(userId: string, projectId: string) {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "scan for change detections");

    const decisions = await prisma.productEntity.findMany({
      where: { projectId, type: "DECISION" },
      select: { id: true },
    });
    let scannedPairs = 0;
    let created = 0;
    const detections: ChangeDetectionDto[] = [];

    for (const decision of decisions) {
      const revisions = await prisma.decisionRevision.findMany({
        where: { decisionId: decision.id },
        orderBy: { version: "asc" },
      });
      for (let i = 1; i < revisions.length; i++) {
        scannedPairs++;
        const before = effectiveSnapshot(parseJsonObject(revisions[i - 1]!.snapshotJson));
        const after = effectiveSnapshot(parseJsonObject(revisions[i]!.snapshotJson));
        const result = detectChange({
          entityType: "DECISION",
          entityId: decision.id,
          before,
          after,
        });
        if (!isQueueWorthy(result)) continue;
        const existing = await prisma.changeDetection.findUnique({
          where: {
            entityId_fromVersion_toVersion: {
              entityId: decision.id,
              fromVersion: revisions[i - 1]!.version,
              toVersion: revisions[i]!.version,
            },
          },
        });
        if (existing) continue;
        const row = await prisma.changeDetection.create({
          data: {
            projectId,
            entityType: "DECISION",
            entityId: decision.id,
            fromVersion: revisions[i - 1]!.version,
            toVersion: revisions[i]!.version,
            materiality: result.materiality,
            category: result.category,
            fieldChangesJson: JSON.stringify(result.fieldChanges),
            relationshipDeltaJson: JSON.stringify(result.relationshipDelta),
            reasonsJson: JSON.stringify(result.reasons),
            status: "OPEN",
            createdBy: userId,
          },
        });
        created++;
        detections.push(this.mapDetection(row as unknown as ChangeDetectionRow));
      }
    }
    return { scannedPairs, created, detections };
  }

  async list(userId: string, projectId: string, status?: string): Promise<ChangeDetectionDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.changeDetection.findMany({
      where: { projectId, ...(status ? { status } : {}) },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return rows.map((r) => this.mapDetection(r as unknown as ChangeDetectionRow));
  }

  async get(userId: string, detectionId: string): Promise<ChangeDetectionDto> {
    const row = await this.loadDetectionRow(detectionId, userId, false);
    return this.mapDetection(row);
  }

  async confirm(
    userId: string,
    detectionId: string,
    input: ConfirmDetectionInput,
  ): Promise<ChangeDetectionDto> {
    await this.loadDetectionRow(detectionId, userId, true);
    const row = await prisma.changeDetection.update({
      where: { id: detectionId },
      data: {
        ...(input.materiality ? { materiality: input.materiality } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        status: "CONFIRMED",
      },
    });
    return this.mapDetection(row as unknown as ChangeDetectionRow);
  }

  async dismiss(
    userId: string,
    detectionId: string,
    input: DismissDetectionInput,
  ): Promise<ChangeDetectionDto> {
    const row = await this.loadDetectionRow(detectionId, userId, true);
    const reasons = parseJsonArray(row.reasonsJson);
    reasons.push(`dismissed: ${input.reason}`);
    const updated = await prisma.changeDetection.update({
      where: { id: detectionId },
      data: { status: "DISMISSED", reasonsJson: JSON.stringify(reasons) },
    });
    return this.mapDetection(updated as unknown as ChangeDetectionRow);
  }

  /** AI semantic classification — stored as a suggestion, verdict unchanged. */
  async classifyAi(userId: string, detectionId: string): Promise<ChangeDetectionDto> {
    const row = await this.loadDetectionRow(detectionId, userId, true);
    const fieldChanges = parseJsonArray(row.fieldChangesJson) as Array<Record<string, unknown>>;
    const diffLines = fieldChanges
      .slice(0, 20)
      .map(
        (c) => `- ${String(c.field)} (${String(c.kind)}): ${brief(c.before)} -> ${brief(c.after)}`,
      )
      .join("\n");
    const diffBlock = [
      `Entity: ${row.entityType ?? "unknown"} ${row.entityId ?? ""}`,
      `Deterministic verdict: ${row.materiality}${row.category ? ` / ${row.category}` : ""}`,
      diffLines || "- (no field changes)",
    ].join("\n");
    const userPrompt = [
      CLASSIFY_SHAPE,
      UNTRUSTED_DATA_GUIDANCE,
      delimitUntrusted("RECORDED_DIFF", diffBlock),
      "",
      "DECISION_CLASSIFY_JSON_REQUEST",
    ].join("\n");
    const suggestion = await this.runStructured<AiClassification>(
      "decision-classify",
      "You classify recorded product changes for human review. Ground every judgment in the recorded diff only.",
      userPrompt,
      aiClassificationSchema,
      600,
    );
    const updated = await prisma.changeDetection.update({
      where: { id: detectionId },
      data: { aiClassificationJson: JSON.stringify(suggestion) },
    });
    return this.mapDetection(updated as unknown as ChangeDetectionRow);
  }
}
