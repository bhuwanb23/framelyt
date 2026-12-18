import { BadRequestException, ConflictException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { CanvasDocument } from "@onesource/shared";

const state = vi.hoisted(() => ({
  canvases: [] as Array<Record<string, unknown>>,
  artifacts: [] as Array<Record<string, unknown>>,
  revisions: [] as Array<Record<string, unknown>>,
  entities: [] as Array<Record<string, unknown>>,
  changes: [] as Array<Record<string, unknown>>,
  audit: [] as Array<Record<string, unknown>>,
  documentUpdates: [] as Array<Record<string, unknown>>,
  savedRevisions: [] as Array<Record<string, unknown>>,
  nextData: null as unknown,
  gatewayCalls: 0,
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
    productEntity: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.entities.find((e) => e["id"] === where.id) ?? null,
      findMany: async ({ where }: { where: { id?: { in: string[] }; projectId?: string } }) =>
        state.entities.filter(
          (e) =>
            (!where.projectId || e["projectId"] === where.projectId) &&
            (!where.id || where.id.in.includes(String(e["id"]))),
        ),
    },
    changeRecord: {
      findFirst: async () => state.changes[0] ?? null,
      findMany: async () => state.changes,
    },
    document: {
      update: async ({ where, data }: { where: unknown; data: Record<string, unknown> }) => {
        state.documentUpdates.push({ where, data });
        return { ...data };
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

import { CanvasAiService } from "./canvas-ai.service.js";
import { CanvasBrainService } from "./canvas-brain.service.js";
import { CanvasConversionService } from "./canvas-conversion.service.js";

/**
 * 3.6.8–3.6.14 API gate (mocked gateway, document-generation
 * precedent): generation assembles a valid editable document with
 * assumptions; edit previews mutate only a copy and stale
 * baseRevisions 409; selection scope rejects out-of-scope ops;
 * refresh stamps link versions; links report stale/broken; canvas
 * conversion produces a provenance-stamped document draft.
 */

function flowDoc(): CanvasDocument {
  return {
    schemaVersion: 1,
    elements: [
      {
        id: "start",
        type: "node",
        position: { x: 0, y: 0 },
        content: { label: "Start", nodeKind: "START" },
      },
      {
        id: "verify",
        type: "node",
        position: { x: 300, y: 0 },
        content: { label: "Verify email", nodeKind: "PROCESS" },
        productEntityId: "ent-1",
        entityType: "REQUIREMENT",
        linkMode: "PINNED",
        referencedVersion: 2,
        lastSyncedVersion: 2,
      },
      {
        id: "end",
        type: "node",
        position: { x: 600, y: 0 },
        content: { label: "End", nodeKind: "END" },
      },
      { id: "note-1", type: "sticky", position: { x: 0, y: 200 }, content: { text: "unrelated" } },
    ],
    connections: [
      {
        id: "e1",
        fromElementId: "start",
        toElementId: "verify",
        kind: "CURVED",
        style: "SOLID",
        startArrow: "NONE",
        endArrow: "ARROW",
      },
      {
        id: "e2",
        fromElementId: "verify",
        toElementId: "end",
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
  state.entities.length = 0;
  state.changes.length = 0;
  state.audit.length = 0;
  state.documentUpdates.length = 0;
  state.savedRevisions.length = 0;
  state.gatewayCalls = 0;
  state.artifacts.push({
    id: "art-1",
    projectId: "proj-1",
    type: "DIAGRAM",
    title: "Onboarding flow",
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
  state.revisions.push({
    artifactId: "art-1",
    version: 2,
    content: JSON.stringify(flowDoc()),
    createdBy: "user-1",
  });
  state.entities.push({
    id: "ent-1",
    projectId: "proj-1",
    type: "REQUIREMENT",
    title: "Email verification",
    status: "ACTIVE",
    version: 3,
    payloadJson: "{}",
  });
  state.changes.push({
    subject: "ENTITY",
    subjectId: "ent-1",
    versionFrom: 2,
    versionTo: 3,
    fieldsJson: JSON.stringify(["payload.mandatory"]),
  });
}

function makeServices() {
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
  const ai = {
    generateStructured: async () => {
      state.gatewayCalls += 1;
      return {
        data: state.nextData,
        provider: "test",
        model: "fake",
        rawText: "",
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
        cost: null,
      };
    },
  };
  const context = {
    buildContext: async () => ({
      systemPrompt: "sys",
      userPrompt: "User request:\nctx",
      sources: [{ title: "Project doc", refId: "src-1" }],
    }),
  };
  const canvases = {
    saveRevision: async (_userId: string, canvasId: string, input: Record<string, unknown>) => {
      state.savedRevisions.push({ canvasId, ...input });
      const doc = input["document"] as CanvasDocument;
      return {
        id: canvasId,
        artifactId: "art-1",
        projectId: "proj-1",
        title: "Onboarding flow",
        canvasType: "USER_FLOW",
        rendererType: "STRUCTURED_SVG",
        status: "DRAFT",
        currentRevision: 3,
        document: doc,
        createdBy: "user-1",
        updatedBy: "user-1",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    },
  };
  const documents = {
    createDocument: async (_u: string, _p: string, input: Record<string, unknown>) => ({
      id: "doc-1",
      artifactId: "doc-art-1",
      projectId: "proj-1",
      workspaceId: "ws-1",
      title: input["title"],
      documentType: input["documentType"],
      status: "DRAFT",
      currentRevision: 1,
      contentFormat: "JSON",
      content: input["content"],
      createdBy: "user-1",
      updatedBy: "user-1",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
  };
  const args = [ai, context, authz, canvases] as never[];
  const aiService = new CanvasAiService(...(args as [never, never, never, never]));
  const brainService = new CanvasBrainService(authz as never);
  const conversionService = new CanvasConversionService(
    ai as never,
    context as never,
    authz as never,
    documents as never,
  );
  return { aiService, brainService, conversionService };
}

describe("3.6.8 AI generation", () => {
  it("assembles a valid editable diagram with assumptions and context sources", async () => {
    seed();
    const { aiService } = makeServices();
    state.nextData = {
      canvasType: "USER_FLOW",
      nodes: [
        { key: "s", label: "Start", nodeKind: "START" },
        { key: "b", label: "Book", nodeKind: "PROCESS" },
        { key: "e", label: "Done", nodeKind: "END" },
      ],
      edges: [
        { fromKey: "s", toKey: "b" },
        { fromKey: "b", toKey: "e" },
      ],
      assumptions: ["Assumes online payment."],
      sourceReferences: [],
    };
    const preview = await aiService.generatePreview("user-1", "proj-1", {
      prompt: "Create a user flow for booking a doctor appointment.",
      title: "Booking flow",
    });
    expect(preview.document.elements.filter((el) => el.type === "node")).toHaveLength(3);
    expect(preview.document.connections).toHaveLength(2);
    expect(preview.assumptions).toEqual(["Assumes online payment."]);
    expect(preview.sourceReferences).toContain("Project doc");
    expect(preview.canvasType).toBe("USER_FLOW");
    // Layout actually applied: nodes at distinct layered x positions.
    const xs = new Set(preview.document.elements.map((el) => el.position.x));
    expect(xs.size).toBeGreaterThan(1);
  });

  it("rejects invalid model output and blocks viewers before any AI call", async () => {
    seed();
    const { aiService } = makeServices();
    state.nextData = { broken: true };
    await expect(
      aiService.generatePreview("user-1", "proj-1", { prompt: "x" }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const calls = state.gatewayCalls;
    await expect(aiService.generatePreview("viewer", "proj-1", { prompt: "x" })).rejects.toThrow();
    expect(state.gatewayCalls).toBe(calls);
  });
});

describe("3.6.9/3.6.10 AI editing", () => {
  const editOutput = {
    operations: [
      {
        kind: "UPDATE_ELEMENT",
        elementId: "verify",
        patch: { content: { label: "Verify email (optional)" } },
      },
      {
        kind: "ADD_ELEMENT",
        element: {
          id: "recovery",
          type: "node",
          position: { x: 300, y: 200 },
          content: { label: "Resend verification", nodeKind: "PROCESS" },
        },
      },
    ],
    summary: "Made verification optional and added recovery.",
    assumptions: [],
  };

  it("previews without persisting, then apply saves one new revision", async () => {
    seed();
    const { aiService } = makeServices();
    state.nextData = editOutput;
    const preview = await aiService.editPreview("user-1", "can-1", {
      prompt: "Make email verification optional",
      baseRevision: 2,
    });
    expect(preview.baseRevision).toBe(2);
    expect(preview.previewDocument.elements.some((el) => el.id === "recovery")).toBe(true);
    expect(state.savedRevisions).toHaveLength(0);

    const dto = await aiService.applyEdit("user-1", "can-1", {
      baseRevision: 2,
      operations: editOutput.operations as never,
    });
    expect(dto.currentRevision).toBe(3);
    expect(state.savedRevisions).toHaveLength(1);
    expect(state.savedRevisions[0]?.["expectedRevision"]).toBe(2);
  });

  it("409s on stale baseRevision for both preview and apply", async () => {
    seed();
    const { aiService } = makeServices();
    state.nextData = editOutput;
    await expect(
      aiService.editPreview("user-1", "can-1", { prompt: "x", baseRevision: 1 }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      aiService.applyEdit("user-1", "can-1", {
        baseRevision: 1,
        operations: editOutput.operations as never,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(state.savedRevisions).toHaveLength(0);
  });

  it("rejects out-of-selection operations in selection mode", async () => {
    seed();
    const { aiService } = makeServices();
    state.nextData = {
      operations: [
        { kind: "UPDATE_ELEMENT", elementId: "note-1", patch: { content: { text: "hacked" } } },
      ],
      summary: "bad",
      assumptions: [],
    };
    await expect(
      aiService.editPreview("user-1", "can-1", {
        prompt: "edit the sticky",
        baseRevision: 2,
        selection: { elementIds: ["verify"], connectionIds: [] },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(state.savedRevisions).toHaveLength(0);
  });
});

describe("3.6.11/3.6.12 brain links + refresh", () => {
  it("resolves stale state with the latest change record", async () => {
    seed();
    const { brainService } = makeServices();
    const links = await brainService.getLinks("user-1", "can-1");
    expect(links).toHaveLength(1);
    expect(links[0]?.stale).toBe(true);
    expect(links[0]?.broken).toBe(false);
    expect(links[0]?.entity?.version).toBe(3);
    expect(links[0]?.latestChange?.fields).toContain("payload.mandatory");
  });

  it("refresh preview updates the node and stamps the synced version", async () => {
    seed();
    const { aiService } = makeServices();
    state.nextData = {
      operations: [
        {
          kind: "UPDATE_ELEMENT",
          elementId: "verify",
          patch: { content: { label: "Verify email (optional)" } },
        },
        {
          kind: "LINK_ENTITY",
          elementId: "verify",
          productEntityId: "ent-1",
          entityType: "REQUIREMENT",
          linkMode: "PINNED",
          referencedVersion: 3,
          lastSyncedVersion: 3,
        },
      ],
      summary: "Refreshed from requirement v3.",
      assumptions: [],
    };
    const preview = await aiService.refreshPreview("user-1", "can-1", {
      elementIds: ["verify"],
      baseRevision: 2,
    });
    const verify = preview.previewDocument.elements.find((el) => el.id === "verify");
    expect(verify?.lastSyncedVersion).toBe(3);
    expect(verify?.type === "node" && verify.content.label).toBe("Verify email (optional)");
    expect(state.savedRevisions).toHaveLength(0);
  });
});

describe("3.6.13 conversion", () => {
  it("previews a document draft with source provenance, then apply stamps it", async () => {
    seed();
    const { conversionService } = makeServices();
    state.nextData = {
      title: "Onboarding stories",
      sections: [
        { heading: "Verify email", level: 2, paragraphs: ["As a user I verify my email."] },
      ],
      assumptions: [],
    };
    const preview = await conversionService.convertPreview("user-1", "can-1", {
      conversionKind: "USER_STORIES",
      elementIds: ["verify"],
    });
    expect(preview.documentType).toBe("USER_STORIES");
    expect(preview.sourceElementIds).toEqual(["verify"]);
    expect(preview.content).toContain("Verify email");

    const created = await conversionService.convertApply("user-1", "can-1", {
      title: preview.title,
      conversionKind: "USER_STORIES",
      documentType: preview.documentType,
      content: preview.content,
      sourceElementIds: preview.sourceElementIds,
    });
    expect(created.artifactId).toBe("doc-art-1");
    expect(state.documentUpdates[0]?.["data"]).toMatchObject({
      sourceArtifactId: "art-1",
      sourceElementIdsJson: JSON.stringify(["verify"]),
    });
  });

  it("rejects conversions that do not fit the canvas type", async () => {
    seed();
    const { conversionService } = makeServices();
    await expect(
      conversionService.convertPreview("user-1", "can-1", { conversionKind: "FEATURE_LIST" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
