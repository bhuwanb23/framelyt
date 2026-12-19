import { describe, expect, it, vi } from "vitest";
import type { CanvasDocument } from "@onesource/shared";

const state = vi.hoisted(() => ({
  canvases: [] as Array<Record<string, unknown>>,
  artifacts: [] as Array<Record<string, unknown>>,
  revisions: [] as Array<Record<string, unknown>>,
  reports: [] as Array<Record<string, unknown>>,
  audit: [] as Array<Record<string, unknown>>,
  nextData: null as unknown,
  seq: 0,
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
    canvasQualityReport: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.seq += 1;
        const row = { id: `rep-${state.seq}`, createdAt: new Date(), ...data };
        state.reports.push(row);
        return row;
      },
      findFirst: async () => state.reports[state.reports.length - 1] ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.reports.find((r) => r["id"] === where.id);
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

import { CanvasCritiqueService } from "./canvas-critique.service.js";

/**
 * 3.6.19 API gate: deterministic diagram-quality findings merge with
 * AI findings (unknown element ids filtered, duplicates dropped),
 * the report persists with the disclaimer, and resolutions stick to
 * the latest report.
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
      // el-3 is disconnected -> deterministic DISCONNECTED_NODE finding.
      {
        id: "el-3",
        type: "node",
        position: { x: 400, y: 300 },
        content: { label: "Orphan step", nodeKind: "PROCESS" },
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
  state.reports.length = 0;
  state.audit.length = 0;
  state.seq = 0;
  state.nextData = null;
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
  const ai = {
    generateStructured: async () => ({
      data: state.nextData,
      provider: "test",
      model: "fake",
      rawText: "",
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      cost: null,
    }),
  };
  const context = {
    buildContext: async () => ({ systemPrompt: "sys", userPrompt: "ctx", sources: [] }),
  };
  return new CanvasCritiqueService(ai as never, context as never, authz as never);
}

describe("3.6.19 critique", () => {
  it("merges deterministic + AI findings, filters phantom element ids, persists with disclaimer", async () => {
    seed();
    state.nextData = {
      findings: [
        {
          category: "MISSING_STEPS",
          severity: "warning",
          elementIds: ["el-1", "ghost-el"],
          message: "Payment failure recovery looks missing",
          suggestion: "Add a retry step",
        },
        {
          category: "UX_FRICTION",
          severity: "info",
          elementIds: ["el-3"],
          message: "Orphan step confuses the flow",
        },
      ],
    };
    const service = makeService();
    const report = await service.critiqueCanvas("user-1", "can-1", {});
    const deterministic = report.findings.filter((f) => f.source === "DETERMINISTIC");
    const aiFindings = report.findings.filter((f) => f.source === "AI");
    expect(deterministic.length).toBeGreaterThan(0);
    expect(deterministic.some((f) => f.id.startsWith("det-"))).toBe(true);
    expect(aiFindings).toHaveLength(2);
    // ghost-el filtered out by the service
    expect(aiFindings[0]?.elementIds).toEqual(["el-1"]);
    expect(report.disclaimer).toContain("candidates to investigate");
    expect(state.reports).toHaveLength(1);
    const latest = await service.getLatestReport("user-1", "can-1");
    expect(latest?.id).toBe(report.id);
  });

  it("latest report is null before the first run; resolve toggles findings", async () => {
    seed();
    state.nextData = { findings: [] };
    const service = makeService();
    expect(await service.getLatestReport("user-1", "can-1")).toBeNull();
    const report = await service.critiqueCanvas("user-1", "can-1", {});
    const first = report.findings[0];
    expect(first).toBeDefined();
    const resolved = await service.resolveFindings("user-1", "can-1", {
      findingIds: [first!.id],
      resolved: true,
    });
    expect(resolved.findings.find((f) => f.id === first!.id)?.resolved).toBe(true);
    const reopened = await service.resolveFindings("user-1", "can-1", {
      findingIds: [first!.id],
      resolved: false,
    });
    expect(reopened.findings.find((f) => f.id === first!.id)?.resolved).toBe(false);
  });

  it("viewer cannot run critique (403); invalid AI output 400s and persists nothing", async () => {
    seed();
    state.nextData = { findings: [] };
    const service = makeService();
    await expect(service.critiqueCanvas("viewer", "can-1", {})).rejects.toMatchObject({
      status: 403,
    });
    state.nextData = { bogus: true };
    await expect(service.critiqueCanvas("user-1", "can-1", {})).rejects.toMatchObject({
      status: 400,
    });
    expect(state.reports).toHaveLength(0);
  });
});
