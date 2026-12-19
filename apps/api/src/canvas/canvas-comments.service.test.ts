import { describe, expect, it, vi } from "vitest";
import type { CanvasDocument } from "@onesource/shared";

const state = vi.hoisted(() => ({
  canvases: [] as Array<Record<string, unknown>>,
  artifacts: [] as Array<Record<string, unknown>>,
  revisions: [] as Array<Record<string, unknown>>,
  comments: [] as Array<Record<string, unknown>>,
  audit: [] as Array<Record<string, unknown>>,
  users: [] as Array<Record<string, unknown>>,
  seq: 0,
}));

vi.mock("@onesource/database", () => {
  const withAuthor = (row: Record<string, unknown>) => ({
    ...row,
    author: state.users.find((u) => u["id"] === row["authorId"]) ?? { name: "Unknown" },
  });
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
    canvasComment: {
      findMany: async ({ where }: { where: { canvasId: string } }) =>
        state.comments.filter((c) => c["canvasId"] === where.canvasId).map(withAuthor),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = state.comments.find((c) => c["id"] === where.id);
        return row ? withAuthor(row) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.seq += 1;
        const row = {
          id: `com-${state.seq}`,
          parentId: null,
          elementId: null,
          resolvedAt: null,
          resolvedById: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.comments.push(row);
        return withAuthor(row);
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.comments.find((c) => c["id"] === where.id);
        if (!row) return null;
        Object.assign(row, data);
        return withAuthor(row);
      },
    },
    auditEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.audit.push(data);
        return data;
      },
      findMany: async ({ where }: { where: { entity: string; entityId: string } }) =>
        state.audit
          .filter((a) => a["entity"] === where.entity && a["entityId"] === where.entityId)
          .map((a, i) => ({ id: `audit-${i}`, createdAt: new Date(), ...a })),
    },
  };
  return { prisma: fake };
});

import { CanvasCommentsService } from "./canvas-comments.service.js";

/**
 * 3.6.16 API gate: threaded comments anchored to elements, member
 * write gate, resolve/reopen, and the audit-fed activity stream.
 */

function doc(): CanvasDocument {
  return {
    schemaVersion: 1,
    elements: [
      {
        id: "el-1",
        type: "node",
        position: { x: 0, y: 0 },
        content: { label: "Start", nodeKind: "START" },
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
  state.comments.length = 0;
  state.audit.length = 0;
  state.users.length = 0;
  state.seq = 0;
  state.users.push({ id: "user-1", name: "Ada Owner" }, { id: "user-2", name: "Vic Viewer" });
  state.artifacts.push({
    id: "art-1",
    projectId: "proj-1",
    type: "DIAGRAM",
    title: "Flow",
    status: "DRAFT",
    currentVersion: 1,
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
  state.revisions.push({
    artifactId: "art-1",
    version: 1,
    content: JSON.stringify(doc()),
    createdBy: "user-1",
    createdAt: new Date(),
  });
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
  return new CanvasCommentsService(authz as never);
}

describe("3.6.16 comments", () => {
  it("creates an element-anchored comment with mentions and lists it threaded with labels", async () => {
    seed();
    const service = makeService();
    const created = await service.createComment("user-1", "can-1", {
      elementId: "el-1",
      body: "Should we merge these steps?",
      mentions: ["user-2"],
    });
    expect(created.elementLabel).toContain("Start");
    expect(created.mentions).toEqual(["user-2"]);
    const reply = await service.replyToComment("user-1", "can-1", created.id, {
      body: "Yes, after review.",
    });
    expect(reply.parentId).toBe(created.id);
    expect(reply.elementId).toBe("el-1");
    const list = await service.listComments("user-1", "can-1");
    expect(list).toHaveLength(1);
    expect(list[0]?.replies).toHaveLength(1);
    expect(list[0]?.replies?.[0]?.body).toBe("Yes, after review.");
    expect(list[0]?.authorName).toBe("Ada Owner");
  });

  it("rejects comments on missing elements and replies to foreign threads", async () => {
    seed();
    const service = makeService();
    await expect(
      service.createComment("user-1", "can-1", { elementId: "ghost", body: "hi" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.replyToComment("user-1", "can-1", "missing", { body: "hi" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("resolve toggles state both ways; viewer cannot post (403), outsider 404s", async () => {
    seed();
    const service = makeService();
    const created = await service.createComment("user-1", "can-1", {
      body: "Canvas-wide note",
    });
    expect(created.elementId).toBeNull();
    const resolved = await service.resolveComment("user-1", "can-1", created.id, {
      resolved: true,
    });
    expect(resolved.resolvedAt).not.toBeNull();
    const reopened = await service.resolveComment("user-1", "can-1", created.id, {
      resolved: false,
    });
    expect(reopened.resolvedAt).toBeNull();
    await expect(service.createComment("viewer", "can-1", { body: "nope" })).rejects.toMatchObject({
      status: 403,
    });
    await expect(service.listComments("outsider", "can-1")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("activity feed reads the canvas audit stream newest-first shape", async () => {
    seed();
    const service = makeService();
    await service.createComment("user-1", "can-1", { body: "note" });
    const feed = await service.listActivity("user-1", "can-1");
    expect(feed).toHaveLength(1);
    expect(feed[0]?.action).toBe("canvas.commented");
    expect(feed[0]?.metadata["elementId"] ?? null).toBeNull();
  });
});
