import { describe, expect, it, vi } from "vitest";
import type { CanvasDocument } from "@onesource/shared";

const state = vi.hoisted(() => ({
  canvases: [] as Array<Record<string, unknown>>,
  artifacts: [] as Array<Record<string, unknown>>,
  revisions: [] as Array<Record<string, unknown>>,
  audit: [] as Array<Record<string, unknown>>,
}));

vi.mock("@onesource/database", () => {
  const fake = {
    canvas: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = state.canvases.find((c) => c["id"] === where.id);
        if (!row) return null;
        return { ...row, artifact: state.artifacts.find((a) => a["id"] === row["artifactId"]) };
      },
    },
    artifactRevision: {
      findUnique: async ({
        where,
      }: {
        where: { artifactId_version: { artifactId: string; version: number } };
      }) =>
        state.revisions.find(
          (r) =>
            r["artifactId"] === where.artifactId_version.artifactId &&
            r["version"] === where.artifactId_version.version,
        ) ?? null,
    },
    auditEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.audit.push(data);
        return data;
      },
    },
  };
  return { prisma: fake };
});

import { CanvasExportService } from "./canvas-export.service.js";

/**
 * 3.6.18/3.6.21 export gate: SVG escaping, selection-filtered JSON,
 * Mermaid, real PDF bytes, pinned revisions, and read-gated authz
 * (viewer may export what they can read; outsider 404s).
 */

function doc(): CanvasDocument {
  return {
    schemaVersion: 1,
    elements: [
      {
        id: "el-1",
        type: "node",
        position: { x: 0, y: 0 },
        content: { label: `<script>alert("x")</script> & Co`, nodeKind: "START" },
      },
      {
        id: "el-2",
        type: "node",
        position: { x: 200, y: 0 },
        content: { label: "End", nodeKind: "END" },
      },
    ],
    connections: [
      {
        id: "c-1",
        fromElementId: "el-1",
        toElementId: "el-2",
        kind: "CURVED",
        style: "SOLID",
        startArrow: "NONE",
        endArrow: "ARROW",
      },
    ],
  };
}

function seed() {
  state.canvases.length = 0;
  state.artifacts.length = 0;
  state.revisions.length = 0;
  state.audit.length = 0;
  state.artifacts.push({
    id: "art-1",
    projectId: "proj-1",
    type: "DIAGRAM",
    title: "My Flow!",
    status: "DRAFT",
    currentVersion: 2,
    createdBy: "user-1",
    updatedBy: "user-1",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  state.canvases.push({
    id: "can-1",
    artifactId: "art-1",
    canvasType: "USER_FLOW",
    rendererType: "STRUCTURED_SVG",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  state.revisions.push(
    {
      artifactId: "art-1",
      version: 1,
      content: JSON.stringify({
        schemaVersion: 1,
        elements: [
          {
            id: "old-1",
            type: "node",
            position: { x: 0, y: 0 },
            content: { label: "Old step", nodeKind: "START" },
          },
        ],
        connections: [],
      }),
      createdBy: "user-1",
      createdAt: new Date(),
    },
    {
      artifactId: "art-1",
      version: 2,
      content: JSON.stringify(doc()),
      createdBy: "user-1",
      createdAt: new Date(),
    },
  );
}

function makeService() {
  const authz = {
    assertProjectAccess: async (userId: string, projectId: string) => {
      if (userId === "outsider") {
        const err = new Error("Workspace not found") as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      return {
        project: { id: projectId, workspaceId: "ws-1", status: "ACTIVE" },
        role: userId === "viewer" ? "viewer" : "owner",
      };
    },
    assertRole: (role: string) => {
      if (role === "viewer") {
        const err = new Error("viewer cannot write") as Error & { status?: number };
        err.status = 403;
        throw err;
      }
    },
  };
  return new CanvasExportService(authz as never);
}

const decode = (b64: string) => Buffer.from(b64, "base64").toString("utf8");

describe("3.6.18 export formats", () => {
  it("SVG escapes label markup and carries a slugged filename", async () => {
    seed();
    const service = makeService();
    const result = await service.exportCanvas("user-1", "can-1", { format: "SVG" });
    const svg = decode(result.contentBase64);
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("<script>alert");
    expect(svg).toContain("&lt;script&gt;");
    expect(result.filename).toBe("my-flow.svg");
    expect(result.contentType).toBe("image/svg+xml");
    expect(state.audit.some((a) => a["action"] === "canvas.exported")).toBe(true);
  });

  it("JSON honors selection filtering; Mermaid renders flowchart text", async () => {
    seed();
    const service = makeService();
    const json = await service.exportCanvas("user-1", "can-1", {
      format: "JSON",
      elementIds: ["el-1"],
    });
    const parsed = JSON.parse(decode(json.contentBase64)) as CanvasDocument;
    expect(parsed.elements.map((e) => e.id)).toEqual(["el-1"]);
    expect(parsed.connections).toHaveLength(0);
    const mermaid = await service.exportCanvas("user-1", "can-1", { format: "MERMAID" });
    const text = decode(mermaid.contentBase64);
    expect(text.startsWith("flowchart TD")).toBe(true);
    expect(text).toContain("-->");
  });

  it("PDF produces real PDF bytes; pinned revision exports the old document", async () => {
    seed();
    const service = makeService();
    const pdf = await service.exportCanvas("user-1", "can-1", { format: "PDF" });
    const bytes = Buffer.from(pdf.contentBase64, "base64");
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.filename.endsWith(".pdf")).toBe(true);
    const pinned = await service.exportCanvas("user-1", "can-1", {
      format: "JSON",
      revision: 1,
    });
    const parsed = JSON.parse(decode(pinned.contentBase64)) as CanvasDocument;
    expect(parsed.elements.map((e) => e.id)).toEqual(["old-1"]);
  });

  it("authz: viewer may export (read), outsider 404s, unknown revision 404s", async () => {
    seed();
    const service = makeService();
    const asViewer = await service.exportCanvas("viewer", "can-1", { format: "SVG" });
    expect(asViewer.filename).toContain("my-flow");
    await expect(
      service.exportCanvas("outsider", "can-1", { format: "SVG" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.exportCanvas("user-1", "can-1", { format: "SVG", revision: 99 }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
