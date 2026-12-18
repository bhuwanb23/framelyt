import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  layoutDiagram,
  parseJsonSafe,
  type CanvasDocument,
  type CanvasElement,
  type GeneratedDiagramOutput,
} from "@onesource/shared";
import type { AuthorizationService } from "../common/authorization.service.js";
import { parseDocument, type ArtifactRow, type CanvasRow } from "./canvas-mapper.js";

/**
 * 3.6.8–3.6.14 shared AI-service plumbing: canvas loading with the
 * platform authz pattern (outsider 404 via assertProjectAccess,
 * viewer 403 on writes), current-document reads, and the
 * server-side assembly of generated nodes/edges into a validated
 * CanvasDocument (the model never emits raw element JSON).
 */

export async function loadCanvasRow(
  authz: AuthorizationService,
  userId: string,
  canvasId: string,
  write: boolean,
): Promise<{ canvas: CanvasRow; artifact: ArtifactRow; projectId: string; workspaceId: string }> {
  const canvas = (await prisma.canvas.findUnique({
    where: { id: canvasId },
    include: { artifact: true },
  })) as (CanvasRow & { artifact: ArtifactRow }) | null;
  if (!canvas) throw new NotFoundException("Canvas not found");
  const { project, role } = await authz.assertProjectAccess(userId, canvas.artifact.projectId);
  if (write) {
    authz.assertRole(role, "member", "use canvas AI");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before editing canvases.");
    }
  }
  return {
    canvas,
    artifact: canvas.artifact,
    projectId: project.id,
    workspaceId: project.workspaceId,
  };
}

export async function loadProjectWrite(
  authz: AuthorizationService,
  userId: string,
  projectId: string,
): Promise<{ projectId: string; workspaceId: string }> {
  const { project, role } = await authz.assertProjectAccess(userId, projectId);
  authz.assertRole(role, "member", "use canvas AI");
  if (project.status === "ARCHIVED") {
    throw new ConflictException("This project is archived. Restore it before editing canvases.");
  }
  return { projectId: project.id, workspaceId: project.workspaceId };
}

export async function currentCanvasDocument(artifact: ArtifactRow): Promise<CanvasDocument> {
  const revision = await prisma.artifactRevision.findUnique({
    where: { artifactId_version: { artifactId: artifact.id, version: artifact.currentVersion } },
  });
  if (!revision) throw new NotFoundException("Current revision not found");
  return parseDocument(revision.content);
}

const DEFAULT_PORTS = [
  { id: "in", side: "LEFT" as const },
  { id: "out", side: "RIGHT" as const },
];

export interface AssembleOptions {
  /** Provenance stamped on edges that do not carry one (3.6.14: INFERRED). */
  defaultProvenance?: "EXPLICIT" | "INFERRED" | "MISSING";
}

/**
 * Assemble a model nodes/edges payload into a laid-out document.
 * Unknown edge keys are a hard error (400) — a diagram with silently
 * dropped edges would misrepresent the model's intent.
 */
export function assembleGeneratedDiagram(
  output: GeneratedDiagramOutput,
  canvasType: string,
  options: AssembleOptions = {},
): CanvasDocument {
  const idByKey = new Map<string, string>();
  const elements: CanvasElement[] = output.nodes.map((node) => {
    const id = randomUUID();
    idByKey.set(node.key, id);
    return {
      id,
      type: "node",
      position: { x: 0, y: 0 },
      content: { label: node.label, nodeKind: node.nodeKind, ports: DEFAULT_PORTS },
    } as CanvasElement;
  });
  const connections = output.edges.map((edge) => {
    const from = idByKey.get(edge.fromKey);
    const to = idByKey.get(edge.toKey);
    if (!from || !to) {
      throw new BadRequestException(
        `AI generation returned an edge referencing unknown node "${!from ? edge.fromKey : edge.toKey}". Nothing was saved.`,
      );
    }
    const provenance = edge.provenance ?? options.defaultProvenance;
    return {
      id: randomUUID(),
      fromElementId: from,
      toElementId: to,
      label: edge.label,
      kind: "CURVED" as const,
      style: provenance === "MISSING" ? ("DASHED" as const) : ("SOLID" as const),
      startArrow: "NONE" as const,
      endArrow: "ARROW" as const,
      ...(provenance ? { provenance } : {}),
      ...(edge.sourceBlockId ? { sourceBlockId: edge.sourceBlockId } : {}),
    };
  });
  const doc: CanvasDocument = { schemaVersion: 1, elements, connections };
  return layoutDiagram(doc, canvasType === "MIND_MAP" ? "RADIAL" : "LAYERED");
}

/** Parse a stored revision content string back to structured JSON (documents). */
export function parseStoredJson(content: string): Record<string, unknown> {
  return parseJsonSafe<Record<string, unknown>>(content, {});
}
