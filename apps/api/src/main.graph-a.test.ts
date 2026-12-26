import { bootMainTestApp } from "./main-test-helpers.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { prisma } from "@onesource/database";
import { AgentService } from "./agent/agent.service.js";
import { WebResearchService } from "./agent/web-research.service.js";

// Split from the original 18k-line main.test.ts by the Validation & Refactor
// Sweep (S2, doc 180): `it` blocks are byte-identical to the originals; the
// app boot + shared-cookie registration live in main-test-helpers.ts.
describe("API integration", () => {
  let app: NestExpressApplication;
  let cookie = "";

  beforeAll(async () => {
    ({ app, cookie } = await bootMainTestApp());
    // Cold Nest compile under machine load can exceed the 60s default hook
    // timeout (hit once during the S2 split verification, doc 180).
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  it("Subphase 3.12.2: project graph projection returns fixture nodes/edges (kinds, staleness, evidence counts), empty project empty view; outsider 404", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `graph-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Graph Owner");
    const outsider = await register(`graph-outsider-${stamp}@example.com`, "Graph Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Graph WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    async function mkProject(name: string): Promise<string> {
      const res = await api()
        .post(`/api/v1/workspaces/${workspaceId}/projects`)
        .set("Cookie", owner)
        .send({ name, status: "ACTIVE" })
        .expect(201);
      return res.body.id as string;
    }
    const projectId = await mkProject("Graph Project");
    const emptyProjectId = await mkProject("Graph Empty Project");
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    async function seed(type: string, title: string, status: string) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: projectId } },
          type,
          title,
          status,
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const requirement = await seed("REQUIREMENT", "WhatsApp integration", "ACTIVE");
    const decision = await seed("DECISION", "Use WhatsApp API", "ACTIVE");
    const metric = await seed("METRIC", "Activation rate", "ACTIVE");
    const draftTask = await seed("TASK", "Draft wiring task", "DRAFT");
    await prisma.sourceReference.create({
      data: {
        entityId: requirement.id,
        sourceLocation: "prd/whatsapp.md",
        createdBy: ownerUser!.id,
      },
    });
    async function link(
      sourceId: string,
      targetId: string,
      type: string,
      verificationStatus: string,
    ) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, verificationStatus, createdBy: ownerUser!.id },
      });
    }
    await link(requirement.id, decision.id, "SUPPORTED_BY", "SUPPORTED");
    await link(decision.id, metric.id, "MEASURES", "STALE");
    await link(requirement.id, draftTask.id, "DEPENDS_ON", "UNVERIFIED");

    const res = await api()
      .get(`/api/v1/projects/${projectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    const body = res.body as {
      centerId: string | null;
      truncated: boolean;
      nodes: Array<{
        id: string;
        kind: string;
        status: string;
        depth: number;
        stale: boolean;
        evidenceCount: number;
      }>;
      edges: Array<{
        id: string;
        sourceId: string;
        targetId: string;
        type: string;
        provenance: string;
        verificationStatus: string;
      }>;
    };
    expect(body.centerId).toBeNull();
    expect(body.truncated).toBe(false);
    expect(body.nodes).toHaveLength(4);
    const byId = Object.fromEntries(body.nodes.map((n) => [n.id, n]));
    expect(byId[requirement.id]).toMatchObject({
      kind: "REQUIREMENT",
      stale: false,
      evidenceCount: 1,
    });
    expect(byId[decision.id]?.stale).toBe(true);
    expect(byId[metric.id]?.stale).toBe(true);
    expect(byId[draftTask.id]).toMatchObject({ kind: "TASK", stale: true });
    expect(body.edges).toHaveLength(3);
    expect(body.edges.every((e) => e.provenance === "CONFIRMED")).toBe(true);
    expect(body.edges.find((e) => e.sourceId === decision.id)?.verificationStatus).toBe("STALE");

    const empty = await api()
      .get(`/api/v1/projects/${emptyProjectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    expect(empty.body.nodes).toEqual([]);
    expect(empty.body.edges).toEqual([]);

    await api().get(`/api/v1/projects/${projectId}/graph`).set("Cookie", outsider).expect(404);
  });

  it("Subphase 3.12.3: graph query filters/pagination + depth-bounded expansion; viewer 200, outsider 404, bogus filters 400", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `gq-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "GQ Owner");
    const outsider = await register(`gq-outsider-${stamp}@example.com`, "GQ Outsider");
    const viewerEmail = `gq-viewer-${stamp}@example.com`;
    const viewer = await register(viewerEmail, "GQ Viewer");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `GQ WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GQ Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    const viewerUser = await prisma.user.findUnique({ where: { email: viewerEmail } });
    expect(ownerUser).not.toBeNull();
    expect(viewerUser).not.toBeNull();
    await prisma.membership.create({
      data: { userId: viewerUser!.id, workspaceId, role: "viewer" },
    });

    async function seed(type: string, title: string) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: projectId } },
          type,
          title,
          status: "ACTIVE",
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const a = await seed("REQUIREMENT", "Chain A requirement");
    const b = await seed("DECISION", "Chain B decision");
    const c = await seed("TASK", "Chain C task");
    const d = await seed("METRIC", "Chain D metric");
    const u = await seed("INSIGHT", "Upstream insight");
    async function link(sourceId: string, targetId: string, type: string) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, createdBy: ownerUser!.id },
      });
    }
    await link(a.id, b.id, "DEPENDS_ON");
    await link(b.id, c.id, "BLOCKS");
    await link(c.id, d.id, "MEASURES");
    await link(u.id, b.id, "REFERENCES");

    // Kind filter.
    const kindsRes = await api()
      .get(`/api/v1/projects/${projectId}/graph?kinds=REQUIREMENT,DECISION`)
      .set("Cookie", owner)
      .expect(200);
    expect(kindsRes.body.nodes.map((n: { id: string }) => n.id).sort()).toEqual(
      [a.id, b.id].sort(),
    );
    expect(kindsRes.body.edges).toHaveLength(1);
    expect(kindsRes.body.edges[0].type).toBe("DEPENDS_ON");

    // Type filter.
    const typesRes = await api()
      .get(`/api/v1/projects/${projectId}/graph?types=MEASURES`)
      .set("Cookie", owner)
      .expect(200);
    expect(typesRes.body.nodes).toHaveLength(5);
    expect(typesRes.body.edges).toHaveLength(1);
    expect(typesRes.body.edges[0].type).toBe("MEASURES");

    // Pagination cap.
    const pageRes = await api()
      .get(`/api/v1/projects/${projectId}/graph?limit=2`)
      .set("Cookie", owner)
      .expect(200);
    expect(pageRes.body.nodes).toHaveLength(2);
    expect(pageRes.body.truncated).toBe(true);

    // Bogus filters rejected.
    await api()
      .get(`/api/v1/projects/${projectId}/graph?kinds=BOGUS`)
      .set("Cookie", owner)
      .expect(400);
    await api().get(`/api/v1/projects/${projectId}/graph?limit=0`).set("Cookie", owner).expect(400);

    // Depth-bounded expansion, both directions.
    const exp1 = await api()
      .get(`/api/v1/entities/${b.id}/graph/expand?depth=1`)
      .set("Cookie", owner)
      .expect(200);
    expect(exp1.body.centerId).toBe(b.id);
    expect(exp1.body.nodes.map((n: { id: string }) => n.id).sort()).toEqual(
      [a.id, b.id, c.id, u.id].sort(),
    );
    expect(exp1.body.nodes.find((n: { id: string }) => n.id === b.id)?.depth).toBe(0);
    expect(exp1.body.nodes.find((n: { id: string }) => n.id === a.id)?.depth).toBe(1);

    // Direction-restricted expansion excludes upstream-only node.
    const expDown = await api()
      .get(`/api/v1/entities/${b.id}/graph/expand?depth=1&direction=DOWNSTREAM`)
      .set("Cookie", owner)
      .expect(200);
    expect(expDown.body.nodes.map((n: { id: string }) => n.id).sort()).toEqual([b.id, c.id].sort());

    // Viewer may read; outsider locked out; unknown entity 404.
    await api().get(`/api/v1/projects/${projectId}/graph`).set("Cookie", viewer).expect(200);
    await api()
      .get(`/api/v1/entities/${b.id}/graph/expand?depth=2`)
      .set("Cookie", viewer)
      .expect(200);
    await api().get(`/api/v1/projects/${projectId}/graph`).set("Cookie", outsider).expect(404);
    await api().get(`/api/v1/entities/${b.id}/graph/expand`).set("Cookie", outsider).expect(404);
    await api()
      .get(`/api/v1/entities/nonexistent-id/graph/expand`)
      .set("Cookie", owner)
      .expect(404);
  });

  it("Subphase 3.12.7: graph search/stale/evidence filters on project + expand endpoints; bogus bool 400", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `gf-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "GF Owner");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `GF WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GF Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    async function seed(type: string, title: string, status: string) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: projectId } },
          type,
          title,
          status,
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const requirement = await seed("REQUIREMENT", "WhatsApp integration", "ACTIVE");
    const decision = await seed("DECISION", "Use messaging API", "ACTIVE");
    const metric = await seed("METRIC", "Activation rate", "ACTIVE");
    const draftTask = await seed("TASK", "Draft wiring task", "DRAFT");
    await prisma.sourceReference.create({
      data: {
        entityId: requirement.id,
        sourceLocation: "prd/whatsapp.md",
        createdBy: ownerUser!.id,
      },
    });
    async function link(
      sourceId: string,
      targetId: string,
      type: string,
      verificationStatus?: string,
    ) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, verificationStatus, createdBy: ownerUser!.id },
      });
    }
    await link(requirement.id, decision.id, "SUPPORTED_BY", "SUPPORTED");
    await link(decision.id, metric.id, "MEASURES", "STALE");
    await link(requirement.id, draftTask.id, "DEPENDS_ON");

    // Title search.
    const search = await api()
      .get(`/api/v1/projects/${projectId}/graph?q=whatsapp`)
      .set("Cookie", owner)
      .expect(200);
    expect(search.body.nodes.map((n: { id: string }) => n.id)).toEqual([requirement.id]);
    expect(search.body.edges).toEqual([]);

    // Staleness filter: decision+metric (STALE edge) and the DRAFT task.
    const stale = await api()
      .get(`/api/v1/projects/${projectId}/graph?stale=true`)
      .set("Cookie", owner)
      .expect(200);
    expect(stale.body.nodes.map((n: { id: string }) => n.id).sort()).toEqual(
      [decision.id, metric.id, draftTask.id].sort(),
    );

    // Evidence filters.
    const evidenced = await api()
      .get(`/api/v1/projects/${projectId}/graph?hasEvidence=true`)
      .set("Cookie", owner)
      .expect(200);
    expect(evidenced.body.nodes.map((n: { id: string }) => n.id)).toEqual([requirement.id]);
    const unevidenced = await api()
      .get(`/api/v1/projects/${projectId}/graph?hasEvidence=false`)
      .set("Cookie", owner)
      .expect(200);
    expect(unevidenced.body.nodes).toHaveLength(3);

    // Bogus bool rejected.
    await api()
      .get(`/api/v1/projects/${projectId}/graph?stale=yes`)
      .set("Cookie", owner)
      .expect(400);

    // Expand keeps the center under q that does not match it.
    const expanded = await api()
      .get(`/api/v1/entities/${decision.id}/graph/expand?depth=1&q=activation`)
      .set("Cookie", owner)
      .expect(200);
    expect(expanded.body.centerId).toBe(decision.id);
    expect(expanded.body.nodes.map((n: { id: string }) => n.id).sort()).toEqual(
      [decision.id, metric.id].sort(),
    );
  });

  it("Subphase 3.12.8: graph trace path carries per-hop evidence; cross-project and outsider rejected", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `gt-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "GT Owner");
    const outsider = await register(`gt-outsider-${stamp}@example.com`, "GT Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `GT WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GT Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const proj2Res = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GT Other Project", status: "ACTIVE" })
      .expect(201);
    const otherProjectId = proj2Res.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    async function seed(type: string, title: string, project = projectId) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: project } },
          type,
          title,
          status: "ACTIVE",
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const goal = await seed("GOAL", "Grow activation");
    const requirement = await seed("REQUIREMENT", "WhatsApp integration");
    const decision = await seed("DECISION", "Use messaging API");
    const task = await seed("TASK", "Implement wiring");
    const isolated = await seed("INSIGHT", "Lonely insight");
    const foreign = await seed("TASK", "Other project task", otherProjectId);
    await prisma.sourceReference.create({
      data: {
        entityId: requirement.id,
        sourceLocation: "prd/whatsapp.md",
        excerpt: "integration must ship",
        createdBy: ownerUser!.id,
      },
    });
    await prisma.sourceReference.create({
      data: {
        entityId: decision.id,
        sourceLocation: "adr/0007-messaging.md",
        createdBy: ownerUser!.id,
      },
    });
    async function link(sourceId: string, targetId: string, type: string) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, createdBy: ownerUser!.id },
      });
    }
    await link(task.id, requirement.id, "IMPLEMENTS");
    await link(requirement.id, decision.id, "SUPPORTED_BY");
    await link(decision.id, goal.id, "DERIVED_FROM");
    await link(decision.id, task.id, "BLOCKS");

    // Shortest path wins: decision->task BLOCKS is a shortcut (walked IN),
    // so task->goal is 2 edges despite the longer IMPLEMENTS chain.
    const traced = await api()
      .get(`/api/v1/entities/${task.id}/graph/path?toId=${goal.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(traced.body.found).toBe(true);
    expect(traced.body.hops.map((h: { entityId: string }) => h.entityId)).toEqual([
      task.id,
      decision.id,
      goal.id,
    ]);
    expect(traced.body.hops.map((h: { via: string | null }) => h.via)).toEqual([
      null,
      "BLOCKS",
      "DERIVED_FROM",
    ]);
    expect(traced.body.hops.map((h: { direction: string | null }) => h.direction)).toEqual([
      null,
      "IN",
      "OUT",
    ]);
    expect(traced.body.hops[1].evidence[0].sourceLocation).toBe("adr/0007-messaging.md");
    expect(traced.body.hops[0].missingEvidence).toBe(true);
    expect(traced.body.hops[2].missingEvidence).toBe(true);

    // Full implementation chain with BLOCKS filtered out by type.
    const chain = await api()
      .get(
        `/api/v1/entities/${task.id}/graph/path?toId=${goal.id}&types=IMPLEMENTS,SUPPORTED_BY,DERIVED_FROM`,
      )
      .set("Cookie", owner)
      .expect(200);
    expect(chain.body.hops.map((h: { entityId: string }) => h.entityId)).toEqual([
      task.id,
      requirement.id,
      decision.id,
      goal.id,
    ]);
    expect(chain.body.hops.map((h: { via: string | null }) => h.via)).toEqual([
      null,
      "IMPLEMENTS",
      "SUPPORTED_BY",
      "DERIVED_FROM",
    ]);
    expect(chain.body.hops.map((h: { direction: string | null }) => h.direction)).toEqual([
      null,
      "OUT",
      "OUT",
      "OUT",
    ]);
    const reqHop = chain.body.hops[1];
    expect(reqHop.missingEvidence).toBe(false);
    expect(reqHop.evidence[0].sourceLocation).toBe("prd/whatsapp.md");
    expect(chain.body.hops[2].evidence[0].sourceLocation).toBe("adr/0007-messaging.md");

    // Reverse walk records IN for the upstream leg.
    const reversed = await api()
      .get(`/api/v1/entities/${goal.id}/graph/path?toId=${task.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(reversed.body.hops.map((h: { entityId: string }) => h.entityId)).toEqual([
      goal.id,
      decision.id,
      task.id,
    ]);
    expect(reversed.body.hops.map((h: { direction: string | null }) => h.direction)).toEqual([
      null,
      "IN",
      "OUT",
    ]);

    // Type filter and depth budget can turn a real path into no-path.
    const typed = await api()
      .get(`/api/v1/entities/${task.id}/graph/path?toId=${goal.id}&types=MEASURES`)
      .set("Cookie", owner)
      .expect(200);
    expect(typed.body.found).toBe(false);
    expect(typed.body.hops).toEqual([]);
    const shallow = await api()
      .get(`/api/v1/entities/${task.id}/graph/path?toId=${goal.id}&maxDepth=1`)
      .set("Cookie", owner)
      .expect(200);
    expect(shallow.body.found).toBe(false);

    // Self path, disconnected entity, and validation failures.
    const self = await api()
      .get(`/api/v1/entities/${task.id}/graph/path?toId=${task.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(self.body.found).toBe(true);
    expect(self.body.hops).toHaveLength(1);
    const disconnected = await api()
      .get(`/api/v1/entities/${task.id}/graph/path?toId=${isolated.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(disconnected.body.found).toBe(false);
    expect(disconnected.body.hops).toEqual([]);
    await api().get(`/api/v1/entities/${task.id}/graph/path`).set("Cookie", owner).expect(400);
    await api()
      .get(`/api/v1/entities/${task.id}/graph/path?toId=${foreign.id}`)
      .set("Cookie", owner)
      .expect(400);
    await api()
      .get(`/api/v1/entities/${task.id}/graph/path?toId=${goal.id}`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .get(`/api/v1/entities/nonexistent-id/graph/path?toId=${goal.id}`)
      .set("Cookie", owner)
      .expect(404);
  });

  it("Subphase 3.12.9: dependency analysis reports exact findings; outsider 404; empty project clean", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `ga-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "GA Owner");
    const outsider = await register(`ga-outsider-${stamp}@example.com`, "GA Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `GA WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GA Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const emptyRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GA Empty", status: "ACTIVE" })
      .expect(201);
    const emptyProjectId = emptyRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    // Empty project: authorized empty analysis.
    const empty = await api()
      .get(`/api/v1/projects/${emptyProjectId}/graph/analysis`)
      .set("Cookie", owner)
      .expect(200);
    expect(empty.body.findings).toEqual([]);
    expect(empty.body.nodeCount).toBe(0);

    async function seed(type: string, title: string) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: projectId } },
          type,
          title,
          status: "ACTIVE",
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const goal = await seed("GOAL", "Grow activation");
    const requirement = await seed("REQUIREMENT", "WhatsApp integration");
    const decision = await seed("DECISION", "Use messaging API");
    const taskA = await seed("TASK", "Task A");
    const taskB = await seed("TASK", "Task B");
    const taskC = await seed("TASK", "Task C");
    const taskT1 = await seed("TASK", "Task T1");
    const taskT2 = await seed("TASK", "Task T2");
    const taskT3 = await seed("TASK", "Task T3");
    const taskX = await seed("TASK", "Task X");
    const taskY = await seed("TASK", "Task Y");
    const hub = await seed("METRIC", "Hub metric");
    const orphan = await seed("INSIGHT", "Lonely insight");
    await prisma.sourceReference.create({
      data: {
        entityId: requirement.id,
        sourceLocation: "prd/whatsapp.md",
        createdBy: ownerUser!.id,
      },
    });
    async function link(
      sourceId: string,
      targetId: string,
      type: string,
      verificationStatus?: string,
    ) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, verificationStatus, createdBy: ownerUser!.id },
      });
    }
    await link(taskA.id, taskB.id, "BLOCKS");
    await link(taskB.id, taskC.id, "BLOCKS");
    await link(taskT1.id, taskT2.id, "DEPENDS_ON");
    await link(taskT2.id, taskT3.id, "DEPENDS_ON");
    await link(taskX.id, taskY.id, "DEPENDS_ON");
    await link(taskY.id, taskX.id, "DEPENDS_ON");
    await link(requirement.id, goal.id, "REFERENCES", "STALE");
    await link(requirement.id, decision.id, "SUPPORTED_BY");
    await link(hub.id, taskA.id, "REFERENCES");
    await link(hub.id, taskB.id, "REFERENCES");
    await link(hub.id, taskC.id, "REFERENCES");
    await link(hub.id, taskT1.id, "REFERENCES");
    await link(hub.id, taskT2.id, "REFERENCES");

    const res = await api()
      .get(`/api/v1/projects/${projectId}/graph/analysis`)
      .set("Cookie", owner)
      .expect(200);
    const byKind = (kind: string) =>
      (res.body.findings as Array<{ kind: string }>).filter((f) => f.kind === kind);
    expect(byKind("BLOCKER_CHAIN")).toHaveLength(1);
    expect(byKind("BLOCKER_CHAIN")[0]?.entityIds).toEqual([taskA.id, taskB.id, taskC.id]);
    expect(byKind("CRITICAL_PATH_CANDIDATE")).toHaveLength(1);
    expect(byKind("CRITICAL_PATH_CANDIDATE")[0]?.entityIds).toEqual([
      taskT1.id,
      taskT2.id,
      taskT3.id,
    ]);
    expect(byKind("CRITICAL_PATH_CANDIDATE")[0]?.message).toContain("no scheduling data");
    expect(byKind("DEPENDENCY_CYCLE")).toHaveLength(1);
    expect([...(byKind("DEPENDENCY_CYCLE")[0]?.entityIds ?? [])].sort()).toEqual(
      [taskX.id, taskY.id].sort(),
    );
    expect(byKind("HIGHLY_CONNECTED").map((f) => f.entityIds)).toEqual([[hub.id]]);
    expect(byKind("ORPHAN").map((f) => f.entityIds)).toEqual([[orphan.id]]);
    expect(byKind("STALE_LINK")).toHaveLength(1);
    expect(byKind("STALE_LINK")[0]?.entityIds).toEqual([requirement.id, goal.id]);
    expect(byKind("COVERAGE_GAP").map((f) => f.entityIds)).toEqual([[decision.id]]);
    expect(res.body.findings).toHaveLength(7);
    expect(res.body.nodeCount).toBe(13);
    expect(res.body.edgeCount).toBe(13);

    await api()
      .get(`/api/v1/projects/${projectId}/graph/analysis`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .get(`/api/v1/projects/nonexistent-id/graph/analysis`)
      .set("Cookie", owner)
      .expect(404);
  });

  it("Subphase 3.12.10: simulated REMOVE impact report over WhatsApp scenario; no writes", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `gi-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "GI Owner");
    const outsider = await register(`gi-outsider-${stamp}@example.com`, "GI Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `GI WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GI Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    async function seed(type: string, title: string) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: projectId } },
          type,
          title,
          status: "ACTIVE",
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const requirement = await seed("REQUIREMENT", "WhatsApp integration");
    const decision = await seed("DECISION", "Use messaging API");
    const goal = await seed("GOAL", "Grow activation");
    const task = await seed("TASK", "Implement wiring");
    const metric = await seed("METRIC", "Activation rate");
    async function link(
      sourceId: string,
      targetId: string,
      type: string,
      verificationStatus?: string,
    ) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, verificationStatus, createdBy: ownerUser!.id },
      });
    }
    await link(task.id, requirement.id, "IMPLEMENTS");
    await link(requirement.id, decision.id, "SUPPORTED_BY", "SUPPORTED");
    await link(decision.id, goal.id, "DERIVED_FROM");
    const staleEdge = await link(goal.id, metric.id, "MEASURES", "STALE");

    const relCountBefore = await prisma.relationship.count({
      where: { sourceId: { in: [requirement.id] } },
    });
    const res = await api()
      .post(`/api/v1/entities/${requirement.id}/graph/impact`)
      .set("Cookie", owner)
      .send({ changeType: "REMOVE" })
      .expect(200);
    expect(res.body.entityId).toBe(requirement.id);
    expect(res.body.changeType).toBe("REMOVE");
    expect(res.body.summary).toEqual({ direct: 2, transitive: 2, total: 4 });
    const byId = new Map(
      (res.body.affectedNodes as Array<Record<string, unknown>>).map((n) => [n.entityId, n]),
    );
    expect(byId.get(decision.id)).toMatchObject({
      depth: 1,
      direct: true,
      certainty: "CONFIRMED",
      viaTypes: ["SUPPORTED_BY"],
    });
    expect(byId.get(task.id)).toMatchObject({
      depth: 1,
      direct: true,
      certainty: "INFERRED",
      viaTypes: ["IMPLEMENTS"],
    });
    expect(byId.get(goal.id)).toMatchObject({
      depth: 2,
      direct: false,
      certainty: "INFERRED",
      viaTypes: ["SUPPORTED_BY", "DERIVED_FROM"],
    });
    expect(byId.get(metric.id)).toMatchObject({ depth: 3, direct: false, certainty: "INFERRED" });
    expect(res.body.staleEdgeIds).toEqual([staleEdge.id]);
    expect(res.body.affectedNodes).toHaveLength(4);

    // Depth budget restricts to direct neighbors.
    const shallow = await api()
      .post(`/api/v1/entities/${requirement.id}/graph/impact`)
      .set("Cookie", owner)
      .send({ changeType: "UPDATE", maxDepth: 1 })
      .expect(200);
    expect(shallow.body.summary).toEqual({ direct: 2, transitive: 0, total: 2 });

    // No writes: relationships and the simulated entity are untouched.
    const relCountAfter = await prisma.relationship.count({
      where: { sourceId: { in: [requirement.id] } },
    });
    expect(relCountAfter).toBe(relCountBefore);
    const stillThere = await prisma.productEntity.findUnique({ where: { id: requirement.id } });
    expect(stillThere?.status).toBe("ACTIVE");

    await api()
      .post(`/api/v1/entities/${requirement.id}/graph/impact`)
      .set("Cookie", owner)
      .send({ changeType: "DELETE" })
      .expect(400);
    await api()
      .post(`/api/v1/entities/${requirement.id}/graph/impact`)
      .set("Cookie", outsider)
      .send({ changeType: "REMOVE" })
      .expect(404);
    await api()
      .post(`/api/v1/entities/nonexistent-id/graph/impact`)
      .set("Cookie", owner)
      .send({ changeType: "REMOVE" })
      .expect(404);
  });

  it("Subphase 3.12.11: graph assistant answers with grounded citations; outsider/unknown rejected", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `gk-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "GK Owner");
    const outsider = await register(`gk-outsider-${stamp}@example.com`, "GK Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `GK WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GK Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    async function seed(type: string, title: string) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: projectId } },
          type,
          title,
          status: "ACTIVE",
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const requirement = await seed("REQUIREMENT", "WhatsApp integration");
    const decision = await seed("DECISION", "Use messaging API");
    const goal = await seed("GOAL", "Grow activation");
    const task = await seed("TASK", "Implement wiring");
    await prisma.sourceReference.create({
      data: {
        entityId: requirement.id,
        sourceLocation: "prd/whatsapp.md",
        createdBy: ownerUser!.id,
      },
    });
    async function link(sourceId: string, targetId: string, type: string) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, createdBy: ownerUser!.id },
      });
    }
    await link(task.id, requirement.id, "IMPLEMENTS");
    await link(requirement.id, decision.id, "SUPPORTED_BY");
    await link(decision.id, goal.id, "DERIVED_FROM");

    // Why-connected: traced path with grounded citations.
    const why = await api()
      .post(`/api/v1/entities/${requirement.id}/graph/ask`)
      .set("Cookie", owner)
      .send({ question: "How is WhatsApp integration connected to Grow activation?" })
      .expect(200);
    expect(why.body.answer).toContain("Path:");
    expect(why.body.nodeIds).toEqual([requirement.id, decision.id, goal.id]);
    expect(why.body.edgeIds).toHaveLength(2);

    // Dependents intent against the entity center.
    const deps = await api()
      .post(`/api/v1/entities/${requirement.id}/graph/ask`)
      .set("Cookie", owner)
      .send({ question: "What depends on WhatsApp integration?" })
      .expect(200);
    expect(deps.body.answer).toContain("Implement wiring");
    expect(deps.body.nodeIds).toContain(task.id);

    // Project-scope lacking-evidence list (requirement has evidence, others not).
    const gaps = await api()
      .post(`/api/v1/projects/${projectId}/graph/ask`)
      .set("Cookie", owner)
      .send({ question: "Which entities are lacking evidence?" })
      .expect(200);
    expect(gaps.body.nodeIds).toContain(decision.id);
    expect(gaps.body.nodeIds).not.toContain(requirement.id);

    await api()
      .post(`/api/v1/entities/${requirement.id}/graph/ask`)
      .set("Cookie", owner)
      .send({ question: "   " })
      .expect(400);
    await api()
      .post(`/api/v1/entities/${requirement.id}/graph/ask`)
      .set("Cookie", outsider)
      .send({ question: "What depends on WhatsApp integration?" })
      .expect(404);
    await api()
      .post(`/api/v1/entities/nonexistent-id/graph/ask`)
      .set("Cookie", owner)
      .send({ question: "What depends on anything?" })
      .expect(404);
    await api()
      .post(`/api/v1/projects/${projectId}/graph/ask`)
      .set("Cookie", outsider)
      .send({ question: "Which entities are lacking evidence?" })
      .expect(404);
  });

  it("Subphase 3.12.12: suggestions exact set; accept writes via relationships; dismiss writes nothing; outsider 404", async () => {
    const stamp = Date.now();
    const password = "TestPass123!";
    const api = () => request(app.getHttpServer());
    async function register(email: string, name: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-up/email")
        .set("Origin", "http://localhost:4000")
        .send({ name, email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `gs-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "GS Owner");
    const outsider = await register(`gs-outsider-${stamp}@example.com`, "GS Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `GS WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "GS Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    async function seed(type: string, title: string) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: projectId } },
          type,
          title,
          status: "ACTIVE",
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
        },
      });
    }
    const requirement = await seed("REQUIREMENT", "WhatsApp integration");
    const decision = await seed("DECISION", "Use messaging API");
    const goal = await seed("GOAL", "Grow activation");
    const insight = await seed("INSIGHT", "Customer wants WhatsApp chats");
    const taskA = await seed("TASK", "Implement WhatsApp integration API");
    const taskB = await seed("TASK", "Fix login bug");
    const taskC = await seed("TASK", "Ship WhatsApp integration");
    const milestone = await seed("MILESTONE", "Beta launch");
    async function link(
      sourceId: string,
      targetId: string,
      type: string,
      verificationStatus?: string,
    ) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, verificationStatus, createdBy: ownerUser!.id },
      });
    }
    await link(taskC.id, requirement.id, "IMPLEMENTS");
    const staleEdge = await link(decision.id, goal.id, "DERIVED_FROM", "STALE");

    const list = await api()
      .get(`/api/v1/projects/${projectId}/graph/suggestions`)
      .set("Cookie", owner)
      .expect(200);
    const suggestions = list.body.suggestions as Array<Record<string, unknown>>;
    const byKind = (k: string) => suggestions.filter((s) => s.kind === k);
    expect(byKind("UNLINKED_TASK_REQUIREMENT")).toHaveLength(2);
    expect(byKind("MILESTONE_WITHOUT_TASKS")).toHaveLength(1);
    expect(byKind("REQUIREMENT_WITHOUT_EVIDENCE")).toHaveLength(1);
    expect(byKind("REQUIREMENT_WITHOUT_EVIDENCE")[0]).toMatchObject({
      sourceId: requirement.id,
      targetId: insight.id,
      type: "SUPPORTED_BY",
    });
    expect(byKind("STALE_LINK")).toHaveLength(1);
    expect(byKind("STALE_LINK")[0]?.key).toBe(`STALE_LINK:${staleEdge.id}`);
    expect(suggestions).toHaveLength(5);
    expect(typeof suggestions[0]?.narration).toBe("string");
    const taskAKey = suggestions.find(
      (s) => s.kind === "UNLINKED_TASK_REQUIREMENT" && s.sourceId === taskA.id,
    )?.key as string;
    const taskBKey = suggestions.find(
      (s) => s.kind === "UNLINKED_TASK_REQUIREMENT" && s.sourceId === taskB.id,
    )?.key as string;
    expect(taskAKey).toBeTruthy();

    // Dismiss writes nothing.
    const dismissed = await api()
      .post(`/api/v1/projects/${projectId}/graph/suggestions/reject`)
      .set("Cookie", owner)
      .send({ key: taskBKey })
      .expect(200);
    expect(dismissed.body.status).toBe("DISMISSED");
    expect(
      await prisma.relationship.count({
        where: { sourceId: taskB.id, targetId: requirement.id, type: "IMPLEMENTS" },
      }),
    ).toBe(0);

    // Accept writes through RelationshipsService exactly once.
    const relCountBefore = await prisma.relationship.count();
    const accepted = await api()
      .post(`/api/v1/projects/${projectId}/graph/suggestions/accept`)
      .set("Cookie", owner)
      .send({ key: taskAKey })
      .expect(200);
    expect(accepted.body.status).toBe("CREATED");
    expect(accepted.body.relationship).toMatchObject({
      sourceId: taskA.id,
      targetId: requirement.id,
      type: "IMPLEMENTS",
    });
    expect(await prisma.relationship.count()).toBe(relCountBefore + 1);
    // Suggestion no longer fires after the write (task now implements).
    await api()
      .post(`/api/v1/projects/${projectId}/graph/suggestions/accept`)
      .set("Cookie", owner)
      .send({ key: taskAKey })
      .expect(404);

    // Stale-link accept acknowledges without writing.
    const staleKey = byKind("STALE_LINK")[0]?.key as string;
    const acked = await api()
      .post(`/api/v1/projects/${projectId}/graph/suggestions/accept`)
      .set("Cookie", owner)
      .send({ key: staleKey })
      .expect(200);
    expect(acked.body.status).toBe("ACKNOWLEDGED");
    expect(acked.body.relationship).toBeNull();
    expect(await prisma.relationship.count()).toBe(relCountBefore + 1);

    await api()
      .get(`/api/v1/projects/${projectId}/graph/suggestions`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .post(`/api/v1/projects/${projectId}/graph/suggestions/accept`)
      .set("Cookie", outsider)
      .send({ key: taskBKey })
      .expect(404);
    await api()
      .post(`/api/v1/projects/${projectId}/graph/suggestions/accept`)
      .set("Cookie", owner)
      .send({ key: "bogus-key" })
      .expect(404);
  });
});
