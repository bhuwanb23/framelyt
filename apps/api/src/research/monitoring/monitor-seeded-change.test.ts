import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  monitor: null as Record<string, unknown> | null,
  session: null as Record<string, unknown> | null,
  sources: [] as Array<Record<string, unknown>>,
  createdFinding: null as Record<string, unknown> | null,
  persisted: null as Record<string, unknown> | null,
  otherWrites: [] as string[],
}));

vi.mock("@onesource/database", () => ({
  prisma: {
    researchMonitor: {
      findUnique: async () => state.monitor,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        state.persisted = data;
        return { ...(state.monitor as object), ...data };
      },
    },
    researchSession: {
      findUnique: async () => state.session,
    },
    researchSource: {
      findMany: async () => state.sources,
    },
    researchFinding: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.createdFinding = data;
        return { id: "finding-monitor-1", ...data };
      },
    },
    auditEvent: {
      create: async () => {
        state.otherWrites.push("audit");
        return {};
      },
    },
  },
}));

import { ResearchMonitorService } from "./monitor.service.js";

/**
 * 3.5.22 Test J (service level): a seeded source change is detected by hash
 * comparison through the acquisition pipeline and surfaces as exactly one
 * reviewable UNVERIFIED finding. Approved content and decisions are never
 * touched (no writes other than the finding + monitor row).
 */
function makeService(acquire: () => Promise<unknown>) {
  const authz = {
    assertProjectAccess: async () => ({ project: { workspaceId: "ws-1" }, role: "owner" }),
    assertRole: () => undefined,
  };
  const acquisition = { acquireUrl: acquire };
  return new ResearchMonitorService(authz as never, acquisition as never);
}

function seedMonitor() {
  return {
    id: "monitor-1",
    sessionId: "session-1",
    projectId: "project-1",
    topic: "Competitor pricing",
    capability: "COMPETITOR",
    sourceIdsJson: JSON.stringify(["src-1"]),
    frequencyMinutes: 1440,
    budgetJson: JSON.stringify({ maxSources: 10, maxToolCalls: 10, tokenBudget: 20000 }),
    enabled: true,
    lastCheckedAt: null,
    lastStatus: "NEVER_CHECKED",
    lastError: null,
    consecutiveFailures: 0,
    createdBy: "user-1",
    createdAt: new Date("2026-12-18T00:00:00Z"),
    updatedAt: new Date("2026-12-18T00:00:00Z"),
  };
}

function seedSource(contentHash: string) {
  return {
    id: "src-1",
    sessionId: "session-1",
    title: "Competitor pricing page",
    url: "https://competitor.example/pricing",
    canonicalUrl: "https://competitor.example/pricing",
    originalUrl: null,
    trust: "PRIMARY",
    contentHash,
  };
}

describe("monitor seeded change (Test J, 3.5.22)", () => {
  it("detects a seeded hash change and creates one reviewable UNVERIFIED finding", async () => {
    state.monitor = seedMonitor();
    state.session = {
      id: "session-1",
      workspaceId: "ws-1",
      projectId: "project-1",
      capability: "COMPETITOR",
    };
    state.sources = [seedSource("hash-OLD")];
    state.createdFinding = null;
    state.persisted = null;

    const service = makeService(async () => ({
      deduplicated: false,
      source: { id: "src-2", contentHash: "hash-NEW" },
    }));
    const result = await service.runCheck("monitor-1");

    expect(result.status).toBe("CHANGED");
    expect(result.checkedSources).toBe(1);
    expect(result.updateFindingId).toBe("finding-monitor-1");
    expect(state.createdFinding?.["status"]).toBe("UNVERIFIED");
    expect(String(state.createdFinding?.["statement"])).toContain("Competitor pricing page");
    expect(String(state.createdFinding?.["notes"])).toContain("hash-OLD");
    expect(String(state.createdFinding?.["notes"])).toContain("hash-NEW");
    expect(state.persisted?.["lastStatus"]).toBe("CHANGED");
  });

  it("reports UNCHANGED and creates nothing when the source is deduplicated", async () => {
    state.monitor = seedMonitor();
    state.session = {
      id: "session-1",
      workspaceId: "ws-1",
      projectId: "project-1",
      capability: "COMPETITOR",
    };
    state.sources = [seedSource("hash-SAME")];
    state.createdFinding = null;

    const service = makeService(async () => ({
      deduplicated: true,
      source: { id: "src-1", contentHash: "hash-SAME" },
    }));
    const result = await service.runCheck("monitor-1");

    expect(result.status).toBe("UNCHANGED");
    expect(result.updateFindingId).toBeNull();
    expect(state.createdFinding).toBeNull();
  });

  it("skips disabled monitors without touching sources", async () => {
    state.monitor = { ...seedMonitor(), enabled: false };
    state.session = {
      id: "session-1",
      workspaceId: "ws-1",
      projectId: "project-1",
      capability: "COMPETITOR",
    };
    state.sources = [seedSource("hash-OLD")];
    state.createdFinding = null;

    const service = makeService(async () => {
      throw new Error("acquisition must not be called for a disabled monitor");
    });
    const result = await service.runCheck("monitor-1");

    expect(result.status).toBe("SKIPPED_BUDGET");
    expect(result.checkedSources).toBe(0);
    expect(state.createdFinding).toBeNull();
  });
});
