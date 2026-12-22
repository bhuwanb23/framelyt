import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  analyzeDiagramQuality,
  CRITIQUE_DISCLAIMER,
  critiqueAiOutputSchema,
  parseJsonSafe,
  summarizeDocumentForAi,
  type CritiqueCanvasRequestInput,
  type CritiqueCategory,
  type CritiqueFinding,
  type CritiqueReportDto,
  type DiagramIssueCode,
  type ResolveCritiqueFindingsRequestInput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { ContextService } from "../context/context.service.js";
import { currentCanvasDocument, loadCanvasRow } from "./canvas-ai-mapper.js";
import { writeAudit } from "./canvas-mapper.js";

/**
 * 3.6.19 AI visual critique: deterministic diagram-quality issues
 * (3.6.17) merged with model findings over the Project Brain context,
 * persisted as a CanvasQualityReport. Findings are candidates to
 * investigate — the disclaimer rides every response, and "Draft fix"
 * in the UI seeds the ordinary AI-edit preview flow rather than
 * applying anything directly.
 */

const CRITIQUE_MARKER = "CANVAS_CRITIQUE_JSON_REQUEST";

/**
 * Explicit output shape for critique findings (Ollama validation Phase 3):
 * category/severity are closed enums the model must pick from verbatim.
 */
const CRITIQUE_SHAPE = [
  "Required JSON shape (exact field names, no extra fields):",
  '{"findings":[{"category":"MISSING_STEPS","severity":"warning","elementIds":["<id from summary>"],"message":"specific finding","evidence":"what in the diagram supports it","suggestion":"concrete fix"}]}',
  "category must be one of: MISSING_STEPS, INVALID_DEPENDENCIES, UNCLEAR_TRANSITIONS, DUPLICATE_FLOWS, " +
    "CONTRADICTORY_PATHS, ACCESSIBILITY, REQUIREMENT_COVERAGE, UX_FRICTION, TECHNICAL_FEASIBILITY, STRUCTURAL. " +
    "severity must be one of: info, warning, error. elementIds are ids copied verbatim from the Canvas summary. " +
    "Return at most 8 findings, fewer if the diagram is sound. No other fields anywhere.",
].join("\n");

