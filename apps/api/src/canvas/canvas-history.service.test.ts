import { describe, expect, it, vi } from "vitest";
import type { CanvasDocument } from "@onesource/shared";

const state = vi.hoisted(() => ({
  canvases: [] as Array<Record<string, unknown>>,
  artifacts: [] as Array<Record<string, unknown>>,
  revisions: [] as Array<Record<string, unknown>>,
  audit: [] as Array<Record<string, unknown>>,
  savedRevisions: [] as Array<Record<string, unknown>>,
  duplicated: [] as Array<Record<string, unknown>>,
}));

vi.mock("@onesource/database", () => {
  const fake = {
    canvas: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = state.canvases.find((c) => c["id"] === where.id);
        if (!row) return null;
        return { ...row, artifact: state.artifacts.find((a) => a["id"] === row["artifactId"]) };
      },
      findMany: async ({ where }: { where: { branchOfArtifactId: string } }) =>
        state.canvases
          .filter((c) => c["branchOfArtifactId"] === where.branchOfArtifactId)
          .map((row) => ({
            ...row,
            artifact: state.artifacts.find((a) => a["id"] === row["artifactId"]),
          })),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.canvases.find((c) => c["id"] === where.id);
        if (!row) return null;
        Object.assign(row, data);
        return {
          ...row,
          artifact: state.artifacts.find((a) => a["id"] === row["artifactId"]),
        };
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
      update: async ({
        where,
        data,
      }: {
        where: { artifactId_version: { artifactId: string; version: number } };
        data: Record<string, unknown>;
      }) => {
        const row = state.revisions.find(
          (r) =>
            r["artifactId"] === where.artifactId_version.artifactId &&
            r["version"] === where.artifactId_version.version,
        );
        if (row) Object.assign(row, data);
        return row ?? null;
      },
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

import { CanvasHistoryService } from "./canvas-history.service.js";

/**
 * 3.6.15 API gate (mocked prisma/CanvasService): restore is
 * copy-forward (new revision, label "Restored from vN"), labels
 * mutate only the revision row, compare uses the shared diff, and
 * adopt-preview builds a validated batch (UPDATE same-id, ADD new,
 * CONNECT with collision-remapped ids).
 */

function docWith(labels: string[]): CanvasDocument {
  return {
    schemaVersion: 1,
    elements: labels.map((label, i) => ({
      id: `el-${i + 1}`,
      type: "node" as const,
      position: { x: i * 200, y: 0 },
      content: { label, nodeKind: "PROCESS" as const },
    })),
    connections: labels.slice(1).map((_, i) => ({
      id: `c-${i + 1}`,
      fromElementId: `el-${i + 1}`,
      toElementId: `el-${i + 2}`,
      kind: "CURVED" as const,
      style: "SOLID" as const,
      startArrow: "NONE" as const,
      endArrow: "ARROW" as const,
    })),
  };
}

function seed() {
  state.canvases.length = 0;
  state.artifacts.length = 0;
  state.revisions.length = 0;
  state.audit.length = 0;
  state.savedRevisions.length = 0;
  state.duplicated.length = 0;
  state.artifacts.push(
    {
      id: "art-1",
      projectId: "proj-1",
      type: "DIAGRAM",
      title: "Onboarding",
      status: "DRAFT",
      currentVersion: 2,
      createdBy: "user-1",
      updatedBy: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: "art-2",
      projectId: "proj-1",
      type: "DIAGRAM",
      title: "Variant",
      status: "DRAFT",
      currentVersion: 1,
      createdBy: "user-1",
      updatedBy: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  );
  state.canvases.push(
    {
      id: "can-1",
      artifactId: "art-1",
      canvasType: "USER_FLOW",
      rendererType: "STRUCTURED_SVG",
      branchOfArtifactId: null,
      branchName: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: "can-2",
      artifactId: "art-2",
      canvasType: "USER_FLOW",
      rendererType: "STRUCTURED_SVG",
      branchOfArtifactId: null,
      branchName: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  );
  state.revisions.push(
    {
      artifactId: "art-1",
      version: 1,
      content: JSON.stringify(docWith(["Start", "End"])),
      label: null,
      createdBy: "user-1",
      createdAt: new Date(),
    },
    {
      artifactId: "art-1",
      version: 2,
      content: JSON.stringify(docWith(["Start", "Verify", "End"])),
      label: null,
      createdBy: "user-1",
      createdAt: new Date(),
    },
    {
      artifactId: "art-2",
      version: 1,
      content: JSON.stringify(docWith(["Start", "Verify variant", "End", "Extra step"])),
      label: null,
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
  const canvases = {
    saveRevision: async (_userId: string, canvasId: string, input: Record<string, unknown>) => {
      state.savedRevisions.push({ canvasId, ...input });
      return {
        id: canvasId,
        artifactId: "art-1",
        projectId: "proj-1",
        title: "Onboarding",
        canvasType: "USER_FLOW",
        rendererType: "STRUCTURED_SVG",
        status: "DRAFT",
        currentRevision: 3,
        document: input["document"],
        createdBy: "user-1",
        updatedBy: "user-1",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    },
    duplicateCanvas: async (_userId: string, canvasId: string, input: { title?: string }) => {
      state.duplicated.push({ canvasId, title: input.title });
      state.canvases.push({
        id: "can-branch",
        artifactId: "art-branch",
        canvasType: "USER_FLOW",
        rendererType: "STRUCTURED_SVG",
        branchOfArtifactId: null,
        branchName: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      state.artifacts.push({
        id: "art-branch",
        projectId: "proj-1",
        type: "DIAGRAM",
        title: input.title ?? "copy",
        status: "DRAFT",
        currentVersion: 1,
        createdBy: "user-1",
        updatedBy: "user-1",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      return {
        id: "can-branch",
        artifactId: "art-branch",
        title: input.title ?? "copy",
        currentRevision: 1,
      };
    },
  };
  return new CanvasHistoryService(authz as never, canvases as never);
}

describe("3.6.15 restore + labels", () => {
  it("restore copy-forwards the old document as a new labeled revision", async () => {
    seed();
    const service = makeService();
    const dto = await service.restoreRevision("user-1", "can-1", {
      version: 1,
      expectedRevision: 2,
    });
    expect(dto.currentRevision).toBe(3);
    expect(state.savedRevisions).toHaveLength(1);
    expect(state.savedRevisions[0]?.["label"]).toBe("Restored from v1");
    const doc = state.savedRevisions[0]?.["document"] as CanvasDocument;
    expect(doc.elements.map((e) => e.id)).toEqual(["el-1", "el-2"]);
  });

  it("restore of a missing revision 404s; viewer restore 403s", async () => {
    seed();
    const service = makeService();
    await expect(
      service.restoreRevision("user-1", "can-1", { version: 99, expectedRevision: 2 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.restoreRevision("viewer", "can-1", { version: 1, expectedRevision: 2 }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      service.restoreRevision("outsider", "can-1", { version: 1, expectedRevision: 2 }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("labels a revision and 404s on unknown versions", async () => {
    seed();
    const service = makeService();
    const summary = await service.setRevisionLabel("user-1", "can-1", 1, {
      label: "Baseline before AI",
    });
    expect(summary.label).toBe("Baseline before AI");
    expect(state.revisions[0]?.["label"]).toBe("Baseline before AI");
    await expect(
      service.setRevisionLabel("user-1", "can-1", 42, { label: "x" }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("3.6.15 compare + branches", () => {
  it("diffs two revisions and two canvases via the shared diff", async () => {
    seed();
    const service = makeService();
    const revDiff = await service.compareRevisions("user-1", "can-1", 1, 2);
    expect(revDiff.addedElements.map((e) => e.id)).toContain("el-3");
    expect(revDiff.changedElements.map((e) => e.id)).toContain("el-2");
    const canvasDiff = await service.compareCanvases("user-1", {
      leftCanvasId: "can-1",
      rightCanvasId: "can-2",
    });
    expect(canvasDiff.addedElements.map((e) => e.id)).toContain("el-4");
  });

  it("creates a stamped branch and lists it", async () => {
    seed();
    const service = makeService();
    const branch = await service.createBranch("user-1", "can-1", { name: "experiment" });
    expect(branch.branchName).toBe("experiment");
    expect(branch.branchOfArtifactId).toBe("art-1");
    expect(state.duplicated[0]?.["title"]).toContain("experiment");
    const listed = await service.listBranches("user-1", "can-1");
    expect(listed.map((b) => b.branchName)).toEqual(["experiment"]);
  });
});

describe("3.6.15 adopt-merge preview", () => {
  it("UPDATEs same-id elements, ADDs new ones, remaps colliding connection ids", async () => {
    seed();
    const service = makeService();
    const preview = await service.adoptPreview("user-1", "can-1", {
      sourceCanvasId: "can-2",
      elementIds: [],
      connectionIds: [],
    });
    const kinds = preview.batch.operations.map((op) => op.kind);
    expect(kinds).toContain("UPDATE_ELEMENT");
    expect(kinds).toContain("ADD_ELEMENT");
    const connects = preview.batch.operations.filter((op) => op.kind === "CONNECT");
    // Target already has c-1/c-2, so adopted connections get remapped ids.
    expect(connects.length).toBe(3);
    for (const op of connects) {
      if (op.kind === "CONNECT") expect(["c-1", "c-2"]).not.toContain(op.connection.id);
    }
    expect(preview.previewDocument.elements).toHaveLength(4);
    expect(preview.baseRevision).toBe(2);
  });

  it("viewer cannot adopt (write gate) but can compare", async () => {
    seed();
    const service = makeService();
    await expect(
      service.adoptPreview("viewer", "can-1", {
        sourceCanvasId: "can-2",
        elementIds: [],
        connectionIds: [],
      }),
    ).rejects.toMatchObject({ status: 403 });
    const diff = await service.compareRevisions("viewer", "can-1", 1, 2);
    expect(diff.addedElements.length).toBeGreaterThan(0);
  });
});
