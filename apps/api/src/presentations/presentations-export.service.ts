import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { prisma } from "@onesource/database";
import {
  presentationSnapshotV2Schema,
  renderDeckSvg,
  resolvePresentationTheme,
  type CreatePresentationExportInput,
  type PresentationExportFormat,
  type PresentationExportJobDto,
  type SlidePayload,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import {
  renderDeckPdf,
  renderDeckPng,
  renderDeckPptx,
  type ExportDeckInput,
} from "./presentations-export-render.js";

/**
 * Stage 3.13.20: full export stack (jobs-based).
 *
 * POST creates (or reuses, by idempotency key
 * deckId:deckVersion:format) an export job and renders
 * asynchronously in-process: PPTX (native pptxgenjs), PDF
 * (hand-rendered pdfkit), SVG (shared serializer), PNG
 * (Chromium screenshot of the SVG stack), JSON (v2 snapshot).
 * Completion audits `presentation.exported`; failure keeps the
 * error on the row so a re-POST retries the same job. Downloads
 * are project-authorized and serve only server-generated file
 * names from PRESENTATION_EXPORT_DIR.
 */

const EXTENSIONS: Record<PresentationExportFormat, string> = {
  PPTX: "pptx",
  PDF: "pdf",
  PNG: "png",
  SVG: "svg",
  JSON: "json",
};

const CONTENT_TYPES: Record<PresentationExportFormat, string> = {
  PPTX: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  PDF: "application/pdf",
  PNG: "image/png",
  SVG: "image/svg+xml",
  JSON: "application/json",
};

interface ExportRow {
  id: string;
  presentationId: string;
  format: string;
  status: string;
  deckVersion: number;
  fileName: string | null;
  sizeBytes: number | null;
  error: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

function toDto(row: ExportRow): PresentationExportJobDto {
  return {
    id: row.id,
    presentationId: row.presentationId,
    format: row.format as PresentationExportFormat,
    status: row.status as PresentationExportJobDto["status"],
    createdAt: row.createdAt.toISOString(),
    deckVersion: row.deckVersion,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    error: row.error,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

@Injectable()
export class PresentationsExportService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private exportDir(): string {
    return resolve(process.env.PRESENTATION_EXPORT_DIR ?? join(process.cwd(), "exports"));
  }

  // 3.13.23: artifact retention — files older than
  // PRESENTATION_EXPORT_RETENTION_DAYS (default 7) are swept
  // lazily from createExport (throttled to 5s; stat-ing a
  // handful of files is cheap). Job rows stay; downloads of
  // swept files answer 404.
  private lastSweepAt = 0;

  private retentionCutoffMs(): number {
    const raw = Number(process.env.PRESENTATION_EXPORT_RETENTION_DAYS ?? "7");
    const days = Number.isFinite(raw) && raw > 0 ? raw : 7;
    return Date.now() - days * 24 * 60 * 60 * 1000;
  }

  async sweepExportArtifacts(): Promise<void> {
    const dir = this.exportDir();
    const cutoff = this.retentionCutoffMs();
    let names: string[] = [];
    try {
      names = await readdir(dir);
    } catch {
      return;
    }
    for (const name of names) {
      try {
        const info = await stat(join(dir, name));
        if (info.isFile() && info.mtimeMs < cutoff) {
          await unlink(join(dir, name));
        }
      } catch {
        // Raced with another sweep/write; skip.
      }
    }
  }

  private async maybeSweep(): Promise<void> {
    const now = Date.now();
    if (now - this.lastSweepAt < 5000) return;
    this.lastSweepAt = now;
    await this.sweepExportArtifacts().catch(() => undefined);
  }

  private async loadDeck(deckId: string, userId: string, write: boolean) {
    const row = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!row) throw new NotFoundException("Presentation not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "export presentations");
    return row;
  }

  private slugify(title: string): string {
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
    return slug || "presentation";
  }

  async createExport(
    userId: string,
    deckId: string,
    input: CreatePresentationExportInput,
  ): Promise<PresentationExportJobDto> {
    const deckRow = await this.loadDeck(deckId, userId, true);
    await this.maybeSweep();
    const idempotencyKey = `${deckId}:${deckRow.version}:${input.format}`;

    let row = await prisma.presentationExport.findUnique({
      where: { idempotencyKey },
    });
    if (!row) {
      row = await prisma.presentationExport.create({
        data: {
          presentationId: deckId,
          projectId: deckRow.projectId,
          format: input.format,
          status: "QUEUED",
          deckVersion: deckRow.version,
          idempotencyKey,
          createdBy: userId,
        },
      });
    } else if (row.status === "FAILED") {
      row = await prisma.presentationExport.update({
        where: { id: row.id },
        data: { status: "QUEUED", error: null, completedAt: null },
      });
    }

    if (row.status === "QUEUED") {
      // Fire-and-forget render; failures land on the row (retryable).
      void this.render(row.id).catch(() => undefined);
    }
    return toDto(row as unknown as ExportRow);
  }

  async listExports(userId: string, deckId: string): Promise<PresentationExportJobDto[]> {
    await this.loadDeck(deckId, userId, false);
    const rows = (await prisma.presentationExport.findMany({
      where: { presentationId: deckId },
      orderBy: { createdAt: "desc" },
      take: 20,
    })) as unknown as ExportRow[];
    return rows.map(toDto);
  }

  async getExport(
    userId: string,
    deckId: string,
    exportId: string,
  ): Promise<PresentationExportJobDto> {
    await this.loadDeck(deckId, userId, false);
    const row = await this.loadExportRow(deckId, exportId);
    return toDto(row);
  }

  private async loadExportRow(deckId: string, exportId: string): Promise<ExportRow> {
    const row = (await prisma.presentationExport.findUnique({
      where: { id: exportId },
    })) as unknown as ExportRow | null;
    if (!row || row.presentationId !== deckId) {
      throw new NotFoundException("Export not found");
    }
    return row;
  }

  async downloadExport(
    userId: string,
    deckId: string,
    exportId: string,
  ): Promise<{ buffer: Buffer; fileName: string; contentType: string }> {
    await this.loadDeck(deckId, userId, false);
    const row = await this.loadExportRow(deckId, exportId);
    if (row.status !== "COMPLETED" || !row.fileName) {
      throw new NotFoundException("Export is not ready for download");
    }
    const format = row.format as PresentationExportFormat;
    const storedName = `${row.id}.${EXTENSIONS[format]}`;
    let buffer: Buffer;
    try {
      buffer = await readFile(join(this.exportDir(), storedName));
    } catch {
      throw new NotFoundException("Export file is no longer available (retention expired)");
    }
    return {
      buffer,
      fileName: row.fileName,
      contentType: CONTENT_TYPES[format],
    };
  }

  private async resolveLabels(
    deckRow: PresentationEntityRow,
    slides: SlidePayload[],
  ): Promise<Map<string, string>> {
    const ids = new Set<string>();
    for (const slide of slides) {
      for (const el of slide.elements) {
        if (el.kind === "ROADMAP") ids.add(el.roadmapId);
        if (el.kind === "METRIC" || el.kind === "PRODUCT_REFERENCE") ids.add(el.entityId);
      }
    }
    if (ids.size === 0) return new Map();
    const rows = await prisma.productEntity.findMany({
      where: { projectId: deckRow.projectId, id: { in: [...ids] } },
      select: { id: true, title: true },
    });
    return new Map(rows.map((r) => [r.id, r.title]));
  }

  private async render(jobId: string): Promise<void> {
    const job = await prisma.presentationExport.findUnique({ where: { id: jobId } });
    if (!job) return;
    try {
      const deckRow = (await prisma.productEntity.findFirst({
        where: { id: job.presentationId, type: "PRESENTATION" },
      })) as unknown as PresentationEntityRow | null;
      if (!deckRow) throw new Error("Presentation no longer exists");

      const deckPayload = presentationPayloadOf(deckRow);
      const slideRows = (await prisma.productEntity.findMany({
        where: { id: { in: deckPayload.slideIds }, type: "SLIDE" },
      })) as unknown as PresentationEntityRow[];
      const byId = new Map(slideRows.map((r) => [r.id, r]));
      const slides: SlidePayload[] = deckPayload.slideIds.flatMap((id) => {
        const row = byId.get(id);
        return row ? [slidePayloadOf(row)] : [];
      });
      const tokens = resolvePresentationTheme(
        deckPayload.themeId ?? undefined,
        deckPayload.themeOverrides ?? undefined,
      ).tokens;
      const labels = await this.resolveLabels(deckRow, slides);
      const input: ExportDeckInput = { title: deckRow.title, slides, tokens, labels };
      const format = job.format as PresentationExportFormat;

      let bytes: Buffer;
      switch (format) {
        case "PPTX":
          bytes = await renderDeckPptx(input);
          break;
        case "PDF":
          bytes = await renderDeckPdf(input);
          break;
        case "PNG":
          bytes = await renderDeckPng(input);
          break;
        case "SVG":
          bytes = Buffer.from(
            renderDeckSvg({
              slides: slides.map((s) => ({ elements: s.elements })),
              tokens,
              labels,
            }),
            "utf8",
          );
          break;
        case "JSON": {
          const snapshot = presentationSnapshotV2Schema.parse({
            v: 2,
            title: deckRow.title,
            version: deckRow.version,
            deck: deckPayload,
            slides: slides.map((s, i) => ({
              id: deckPayload.slideIds[i] ?? `slide-${i}`,
              version: 1,
              payload: s,
            })),
          });
          bytes = Buffer.from(
            JSON.stringify({ exportedAt: new Date().toISOString(), format, snapshot }, null, 2),
            "utf8",
          );
          break;
        }
      }

      const dir = this.exportDir();
      await mkdir(dir, { recursive: true });
      const storedName = `${job.id}.${EXTENSIONS[format]}`;
      await writeFile(join(dir, storedName), bytes);
      const info = await stat(join(dir, storedName));
      const fileName = `${this.slugify(deckRow.title)}-v${deckRow.version}.${EXTENSIONS[format]}`;

      await prisma.presentationExport.update({
        where: { id: job.id },
        data: {
          status: "COMPLETED",
          fileName,
          sizeBytes: info.size,
          error: null,
          completedAt: new Date(),
        },
      });
      await prisma.auditEvent.create({
        data: {
          action: "presentation.exported",
          entity: "presentation",
          entityId: deckRow.id,
          workspaceId: deckRow.workspaceId,
          actorId: job.createdBy,
          metadata: JSON.stringify({
            exportId: job.id,
            format,
            deckVersion: deckRow.version,
            sizeBytes: info.size,
          }),
        },
      });
    } catch (error) {
      await prisma.presentationExport
        .update({
          where: { id: job.id },
          data: {
            status: "FAILED",
            error: (error instanceof Error ? error.message : String(error)).slice(0, 2000),
          },
        })
        .catch(() => undefined);
    }
  }
}