/** Error code for transport-level structured failures (invalid JSON etc.). */
function providerErrorCode(error: unknown): string {
  if (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return "AI_PROVIDER_ERROR";
}
const SYSTEM_CONTRACT = [
  "You critique structured canvas diagrams as JSON.",
  "Return ONLY the requested JSON shape: findings with a category, severity, element ids from the supplied summary, a message, and an optional suggestion.",
  "Be specific and evidence-based; never invent metrics, quotations, or requirements the diagram and context do not support.",
  "Prefer fewer, sharper findings over volume.",
].join(" ");

const CODE_TO_CATEGORY: Record<DiagramIssueCode, CritiqueCategory> = {
  DISCONNECTED_NODE: "STRUCTURAL",
  DUPLICATE_NODE: "DUPLICATE_FLOWS",
  INVALID_EDGE: "INVALID_DEPENDENCIES",
  OVERLAP: "STRUCTURAL",
  UNREADABLE_LABEL: "ACCESSIBILITY",
  EDGE_CROSSINGS: "UNCLEAR_TRANSITIONS",
  MISSING_START: "MISSING_STEPS",
  MISSING_END: "MISSING_STEPS",
};

@Injectable()
export class CanvasCritiqueService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(ContextService) private readonly context: ContextService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  private async audit(
    userId: string,
    canvasId: string,
    workspaceId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await writeAudit(userId, action, canvasId, workspaceId, metadata);
    } catch {
      // Audit is best-effort; the persisted report is the record.
    }
  }

  private applyResolved(findings: CritiqueFinding[], resolvedIds: string[]): CritiqueFinding[] {
    const resolved = new Set(resolvedIds);
    return findings.map((f) => ({ ...f, resolved: resolved.has(f.id) }));
  }

  async critiqueCanvas(
    userId: string,
    canvasId: string,
    input: CritiqueCanvasRequestInput,
  ): Promise<CritiqueReportDto> {
    const { canvas, artifact, projectId, workspaceId } = await loadCanvasRow(
      this.authz,
      userId,
      canvasId,
      true,
    );
    const document = await currentCanvasDocument(artifact);

    const deterministic: CritiqueFinding[] = analyzeDiagramQuality(document, canvas.canvasType).map(
      (issue, index) => ({
        id: `det-${issue.code.toLowerCase()}-${index + 1}`,
        category: CODE_TO_CATEGORY[issue.code],
        severity: issue.severity,
        elementIds: issue.elementIds,
        message: issue.message,
        source: "DETERMINISTIC" as const,
        resolved: false,
      }),
    );

    const context = await this.context.buildContext(userId, projectId, {
      prompt:
        input.prompt ??
        "Critique this canvas diagram for missing steps, dead ends, and unclear transitions.",
      tokenBudget: 3000,
    });
    const baseMessages = [
      { role: "system" as const, content: `${SYSTEM_CONTRACT}\n\n${context.systemPrompt}` },
      {
        role: "user" as const,
        content: [
          context.userPrompt,
          `Canvas summary:\n${summarizeDocumentForAi(document)}`,
          input.prompt ? `Critique focus: ${input.prompt}` : "",
          CRITIQUE_SHAPE,
          CRITIQUE_MARKER,
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ];
    // Bounded repair rounds (Ollama validation Phase 3).
    let parsed: ReturnType<typeof critiqueAiOutputSchema.safeParse> | null = null;
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3 && !parsed?.success; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[canvas-critique] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let result: Awaited<ReturnType<typeof this.ai.generateStructured>>;
      try {
        result = await this.ai.generateStructured({
          provider: input.provider,
          model: input.model,
          maxTokens: 4000,
          messages:
            feedback.length > 0
              ? [
                  ...baseMessages,
                  {
                    role: "user" as const,
                    content: `Your previous reply was invalid:\n${feedback.join("\n")}\nReturn corrected JSON only, exactly the required shape.`,
                  },
                ]
              : baseMessages,
        });
      } catch (error) {
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${providerErrorCode(error)}). Return ONLY one compact JSON object matching the shape exactly.`,
        ];
        continue;
      }
      parsed = critiqueAiOutputSchema.safeParse(result.data);
      if (!parsed.success) {
        feedback = parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        );
      }
    }
    if (!parsed?.success) {
      throw new BadRequestException(
        "AI critique returned an invalid structure. Nothing was saved.",
      );
    }
    const knownIds = new Set(document.elements.map((el) => el.id));
    const seenMessages = new Set(deterministic.map((f) => f.message.toLowerCase()));
    const aiFindings: CritiqueFinding[] = [];
    parsed.data.findings.forEach((finding, index) => {
      if (seenMessages.has(finding.message.toLowerCase())) return;
      aiFindings.push({
        id: `ai-${index + 1}`,
        category: finding.category,
        severity: finding.severity,
        elementIds: finding.elementIds.filter((id) => knownIds.has(id)),
        message: finding.message,
        ...(finding.evidence ? { evidence: finding.evidence } : {}),
        ...(finding.suggestion ? { suggestion: finding.suggestion } : {}),
        source: "AI",
        resolved: false,
      });
    });

    const findings = [...deterministic, ...aiFindings];
    const report = await prisma.canvasQualityReport.create({
      data: {
        canvasId,
        findingsJson: JSON.stringify(findings),
        resolvedJson: "[]",
        createdBy: userId,
      },
    });
    await this.audit(userId, canvasId, workspaceId, "canvas.critiqued", {
      artifactId: artifact.id,
      reportId: report.id,
      findingCount: findings.length,
      deterministicCount: deterministic.length,
      aiCount: aiFindings.length,
    });
    return {
      id: report.id,
      canvasId,
      findings,
      disclaimer: CRITIQUE_DISCLAIMER,
      createdAt: report.createdAt.toISOString(),
    };
  }

  async getLatestReport(userId: string, canvasId: string): Promise<CritiqueReportDto | null> {
    await loadCanvasRow(this.authz, userId, canvasId, false);
    const report = await prisma.canvasQualityReport.findFirst({
      where: { canvasId },
      orderBy: { createdAt: "desc" },
    });
    if (!report) return null;
    return {
      id: report.id,
      canvasId,
      findings: this.applyResolved(
        parseJsonSafe<CritiqueFinding[]>(report.findingsJson, []),
        parseJsonSafe<string[]>(report.resolvedJson, []),
      ),
      disclaimer: CRITIQUE_DISCLAIMER,
      createdAt: report.createdAt.toISOString(),
    };
  }

  async resolveFindings(
    userId: string,
    canvasId: string,
    input: ResolveCritiqueFindingsRequestInput,
  ): Promise<CritiqueReportDto> {
    const { workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    const report = await prisma.canvasQualityReport.findFirst({
      where: { canvasId },
      orderBy: { createdAt: "desc" },
    });
    if (!report) throw new NotFoundException("No critique report exists for this canvas yet");
    const resolved = new Set(parseJsonSafe<string[]>(report.resolvedJson, []));
    for (const id of input.findingIds) {
      if (input.resolved) resolved.add(id);
      else resolved.delete(id);
    }
    const updated = await prisma.canvasQualityReport.update({
      where: { id: report.id },
      data: { resolvedJson: JSON.stringify([...resolved]) },
    });
    await this.audit(userId, canvasId, workspaceId, "canvas.critique-resolved", {
      reportId: report.id,
      findingIds: input.findingIds,
      resolved: input.resolved,
    });
    return {
      id: updated.id,
      canvasId,
      findings: this.applyResolved(parseJsonSafe<CritiqueFinding[]>(updated.findingsJson, []), [
        ...resolved,
      ]),
      disclaimer: CRITIQUE_DISCLAIMER,
      createdAt: updated.createdAt.toISOString(),
    };
  }
}
