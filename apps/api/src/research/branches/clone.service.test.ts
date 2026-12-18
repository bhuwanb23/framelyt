import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sessionRow: null as Record<string, unknown> | null,
  createdSession: null as Record<string, unknown> | null,
  createdPlan: null as Record<string, unknown> | null,
  audit: null as Record<string, unknown> | null,
  latestPlan: null as Record<string, unknown> | null,
}));

vi.mock("@onesource/database", () => ({
  prisma: {
    researchSession: {
      findUnique: async () => state.sessionRow,
      findMany: async () => [],
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        researchSession: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            state.createdSession = data;
            return {
              id: "branch-1",
              createdAt: new Date("2026-12-18T00:00:00Z"),
              updatedAt: new Date("2026-12-18T00:00:00Z"),
              ...data,
            };
          },
        },
        researchPlan: {
          findFirst: async () => state.latestPlan,
          create: async ({ data }: { data: Record<string, unknown> }) => {
            state.createdPlan = data;
            return data;
          },
        },
        auditEvent: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            state.audit = data;
            return data;
          },
        },
      }),
  },
}));

import { ResearchBranchCloneService } from "./clone.service.js";

/**
 * 3.5.20 lean branches: clone copies identity fields + latest plan into a
 * fresh DRAFT session, records parentage, and never copies runs/sources.
 */

function makeService(role = "owner") {
  const authz = {
    assertProjectAccess: async () => ({
      project: { workspaceId: "ws-1" },
      role,
    }),
    assertRole: () => undefined,
  };
  return new ResearchBranchCloneService(authz as never);
}

function sourceSession() {
  return {
    id: "session-1",
    workspaceId: "ws-1",
    projectId: "project-1",
    parentSessionId: null,
    title: "CRM market India",
    question: "What is the SMB CRM market?",
    capability: "MARKET",
    depth: "standard",
    scope: "India SMB",
    geographicScope: "IN",
    industryScope: null,
    timeScope: null,
    status: "COMPLETED",
    limitsJson: JSON.stringify({ maxSources: 10 }),
    createdBy: "user-1",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe("ResearchBranchCloneService.createBranch (3.5.20)", () => {
  it("clones identity + limits into a DRAFT branch pointing at the parent", async () => {
    state.sessionRow = sourceSession();
    state.latestPlan = { id: "plan-9", version: 3, summary: "s", planJson: "{}" };
    state.createdSession = null;
    state.createdPlan = null;
    state.audit = null;

    const dto = await makeService().createBranch("user-1", "session-1", {});

    expect(dto.parentSessionId).toBe("session-1");
    expect(dto.title).toContain("(branch)");
    expect(dto.status).toBe("DRAFT");
    expect(state.createdSession?.["capability"]).toBe("MARKET");
    expect(state.createdSession?.["question"]).toBe("What is the SMB CRM market?");
    expect(state.createdSession?.["limitsJson"]).toBe(sourceSession().limitsJson);
    // Latest plan copied as a fresh version-1 plan on the branch.
    expect(state.createdPlan?.["version"]).toBe(1);
    expect(state.audit?.["action"]).toBe("research.branch.created");
  });

  it("honours an explicit title and works without a plan to copy", async () => {
    state.sessionRow = sourceSession();
    state.latestPlan = null;
    state.createdPlan = null;

    const dto = await makeService().createBranch("user-1", "session-1", { title: "Pricing angle" });

    expect(dto.title).toBe("Pricing angle");
    expect(state.createdPlan).toBeNull();
  });

  it("rejects outsiders (404) before cloning anything", async () => {
    state.sessionRow = sourceSession();
    state.createdSession = null;
    const svc = makeService();
    (svc as unknown as { authz: unknown }).authz = {
      assertProjectAccess: async () => {
        const err = new Error("not found");
        (err as { status?: number }).status = 404;
        throw err;
      },
      assertRole: () => undefined,
    };
    await expect(svc.createBranch("outsider", "session-1", {})).rejects.toThrow();
    expect(state.createdSession).toBeNull();
  });

  it("rejects invalid input with a validation error", async () => {
    state.sessionRow = sourceSession();
    await expect(
      makeService().createBranch("user-1", "session-1", { title: "" }),
    ).rejects.toThrow();
  });
});
