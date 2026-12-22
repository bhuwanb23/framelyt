import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  applyVisualOperations,
  diffCanvasDocuments,
  type AdoptElementsPreviewRequestInput,
  type AdoptElementsPreviewDto,
  type BranchCanvasRequestInput,
  type CanvasBranchSummary,
  type CanvasDocumentDiffDto,
  type CanvasRevisionSummary,
  type CompareCanvasesRequestInput,
  type RestoreCanvasRevisionRequestInput,
  type SetRevisionLabelRequestInput,
  type VisualOperation,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { CanvasService } from "./canvas.service.js";
import { currentCanvasDocument, loadCanvasRow } from "./canvas-ai-mapper.js";
import { parseDocument, writeAudit } from "./canvas-mapper.js";

/**
 * 3.6.15 versioning + branching over the Artifact Engine:
 * restore is copy-forward (a NEW revision whose content equals the
 * historical one — history is never rewritten), branches are
 * duplicate-backed canvases stamped with branch metadata, compare is
 * the pure shared diff, and adopt-merge builds a VisualOperationBatch
 * preview that the existing AI-edit apply path lands (one safety
 * model, no second merge engine).
 */

@Injectable()
export class CanvasHistoryService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(CanvasService) private readonly canvases: CanvasService,
  ) {}

  private async auditBestEffort(
    userId: string,
    action: string,
    canvasId: string,
    workspaceId: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await writeAudit(userId, action, canvasId, workspaceId, metadata);
    } catch {
      // Audit is best-effort; the revision itself is the record.
    }
  }

  async restoreRevision(
    userId: string,
    canvasId: string,
    input: RestoreCanvasRevisionRequestInput,
  ) {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    const revision = await prisma.artifactRevision.findUnique({
      where: { artifactId_version: { artifactId: artifact.id, version: input.version } },
    });
    if (!revision) throw new NotFoundException("Revision not found");
    const document = parseDocument(revision.content);
    const dto = await this.canvases.saveRevision(userId, canvasId, {
      document,
      expectedRevision: input.expectedRevision,
      label: `Restored from v${input.version}`,
    });
    await this.auditBestEffort(userId, "canvas.restored", canvasId, workspaceId, {
      artifactId: artifact.id,
      fromVersion: input.version,
      newVersion: dto.currentRevision,
    });
    return dto;
  }

  async setRevisionLabel(
    userId: string,
    canvasId: string,
    version: number,
    input: SetRevisionLabelRequestInput,
  ): Promise<CanvasRevisionSummary> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    const existing = await prisma.artifactRevision.findUnique({
      where: { artifactId_version: { artifactId: artifact.id, version } },
    });
    if (!existing) throw new NotFoundException("Revision not found");
    await prisma.artifactRevision.update({
      where: { artifactId_version: { artifactId: artifact.id, version } },
      data: { label: input.label },
    });
    await this.auditBestEffort(userId, "canvas.revision-labelled", canvasId, workspaceId, {
      artifactId: artifact.id,
      version,
      label: input.label,
    });
    return {
      version: existing.version,
      label: input.label,
      createdBy: existing.createdBy,
      createdAt: existing.createdAt.toISOString(),
      sizeBytes: existing.content.length,
    };
  }

  async createBranch(
    userId: string,
    canvasId: string,
    input: BranchCanvasRequestInput,
  ): Promise<CanvasBranchSummary> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    const duplicated = await this.canvases.duplicateCanvas(userId, canvasId, {
      title: `${artifact.title} — ${input.name}`,
    });
    const stamped = await prisma.canvas.update({
      where: { id: duplicated.id },
      data: { branchOfArtifactId: artifact.id, branchName: input.name },
      include: { artifact: true },
    });
    await this.auditBestEffort(userId, "canvas.branched", duplicated.id, workspaceId, {
      artifactId: stamped.artifactId,
      branchOfArtifactId: artifact.id,
      branchName: input.name,
    });
    return {
      id: stamped.id,
      artifactId: stamped.artifactId,
      title: stamped.artifact.title,
      branchName: stamped.branchName,
      branchOfArtifactId: stamped.branchOfArtifactId,
      currentRevision: stamped.artifact.currentVersion,
      updatedAt: stamped.updatedAt.toISOString(),
    };
  }

  async listBranches(userId: string, canvasId: string): Promise<CanvasBranchSummary[]> {
    const { artifact } = await loadCanvasRow(this.authz, userId, canvasId, false);
    const rows = await prisma.canvas.findMany({
      where: { branchOfArtifactId: artifact.id },
      include: { artifact: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => ({
      id: row.id,
      artifactId: row.artifactId,
      title: row.artifact.title,
      branchName: row.branchName,
      branchOfArtifactId: row.branchOfArtifactId,
      currentRevision: row.artifact.currentVersion,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  private async documentAtVersion(
    userId: string,
    canvasId: string,
    version: number | null,
  ): Promise<string> {
    const { artifact } = await loadCanvasRow(this.authz, userId, canvasId, false);
    if (version === null) {
      return JSON.stringify(await currentCanvasDocument(artifact));
    }
    const revision = await prisma.artifactRevision.findUnique({
      where: { artifactId_version: { artifactId: artifact.id, version } },
    });
    if (!revision) throw new NotFoundException("Revision not found");
    return revision.content;
  }

  async compareRevisions(
    userId: string,
    canvasId: string,
    leftVersion: number,
    rightVersion: number,
  ): Promise<CanvasDocumentDiffDto> {
    const [left, right] = await Promise.all([
      this.documentAtVersion(userId, canvasId, leftVersion),
      this.documentAtVersion(userId, canvasId, rightVersion),
    ]);
    return diffCanvasDocuments(parseDocument(left), parseDocument(right));
  }

  async compareCanvases(
    userId: string,
    input: CompareCanvasesRequestInput,
  ): Promise<CanvasDocumentDiffDto> {
    const [left, right] = await Promise.all([
      this.documentAtVersion(userId, input.leftCanvasId, null),
      this.documentAtVersion(userId, input.rightCanvasId, null),
    ]);
    return diffCanvasDocuments(parseDocument(left), parseDocument(right));
  }

  /**
   * Adopt-merge preview: elements that already exist in the target
   * (by id) become UPDATE_ELEMENT patches; new ones become
   * ADD_ELEMENT; connections between adopted elements become CONNECT
   * ops with colliding ids remapped. The batch is validated by the
   * shared applier before it is shown, and landed through the same
   * ai-edit apply path the AI editor uses.
   */
  async adoptPreview(
    userId: string,
    canvasId: string,
    input: AdoptElementsPreviewRequestInput,
  ): Promise<AdoptElementsPreviewDto> {
    const target = await loadCanvasRow(this.authz, userId, canvasId, true);
    const source = await loadCanvasRow(this.authz, userId, input.sourceCanvasId, false);
    const targetDoc = await currentCanvasDocument(target.artifact);
    const sourceDoc = await currentCanvasDocument(source.artifact);
    const targetIds = new Set(targetDoc.elements.map((el) => el.id));
    const sourceById = new Map(sourceDoc.elements.map((el) => [el.id, el] as const));
    const wanted =
      input.elementIds.length > 0 ? input.elementIds : sourceDoc.elements.map((el) => el.id);
    const operations: VisualOperation[] = [];
    const adopted = new Set<string>();
    for (const elementId of wanted) {
      const element = sourceById.get(elementId);
      if (!element) continue;
      adopted.add(elementId);
      if (targetIds.has(elementId)) {
        operations.push({
          kind: "UPDATE_ELEMENT",
          elementId,
          patch: element as unknown as Record<string, unknown>,
        });
      } else {
        operations.push({ kind: "ADD_ELEMENT", element });
      }
    }
    const targetConnIds = new Set(targetDoc.connections.map((c) => c.id));
    const wantedConns = new Set(input.connectionIds);
    for (const connection of sourceDoc.connections) {
      const endpointsAdopted =
        adopted.has(connection.fromElementId) && adopted.has(connection.toElementId);
      if (!endpointsAdopted && !wantedConns.has(connection.id)) continue;
      if (!endpointsAdopted) continue;
      const id = targetConnIds.has(connection.id) ? randomUUID() : connection.id;
      operations.push({ kind: "CONNECT", connection: { ...connection, id } });
    }
    if (operations.length === 0) {
      throw new BadRequestException(
        "Nothing to adopt: none of the selected elements exist in the source canvas.",
      );
    }
    const batch = { baseRevision: target.artifact.currentVersion, operations };
    const previewDocument = applyVisualOperations(targetDoc, batch);
    const counts = operations.reduce(
      (acc, op) => {
        if (op.kind === "ADD_ELEMENT") acc.added += 1;
        if (op.kind === "UPDATE_ELEMENT") acc.updated += 1;
        if (op.kind === "CONNECT") acc.connected += 1;
        return acc;
      },
      { added: 0, updated: 0, connected: 0 },
    );
    return {
      baseRevision: target.artifact.currentVersion,
      batch,
      previewDocument,
      summary:
        `Adopt ${counts.added} new element(s), update ${counts.updated} existing ` +
        `element(s), and connect ${counts.connected} connection(s) from the source canvas.`,
    };
  }
}
