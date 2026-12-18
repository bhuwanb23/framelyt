import { BadRequestException, ConflictException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { CanvasDocument } from "@onesource/shared";

const state = vi.hoisted(() => ({
  artifacts: [] as Array<Record<string, unknown>>,
  revisions: [] as Array<Record<string, unknown>>,
  canvases: [] as Array<Record<string, unknown>>,
  audit: [] as Array<Record<string, unknown>>,
  seq: 0,
}));

vi.mock("@onesource/database", () => {
  const nextId = (prefix: string) => `${prefix}-${++state.seq}`;
  const now = () => new Date("2026-12-18T00:00:00Z");
  const fake = {
    artifact: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId("artifact"), createdAt: now(), updatedAt: now(), ...data };
        state.artifacts.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.artifacts.find((a) => a["id"] === where.id);
        Object.assign(row as object, data);
        return row;
      },
    },
    artifactRevision: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId("revision"), createdAt: now(), ...data };
        state.revisions.push(row);
        return row;
      },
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
      findMany: async ({ where }: { where: { artifactId: string } }) =>
        state.revisions.filter((r) => r["artifactId"] === where.artifactId),
    },
    canvas: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId("canvas"), createdAt: now(), updatedAt: now(), ...data };
        state.canvases.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = state.canvases.find((c) => c["id"] === where.id);
        if (!row) return null;
        return {
          ...row,
          artifact: state.artifacts.find((a) => a["id"] === row["artifactId"]),
        };
      },
      findMany: async ({ where }: { where: { artifact: { projectId: string } } }) =>
        state.canvases
          .filter((c) => {
            const artifact = state.artifacts.find((a) => a["id"] === c["artifactId"]);
            return artifact?.["projectId"] === where.artifact.projectId;
          })
          .map((c) => ({
            ...c,
            artifact: state.artifacts.find((a) => a["id"] === c["artifactId"]),
          })),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.canvases.find((c) => c["id"] === where.id);
        Object.assign(row as object, data);
        return row;
      },
    },
    auditEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.audit.push(data);
        return data;
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(fake),
  };
  return { prisma: fake };
});

import { CanvasService } from "./canvas.service.js";

/**
 * 3.6.2 domain gate: freeform + structured canvases create/save/reload/
 * duplicate through validated immutable revisions; stale writers get a
 * 409; invalid graphs are rejected before any write; outsider/viewer
 * authz blocks writes with nothing persisted.
 */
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
      if (role === "viewer") throw new Error("viewer cannot write");
    },
  };
  return new CanvasService(authz as never);
}

function docWithSticky(): CanvasDocument {
  return {
    schemaVersion: 1,
    elements: [
      {
        id: "s1",
        type: "sticky",
        position: { x: 10, y: 20 },
        content: { text: "Hello canvas", color: "#ffd966" },
      },
    ],
    connections: [],
  };
}

function reset() {
  state.artifacts = [];
  state.revisions = [];
  state.canvases = [];
  state.audit = [];
}

