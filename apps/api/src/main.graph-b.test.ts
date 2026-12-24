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

  it("Subphase 3.12.13: scenario ops clone+apply without touching canonical graph; outsider 404", async () => {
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
    const ownerEmail = `sc-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "SC Owner");
    const outsider = await register(`sc-outsider-${stamp}@example.com`, "SC Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `SC WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "SC Project", status: "ACTIVE" })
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
    await prisma.relationship.create({
      data: {
        sourceId: requirement.id,
        targetId: decision.id,
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });
    await prisma.relationship.create({
      data: {
        sourceId: decision.id,
        targetId: goal.id,
        type: "DERIVED_FROM",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });

    const before = await api()
      .get(`/api/v1/projects/${projectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    const beforeIds = (before.body.nodes as Array<{ id: string }>).map((n) => n.id).sort();
    expect(beforeIds).toContain(requirement.id);

    const run = await api()
      .post(`/api/v1/projects/${projectId}/graph/scenarios/simulate`)
      .set("Cookie", owner)
      .send({ operations: [{ type: "REMOVE_ENTITY", entityId: requirement.id }] })
      .expect(200);
    expect((run.body.projection.nodes as Array<{ id: string }>).map((n) => n.id)).not.toContain(
      requirement.id,
    );
    expect(run.body.appliedOps).toHaveLength(1);
    expect(run.body.appliedOps[0].type).toBe("REMOVE_ENTITY");
    expect(run.body.impacts[0]).toMatchObject({
      entityId: requirement.id,
      summary: { direct: 1, total: 2 },
    });

    // Canonical graph is byte-identical after the hypothetical removal.
    const after = await api()
      .get(`/api/v1/projects/${projectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    expect((after.body.nodes as Array<{ id: string }>).map((n) => n.id).sort()).toEqual(beforeIds);

    const added = await api()
      .post(`/api/v1/projects/${projectId}/graph/scenarios/simulate`)
      .set("Cookie", owner)
      .send({
        operations: [
          {
            type: "ADD_ENTITY",
            node: {
              id: "scenario:new-x",
              kind: "REQUIREMENT",
              title: "SMS fallback",
              status: "DRAFT",
              depth: 0,
              stale: false,
              evidenceCount: 0,
            },
          },
        ],
      })
      .expect(200);
    expect(
      (added.body.projection.nodes as Array<Record<string, unknown>>).find(
        (n) => n.id === "scenario:new-x",
      )?.hypothetical,
    ).toBe(true);

    await api()
      .post(`/api/v1/projects/${projectId}/graph/scenarios/simulate`)
      .set("Cookie", outsider)
      .send({ operations: [{ type: "REMOVE_ENTITY", entityId: requirement.id }] })
      .expect(404);
    await api()
      .post(`/api/v1/projects/${projectId}/graph/scenarios/simulate`)
      .set("Cookie", owner)
      .send({ operations: [] })
      .expect(400);
  });

  it("Subphase 3.12.14: compare current vs scenario diff categories; identical -> empty; HISTORY resolves (3.12.17); outsider 404", async () => {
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
    const ownerEmail = `cmp-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "CMP Owner");
    const outsider = await register(`cmp-outsider-${stamp}@example.com`, "CMP Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `CMP WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "CMP Project", status: "ACTIVE" })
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
    await prisma.relationship.create({
      data: {
        sourceId: requirement.id,
        targetId: decision.id,
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });
    await prisma.relationship.create({
      data: {
        sourceId: decision.id,
        targetId: goal.id,
        type: "DERIVED_FROM",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });
    const compare = (cookie: string, body: unknown) =>
      api().post(`/api/v1/projects/${projectId}/graph/compare`).set("Cookie", cookie).send(body);

    const removed = await compare(owner, {
      a: { kind: "CURRENT" },
      b: { kind: "SCENARIO", operations: [{ type: "REMOVE_ENTITY", entityId: requirement.id }] },
    }).expect(200);
    expect(removed.body.aLabel).toBe("Current");
    expect(removed.body.bLabel).toBe("Scenario");
    expect(removed.body.diff.summary).toMatchObject({
      addedNodes: 0,
      removedNodes: 1,
      modifiedNodes: 0,
      addedEdges: 0,
      removedEdges: 1,
      modifiedEdges: 0,
      statusChanges: 0,
    });
    expect(removed.body.diff.removedNodes[0].id).toBe(requirement.id);

    const identical = await compare(owner, {
      a: { kind: "CURRENT" },
      b: { kind: "CURRENT" },
    }).expect(200);
    expect(identical.body.diff.summary).toMatchObject({ removedNodes: 0, modifiedNodes: 0 });

    const modified = await compare(owner, {
      a: { kind: "CURRENT" },
      b: {
        kind: "SCENARIO",
        operations: [{ type: "MODIFY_SCOPE", entityId: requirement.id, status: "DRAFT" }],
      },
    }).expect(200);
    expect(modified.body.diff.summary).toMatchObject({ modifiedNodes: 1, statusChanges: 1 });
    expect(modified.body.diff.statusChanges[0]).toMatchObject({
      entityId: requirement.id,
      from: "ACTIVE",
      to: "DRAFT",
    });
    expect(modified.body.diff.modifiedNodes[0].changedFields).toContain("status");

    const history = await compare(owner, {
      a: { kind: "CURRENT" },
      b: { kind: "HISTORY", at: "2026-01-01T00:00:00.000Z" },
    }).expect(200);
    expect(history.body.bLabel).toBe("History @ 2026-01-01T00:00:00.000Z");
    await compare(outsider, { a: { kind: "CURRENT" }, b: { kind: "CURRENT" } }).expect(404);
  });

  it("Subphase 3.12.15: change proposal DRAFT from selection; canonical unchanged; outsider blocked", async () => {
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
    const ownerEmail = `prop-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "PROP Owner");
    const outsider = await register(`prop-outsider-${stamp}@example.com`, "PROP Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `PROP WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "PROP Project", status: "ACTIVE" })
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
    const rel = await prisma.relationship.create({
      data: {
        sourceId: requirement.id,
        targetId: decision.id,
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });
    await prisma.relationship.create({
      data: {
        sourceId: decision.id,
        targetId: goal.id,
        type: "DERIVED_FROM",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });

    const created = await api()
      .post(`/api/v1/projects/${projectId}/graph/change-proposals`)
      .set("Cookie", owner)
      .send({ entityId: requirement.id, title: "WhatsApp integration v2", unlink: true })
      .expect(201);
    expect(created.body.status).toBe("DRAFT");
    expect(created.body.ops.map((o: { type: string }) => o.type)).toEqual([
      "UPDATE_ENTITY",
      "REMOVE_RELATIONSHIP",
    ]);
    expect(created.body.ops[0]).toMatchObject({
      entityId: requirement.id,
      title: "WhatsApp integration v2",
    });
    expect(created.body.ops[1]).toMatchObject({ edgeId: rel.id });
    const affectedIds = (created.body.affected as { entityId: string }[]).map((a) => a.entityId);
    expect(affectedIds).toContain(decision.id);
    expect(affectedIds).toContain(goal.id);
    expect(created.body.baseVersions[requirement.id]).toBe(1);

    // Canonical data untouched until approval (3.12.16).
    const after = await prisma.productEntity.findUnique({ where: { id: requirement.id } });
    expect(after?.title).toBe("WhatsApp integration");
    expect(after?.version).toBe(1);
    expect(await prisma.relationship.count({ where: { id: rel.id } })).toBe(1);

    const list = await api()
      .get(`/api/v1/projects/${projectId}/graph/change-proposals`)
      .set("Cookie", owner)
      .expect(200);
    expect((list.body as { id: string }[]).map((p) => p.id)).toContain(created.body.id);

    const one = await api()
      .get(`/api/v1/projects/${projectId}/graph/change-proposals/${created.body.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(one.body.id).toBe(created.body.id);

    // Nothing-to-propose body rejected.
    await api()
      .post(`/api/v1/projects/${projectId}/graph/change-proposals`)
      .set("Cookie", owner)
      .send({ entityId: requirement.id })
      .expect(400);

    // Outsider cannot create or read proposals.
    await api()
      .post(`/api/v1/projects/${projectId}/graph/change-proposals`)
      .set("Cookie", outsider)
      .send({ entityId: requirement.id, title: "nope" })
      .expect((res) => {
        expect([403, 404]).toContain(res.status);
      });
    await api()
      .get(`/api/v1/projects/${projectId}/graph/change-proposals`)
      .set("Cookie", outsider)
      .expect((res) => {
        expect([403, 404]).toContain(res.status);
      });
  });

  it("Subphase 3.12.16: submit/approve/apply through domain services; stale 409; self-approve 403; partial failure", async () => {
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
    async function signIn(email: string): Promise<string> {
      const res = await api()
        .post("/api/v1/auth/sign-in/email")
        .set("Origin", "http://localhost:4000")
        .send({ email, password })
        .expect(200);
      const setCookie = res.headers["set-cookie"];
      const first = Array.isArray(setCookie) ? (setCookie[0] ?? "") : (setCookie ?? "");
      return first.split(";")[0] ?? "";
    }
    const ownerEmail = `appr-owner-${stamp}@example.com`;
    const memberEmail = `appr-member-${stamp}@example.com`;
    const owner = await register(ownerEmail, "APPR Owner");
    await register(memberEmail, "APPR Member");
    const outsider = await register(`appr-outsider-${stamp}@example.com`, "APPR Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `APPR WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "APPR Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const member = await signIn(memberEmail);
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
    const rel = await prisma.relationship.create({
      data: {
        sourceId: requirement.id,
        targetId: decision.id,
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });
    await prisma.relationship.create({
      data: {
        sourceId: decision.id,
        targetId: goal.id,
        type: "DERIVED_FROM",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });
    const propUrl = (suffix = "") =>
      `/api/v1/projects/${projectId}/graph/change-proposals${suffix}`;

    // Member proposes + submits; self-approval blocked even for owner-role check.
    const created = await api()
      .post(propUrl())
      .set("Cookie", member)
      .send({ entityId: requirement.id, title: "WhatsApp integration v2", unlink: true })
      .expect(201);
    const proposalId = created.body.id as string;
    const submitted = await api()
      .post(propUrl(`/${proposalId}/submit`))
      .set("Cookie", member)
      .send({})
      .expect(200);
    expect(submitted.body.status).toBe("PENDING");
    await api()
      .post(propUrl(`/${proposalId}/approve`))
      .set("Cookie", member)
      .send({})
      .expect(403);

    const approved = await api()
      .post(propUrl(`/${proposalId}/approve`))
      .set("Cookie", owner)
      .send({ opIndexes: [0, 1] })
      .expect(200);
    expect(approved.body.status).toBe("APPROVED");
    expect(approved.body.decidedBy).toBe(ownerUser!.id);

    const applied = await api()
      .post(propUrl(`/${proposalId}/apply`))
      .set("Cookie", owner)
      .send({})
      .expect(200);
    expect(applied.body.status).toBe("APPLIED");
    expect(applied.body.applyReport.results.map((r: { ok: boolean }) => r.ok)).toEqual([
      true,
      true,
    ]);

    const after = await prisma.productEntity.findUnique({ where: { id: requirement.id } });
    expect(after?.title).toBe("WhatsApp integration v2");
    expect(after?.version).toBe(2);
    expect(await prisma.relationship.count({ where: { id: rel.id } })).toBe(0);
    expect(
      await prisma.changeRecord.count({
        where: { subject: "ENTITY", subjectId: requirement.id, actorId: ownerUser!.id },
      }),
    ).toBeGreaterThan(0);

    // Canonical graph reflects the applied change.
    const graph = await api()
      .get(`/api/v1/projects/${projectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    const node = (graph.body.nodes as { id: string; title: string }[]).find(
      (n) => n.id === requirement.id,
    );
    expect(node?.title).toBe("WhatsApp integration v2");

    // Stale base: version drifts between propose and approve -> 409, no writes.
    const staleCreated = await api()
      .post(propUrl())
      .set("Cookie", member)
      .send({ entityId: requirement.id, title: "WhatsApp integration v3" })
      .expect(201);
    await api()
      .post(propUrl(`/${staleCreated.body.id}/submit`))
      .set("Cookie", member)
      .send({})
      .expect(200);
    await prisma.productEntity.update({
      where: { id: requirement.id },
      data: { version: 99 },
    });
    await api()
      .post(propUrl(`/${staleCreated.body.id}/approve`))
      .set("Cookie", owner)
      .send({})
      .expect(409);
    const staleRow = await prisma.graphChangeProposal.findUnique({
      where: { id: staleCreated.body.id },
    });
    expect(staleRow?.status).toBe("PENDING");

    // Partial failure: anchor archived after approval -> UPDATE fails, unlink succeeds.
    const requirement2 = await seed("REQUIREMENT", "SMS fallback");
    const rel2 = await prisma.relationship.create({
      data: {
        sourceId: requirement2.id,
        targetId: decision.id,
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });
    const partialCreated = await api()
      .post(propUrl())
      .set("Cookie", member)
      .send({ entityId: requirement2.id, title: "SMS fallback v2", unlink: true })
      .expect(201);
    await api()
      .post(propUrl(`/${partialCreated.body.id}/submit`))
      .set("Cookie", member)
      .send({})
      .expect(200);
    await api()
      .post(propUrl(`/${partialCreated.body.id}/approve`))
      .set("Cookie", owner)
      .send({})
      .expect(200);
    await prisma.productEntity.update({
      where: { id: requirement2.id },
      data: { status: "ARCHIVED", archivedAt: new Date() },
    });
    const partial = await api()
      .post(propUrl(`/${partialCreated.body.id}/apply`))
      .set("Cookie", owner)
      .send({})
      .expect(200);
    expect(partial.body.status).toBe("PARTIALLY_APPLIED");
    expect(partial.body.applyReport.results[0]).toMatchObject({ ok: false });
    expect(partial.body.applyReport.results[1]).toMatchObject({ ok: true });
    expect(await prisma.relationship.count({ where: { id: rel2.id } })).toBe(0);

    // Reject + cancel paths.
    const rejectCreated = await api()
      .post(propUrl())
      .set("Cookie", member)
      .send({ entityId: decision.id, title: "Use SMS API" })
      .expect(201);
    await api()
      .post(propUrl(`/${rejectCreated.body.id}/submit`))
      .set("Cookie", member)
      .send({})
      .expect(200);
    const rejected = await api()
      .post(propUrl(`/${rejectCreated.body.id}/reject`))
      .set("Cookie", owner)
      .send({})
      .expect(200);
    expect(rejected.body.status).toBe("REJECTED");

    const cancelCreated = await api()
      .post(propUrl())
      .set("Cookie", member)
      .send({ entityId: decision.id, status: "DRAFT" })
      .expect(201);
    const cancelled = await api()
      .post(propUrl(`/${cancelCreated.body.id}/cancel`))
      .set("Cookie", member)
      .send({})
      .expect(200);
    expect(cancelled.body.status).toBe("CANCELLED");

    // Outsider cannot approve/apply.
    await api()
      .post(propUrl(`/${proposalId}/apply`))
      .set("Cookie", outsider)
      .send({})
      .expect((res) => {
        expect([403, 404]).toContain(res.status);
      });
  });

  it("Subphase 3.12.17: as-of history reconstruction exact at t1/t2/t3; timeline; compare vs HISTORY; outsider blocked", async () => {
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
    const ownerEmail = `hist-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "HIST Owner");
    const outsider = await register(`hist-outsider-${stamp}@example.com`, "HIST Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `HIST WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "HIST Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    // Fixture timeline: created t1 -> requirement renamed t2 -> goal archived + edge deleted t3.
    const t1 = new Date("2026-01-01T00:00:00.000Z");
    const t2 = new Date("2026-02-01T00:00:00.000Z");
    const t3 = new Date("2026-03-01T00:00:00.000Z");
    async function seed(type: string, data: Record<string, unknown>) {
      return prisma.productEntity.create({
        data: {
          workspace: { connect: { id: workspaceId } },
          project: { connect: { id: projectId } },
          type,
          status: "ACTIVE",
          payloadJson: "{}",
          creator: { connect: { id: ownerUser!.id } },
          updater: { connect: { id: ownerUser!.id } },
          ...data,
        } as never,
      });
    }
    const requirement = await seed("REQUIREMENT", {
      title: "WhatsApp integration v2",
      version: 2,
      createdAt: t1,
    });
    const decision = await seed("DECISION", { title: "Use messaging API", createdAt: t1 });
    const goal = await seed("GOAL", {
      title: "Grow activation",
      status: "ARCHIVED",
      version: 2,
      createdAt: t1,
      archivedAt: t3,
    });
    await prisma.relationship.create({
      data: {
        sourceId: requirement.id,
        targetId: decision.id,
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
        createdAt: t1,
      } as never,
    });
    const deletedRelId = "hist-deleted-rel";
    async function record(
      subject: string,
      subjectId: string,
      at: Date,
      fields: unknown[],
      versionFrom: number | null,
      versionTo: number | null,
    ) {
      return prisma.changeRecord.create({
        data: {
          subject,
          subjectId,
          projectId,
          versionFrom,
          versionTo,
          fieldsJson: JSON.stringify(fields),
          actorId: ownerUser!.id,
          createdAt: at,
        } as never,
      });
    }
    await record(
      "RELATIONSHIP",
      deletedRelId,
      t1,
      [
        { path: "sourceId", before: null, after: decision.id },
        { path: "targetId", before: null, after: goal.id },
        { path: "type", before: null, after: "DERIVED_FROM" },
      ],
      null,
      null,
    );
    await record(
      "ENTITY",
      requirement.id,
      t2,
      [{ path: "title", before: "WhatsApp integration", after: "WhatsApp integration v2" }],
      1,
      2,
    );
    await record(
      "ENTITY",
      goal.id,
      t3,
      [{ path: "status", before: "ACTIVE", after: "ARCHIVED" }],
      1,
      2,
    );
    await record(
      "RELATIONSHIP",
      deletedRelId,
      t3,
      [
        { path: "sourceId", before: decision.id, after: null },
        { path: "targetId", before: goal.id, after: null },
        { path: "type", before: "DERIVED_FROM", after: null },
      ],
      null,
      null,
    );

    const histUrl = (at: string) =>
      `/api/v1/projects/${projectId}/graph/history?at=${encodeURIComponent(at)}`;

    const mid = await api()
      .get(histUrl("2026-01-15T00:00:00.000Z"))
      .set("Cookie", owner)
      .expect(200);
    expect(mid.body.at).toBe("2026-01-15T00:00:00.000Z");
    const midById = new Map(
      (
        mid.body.projection.nodes as {
          id: string;
          title: string;
          status: string;
          superseded?: boolean;
        }[]
      ).map((n) => [n.id, n]),
    );
    expect(midById.get(requirement.id)?.title).toBe("WhatsApp integration");
    expect(midById.get(requirement.id)?.superseded).toBe(true);
    expect(midById.get(goal.id)?.status).toBe("ACTIVE");
    expect(midById.get(decision.id)?.superseded).toBeUndefined();
    expect(mid.body.supersededEntityIds.sort()).toEqual([goal.id, requirement.id].sort());
    const midEdges = mid.body.projection.edges as {
      id: string;
      sourceId: string;
      type: string;
      verificationStatus: string;
      superseded?: boolean;
    }[];
    expect(midEdges.map((e) => e.id).sort()).toEqual(
      [deletedRelId, midEdges.find((e) => e.type === "SUPPORTED_BY")?.id].sort(),
    );
    expect(midEdges.find((e) => e.id === deletedRelId)).toMatchObject({
      sourceId: decision.id,
      targetId: goal.id,
      verificationStatus: "UNVERIFIED",
      superseded: true,
    });
    expect(mid.body.completeness.relationshipsExact).toBe(false);
    expect(mid.body.completeness.notes.length).toBeGreaterThan(0);

    const empty = await api()
      .get(histUrl("2025-01-01T00:00:00.000Z"))
      .set("Cookie", owner)
      .expect(200);
    expect(empty.body.projection.nodes).toHaveLength(0);

    await api().get(histUrl("not-a-date")).set("Cookie", owner).expect(400);

    const timeline = await api()
      .get(`/api/v1/projects/${projectId}/graph/history/entities/${requirement.id}`)
      .set("Cookie", owner)
      .expect(200);
    expect(timeline.body.entries[0].kind).toBe("CREATED");
    expect(timeline.body.entries).toHaveLength(2);
    expect(timeline.body.entries[1].fields).toEqual([
      { path: "title", before: "WhatsApp integration", after: "WhatsApp integration v2" },
    ]);

    // Compare hookup: Current vs History@mid sees the pre-rename/pre-archive graph.
    const cmp = await api()
      .post(`/api/v1/projects/${projectId}/graph/compare`)
      .set("Cookie", owner)
      .send({
        a: { kind: "CURRENT" },
        b: { kind: "HISTORY", at: "2026-01-15T00:00:00.000Z" },
      })
      .expect(200);
    expect(cmp.body.diff.summary).toMatchObject({
      addedNodes: 1,
      removedNodes: 0,
      modifiedNodes: 1,
      addedEdges: 1,
      removedEdges: 0,
    });
    expect(cmp.body.diff.addedNodes[0].id).toBe(goal.id);
    expect(cmp.body.diff.modifiedNodes[0].id).toBe(requirement.id);

    await api()
      .get(histUrl("2026-01-15T00:00:00.000Z"))
      .set("Cookie", outsider)
      .expect((res) => {
        expect([403, 404]).toContain(res.status);
      });
  });

  it("Subphase 3.12.18: freshness version advances with change records; graph nodes stay unique; outsider blocked", async () => {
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
    const ownerEmail = `fresh-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "FRESH Owner");
    const outsider = await register(`fresh-outsider-${stamp}@example.com`, "FRESH Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `FRESH WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "FRESH Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();
    const requirement = await prisma.productEntity.create({
      data: {
        workspace: { connect: { id: workspaceId } },
        project: { connect: { id: projectId } },
        type: "REQUIREMENT",
        title: "WhatsApp integration",
        status: "ACTIVE",
        payloadJson: "{}",
        creator: { connect: { id: ownerUser!.id } },
        updater: { connect: { id: ownerUser!.id } },
      },
    });
    const decision = await prisma.productEntity.create({
      data: {
        workspace: { connect: { id: workspaceId } },
        project: { connect: { id: projectId } },
        type: "DECISION",
        title: "Use messaging API",
        status: "ACTIVE",
        payloadJson: "{}",
        creator: { connect: { id: ownerUser!.id } },
        updater: { connect: { id: ownerUser!.id } },
      },
    });
    await prisma.relationship.create({
      data: {
        sourceId: requirement.id,
        targetId: decision.id,
        type: "SUPPORTED_BY",
        verificationStatus: "SUPPORTED",
        createdBy: ownerUser!.id,
      },
    });
    const freshUrl = `/api/v1/projects/${projectId}/graph/freshness`;

    const v0 = await api().get(freshUrl).set("Cookie", owner).expect(200);
    expect(v0.body).toMatchObject({ projectId, version: 0, latestChangeAt: null });

    // Simulate three domain writes (the writes that advance the version source).
    const tA = new Date("2026-12-01T00:00:00.000Z");
    const tB = new Date("2026-12-02T00:00:00.000Z");
    const tC = new Date("2026-12-03T00:00:00.000Z");
    for (const [at, subjectId] of [
      [tA, requirement.id],
      [tB, requirement.id],
      [tC, decision.id],
    ] as const) {
      await prisma.changeRecord.create({
        data: {
          subject: "ENTITY",
          subjectId,
          projectId,
          versionFrom: 1,
          versionTo: 2,
          fieldsJson: JSON.stringify([{ path: "title", before: "a", after: "b" }]),
          actorId: ownerUser!.id,
          createdAt: at,
        } as never,
      });
    }
    const v3 = await api().get(freshUrl).set("Cookie", owner).expect(200);
    expect(v3.body.version).toBe(3);
    expect(v3.body.latestChangeAt).toBe(tC.toISOString());

    // Idempotent reads: version stable, graph node ids unique (no duplicates).
    const again = await api().get(freshUrl).set("Cookie", owner).expect(200);
    expect(again.body.version).toBe(3);
    const graph = await api()
      .get(`/api/v1/projects/${projectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    const nodeIds = (graph.body.nodes as { id: string }[]).map((n) => n.id);
    expect(nodeIds).toHaveLength(2);
    expect(new Set(nodeIds).size).toBe(nodeIds.length);

    await api()
      .get(freshUrl)
      .set("Cookie", outsider)
      .expect((res) => {
        expect([403, 404]).toContain(res.status);
      });
  });

  it("Subphase 3.12.19: health findings + exact coverage metrics; empty clean; outsider 404", async () => {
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
    const ownerEmail = `health-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "HEALTH Owner");
    const outsider = await register(`health-outsider-${stamp}@example.com`, "HEALTH Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `HEALTH WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "HEALTH Project", status: "ACTIVE" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const emptyRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "HEALTH Empty", status: "ACTIVE" })
      .expect(201);
    const emptyProjectId = emptyRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    expect(ownerUser).not.toBeNull();

    const empty = await api()
      .get(`/api/v1/projects/${emptyProjectId}/graph/health`)
      .set("Cookie", owner)
      .expect(200);
    expect(empty.body.findings).toEqual([]);
    expect(empty.body.coverage).toMatchObject({
      totalNodes: 0,
      totalEdges: 0,
      orphanCount: 0,
      evidenceCoverageRatio: 1,
      linkedRatio: 1,
      traceabilityRatio: 1,
    });

    async function seed(type: string, title: string, extra: Record<string, unknown> = {}) {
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
          ...extra,
        } as never,
      });
    }
    const req = await seed("REQUIREMENT", "WhatsApp integration");
    const decOk = await seed("DECISION", "Use messaging API", {
      payloadJson: JSON.stringify({ rationale: "Compliance and reliability" }),
    });
    const decBad = await seed("DECISION", "Pick SMS");
    const goal = await seed("GOAL", "Grow activation");
    const archivedGoal = await seed("GOAL", "Old goal", {
      status: "ARCHIVED",
      archivedAt: new Date(),
    });
    const taskLinked = await seed("TASK", "Linked task");
    const taskAlone = await seed("TASK", "Lonely task");
    const core = await seed("METRIC", "Core metric");
    const bottleneckTasks: string[] = [];
    for (let i = 1; i <= 5; i++) {
      bottleneckTasks.push((await seed("TASK", `T${i}`)).id);
    }
    const itemAlone = await seed("ROADMAP_ITEM", "Orphan item");
    const itemLinked = await seed("ROADMAP_ITEM", "Goal item");
    await prisma.sourceReference.create({
      data: { entityId: req.id, sourceLocation: "prd/whatsapp.md", createdBy: ownerUser!.id },
    });
    async function link(
      sourceId: string,
      targetId: string,
      type: string,
      verificationStatus = "UNVERIFIED",
    ) {
      return prisma.relationship.create({
        data: { sourceId, targetId, type, verificationStatus, createdBy: ownerUser!.id },
      });
    }
    await link(req.id, decOk.id, "SUPPORTED_BY", "SUPPORTED");
    await link(req.id, taskLinked.id, "SUPPORTED_BY");
    await link(taskAlone.id, decOk.id, "REFERENCES");
    await link(decBad.id, goal.id, "DERIVED_FROM");
    await link(itemLinked.id, goal.id, "DERIVED_FROM");
    await link(itemAlone.id, decOk.id, "REFERENCES");
    for (const tid of bottleneckTasks) await link(tid, core.id, "DEPENDS_ON");
    const broken = await link(decOk.id, archivedGoal.id, "DERIVED_FROM");

    const res = await api()
      .get(`/api/v1/projects/${projectId}/graph/health`)
      .set("Cookie", owner)
      .expect(200);
    const byKind = (kind: string) =>
      (
        res.body.findings as Array<{
          kind: string;
          entityIds: string[];
          edgeIds: string[];
          severity: string;
          metrics?: { dependents?: number };
        }>
      ).filter((f) => f.kind === kind);
    expect(res.body.coverage.totalNodes).toBe(14);
    expect(res.body.coverage.totalEdges).toBe(11);
    expect(res.body.coverage.nodesByKind).toEqual({
      REQUIREMENT: 1,
      DECISION: 2,
      GOAL: 1,
      TASK: 7,
      METRIC: 1,
      ROADMAP_ITEM: 2,
    });
    expect(res.body.coverage.orphanCount).toBe(0);
    expect(res.body.coverage.evidenceCoverageRatio).toBe(0.3333);
    expect(res.body.coverage.linkedRatio).toBe(1);
    expect(res.body.coverage.traceabilityRatio).toBe(1);
    expect(res.body.statistics).toEqual({
      staleLinks: 0,
      brokenReferences: 1,
      inferredUnverified: 0,
      hubCount: 1,
    });
    expect(byKind("DECISION_WITHOUT_RATIONALE").map((f) => f.entityIds)).toEqual([[decBad.id]]);
    expect(
      byKind("TASK_WITHOUT_REQUIREMENT")
        .map((f) => f.entityIds[0])
        .sort(),
    ).toEqual([taskAlone.id, ...bottleneckTasks].sort());
    expect(byKind("ROADMAP_ITEM_WITHOUT_GOAL").map((f) => f.entityIds)).toEqual([[itemAlone.id]]);
    const bottlenecks = byKind("BOTTLENECK");
    expect(bottlenecks.map((f) => f.entityIds)).toEqual([[core.id]]);
    expect(bottlenecks[0]?.metrics?.dependents).toBe(5);
    const brokenFindings = byKind("BROKEN_REFERENCE");
    expect(brokenFindings).toHaveLength(1);
    expect(brokenFindings[0]?.edgeIds).toEqual([broken.id]);
    expect(brokenFindings[0]?.entityIds).toEqual([decOk.id, archivedGoal.id]);
    expect(brokenFindings[0]?.severity).toBe("HIGH");
    expect(byKind("UNREVIEWED_INFERRED")).toHaveLength(0);
    expect(
      byKind("COVERAGE_GAP")
        .map((f) => f.entityIds)
        .sort(),
    ).toEqual([[decBad.id], [decOk.id]].sort());
    expect(byKind("HIGHLY_CONNECTED").map((f) => f.entityIds)).toEqual([[core.id]]);
    expect(res.body.findings).toHaveLength(13);
    expect(res.body.findings[0].kind).toBe("HIGHLY_CONNECTED");
    expect(typeof res.body.generatedAt).toBe("string");

    // The 3.12.9 analysis endpoint is unchanged by the extended health path.
    const analysis = await api()
      .get(`/api/v1/projects/${projectId}/graph/analysis`)
      .set("Cookie", owner)
      .expect(200);
    const analysisKinds = (analysis.body.findings as Array<{ kind: string }>).map((f) => f.kind);
    expect(
      analysisKinds.filter((k) =>
        [
          "TASK_WITHOUT_REQUIREMENT",
          "DECISION_WITHOUT_RATIONALE",
          "ROADMAP_ITEM_WITHOUT_GOAL",
          "BROKEN_REFERENCE",
          "BOTTLENECK",
          "UNREVIEWED_INFERRED",
        ].includes(k),
      ),
    ).toEqual([]);

    await api()
      .get(`/api/v1/projects/${projectId}/graph/health`)
      .set("Cookie", outsider)
      .expect(404);
  });

  it("Subphase 3.12.23: outsider-leak sweep over every graph endpoint + projection-cache invalidation", async () => {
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
    const ownerEmail = `sweep-owner-${stamp}@example.com`;
    const owner = await register(ownerEmail, "SWEEP Owner");
    const outsider = await register(`sweep-outsider-${stamp}@example.com`, "SWEEP Outsider");
    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `SWEEP WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner)
      .send({ name: "SWEEP Project", status: "ACTIVE" })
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
        } as never,
      });
    }
    const req = await seed("REQUIREMENT", "SWEEP-SECRET-TITLE requirement");
    const dec = await seed("DECISION", "SWEEP-SECRET-TITLE decision");
    await prisma.relationship.create({
      data: {
        sourceId: req.id,
        targetId: dec.id,
        type: "SUPPORTED_BY",
        verificationStatus: "UNVERIFIED",
        createdBy: ownerUser!.id,
      } as never,
    });

    // Owner sanity: seeded graph visible; second read hits the 3.12.23 cache.
    const firstRead = await api()
      .get(`/api/v1/projects/${projectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    expect(JSON.stringify(firstRead.body)).toContain("SWEEP-SECRET-TITLE requirement");
    const secondRead = await api()
      .get(`/api/v1/projects/${projectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    expect(secondRead.body).toEqual(firstRead.body);

    // Owner creates a real proposal so lifecycle routes have a target id.
    const proposal = await api()
      .post(`/api/v1/projects/${projectId}/graph/change-proposals`)
      .set("Cookie", owner)
      .send({ entityId: req.id, title: "Sweep rename" })
      .expect(201);
    const proposalId = proposal.body.id as string;

    const nowIso = new Date().toISOString();
    const routes: Array<{ name: string; method: "get" | "post"; url: string; body?: unknown }> = [
      { name: "project graph", method: "get", url: `/api/v1/projects/${projectId}/graph` },
      {
        name: "expand",
        method: "get",
        url: `/api/v1/entities/${req.id}/graph/expand?depth=2`,
      },
      {
        name: "path",
        method: "get",
        url: `/api/v1/entities/${req.id}/graph/path?toId=${dec.id}`,
      },
      {
        name: "analysis",
        method: "get",
        url: `/api/v1/projects/${projectId}/graph/analysis`,
      },
      { name: "health", method: "get", url: `/api/v1/projects/${projectId}/graph/health` },
      {
        name: "impact",
        method: "post",
        url: `/api/v1/entities/${req.id}/graph/impact`,
        body: { changeType: "REMOVE" },
      },
      {
        name: "scenario simulate",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/scenarios/simulate`,
        body: { operations: [{ type: "REMOVE_ENTITY", entityId: req.id }] },
      },
      {
        name: "compare",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/compare`,
        body: { a: { kind: "CURRENT" }, b: { kind: "CURRENT" } },
      },
      {
        name: "proposal create",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/change-proposals`,
        body: { entityId: req.id, title: "Outsider rename" },
      },
      {
        name: "proposal list",
        method: "get",
        url: `/api/v1/projects/${projectId}/graph/change-proposals`,
      },
      {
        name: "proposal get",
        method: "get",
        url: `/api/v1/projects/${projectId}/graph/change-proposals/${proposalId}`,
      },
      {
        name: "proposal submit",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/change-proposals/${proposalId}/submit`,
        body: {},
      },
      {
        name: "proposal approve",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/change-proposals/${proposalId}/approve`,
        body: {},
      },
      {
        name: "proposal reject",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/change-proposals/${proposalId}/reject`,
        body: {},
      },
      {
        name: "proposal cancel",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/change-proposals/${proposalId}/cancel`,
        body: {},
      },
      {
        name: "proposal apply",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/change-proposals/${proposalId}/apply`,
        body: {},
      },
      {
        name: "history",
        method: "get",
        url: `/api/v1/projects/${projectId}/graph/history?at=${encodeURIComponent(nowIso)}`,
      },
      {
        name: "freshness",
        method: "get",
        url: `/api/v1/projects/${projectId}/graph/freshness`,
      },
      {
        name: "entity timeline",
        method: "get",
        url: `/api/v1/projects/${projectId}/graph/history/entities/${req.id}`,
      },
      {
        name: "ask entity",
        method: "post",
        url: `/api/v1/entities/${req.id}/graph/ask`,
        body: { question: "Why is this connected?" },
      },
      {
        name: "ask project",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/ask`,
        body: { question: "Why is this connected?" },
      },
      {
        name: "suggestions",
        method: "get",
        url: `/api/v1/projects/${projectId}/graph/suggestions`,
      },
      {
        name: "suggestion accept",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/suggestions/accept`,
        body: { key: "STALE_LINK:e1" },
      },
      {
        name: "suggestion reject",
        method: "post",
        url: `/api/v1/projects/${projectId}/graph/suggestions/reject`,
        body: { key: "STALE_LINK:e1" },
      },
    ];

    const failures: string[] = [];
    for (const route of routes) {
      const call =
        route.method === "get" ? api().get(route.url) : api().post(route.url).send(route.body);
      const res = await call.set("Cookie", outsider);
      if (![401, 403, 404].includes(res.status)) {
        failures.push(`${route.name}: status ${res.status}`);
      }
      if (JSON.stringify(res.body).includes("SWEEP-SECRET-TITLE")) {
        failures.push(`${route.name}: leaked seeded title`);
      }
    }
    expect(failures).toEqual([]);

    // Cache invalidation: a domain rename (ChangeRecord) must bust the cache.
    await api()
      .patch(`/api/v1/entities/${req.id}`)
      .set("Cookie", owner)
      .send({ title: "Renamed after cache", expectedVersion: 1 })
      .expect(200);
    const afterRename = await api()
      .get(`/api/v1/projects/${projectId}/graph`)
      .set("Cookie", owner)
      .expect(200);
    expect(JSON.stringify(afterRename.body)).toContain("Renamed after cache");
    expect(JSON.stringify(afterRename.body)).not.toContain("SWEEP-SECRET-TITLE requirement");
  });
});
