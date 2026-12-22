import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { prisma } from "@onesource/database";
import {
  collectCitations,
  collectReferences,
  parseProseMirrorDoc,
  proseMirrorNodeText,
  qualityDimensionSchema,
  qualityFindingSchema,
  qualitySeveritySchema,
  type DocumentDto,
  type DocumentImpactEntryDto,
  type ProseMirrorNodeLike,
  type QualityDimension,
  type QualityFindingDto,
  type QualityReportDto,
  type QualitySeverity,
  type ResolveFindingRequestInput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { DocumentsService } from "./documents.service.js";

const QUALITY_MARKER = "QUALITY_JSON_REQUEST";

// Explicit critique shape with enum values (Ollama validation Phase 3):
// the bare field list left real models guessing dimension/severity strings.
const QUALITY_SHAPE = [
  "Required JSON shape (exact field names):",
  '{"findings":[{"dimension":"CLARITY","severity":"warning","blockId":"<listed block id or null>","message":"What is wrong.","evidence":"Short quote or paraphrase.","suggestion":"Concrete fix."}]}',
  "dimension must be one of COMPLETENESS, CLARITY, TESTABILITY, CONSISTENCY, EVIDENCE, SCOPE, FEASIBILITY, TRACEABILITY, FRESHNESS, READABILITY. severity must be error, warning, or info. Use only block ids from the listing, or null. Return at most 10 findings; an empty findings array is acceptable.",
].join("\n");

/**
 * 3.4.15: Document Quality Intelligence. Deterministic rules run locally
 * and carry explicit evidence; the optional AI critique is labeled
 * `source: "ai"`. No aggregate score is ever presented as truth.
 */
@Injectable()
export class QualityService {
  constructor(
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  private async assertMember(userId: string, projectId: string): Promise<void> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "run document quality checks");
  }

  private finding(
    dimension: QualityDimension,
    severity: QualitySeverity,
    blockId: string | null,
    message: string,
    evidence: string,
    suggestion: string | null,
    source: "deterministic" | "ai",
  ): QualityFindingDto {
    const seed = `${dimension}:${blockId ?? "doc"}:${message}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = (Math.imul(hash, 31) + seed.charCodeAt(i)) >>> 0;
    return {
      id: `${dimension.toLowerCase()}-${hash.toString(16)}`,
      dimension,
      severity,
      blockId,
      message,
      evidence,
      suggestion,
      source,
    };
  }

  private deterministicFindings(
    doc: DocumentDto,
    impact: DocumentImpactEntryDto[],
  ): QualityFindingDto[] {
    const parsed = parseProseMirrorDoc(doc.content) as ProseMirrorNodeLike | null;
    if (!parsed) return [];
    const findings: QualityFindingDto[] = [];
    const blocks = (parsed.content ?? []).map((node) => ({
      id: typeof node.attrs?.id === "string" ? node.attrs.id : null,
      type: node.type,
      text: proseMirrorNodeText(node).trim(),
    }));
    const fullText = blocks.map((b) => b.text).join("\n");
    const paragraphs = blocks.filter((b) => b.type === "paragraph" && b.text);

    // Completeness: required section headings per document type.
    const required: Record<string, string[]> = {
      PRD: ["problem", "scope", "requirement"],
      PRODUCT_BRIEF: ["problem", "audience", "success"],
      FEATURE_SPEC: ["overview", "requirement", "acceptance"],
      TECHNICAL_SPEC: ["overview", "design", "risk"],
      RESEARCH_REPORT: ["finding", "recommendation"],
      USER_STORIES: ["story", "acceptance"],
      BUSINESS_CASE: ["problem", "proposal", "cost"],
    };
    const headings = blocks.filter((b) => b.type === "heading").map((b) => b.text.toLowerCase());
    for (const section of required[doc.documentType] ?? []) {
      if (!headings.some((h) => h.includes(section))) {
        findings.push(
          this.finding(
            "COMPLETENESS",
            "error",
            null,
            `Missing required section: ${section}.`,
            `Document headings: ${headings.join(", ") || "(none)"}`,
            `Add a "${section}" section.`,
            "deterministic",
          ),
        );
      }
    }

    // Traceability: nothing linked to the Product Brain.
    if (collectReferences(parsed).length === 0) {
      findings.push(
        this.finding(
          "TRACEABILITY",
          "warning",
          null,
          "This document links no Product Brain entities.",
          "No reference blocks found.",
          "Link the requirements and decisions this document relies on.",
          "deterministic",
        ),
      );
    }

    // Freshness: stale/missing links from the Living Documents scan.
    for (const entry of impact) {
      if (entry.state === "stale") {
        findings.push(
          this.finding(
            "FRESHNESS",
            "warning",
            entry.blockId || null,
            `${entry.title ?? entry.refId} changed since this section was linked (v${entry.baselineVersion} → v${entry.currentVersion}).`,
            `${entry.kind} baseline v${entry.baselineVersion}, current v${entry.currentVersion}.`,
            "Review the linked section and draft an update.",
            "deterministic",
          ),
        );
      } else if (entry.state === "missing") {
        findings.push(
          this.finding(
            "FRESHNESS",
            "error",
            entry.blockId || null,
            `${entry.title ?? entry.refId} is linked but no longer available.`,
            `${entry.kind} reference cannot be resolved.`,
            "Remove or replace the broken link.",
            "deterministic",
          ),
        );
      }
    }

    // Evidence: measurable claims in a document with no citations at all.
    if (collectCitations(parsed).length === 0) {
      const statRe =
        /\d+(\.\d+)?\s*(%|ms|seconds?|minutes?|hours?|days?|users?|customers?|\$|usd)\b|\b(20\d\d|january|february|march|april|june|july|august|september|october|november|december|q[1-4]\s+20\d\d)\b/i;
      let flagged = 0;
      for (const p of paragraphs) {
        if (flagged >= 5) break;
        if (statRe.test(p.text)) {
          flagged++;
          findings.push(
            this.finding(
              "EVIDENCE",
              "warning",
              p.id,
              "Measurable claim with no citation in this document.",
              p.text.slice(0, 200),
              "Add a citation or link the supporting source.",
              "deterministic",
            ),
          );
        }
      }
    }

    // Testability: obligation language without measurable terms.
    const obligationRe = /\b(must|shall|should|required to|needs to)\b/i;
    const measurableRe = /\d|%|\b(within|at least|less than|more than|no more than)\b/i;
    let untestable = 0;
    for (const p of paragraphs) {
      if (untestable >= 5) break;
      if (obligationRe.test(p.text) && !measurableRe.test(p.text)) {
        untestable++;
        findings.push(
          this.finding(
            "TESTABILITY",
            "warning",
            p.id,
            "Requirement-like statement is not measurable as written.",
            p.text.slice(0, 200),
            "Add a measurable threshold or verification method.",
            "deterministic",
          ),
        );
      }
    }

    // Scope: exclusions stated anywhere?
    if (!/out of scope|non-goals?|not in scope|exclusions?/i.test(fullText)) {
      findings.push(
        this.finding(
          "SCOPE",
          "info",
          null,
          "No explicit out-of-scope statement found.",
          "Searched for out-of-scope / non-goals / exclusions language.",
          "State what is deliberately not included.",
          "deterministic",
        ),
      );
    }

    // Readability: very long sentences.
    let longSentences = 0;
    for (const p of paragraphs) {
      if (longSentences >= 3) break;
      for (const sentence of p.text.split(/(?<=[.!?])\s+/)) {
        const words = sentence.trim().split(/\s+/).filter(Boolean);
        if (words.length > 35) {
          longSentences++;
          findings.push(
            this.finding(
              "READABILITY",
              "warning",
              p.id,
              `Very long sentence (${words.length} words).`,
              sentence.slice(0, 200),
              "Split it into shorter sentences.",
              "deterministic",
            ),
          );
          break;
        }
      }
    }

    // Clarity: vague markers.
    const vagueRe = /\b(soon|maybe|etc\.?|stuff|various|things|and so on)\b/i;
    let vague = 0;
    for (const p of paragraphs) {
      if (vague >= 5) break;
      const hit = p.text.match(vagueRe);
      if (hit) {
        vague++;
        findings.push(
          this.finding(
            "CLARITY",
            "info",
            p.id,
            `Vague wording (“${hit[0]}”) weakens the claim.`,
            p.text.slice(0, 200),
            "Replace vague terms with specifics.",
            "deterministic",
          ),
        );
      }
    }

    return findings;
  }

  private async aiFindings(doc: DocumentDto): Promise<QualityFindingDto[]> {
    const parsed = parseProseMirrorDoc(doc.content) as ProseMirrorNodeLike | null;
    if (!parsed) return [];
    const blocks = (parsed.content ?? [])
      .map((node) => ({
        id: typeof node.attrs?.id === "string" ? node.attrs.id : null,
        text: proseMirrorNodeText(node).trim(),
      }))
      .filter((b) => b.id && b.text)
      .slice(0, 40);
    const listing = blocks.map((b) => `block ${b.id}: ${b.text.slice(0, 300)}`).join("\n");
    const outputSchema = z.object({
      findings: z
        .array(
          z.object({
            dimension: qualityDimensionSchema,
            severity: qualitySeveritySchema,
            blockId: z.string().nullable().optional(),
            message: z.string().min(1),
            evidence: z.string().default(""),
            suggestion: z.string().nullable().optional(),
          }),
        )
        .max(30),
    });
    const messages: Array<{ role: "system" | "user"; content: string }> = [
      {
        role: "system",
        content:
          "You critique product documents. Return only JSON findings with evidence; never invent block ids.",
      },
      {
        role: "user",
        content: `${listing}\n${QUALITY_SHAPE}\n${QUALITY_MARKER}`,
      },
    ];
    // Ollama validation Phase 3: one bounded repair round on schema slips.
    let parsedOutput = outputSchema.safeParse(
      (await this.ai.generateStructured({ messages })).data,
    );
    if (!parsedOutput.success) {
      const issues = parsedOutput.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")
        .slice(0, 800);
      console.warn(`[doc-quality] schema mismatch, repairing once: ${issues}`);
      const repaired = await this.ai.generateStructured({
        messages: [
          ...messages,
          {
            role: "user",
            content: `Your previous JSON failed validation (${issues}). Return corrected JSON only, exactly the required findings shape. No prose.`,
          },
        ],
      });
      parsedOutput = outputSchema.safeParse(repaired.data);
    }
    if (!parsedOutput.success) {
      throw new BadRequestException("AI critique returned invalid output.");
    }
    const knownIds = new Set(blocks.map((b) => b.id as string));
    return parsedOutput.data.findings.map((f) =>
      this.finding(
        f.dimension,
        f.severity,
        f.blockId && knownIds.has(f.blockId) ? f.blockId : null,
        f.message,
        f.evidence,
        f.suggestion ?? null,
        "ai",
      ),
    );
  }

  private toDto(row: {
    id: string;
    artifactId: string;
    findingsJson: string;
    resolvedJson: string;
    createdAt: Date;
  }): QualityReportDto {
    const findingsParsed = z.array(qualityFindingSchema).safeParse(JSON.parse(row.findingsJson));
    const resolvedParsed = z.array(z.string()).safeParse(JSON.parse(row.resolvedJson));
    return {
      id: row.id,
      artifactId: row.artifactId,
      createdAt: row.createdAt.toISOString(),
      findings: findingsParsed.success ? findingsParsed.data : [],
      resolvedFindingIds: resolvedParsed.success ? resolvedParsed.data : [],
    };
  }

  async runReport(
    userId: string,
    artifactId: string,
    includeAi: boolean,
  ): Promise<QualityReportDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    await this.assertMember(userId, doc.projectId);
    const impact = await this.documents.getImpact(userId, artifactId);
    const findings = this.deterministicFindings(doc, impact);
    if (includeAi) findings.push(...(await this.aiFindings(doc)));
    const row = await prisma.documentQualityReport.create({
      data: {
        artifactId,
        createdBy: userId,
        findingsJson: JSON.stringify(findings),
        resolvedJson: "[]",
      },
    });
    return this.toDto(row);
  }

  async getLatestReport(userId: string, artifactId: string): Promise<QualityReportDto> {
    await this.documents.getDocument(userId, artifactId);
    const row = await prisma.documentQualityReport.findFirst({
      where: { artifactId },
      orderBy: { createdAt: "desc" },
    });
    if (!row) throw new NotFoundException("No quality report yet. Run a check first.");
    return this.toDto(row);
  }

  async resolveFinding(
    userId: string,
    artifactId: string,
    reportId: string,
    input: ResolveFindingRequestInput,
  ): Promise<QualityReportDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    await this.assertMember(userId, doc.projectId);
    const row = await prisma.documentQualityReport.findUnique({ where: { id: reportId } });
    if (!row || row.artifactId !== artifactId) {
      throw new NotFoundException("Quality report not found");
    }
    const dto = this.toDto(row);
    if (!dto.findings.some((f) => f.id === input.findingId)) {
      throw new BadRequestException("Finding not found in this report.");
    }
    const resolved = new Set(dto.resolvedFindingIds);
    if (input.resolved) resolved.add(input.findingId);
    else resolved.delete(input.findingId);
    const updated = await prisma.documentQualityReport.update({
      where: { id: reportId },
      data: { resolvedJson: JSON.stringify([...resolved]) },
    });
    return this.toDto(updated);
  }
}