describe("CanvasService (3.6.2)", () => {
  it("creates a freeform canvas as CANVAS artifact revision 1", async () => {
    reset();
    const dto = await makeService().createCanvas("owner", "project-1", {
      title: "Brainstorm",
      canvasType: "FREEFORM",
    });
    expect(dto.currentRevision).toBe(1);
    expect(dto.rendererType).toBe("FREEFORM_SVG");
    expect(dto.document.elements).toEqual([]);
    expect(state.artifacts[0]?.["type"]).toBe("CANVAS");
  });

  it("creates a structured canvas as DIAGRAM artifact with the structured renderer", async () => {
    reset();
    const dto = await makeService().createCanvas("owner", "project-1", {
      title: "Booking flow",
      canvasType: "USER_FLOW",
      document: docWithSticky(),
    });
    expect(dto.rendererType).toBe("STRUCTURED_SVG");
    expect(dto.document.elements).toHaveLength(1);
    expect(state.artifacts[0]?.["type"]).toBe("DIAGRAM");
  });

  it("saves revision 2, rejects stale writers with 409, and reloads byte-identical content", async () => {
    reset();
    const svc = makeService();
    const created = await svc.createCanvas("owner", "project-1", {
      title: "Flow",
      canvasType: "FLOWCHART",
    });
    const saved = await svc.saveRevision("owner", created.id, {
      expectedRevision: 1,
      document: docWithSticky(),
      label: "first pass",
    });
    expect(saved.currentRevision).toBe(2);
    expect(saved.document.elements[0]?.id).toBe("s1");

    await expect(
      svc.saveRevision("owner", created.id, { expectedRevision: 1, document: docWithSticky() }),
    ).rejects.toBeInstanceOf(ConflictException);

    const reloaded = await svc.getCanvas("owner", created.id);
    expect(reloaded.currentRevision).toBe(2);
    expect(reloaded.document).toEqual(docWithSticky());

    const rev1 = await svc.getRevision("owner", created.id, 1);
    expect(rev1.document.elements).toEqual([]);
    const summaries = await svc.listRevisions("owner", created.id);
    expect(summaries.map((s) => s.version)).toEqual([1, 2]);
    expect(summaries[1]?.label).toBe("first pass");
  });

  it("rejects an invalid document (dangling connection) without writing", async () => {
    reset();
    const svc = makeService();
    const created = await svc.createCanvas("owner", "project-1", {
      title: "Flow",
      canvasType: "FLOWCHART",
    });
    const invalid: CanvasDocument = {
      schemaVersion: 1,
      elements: [],
      connections: [
        {
          id: "c1",
          fromElementId: "ghost",
          toElementId: "also-ghost",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
      ],
    };
    await expect(
      svc.saveRevision("owner", created.id, { expectedRevision: 1, document: invalid }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(state.revisions).toHaveLength(1);
  });

  it("duplicates a canvas with copied document and fresh revision 1", async () => {
    reset();
    const svc = makeService();
    const created = await svc.createCanvas("owner", "project-1", {
      title: "Original",
      canvasType: "MIND_MAP",
      document: docWithSticky(),
    });
    const copy = await svc.duplicateCanvas("owner", created.id, {});
    expect(copy.id).not.toBe(created.id);
    expect(copy.title).toBe("Original (copy)");
    expect(copy.currentRevision).toBe(1);
    expect(copy.document).toEqual(docWithSticky());
    expect(copy.rendererType).toBe("STRUCTURED_SVG");
  });

  it("blocks outsider creates and viewer writes with nothing persisted", async () => {
    reset();
    const svc = makeService();
    await expect(
      svc.createCanvas("outsider", "project-1", { title: "Nope", canvasType: "FREEFORM" }),
    ).rejects.toThrow();
    expect(state.artifacts).toHaveLength(0);

    const created = await svc.createCanvas("owner", "project-1", {
      title: "Mine",
      canvasType: "FREEFORM",
    });
    await expect(
      svc.saveRevision("viewer", created.id, { expectedRevision: 1, document: docWithSticky() }),
    ).rejects.toThrow("viewer cannot write");
    expect(state.revisions).toHaveLength(1);
  });
});

describe("CanvasService templates (3.6.7)", () => {
  it("lists twelve template summaries for a project member", async () => {
    reset();
    const svc = makeService();
    const summaries = await svc.listCanvasTemplates("owner", "project-1");
    expect(summaries).toHaveLength(12);
    expect(summaries.map((row) => row.id)).toContain("user-journey");
    expect(summaries.map((row) => row.id)).toContain("impact-effort-matrix");
  });

  it("instantiates a user journey as a structured canvas at revision 1", async () => {
    reset();
    const svc = makeService();
    const dto = await svc.instantiateFromTemplate("owner", "project-1", {
      templateId: "user-journey",
      title: "Onboarding journey",
    });
    expect(dto.title).toBe("Onboarding journey");
    expect(dto.canvasType).toBe("USER_JOURNEY");
    expect(dto.rendererType).toBe("STRUCTURED_SVG");
    expect(dto.currentRevision).toBe(1);
    expect(dto.document.elements.length).toBeGreaterThanOrEqual(6);
    expect(dto.document.connections.length).toBeGreaterThanOrEqual(1);
    expect(state.artifacts[0]?.["type"]).toBe("DIAGRAM");
    expect(state.revisions).toHaveLength(1);
  });

  it("rejects unknown template ids with a 400 and persists nothing", async () => {
    reset();
    const svc = makeService();
    await expect(
      svc.instantiateFromTemplate("owner", "project-1", {
        templateId: "no-such-template",
        title: "Nope",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(state.artifacts).toHaveLength(0);
    expect(state.canvases).toHaveLength(0);
  });

  it("blocks outsiders from instantiating templates", async () => {
    reset();
    const svc = makeService();
    await expect(
      svc.instantiateFromTemplate("outsider", "project-1", {
        templateId: "mind-map",
        title: "Nope",
      }),
    ).rejects.toThrow();
    expect(state.artifacts).toHaveLength(0);
  });
});
