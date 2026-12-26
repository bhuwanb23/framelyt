import { bootMainTestApp } from "./main-test-helpers.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { prisma } from "@onesource/database";
import { WebSocket } from "ws";
import * as Y from "yjs";

// Stage 3.15 Collaboration & Team Workspace (docs 181+). Its are appended
// per subphase; app boot + shared-cookie registration in main-test-helpers.ts.
describe("API integration", () => {
  let app: NestExpressApplication;
  let cookie = "";

  beforeAll(async () => {
    ({ app, cookie } = await bootMainTestApp());
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  it("Subphase 3.15.2: team CRUD, creator owner, member add/role/remove revokes active status, last-owner guard, outsider 404, ownership transfer", async () => {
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
    const ownerEmail = `t315-owner-${stamp}@example.com`;
    const memberEmail = `t315-member-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Team Owner");
    const member = await register(memberEmail, "Team Member");
    const outsider = await register(`t315-outsider-${stamp}@example.com`, "Outsider");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Team WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;

    // Workspace membership is the base layer: add the member there first.
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", owner)
      .send({ email: memberEmail, role: "member" })
      .expect(201);

    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    expect(ownerUser).not.toBeNull();
    expect(memberUser).not.toBeNull();

    // Create team: creator becomes team owner.
    const teamRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams`)
      .set("Cookie", owner)
      .send({ name: "Core Team" })
      .expect(201);
    const teamId = teamRes.body.id as string;
    expect(teamRes.body.workspaceId).toBe(workspaceId);
    expect(teamRes.body.status).toBe("ACTIVE");

    const createdMembership = await prisma.teamMembership.findUnique({
      where: { userId_teamId: { userId: ownerUser!.id, teamId } },
    });
    expect(createdMembership?.role).toBe("owner");
    expect(createdMembership?.status).toBe("ACTIVE");

    // Outsider sees nothing (404, no existence leak).
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/teams/${teamId}`)
      .set("Cookie", outsider)
      .expect(404);
    await api().get(`/api/v1/workspaces/${workspaceId}/teams`).set("Cookie", outsider).expect(404);

    // Add member as editor, then change role to reviewer.
    const added = await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members`)
      .set("Cookie", owner)
      .send({ userId: memberUser!.id, role: "editor" })
      .expect(201);
    expect(added.body.role).toBe("editor");

    const patched = await api()
      .patch(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members/${memberUser!.id}`)
      .set("Cookie", owner)
      .send({ role: "reviewer" })
      .expect(200);
    expect(patched.body.role).toBe("reviewer");

    // Last-owner guard: sole owner cannot be removed.
    await api()
      .delete(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members/${ownerUser!.id}`)
      .set("Cookie", owner)
      .expect(400);

    // Transfer ownership: member becomes owner, creator drops to admin.
    const transferred = await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/transfer-ownership`)
      .set("Cookie", owner)
      .send({ userId: memberUser!.id })
      .expect(201);
    expect(transferred.body.role).toBe("owner");

    // New owner removes the previous owner: status becomes REMOVED.
    await api()
      .delete(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members/${ownerUser!.id}`)
      .set("Cookie", member)
      .expect(200);

    const members = await api()
      .get(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members`)
      .set("Cookie", member)
      .expect(200);
    const removed = (members.body as Array<{ userId: string; status: string }>).find(
      (m) => m.userId === ownerUser!.id,
    );
    expect(removed?.status).toBe("REMOVED");

    // Re-adding a removed member reactivates them.
    const readded = await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members`)
      .set("Cookie", member)
      .send({ userId: ownerUser!.id, role: "editor" })
      .expect(201);
    expect(readded.body.status).toBe("ACTIVE");

    // Rename + activity trail.
    const renamed = await api()
      .patch(`/api/v1/workspaces/${workspaceId}/teams/${teamId}`)
      .set("Cookie", member)
      .send({ name: "Core Team Renamed" })
      .expect(200);
    expect(renamed.body.name).toBe("Core Team Renamed");

    const activity = await api()
      .get(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/activity`)
      .set("Cookie", member)
      .expect(200);
    const actions = (activity.body as Array<{ action: string }>).map((a) => a.action);
    expect(actions).toContain("team.created");
    expect(actions).toContain("team.member_removed");
    expect(actions).toContain("team.ownership_transferred");
  });

  it("Subphase 3.15.3: permission gates — team editor cannot invite (member.invite denied), outsider invite 404, viewer cannot create team", async () => {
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
    const ownerEmail = `p315-owner-${stamp}@example.com`;
    const editorEmail = `p315-editor-${stamp}@example.com`;
    const thirdEmail = `p315-third-${stamp}@example.com`;
    const viewerEmail = `p315-viewer-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Perm Owner");
    const editor = await register(editorEmail, "Perm Editor");
    const third = await register(thirdEmail, "Perm Third");
    const viewer = await register(viewerEmail, "Perm Viewer");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Perm WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    for (const [email, role] of [
      [editorEmail, "member"],
      [thirdEmail, "member"],
      [viewerEmail, "viewer"],
    ] as const) {
      await api()
        .post(`/api/v1/workspaces/${workspaceId}/members`)
        .set("Cookie", owner)
        .send({ email, role })
        .expect(201);
    }
    const editorUser = await prisma.user.findUnique({ where: { email: editorEmail } });
    const thirdUser = await prisma.user.findUnique({ where: { email: thirdEmail } });
    expect(editorUser).not.toBeNull();
    expect(thirdUser).not.toBeNull();

    const team = await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams`)
      .set("Cookie", owner)
      .send({ name: "Perm Team" })
      .expect(201);
    const teamId = team.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members`)
      .set("Cookie", owner)
      .send({ userId: editorUser!.id, role: "editor" })
      .expect(201);

    // Team editor lacks member.invite (and team-admin) -> 403.
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members`)
      .set("Cookie", editor)
      .send({ userId: thirdUser!.id, role: "editor" })
      .expect(403);

    // Outsider (not a workspace member) inviting -> 404, existence hidden.
    const outsider = await register(`p315-out-${stamp}@example.com`, "Perm Outsider");
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members`)
      .set("Cookie", outsider)
      .send({ userId: thirdUser!.id, role: "editor" })
      .expect(404);

    // Workspace viewer cannot create teams (below member rank).
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams`)
      .set("Cookie", viewer)
      .send({ name: "Viewer Team" })
      .expect(403);

    // Owner (full catalog) can still invite.
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams/${teamId}/members`)
      .set("Cookie", owner)
      .send({ userId: thirdUser!.id, role: "viewer" })
      .expect(201);
  });

  it("Subphase 3.15.4: invitation lifecycle — preview, wrong-email 403, accept single-use + team membership, duplicate 409, revoke/decline block accept, expiry", async () => {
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
    const ownerEmail = `i315-owner-${stamp}@example.com`;
    const inviteeEmail = `i315-invitee-${stamp}@example.com`;
    const otherEmail = `i315-other-${stamp}@example.com`;
    const thirdEmail = `i315-third-${stamp}@example.com`;
    const owner = await register(ownerEmail, "Invite Owner");
    const invitee = await register(inviteeEmail, "Invitee");
    const other = await register(otherEmail, "Wrong Person");
    const third = await register(thirdEmail, "Third Person");

    const ws = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", owner)
      .send({ name: `Invite WS ${stamp}` })
      .expect(201);
    const workspaceId = ws.body.id as string;
    const team = await api()
      .post(`/api/v1/workspaces/${workspaceId}/teams`)
      .set("Cookie", owner)
      .send({ name: "Invite Team" })
      .expect(201);
    const teamId = team.body.id as string;

    const created = await api()
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Cookie", owner)
      .send({ email: inviteeEmail, role: "editor", teamId })
      .expect(201);
    const token = created.body.token as string;
    const invitationId = created.body.invitation.id as string;
    expect(token.length).toBeGreaterThanOrEqual(32);
    expect(created.body.invitation.status).toBe("PENDING");
    expect(created.body.invitation.token).toBeUndefined();

    // Duplicate pending invitation for same email+workspace -> 409.
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Cookie", owner)
      .send({ email: inviteeEmail, role: "editor", teamId })
      .expect(409);

    // Preview does not consume.
    const preview = await api()
      .get(`/api/v1/invitations/preview?token=${token}`)
      .set("Cookie", invitee)
      .expect(200);
    expect(preview.body.email).toBe(inviteeEmail);
    expect(preview.body.status).toBe("PENDING");
    expect(preview.body.workspaceId).toBe(workspaceId);

    // Wrong signed-in email -> 403.
    await api().post("/api/v1/invitations/accept").set("Cookie", other).send({ token }).expect(403);

    // Correct accept: workspace membership (editor -> member) + team membership.
    const accepted = await api()
      .post("/api/v1/invitations/accept")
      .set("Cookie", invitee)
      .send({ token })
      .expect(201);
    expect(accepted.body.workspaceRole).toBe("member");
    expect(accepted.body.teamId).toBe(teamId);
    const inviteeUser = await prisma.user.findUnique({ where: { email: inviteeEmail } });
    const teamMembership = await prisma.teamMembership.findUnique({
      where: { userId_teamId: { userId: inviteeUser!.id, teamId } },
    });
    expect(teamMembership?.role).toBe("editor");
    expect(teamMembership?.status).toBe("ACTIVE");

    // Single-use: second accept -> 409.
    await api()
      .post("/api/v1/invitations/accept")
      .set("Cookie", invitee)
      .send({ token })
      .expect(409);

    // Revoked invitation cannot be accepted.
    const second = await api()
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Cookie", owner)
      .send({ email: otherEmail, role: "viewer" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/invitations/${second.body.invitation.id}/revoke`)
      .set("Cookie", owner)
      .expect(201);
    await api()
      .post("/api/v1/invitations/accept")
      .set("Cookie", other)
      .send({ token: second.body.token })
      .expect(409);

    // Decline path.
    const thirdInv = await api()
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Cookie", owner)
      .send({ email: thirdEmail, role: "viewer" })
      .expect(201);
    const declined = await api()
      .post("/api/v1/invitations/decline")
      .set("Cookie", third)
      .send({ token: thirdInv.body.token })
      .expect(201);
    expect(declined.body.status).toBe("DECLINED");
    expect(invitationId).toBeTruthy();

    // Expired invitation cannot be accepted and is marked EXPIRED.
    const late = await api()
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Cookie", owner)
      .send({ email: otherEmail, role: "viewer" })
      .expect(201);
    await prisma.invitation.update({
      where: { id: late.body.invitation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await api()
      .post("/api/v1/invitations/accept")
      .set("Cookie", other)
      .send({ token: late.body.token })
      .expect(400);
    const list = await api()
      .get(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Cookie", owner)
      .expect(200);
    const expiredRow = (list.body as Array<{ id: string; status: string }>).find(
      (i) => i.id === late.body.invitation.id,
    );
    expect(expiredRow?.status).toBe("EXPIRED");
  });

  it("Subphase 3.15.6: ws gateway — unauthenticated rejected, authorized join + room relay, outsider join denied, stats", async () => {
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
    const aEmail = `rt315-a-${stamp}@example.com`;
    const bEmail = `rt315-b-${stamp}@example.com`;
    const cookieA = await register(aEmail, "RT A");
    const cookieB = await register(bEmail, "RT B");
    const cookieOut = await register(`rt315-out-${stamp}@example.com`, "RT Outsider");
    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookieA)
      .send({ name: `RT WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookieA)
      .send({ email: bEmail, role: "member" })
      .expect(201);

    const server = app.getHttpServer() as import("node:net").Server;
    if (!server.listening) {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    }
    const address = server.address();
    expect(address).not.toBeNull();
    const port = typeof address === "object" && address ? address.port : 0;
    expect(port).toBeGreaterThan(0);
    const wsUrl = `ws://127.0.0.1:${port}/api/v1/collab/ws`;

    function connect(cookie: string): Promise<WebSocket> {
      return new Promise((resolve, reject) => {
        const socket = new WebSocket(wsUrl, { headers: { Cookie: cookie } });
        socket.once("open", () => resolve(socket));
        socket.once("error", reject);
      });
    }
    function waitFor(
      socket: WebSocket,
      pred: (m: Record<string, unknown>) => boolean,
    ): Promise<Record<string, unknown>> {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("ws message timeout")), 10_000);
        socket.on("message", (data) => {
          try {
            const parsed = JSON.parse(data.toString()) as Record<string, unknown>;
            if (pred(parsed)) {
              clearTimeout(timer);
              resolve(parsed);
            }
          } catch {
            /* keep waiting */
          }
        });
      });
    }

    // Unauthenticated upgrade is rejected (no session cookie).
    await expect(
      new Promise((resolve, reject) => {
        const socket = new WebSocket(wsUrl);
        socket.once("open", () => reject(new Error("should not open")));
        socket.once("error", (e) => resolve(e));
      }),
    ).resolves.toBeInstanceOf(Error);

    const sockA = await connect(cookieA);
    const sockB = await connect(cookieB);
    const sockOut = await connect(cookieOut);
    try {
      const room = `workspace:${workspaceId}`;
      sockA.send(JSON.stringify({ kind: "join", room }));
      const joinedA = await waitFor(
        sockA,
        (m) => (m.payload as { type?: string })?.type === "joined",
      );
      expect(joinedA.room).toBe(room);

      sockB.send(JSON.stringify({ kind: "join", room }));
      await waitFor(sockB, (m) => (m.payload as { type?: string })?.type === "joined");

      // Relay: A -> room event -> B receives (sender excluded).
      const relayed = waitFor(sockB, (m) => (m.payload as { hello?: string })?.hello === "world");
      sockA.send(JSON.stringify({ kind: "event", room, payload: { hello: "world" } }));
      await relayed;

      // Outsider join denied (no data leak beyond the denial notice).
      sockOut.send(JSON.stringify({ kind: "join", room }));
      const denied = await waitFor(
        sockOut,
        (m) => (m.payload as { type?: string })?.type === "join-denied",
      );
      expect(denied.room).toBe(room);

      // Monitoring endpoint sees the live connections + room.
      const stats = await api()
        .get("/api/v1/collaboration/realtime/stats")
        .set("Cookie", cookieA)
        .expect(200);
      expect(stats.body.connections).toBeGreaterThanOrEqual(3);
      expect(stats.body.rooms[room]).toBeGreaterThanOrEqual(2);
    } finally {
      sockA.close();
      sockB.close();
      sockOut.close();
    }
  });

  it("Subphase 3.15.7: presence — stamped userId (spoof-proof), snapshot endpoint lists peers, disconnect removes", async () => {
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
    const aEmail = `pr315-a-${stamp}@example.com`;
    const bEmail = `pr315-b-${stamp}@example.com`;
    const cookieA = await register(aEmail, "Presence A");
    const cookieB = await register(bEmail, "Presence B");
    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookieA)
      .send({ name: `Presence WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookieA)
      .send({ email: bEmail, role: "member" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookieA)
      .send({ name: "Presence Project" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: aEmail } });
    const artifact = await prisma.artifact.create({
      data: {
        projectId,
        type: "DOCUMENT",
        title: "Presence Doc",
        createdBy: ownerUser!.id,
        updatedBy: ownerUser!.id,
      },
    });

    const server = app.getHttpServer() as import("node:net").Server;
    if (!server.listening) {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    }
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const wsUrl = `ws://127.0.0.1:${port}/api/v1/collab/ws`;
    function connect(cookie: string): Promise<WebSocket> {
      return new Promise((resolve, reject) => {
        const socket = new WebSocket(wsUrl, { headers: { Cookie: cookie } });
        socket.once("open", () => resolve(socket));
        socket.once("error", reject);
      });
    }
    const room = `artifact:${artifact.id}`;
    const sockA = await connect(cookieA);
    const sockB = await connect(cookieB);
    try {
      sockA.send(JSON.stringify({ kind: "join", room }));
      sockB.send(JSON.stringify({ kind: "join", room }));
      await new Promise((r) => setTimeout(r, 300));
      // A tries to spoof B's identity in presence; server stamps the real userId.
      const bUser = await prisma.user.findUnique({ where: { email: bEmail } });
      sockA.send(
        JSON.stringify({
          kind: "presence",
          room,
          payload: { userId: bUser!.id, name: "Presence A", editing: true },
        }),
      );
      sockB.send(
        JSON.stringify({ kind: "presence", room, payload: { name: "Presence B", editing: true } }),
      );
      await new Promise((r) => setTimeout(r, 300));

      const presence = await api()
        .get(`/api/v1/collaboration/realtime/presence/${artifact.id}`)
        .set("Cookie", cookieA)
        .expect(200);
      const rows = presence.body as Array<{ userId: string; name?: string }>;
      expect(rows).toHaveLength(2);
      const rowA = rows.find((r) => r.name === "Presence A");
      expect(rowA?.userId).toBe(ownerUser!.id);
      expect(rows.find((r) => r.name === "Presence B")?.userId).toBe(bUser!.id);

      // Disconnect removes presence (poll briefly for server close handling).
      sockB.close();
      let remaining = rows;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 250));
        const again = await api()
          .get(`/api/v1/collaboration/realtime/presence/${artifact.id}`)
          .set("Cookie", cookieA)
          .expect(200);
        remaining = again.body as Array<{ userId: string }>;
        if (remaining.length === 1) break;
      }
      expect(remaining).toHaveLength(1);
      expect(remaining[0]?.userId).toBe(ownerUser!.id);
    } finally {
      sockA.close();
    }
  });

  it("Subphase 3.15.8: yjs-sync persistence — update applied, relayed to peer, step1/step2 replay for late joiner, rows persisted", async () => {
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
    const aEmail = `y315-a-${stamp}@example.com`;
    const bEmail = `y315-b-${stamp}@example.com`;
    const cookieA = await register(aEmail, "Yjs A");
    const cookieB = await register(bEmail, "Yjs B");
    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookieA)
      .send({ name: `Yjs WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookieA)
      .send({ email: bEmail, role: "member" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookieA)
      .send({ name: "Yjs Project" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: aEmail } });
    const artifact = await prisma.artifact.create({
      data: {
        projectId,
        type: "DOCUMENT",
        title: "Yjs Doc",
        createdBy: ownerUser!.id,
        updatedBy: ownerUser!.id,
      },
    });
    const room = `artifact:${artifact.id}`;

    const server = app.getHttpServer() as import("node:net").Server;
    if (!server.listening) {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    }
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const wsUrl = `ws://127.0.0.1:${port}/api/v1/collab/ws`;
    function connect(cookie: string): Promise<WebSocket> {
      return new Promise((resolve, reject) => {
        const socket = new WebSocket(wsUrl, { headers: { Cookie: cookie } });
        socket.once("open", () => resolve(socket));
        socket.once("error", reject);
      });
    }
    const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
    const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

    const sockA = await connect(cookieA);
    const sockB = await connect(cookieB);
    try {
      sockA.send(JSON.stringify({ kind: "join", room }));
      sockB.send(JSON.stringify({ kind: "join", room }));
      await new Promise((r) => setTimeout(r, 300));

      const docA = new Y.Doc();
      const docB = new Y.Doc();
      const gotRelay = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("relay timeout")), 10_000);
        sockB.on("message", (data) => {
          try {
            const msg = JSON.parse(data.toString()) as { kind: string; payload?: { yjs?: string } };
            if (msg.kind === "yjs-sync" && typeof msg.payload?.yjs === "string") {
              Y.applyUpdate(docB, unb64(msg.payload.yjs), "remote");
              if (docB.getMap("kv").get("hello") === "world") {
                clearTimeout(timer);
                resolve();
              }
            }
          } catch {
            /* keep waiting */
          }
        });
      });
      docA.on("update", (update: Uint8Array, origin: unknown) => {
        if (origin !== "remote")
          sockA.send(JSON.stringify({ kind: "yjs-sync", room, payload: { yjs: b64(update) } }));
      });
      docA.getMap("kv").set("hello", "world");
      await gotRelay;
      expect(docB.getMap("kv").get("hello")).toBe("world");

      // Persisted server-side.
      await new Promise((r) => setTimeout(r, 300));
      const rows = await prisma.collabDocUpdate.count({ where: { room } });
      expect(rows).toBeGreaterThanOrEqual(1);

      // Late joiner: step1 -> server step2 reply carries the value.
      const sockC = await connect(cookieB);
      try {
        sockC.send(JSON.stringify({ kind: "join", room }));
        await new Promise((r) => setTimeout(r, 300));
        const docC = new Y.Doc();
        const gotStep2 = new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("step2 timeout")), 10_000);
          sockC.on("message", (data) => {
            try {
              const msg = JSON.parse(data.toString()) as {
                kind: string;
                payload?: { yjs?: string; sync?: string };
              };
              if (
                msg.kind === "yjs-sync" &&
                msg.payload?.sync === "step2" &&
                typeof msg.payload.yjs === "string"
              ) {
                Y.applyUpdate(docC, unb64(msg.payload.yjs), "remote");
                clearTimeout(timer);
                resolve();
              }
            } catch {
              /* keep waiting */
            }
          });
        });
        sockC.send(
          JSON.stringify({
            kind: "yjs-sync",
            room,
            payload: { yjs: b64(Y.encodeStateVector(docC)), sync: "step1" },
          }),
        );
        await gotStep2;
        expect(docC.getMap("kv").get("hello")).toBe("world");
      } finally {
        sockC.close();
      }
    } finally {
      sockA.close();
      sockB.close();
    }
  });

  it("Subphase 3.15.10: task OCC merges disjoint fields and reports structured field conflicts (no LWW on status)", async () => {
    const stamp = Date.now();
    const api = () => request(app.getHttpServer());
    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `OCC Task WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `OCC Task Project ${stamp}`, slug: `occ-task-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;

    const taskRes = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", cookie)
      .send({ title: "Original title", description: "Original description" })
      .expect(201);
    const task = taskRes.body as { id: string; version: number; status: string };
    expect(task.version).toBe(0);

    // Editor B updates the title (fast path) -> version 1.
    const bRes = await api()
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ title: "Editor B title", version: 0 })
      .expect(200);
    expect(bRes.body.version).toBe(1);

    // Editor A (stale version 0) edits description — disjoint, base
    // proves it untouched — merges over B's title change.
    const mergeRes = await api()
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({
        description: "Editor A description",
        version: 0,
        base: { description: "Original description", title: "Original title" },
      })
      .expect(200);
    expect(mergeRes.body.version).toBe(2);
    expect(mergeRes.body.title).toBe("Editor B title");
    expect(mergeRes.body.description).toBe("Editor A description");

    // Editor A (stale) edits the same title field — structured 409.
    const conflictRes = await api()
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ title: "Editor A title", version: 0, base: { title: "Original title" } });
    expect(conflictRes.status).toBe(409);
    const details = conflictRes.body.error.details as {
      code: string;
      currentVersion: number;
      conflicts: Array<{
        field: string;
        baseValue: unknown;
        yourValue: unknown;
        currentValue: unknown;
      }>;
      mergedFields: string[];
    };
    expect(details.code).toBe("VERSION_CONFLICT");
    expect(details.currentVersion).toBe(2);
    expect(details.conflicts).toHaveLength(1);
    expect(details.conflicts[0]?.field).toBe("title");
    expect(details.conflicts[0]?.currentValue).toBe("Editor B title");
    expect(details.conflicts[0]?.yourValue).toBe("Editor A title");

    // Consequential: status never merges on mismatch, even when the
    // base matches the current status (no last-write-wins).
    const statusRes = await api()
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ status: "IN_PROGRESS", version: 0, base: { status: task.status } });
    expect(statusRes.status).toBe(409);
    const statusDetails = statusRes.body.error.details as {
      conflicts: Array<{ field: string }>;
    };
    expect(statusDetails.conflicts.some((c) => c.field === "status")).toBe(true);
  });

  it("Subphase 3.15.10: entity OCC merges title over payload change; payload conflicts stay structured (no LWW)", async () => {
    const stamp = Date.now();
    const api = () => request(app.getHttpServer());
    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `OCC Entity WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `OCC Entity Project ${stamp}`, slug: `occ-entity-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;

    const entRes = await api()
      .post(`/api/v1/projects/${projectId}/entities`)
      .set("Cookie", cookie)
      .send({
        type: "REQUIREMENT",
        title: "Req one",
        payload: { statement: "The system shall logins." },
      })
      .expect(201);
    const ent = entRes.body as { id: string; version: number };
    expect(ent.version).toBe(1);

    // Editor B changes the payload statement -> version 2.
    await api()
      .patch(`/api/v1/entities/${ent.id}`)
      .set("Cookie", cookie)
      .send({
        payload: { statement: "The system shall authenticate users." },
        expectedVersion: 1,
      })
      .expect(200);

    // Editor A (stale v1) renames the title with base -> merges over
    // B's payload change (title is mergeable, payload untouched).
    const merged = await api()
      .patch(`/api/v1/entities/${ent.id}`)
      .set("Cookie", cookie)
      .send({ title: "Req one renamed", expectedVersion: 1, base: { title: "Req one" } })
      .expect(200);
    expect(merged.body.version).toBe(3);
    expect(merged.body.title).toBe("Req one renamed");
    expect(merged.body.payload.statement).toBe("The system shall authenticate users.");

    // Editor A (stale) edits the payload — consequential, conflicts.
    const payloadConflict = await api()
      .patch(`/api/v1/entities/${ent.id}`)
      .set("Cookie", cookie)
      .send({
        payload: { statement: "A conflicting statement." },
        expectedVersion: 1,
        base: { payload: { statement: "The system shall logins." } },
      });
    expect(payloadConflict.status).toBe(409);
    const payloadDetails = payloadConflict.body.error.details as {
      code: string;
      conflicts: Array<{ field: string }>;
    };
    expect(payloadDetails.code).toBe("VERSION_CONFLICT");
    expect(payloadDetails.conflicts.some((c) => c.field === "payload")).toBe(true);

    // Editor A2 (stale v1) renames title already renamed by the merge —
    // same-field conflict with B's current value reported.
    const titleConflict = await api()
      .patch(`/api/v1/entities/${ent.id}`)
      .set("Cookie", cookie)
      .send({ title: "Another name", expectedVersion: 1, base: { title: "Req one" } });
    expect(titleConflict.status).toBe(409);
    const titleDetails = titleConflict.body.error.details as {
      conflicts: Array<{ field: string; currentValue: unknown }>;
    };
    expect(titleDetails.conflicts).toHaveLength(1);
    expect(titleDetails.conflicts[0]?.field).toBe("title");
    expect(titleDetails.conflicts[0]?.currentValue).toBe("Req one renamed");
  });

  it("Subphase 3.15.11: unified comments thread/resolve/edit/soft-delete, outsider 404, viewer cannot create, deleted-target handling", async () => {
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
    const memberEmail = `t315-cmt-member-${stamp}@example.com`;
    const viewerEmail = `t315-cmt-viewer-${stamp}@example.com`;
    const member = await register(memberEmail, "Comment Member");
    const viewer = await register(viewerEmail, "Comment Viewer");
    const outsider = await register(`t315-cmt-outsider-${stamp}@example.com`, "Outsider");

    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `Comment WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookie)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookie)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `Comment Project ${stamp}`, slug: `cmt-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;

    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-main" },
          content: [{ type: "text", text: "Seed paragraph." }],
        },
      ],
    });
    const docRes = await api()
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", cookie)
      .send({ documentType: "PRD", title: "Comment PRD", content })
      .expect(201);
    const artifactId = docRes.body.artifactId as string;
    expect(artifactId).toBeTruthy();

    const base = `/api/v1/workspaces/${workspaceId}/comments`;

    // Root comment with anchor + reply threading.
    const rootRes = await api()
      .post(base)
      .set("Cookie", cookie)
      .send({
        targetType: "DOCUMENT",
        targetId: artifactId,
        anchorId: "p-main",
        body: "First comment",
      })
      .expect(201);
    expect(rootRes.body.anchorId).toBe("p-main");
    expect(rootRes.body.targetMissing).toBe(false);
    const rootId = rootRes.body.id as string;

    const replyRes = await api()
      .post(base)
      .set("Cookie", member)
      .send({
        targetType: "DOCUMENT",
        targetId: artifactId,
        parentId: rootId,
        body: "Reply from member",
      })
      .expect(201);
    expect(replyRes.body.parentId).toBe(rootId);

    // Bad parent (comment on a different target) rejected. Seed a
    // second document + comment to borrow a foreign parent id from.
    const doc2Res = await api()
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", cookie)
      .send({ documentType: "PRD", title: "Doomed PRD", content })
      .expect(201);
    const doomedArtifactId = doc2Res.body.artifactId as string;
    const foreignRes = await api()
      .post(base)
      .set("Cookie", cookie)
      .send({ targetType: "DOCUMENT", targetId: doomedArtifactId, body: "on doomed doc" })
      .expect(201);
    await api()
      .post(base)
      .set("Cookie", cookie)
      .send({
        targetType: "DOCUMENT",
        targetId: artifactId,
        parentId: foreignRes.body.id,
        body: "x",
      })
      .expect(400);

    // List returns the thread in order.
    const listRes = await api()
      .get(`${base}?targetType=DOCUMENT&targetId=${artifactId}`)
      .set("Cookie", member)
      .expect(200);
    expect(listRes.body).toHaveLength(2);
    expect(listRes.body[0].id).toBe(rootId);
    expect(listRes.body[1].parentId).toBe(rootId);

    // Viewer cannot create comments.
    await api()
      .post(base)
      .set("Cookie", viewer)
      .send({ targetType: "DOCUMENT", targetId: artifactId, body: "viewer comment" })
      .expect(403);

    // Member edits someone else's comment -> 403; author edit ok.
    await api()
      .patch(`${base}/${rootId}`)
      .set("Cookie", member)
      .send({ body: "hijacked" })
      .expect(403);
    const edited = await api()
      .patch(`${base}/${rootId}`)
      .set("Cookie", cookie)
      .send({ body: "First comment (edited)" })
      .expect(200);
    expect(edited.body.body).toBe("First comment (edited)");
    const dbRow = await prisma.collaborationComment.findUnique({ where: { id: rootId } });
    expect(dbRow?.editedAt).not.toBeNull();

    // Member (editor) can resolve; author can reopen.
    const resolved = await api()
      .patch(`${base}/${rootId}`)
      .set("Cookie", member)
      .send({ resolved: true })
      .expect(200);
    expect(resolved.body.resolvedAt).not.toBeNull();
    const reopened = await api()
      .patch(`${base}/${rootId}`)
      .set("Cookie", cookie)
      .send({ resolved: false })
      .expect(200);
    expect(reopened.body.resolvedAt).toBeNull();

    // Soft delete: member cannot delete owner's comment; author can.
    await api().delete(`${base}/${rootId}`).set("Cookie", member).expect(403);
    const deleted = await api().delete(`${base}/${rootId}`).set("Cookie", cookie).expect(200);
    expect(deleted.body.deletedAt).not.toBeNull();
    expect(deleted.body.body).toBe("");

    // Outsider sees nothing (404).
    await api()
      .get(`${base}?targetType=DOCUMENT&targetId=${artifactId}`)
      .set("Cookie", outsider)
      .expect(404);

    // Deleted target: comments remain listable with targetMissing=true.
    await prisma.artifact.delete({ where: { id: doomedArtifactId } });
    const doomedList = await api()
      .get(`${base}?targetType=DOCUMENT&targetId=${doomedArtifactId}`)
      .set("Cookie", cookie)
      .expect(200);
    expect(doomedList.body).toHaveLength(1);
    expect(doomedList.body[0].targetMissing).toBe(true);
  });

  it("Subphase 3.15.12: @mentions create Mention+Notification for members only, suggestions are permission-scoped, history + read work", async () => {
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
    const memberEmail = `t315-men-member-${stamp}@example.com`;
    const member = await register(memberEmail, "Mention Member");
    const outsider = await register(`t315-men-outsider-${stamp}@example.com`, "Outsider");
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    const outsiderUser = await prisma.user.findUnique({
      where: { email: `t315-men-outsider-${stamp}@example.com` },
    });
    expect(memberUser).not.toBeNull();
    expect(outsiderUser).not.toBeNull();

    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `Mention WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookie)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `Mention Project ${stamp}`, slug: `men-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;
    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-main" },
          content: [{ type: "text", text: "Seed." }],
        },
      ],
    });
    const docRes = await api()
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", cookie)
      .send({ documentType: "PRD", title: "Mention PRD", content })
      .expect(201);
    const artifactId = docRes.body.artifactId as string;

    // Suggestions: member visible to owner; outsider never exposed.
    const sugg = await api()
      .get(`/api/v1/workspaces/${workspaceId}/mentions/suggestions?q=mention`)
      .set("Cookie", cookie)
      .expect(200);
    expect(sugg.body.some((s: { userId: string }) => s.userId === memberUser!.id)).toBe(true);
    expect(sugg.body.some((s: { userId: string }) => s.userId === outsiderUser!.id)).toBe(false);
    // Outsider cannot query suggestions (404).
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/mentions/suggestions?q=`)
      .set("Cookie", outsider)
      .expect(404);

    // Comment mentioning the member AND the outsider: only the member
    // gets a Mention + Notification.
    const commentRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/comments`)
      .set("Cookie", cookie)
      .send({
        targetType: "DOCUMENT",
        targetId: artifactId,
        body: `Hey @${memberUser!.id} and @${outsiderUser!.id} please review`,
      })
      .expect(201);
    const commentId = commentRes.body.id as string;

    const mentions = await prisma.mention.findMany({ where: { commentId } });
    expect(mentions).toHaveLength(1);
    expect(mentions[0]?.mentionedUserId).toBe(memberUser!.id);

    const notifs = await prisma.notification.findMany({
      where: { userId: memberUser!.id, entityId: commentId },
    });
    expect(notifs).toHaveLength(1);
    expect(notifs[0]?.kind).toBe("comment.mentioned");
    const outsiderNotifs = await prisma.notification.findMany({
      where: { userId: outsiderUser!.id, entityId: commentId },
    });
    expect(outsiderNotifs).toHaveLength(0);

    // History + mark-read for the mentioned member.
    const history = await api()
      .get(`/api/v1/workspaces/${workspaceId}/mentions`)
      .set("Cookie", member)
      .expect(200);
    expect(history.body.some((m: { id: string }) => m.id === mentions[0]!.id)).toBe(true);
    const unread = await api()
      .get(`/api/v1/workspaces/${workspaceId}/mentions?unreadOnly=true`)
      .set("Cookie", member)
      .expect(200);
    expect(unread.body).toHaveLength(1);
    await api()
      .patch(`/api/v1/workspaces/${workspaceId}/mentions/${mentions[0]!.id}/read`)
      .set("Cookie", member)
      .expect(200);
    const afterRead = await api()
      .get(`/api/v1/workspaces/${workspaceId}/mentions?unreadOnly=true`)
      .set("Cookie", member)
      .expect(200);
    expect(afterRead.body).toHaveLength(0);

    // Task-body mentions: creating a task that @-mentions the member
    // records a task mention too.
    const taskRes = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set("Cookie", cookie)
      .send({ title: `Ping @${memberUser!.id} on this`, description: "details" })
      .expect(201);
    const taskMentions = await prisma.mention.findMany({ where: { taskId: taskRes.body.id } });
    expect(taskMentions).toHaveLength(1);
    expect(taskMentions[0]?.mentionedUserId).toBe(memberUser!.id);
  });

  it("Subphase 3.15.13-14: review lifecycle pins version, stale approval refused, multi-reviewer quorum, reject needs reason, outsider 404", async () => {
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
    const reviewerEmail = `t315-rev-reviewer-${stamp}@example.com`;
    const otherEmail = `t315-rev-other-${stamp}@example.com`;
    const outsiderEmail = `t315-rev-outsider-${stamp}@example.com`;
    const reviewer = await register(reviewerEmail, "Reviewer One");
    const other = await register(otherEmail, "Reviewer Two");
    const outsider = await register(outsiderEmail, "Outsider");
    const reviewerUser = await prisma.user.findUnique({ where: { email: reviewerEmail } });
    const otherUser = await prisma.user.findUnique({ where: { email: otherEmail } });
    const ownerUser = await prisma.user.findUnique({ where: { email: reviewerEmail } });
    expect(reviewerUser).not.toBeNull();
    expect(otherUser).not.toBeNull();
    void ownerUser;

    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `Review WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    for (const email of [reviewerEmail, otherEmail]) {
      await api()
        .post(`/api/v1/workspaces/${workspaceId}/members`)
        .set("Cookie", cookie)
        .send({ email, role: "member" })
        .expect(201);
    }
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `Review Project ${stamp}`, slug: `rev-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;
    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-main" },
          content: [{ type: "text", text: "Seed." }],
        },
      ],
    });
    const docRes = await api()
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", cookie)
      .send({ documentType: "PRD", title: "Review PRD", content })
      .expect(201);
    const artifactId = docRes.body.artifactId as string;
    const artifactRow = await prisma.artifact.findUnique({ where: { id: artifactId } });
    expect(artifactRow).not.toBeNull();

    // Create review pinned to the artifact's current version; outsider
    // reviewer id is rejected with 400 (no outsider exposure).
    const outsiderUser = await prisma.user.findUnique({ where: { email: outsiderEmail } });
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", cookie)
      .send({
        targetType: "ARTIFACT",
        targetId: artifactId,
        title: "Bad reviewers",
        reviewerIds: [outsiderUser!.id],
      })
      .expect(400);
    const createRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", cookie)
      .send({
        targetType: "ARTIFACT",
        targetId: artifactId,
        title: "Please review the PRD",
        reviewerIds: [reviewerUser!.id, otherUser!.id],
      })
      .expect(201);
    const reviewId = createRes.body.id as string;
    expect(createRes.body.status).toBe("DRAFT");
    expect(createRes.body.baseVersion).toBe(artifactRow!.currentVersion);
    expect(createRes.body.stale).toBe(false);

    // Non-reviewer cannot act; reject without a reason is refused.
    const submitRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", cookie)
      .send({ action: "submit" })
      .expect(201);
    expect(submitRes.body.status).toBe("REQUESTED");
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", outsider)
      .send({ action: "approve" })
      .expect(404);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", reviewer)
      .send({ action: "reject" })
      .expect(400);

    // First reviewer approves → still IN_REVIEW (quorum = all reviewers).
    const firstApprove = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", reviewer)
      .send({ action: "approve" })
      .expect(201);
    expect(firstApprove.body.status).toBe("IN_REVIEW");

    // Bump the artifact version underneath the review → the remaining
    // approval is now stale and must be refused.
    await prisma.artifact.update({
      where: { id: artifactId },
      data: { currentVersion: (artifactRow!.currentVersion ?? 1) + 1 },
    });
    const staleRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", other)
      .send({ action: "approve" });
    expect(staleRes.status).toBe(409);

    // Requester cancels; pending inbox for the reviewer empties.
    const cancelRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", cookie)
      .send({ action: "cancel" })
      .expect(201);
    expect(cancelRes.body.status).toBe("CANCELLED");
    const pending = await api()
      .get(`/api/v1/workspaces/${workspaceId}/reviews/pending-mine`)
      .set("Cookie", reviewer)
      .expect(200);
    expect(pending.body.some((r: { id: string }) => r.id === reviewId)).toBe(false);

    // Full happy path on a fresh review: both approve → APPROVED, and
    // the requester gets a decision notification + audit rows exist.
    const create2 = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", cookie)
      .send({
        targetType: "ARTIFACT",
        targetId: artifactId,
        title: "Second pass",
        reviewerIds: [reviewerUser!.id, otherUser!.id],
      })
      .expect(201);
    const review2Id = create2.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${review2Id}/actions`)
      .set("Cookie", cookie)
      .send({ action: "submit" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${review2Id}/actions`)
      .set("Cookie", reviewer)
      .send({ action: "approve" })
      .expect(201);
    const finalRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${review2Id}/actions`)
      .set("Cookie", other)
      .send({ action: "approve", note: "Looks good" })
      .expect(201);
    expect(finalRes.body.status).toBe("APPROVED");
    const audits = await prisma.auditEvent.findMany({
      where: { entityId: review2Id, action: { startsWith: "review." } },
    });
    expect(audits.length).toBeGreaterThanOrEqual(4);
  });

  it("Subphase 3.15.15-16: notification engine dedupes/mutes/defers (quiet hours), inbox read works, activity feed projects audit with actor names", async () => {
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
    const memberEmail = `t315-notif-member-${stamp}@example.com`;
    const outsiderEmail = `t315-notif-outsider-${stamp}@example.com`;
    const member = await register(memberEmail, "Notif Member");
    const outsider = await register(outsiderEmail, "Outsider");
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    expect(memberUser).not.toBeNull();

    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `Notif WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookie)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `Notif Project ${stamp}`, slug: `notif-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;
    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-main" },
          content: [{ type: "text", text: "Seed." }],
        },
      ],
    });
    const docRes = await api()
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", cookie)
      .send({ documentType: "PRD", title: "Notif PRD", content })
      .expect(201);
    const artifactId = docRes.body.artifactId as string;

    async function commentMentioning(text: string): Promise<string> {
      const res = await api()
        .post(`/api/v1/workspaces/${workspaceId}/comments`)
        .set("Cookie", cookie)
        .send({ targetType: "ARTIFACT", targetId: artifactId, body: text })
        .expect(201);
      return res.body.id as string;
    }

    // 1) Normal mention → notification lands in the member inbox.
    const c1 = await commentMentioning(`Hi @${memberUser!.id} first ping`);
    const inbox1 = await api()
      .get(`/api/v1/notifications/inbox?workspaceId=${workspaceId}`)
      .set("Cookie", member)
      .expect(200);
    const n1 = inbox1.body.find((n: { entityId: string }) => n.entityId === c1);
    expect(n1).toBeTruthy();
    expect(n1.kind).toBe("comment.mentioned");
    const count1 = await api()
      .get(`/api/v1/notifications/unread-count?workspaceId=${workspaceId}`)
      .set("Cookie", member)
      .expect(200);
    expect(count1.body.count).toBeGreaterThanOrEqual(1);

    // Outsider cannot read someone else's notification (404).
    await api().patch(`/api/v1/notifications/${n1.id}/read`).set("Cookie", outsider).expect(404);
    // Owner marks read → unreadOnly inbox no longer contains it.
    await api().patch(`/api/v1/notifications/${n1.id}/read`).set("Cookie", member).expect(200);
    const unreadAfter = await api()
      .get(`/api/v1/notifications/inbox?workspaceId=${workspaceId}&unreadOnly=true`)
      .set("Cookie", member)
      .expect(200);
    expect(unreadAfter.body.some((n: { id: string }) => n.id === n1.id)).toBe(false);

    // 2) Muted kind: Mention row still recorded, notification suppressed.
    await api()
      .patch("/api/v1/notifications/preferences")
      .set("Cookie", member)
      .send({ mutedKinds: ["comment.mentioned"] })
      .expect(200);
    const c2 = await commentMentioning(`Hi @${memberUser!.id} muted ping`);
    const mentions2 = await prisma.mention.findMany({ where: { commentId: c2 } });
    expect(mentions2).toHaveLength(1);
    const notifs2 = await prisma.notification.findMany({
      where: { userId: memberUser!.id, entityId: c2 },
    });
    expect(notifs2).toHaveLength(0);
    await api()
      .patch("/api/v1/notifications/preferences")
      .set("Cookie", member)
      .send({ mutedKinds: [] })
      .expect(200);

    // 3) Quiet hours: notification is created deferred, hidden from inbox.
    await api()
      .patch("/api/v1/notifications/preferences")
      .set("Cookie", member)
      .send({ quietHours: { enabled: true, start: "00:00", end: "23:59" } })
      .expect(200);
    const c3 = await commentMentioning(`Hi @${memberUser!.id} quiet ping`);
    const notifs3 = await prisma.notification.findMany({
      where: { userId: memberUser!.id, entityId: c3 },
    });
    expect(notifs3).toHaveLength(1);
    expect(notifs3[0]?.deliverAfter).not.toBeNull();
    const inbox3 = await api()
      .get(`/api/v1/notifications/inbox?workspaceId=${workspaceId}`)
      .set("Cookie", member)
      .expect(200);
    expect(inbox3.body.some((n: { entityId: string }) => n.entityId === c3)).toBe(false);
    await api()
      .patch("/api/v1/notifications/preferences")
      .set("Cookie", member)
      .send({ quietHours: { enabled: false, start: "22:00", end: "07:00" } })
      .expect(200);

    // 4) Activity feed: artifact history shows the comments with the
    // owner's actor name; actor filter narrows; outsider gets 404.
    const feed = await api()
      .get(`/api/v1/workspaces/${workspaceId}/activity?entityId=${artifactId}&limit=50`)
      .set("Cookie", member)
      .expect(200);
    const created = feed.body.filter((e: { action: string }) => e.action === "comment.created");
    expect(created.length).toBeGreaterThanOrEqual(3);
    expect(created[0].actorName).toBeTruthy();
    expect(created[0].label).toBe("commented");
    const firstEntryId = created[0].id as string;
    const detail = await api()
      .get(`/api/v1/workspaces/${workspaceId}/activity/${firstEntryId}`)
      .set("Cookie", cookie)
      .expect(200);
    expect(detail.body.id).toBe(firstEntryId);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/activity`)
      .set("Cookie", outsider)
      .expect(404);
  });

  it("Subphase 3.15.17-18: deterministic assistant reflects recorded data only, shared agent runs list/takeover/prepare-approval with dual attribution", async () => {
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
    const memberEmail = `t315-ai-member-${stamp}@example.com`;
    const outsiderEmail = `t315-ai-outsider-${stamp}@example.com`;
    const member = await register(memberEmail, "AI Member");
    const outsider = await register(outsiderEmail, "Outsider");
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    expect(memberUser).not.toBeNull();

    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `Assistant WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookie)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const ownerMembership = await prisma.membership.findFirst({
      where: { workspaceId, role: "owner" },
    });
    expect(ownerMembership).not.toBeNull();
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `Assistant Project ${stamp}`, slug: `asst-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;
    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-main" },
          content: [{ type: "text", text: "Seed." }],
        },
      ],
    });
    const docRes = await api()
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", cookie)
      .send({ documentType: "PRD", title: "Assistant PRD", content })
      .expect(201);
    const artifactId = docRes.body.artifactId as string;

    // Seed an open question + a submitted review (pending approval).
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/comments`)
      .set("Cookie", member)
      .send({
        targetType: "ARTIFACT",
        targetId: artifactId,
        body: "Should launch wait for pricing approval?",
      })
      .expect(201);
    const reviewRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", cookie)
      .send({
        targetType: "ARTIFACT",
        targetId: artifactId,
        title: "Launch readiness review",
        reviewerIds: [memberUser!.id],
      })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewRes.body.id}/actions`)
      .set("Cookie", cookie)
      .send({ action: "submit" })
      .expect(201);

    // Discussion summary reflects the recorded question exactly.
    const discussion = await api()
      .post(`/api/v1/workspaces/${workspaceId}/assistant/summarize`)
      .set("Cookie", member)
      .send({ kind: "discussion", artifactId })
      .expect(201);
    expect(discussion.body.counts.unresolved).toBeGreaterThanOrEqual(1);
    const flat = discussion.body.sections.flatMap((s: { items: string[] }) => s.items).join("\n");
    expect(flat).toContain("pricing approval");

    // Pending approvals lists the submitted review as PENDING (never
    // as completed) and fabricated approvals are impossible: counts
    // come only from recorded rows.
    const pending = await api()
      .post(`/api/v1/workspaces/${workspaceId}/assistant/summarize`)
      .set("Cookie", member)
      .send({ kind: "pending-approvals" })
      .expect(201);
    expect(pending.body.counts.pendingReviews).toBeGreaterThanOrEqual(1);
    const pendingFlat = pending.body.sections
      .flatMap((s: { items: string[] }) => s.items)
      .join("\n");
    expect(pendingFlat).toContain("Launch readiness review");
    expect(pendingFlat).not.toContain("APPROVED");

    // Handoff composes the same recorded queues.
    const handoff = await api()
      .post(`/api/v1/workspaces/${workspaceId}/assistant/summarize`)
      .set("Cookie", member)
      .send({ kind: "handoff", artifactId })
      .expect(201);
    expect(handoff.body.counts.pendingReviews).toBeGreaterThanOrEqual(1);
    expect(handoff.body.counts.unresolved).toBeGreaterThanOrEqual(1);

    // Outsider cannot summarize (404) and cannot read agent runs.
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/assistant/summarize`)
      .set("Cookie", outsider)
      .send({ kind: "discussion" })
      .expect(404);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/agent-runs`)
      .set("Cookie", outsider)
      .expect(404);

    // Shared agent workflow: seed a run, list it, prepare approval,
    // take over.
    const run = await prisma.agentRun.create({
      data: {
        projectId,
        workspaceId,
        mode: "AGENT",
        state: "RUNNING",
        prompt: "Draft launch brief",
        provider: "local-test",
        model: "test-model-1",
        createdBy: ownerMembership!.userId,
      },
    });
    await prisma.agentEvent.create({
      data: { runId: run.id, seq: 1, type: "STATE", status: "ok", message: "Run started" },
    });
    const runs = await api()
      .get(`/api/v1/workspaces/${workspaceId}/agent-runs`)
      .set("Cookie", member)
      .expect(200);
    const mine = runs.body.find((r: { id: string }) => r.id === run.id);
    expect(mine).toBeTruthy();
    expect(mine.authorizingUserId).toBe(ownerMembership!.userId);
    expect(mine.authorizingUserName).toBeTruthy();
    expect(mine.modelName).toBe("test-model-1");

    const detail = await api()
      .get(`/api/v1/workspaces/${workspaceId}/agent-runs/${run.id}`)
      .set("Cookie", member)
      .expect(200);
    expect(detail.body.events).toHaveLength(1);

    const prepared = await api()
      .post(`/api/v1/workspaces/${workspaceId}/agent-runs/${run.id}/prepare-approval`)
      .set("Cookie", member)
      .send({
        targetType: "ARTIFACT",
        targetId: artifactId,
        title: "Agent-drafted brief review",
        reviewerIds: [memberUser!.id],
      })
      .expect(201);
    const preparedRow = await prisma.reviewRequest.findUnique({
      where: { id: prepared.body.reviewId },
    });
    expect(preparedRow?.preparedByAgentRunId).toBe(run.id);
    expect(preparedRow?.status).toBe("DRAFT");

    const takeover = await api()
      .post(`/api/v1/workspaces/${workspaceId}/agent-runs/${run.id}/takeover`)
      .set("Cookie", member)
      .expect(201);
    expect(takeover.body.takenOverById).toBe(memberUser!.id);
    expect(takeover.body.takenOverAt).toBeTruthy();
    const takeoverEvent = await prisma.agentEvent.findFirst({
      where: { runId: run.id, type: "TAKEOVER" },
    });
    expect(takeoverEvent).not.toBeNull();

    // Suggested reviewers: member appears (recorded participation).
    const suggested = await api()
      .post(`/api/v1/workspaces/${workspaceId}/assistant/summarize`)
      .set("Cookie", cookie)
      .send({ kind: "suggested-reviewers" })
      .expect(201);
    const suggFlat = suggested.body.sections
      .flatMap((s: { items: string[] }) => s.items)
      .join("\n");
    expect(suggFlat).toContain("AI Member");
  });

  it("Subphase 3.15.19: share links are hashed/expiring/revocable + access-logged; guest accounts are resource-scoped (comment only where granted)", async () => {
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
    const guestEmail = `t315-guest-${stamp}@example.com`;
    const viewerEmail = `t315-guest-viewer-${stamp}@example.com`;
    const guest = await register(guestEmail, "Guest Stakeholder");
    const viewer = await register(viewerEmail, "Viewer Member");
    const guestUser = await prisma.user.findUnique({ where: { email: guestEmail } });
    expect(guestUser).not.toBeNull();

    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `Sharing WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookie)
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `Sharing Project ${stamp}`, slug: `share-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;
    async function makeDoc(title: string): Promise<string> {
      const c = JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            attrs: { id: "p-main" },
            content: [{ type: "text", text: "Seed." }],
          },
        ],
      });
      const res = await api()
        .post(`/api/v1/projects/${projectId}/documents`)
        .set("Cookie", cookie)
        .send({ documentType: "PRD", title, content: c })
        .expect(201);
      return res.body.artifactId as string;
    }
    const roadmapId = await makeDoc("Shared Roadmap");
    const internalId = await makeDoc("Internal Research");

    // Viewer-role members cannot manage sharing (403).
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/shares`)
      .set("Cookie", viewer)
      .send({ targetType: "ARTIFACT", targetId: roadmapId })
      .expect(403);

    // Link lifecycle: create → public preview → access log → revoke → 404.
    const linkRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/shares`)
      .set("Cookie", cookie)
      .send({ targetType: "ARTIFACT", targetId: roadmapId, expiresInDays: 7 })
      .expect(201);
    const token = linkRes.body.token as string;
    expect(token.length).toBeGreaterThanOrEqual(32);
    const linkRow = await prisma.shareLink.findUnique({
      where: { id: linkRes.body.share.id },
    });
    expect(linkRow?.tokenHash).not.toBe(token);
    const preview = await api().get(`/api/v1/share/${token}`).expect(200);
    expect(preview.body.title).toBe("Shared Roadmap");
    expect(preview.body.access).toBe("READ");
    const logs = await prisma.accessLog.findMany({
      where: { shareLinkId: linkRow!.id, actorKind: "LINK" },
    });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    // The unshared artifact is not reachable through the roadmap link:
    // preview only ever returns the linked target.
    expect(preview.body.targetId).toBe(roadmapId);
    expect(preview.body.targetId).not.toBe(internalId);
    await api()
      .delete(`/api/v1/workspaces/${workspaceId}/shares/${linkRow!.id}`)
      .set("Cookie", cookie)
      .expect(200);
    await api().get(`/api/v1/share/${token}`).expect(404);

    // Expired link → 404.
    const expRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/shares`)
      .set("Cookie", cookie)
      .send({ targetType: "ARTIFACT", targetId: roadmapId, expiresInDays: 1 })
      .expect(201);
    await prisma.shareLink.update({
      where: { id: expRes.body.share.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await api().get(`/api/v1/share/${expRes.body.token}`).expect(404);

    // Guest account: COMMENT grant on the roadmap only.
    const grant = await api()
      .post(`/api/v1/workspaces/${workspaceId}/guests`)
      .set("Cookie", cookie)
      .send({
        userId: guestUser!.id,
        targetType: "ARTIFACT",
        targetId: roadmapId,
        access: "COMMENT",
      })
      .expect(201);
    const membership = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId: guestUser!.id, workspaceId } },
    });
    expect(membership?.role).toBe("guest");
    // Guest can list + comment on the granted roadmap...
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/comments?targetType=ARTIFACT&targetId=${roadmapId}`)
      .set("Cookie", guest)
      .expect(200);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/comments`)
      .set("Cookie", guest)
      .send({ targetType: "ARTIFACT", targetId: roadmapId, body: "Guest feedback on roadmap" })
      .expect(201);
    // ...but not on the internal artifact (404 list, 403 create).
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/comments?targetType=ARTIFACT&targetId=${internalId}`)
      .set("Cookie", guest)
      .expect(404);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/comments`)
      .set("Cookie", guest)
      .send({ targetType: "ARTIFACT", targetId: internalId, body: "Should be denied" })
      .expect(403);
    // Revocation stops access immediately.
    await api()
      .delete(`/api/v1/workspaces/${workspaceId}/guests/${grant.body.id}`)
      .set("Cookie", cookie)
      .expect(200);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/comments`)
      .set("Cookie", guest)
      .send({ targetType: "ARTIFACT", targetId: roadmapId, body: "After revoke" })
      .expect(403);
  });

  it("Subphase 3.15.20: dashboard aggregates my tasks/pending reviews/blockers/projects from recorded data, outsider 404, saved filters persist in prefs", async () => {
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
    const memberEmail = `t315-dash-member-${stamp}@example.com`;
    const outsiderEmail = `t315-dash-outsider-${stamp}@example.com`;
    const member = await register(memberEmail, "Dash Member");
    const outsider = await register(outsiderEmail, "Outsider");
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    expect(memberUser).not.toBeNull();

    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `Dash WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookie)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `Dash Project ${stamp}`, slug: `dash-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;
    await prisma.project.update({ where: { id: projectId }, data: { status: "ACTIVE" } });

    await prisma.task.create({
      data: {
        key: `DASH-${stamp}-1`,
        projectId,
        workspaceId,
        title: "Member dashboard task",
        status: "BACKLOG",
        assigneeId: memberUser!.id,
      },
    });
    await prisma.task.create({
      data: {
        key: `DASH-${stamp}-2`,
        projectId,
        workspaceId,
        title: "Blocked by vendor",
        status: "BLOCKED",
      },
    });
    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-main" },
          content: [{ type: "text", text: "Seed." }],
        },
      ],
    });
    const docRes = await api()
      .post(`/api/v1/projects/${projectId}/documents`)
      .set("Cookie", cookie)
      .send({ documentType: "PRD", title: "Dash PRD", content })
      .expect(201);
    const artifactId = docRes.body.artifactId as string;
    const reviewRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", cookie)
      .send({
        targetType: "ARTIFACT",
        targetId: artifactId,
        title: "Dash review",
        reviewerIds: [memberUser!.id],
      })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewRes.body.id}/actions`)
      .set("Cookie", cookie)
      .send({ action: "submit" })
      .expect(201);

    const summary = await api()
      .get(`/api/v1/workspaces/${workspaceId}/dashboards/summary`)
      .set("Cookie", member)
      .expect(200);
    expect(summary.body.myTasks.openCount).toBeGreaterThanOrEqual(1);
    expect(
      summary.body.myTasks.items.some(
        (t: { title: string }) => t.title === "Member dashboard task",
      ),
    ).toBe(true);
    expect(summary.body.pendingReviewsMine).toBeGreaterThanOrEqual(1);
    expect(summary.body.pendingReviewsTeam).toBeGreaterThanOrEqual(1);
    expect(summary.body.blockedWork.count).toBeGreaterThanOrEqual(1);
    expect(summary.body.activeProjects).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(summary.body.recentChanges)).toBe(true);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/dashboards/summary`)
      .set("Cookie", outsider)
      .expect(404);

    // Saved filters persist on the collaboration preference row.
    await api()
      .patch("/api/v1/notifications/preferences")
      .set("Cookie", member)
      .send({
        savedDashboardFilters: [{ name: "My workspace", workspaceId, filter: {} }],
      })
      .expect(200);
    const prefs = await api()
      .get("/api/v1/notifications/preferences")
      .set("Cookie", member)
      .expect(200);
    expect(
      prefs.body.savedDashboardFilters.some((f: { name: string }) => f.name === "My workspace"),
    ).toBe(true);
  });

  it("Subphase 3.15.21: presence visibility preference hides/shows realtime presence", async () => {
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
    const aEmail = `pv315-a-${stamp}@example.com`;
    const bEmail = `pv315-b-${stamp}@example.com`;
    const cookieA = await register(aEmail, "Visible A");
    const cookieB = await register(bEmail, "Hidden B");
    const bUser = await prisma.user.findUnique({ where: { email: bEmail } });
    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookieA)
      .send({ name: `PresenceVis WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookieA)
      .send({ email: bEmail, role: "member" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookieA)
      .send({ name: "PresenceVis Project" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerUser = await prisma.user.findUnique({ where: { email: aEmail } });
    const artifact = await prisma.artifact.create({
      data: {
        projectId,
        type: "DOCUMENT",
        title: "PresenceVis Doc",
        createdBy: ownerUser!.id,
        updatedBy: ownerUser!.id,
      },
    });
    const server = app.getHttpServer() as import("node:net").Server;
    if (!server.listening) {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    }
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const wsUrl = `ws://127.0.0.1:${port}/api/v1/collab/ws`;
    function connect(c: string): Promise<WebSocket> {
      return new Promise((resolve, reject) => {
        const socket = new WebSocket(wsUrl, { headers: { Cookie: c } });
        socket.once("open", () => resolve(socket));
        socket.once("error", reject);
      });
    }
    const room = `artifact:${artifact.id}`;
    const sockA = await connect(cookieA);
    const sockB = await connect(cookieB);
    try {
      const seenByA: string[] = [];
      sockA.on("message", (data) => seenByA.push(data.toString()));
      sockA.send(JSON.stringify({ kind: "join", room }));
      sockB.send(JSON.stringify({ kind: "join", room }));
      await new Promise((r) => setTimeout(r, 300));
      // B hides presence → A receives nothing from B.
      await api()
        .patch("/api/v1/notifications/preferences")
        .set("Cookie", cookieB)
        .send({ presenceVisible: false })
        .expect(200);
      seenByA.length = 0;
      sockB.send(JSON.stringify({ kind: "presence", room, payload: { cursor: 1 } }));
      await new Promise((r) => setTimeout(r, 1200));
      expect(seenByA.some((m) => m.includes(bUser!.id))).toBe(false);
      // B shows presence again → A now receives stamped presence.
      await api()
        .patch("/api/v1/notifications/preferences")
        .set("Cookie", cookieB)
        .send({ presenceVisible: true })
        .expect(200);
      seenByA.length = 0;
      sockB.send(JSON.stringify({ kind: "presence", room, payload: { cursor: 2 } }));
      await new Promise((r) => setTimeout(r, 1200));
      expect(seenByA.some((m) => m.includes(bUser!.id))).toBe(true);
    } finally {
      sockA.close();
      sockB.close();
    }
  });

  it("Subphase 3.15.22: resolve-target maps entity tabs to REQUIREMENT, unified comments+reviews work on entity targets, outsider 404", async () => {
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
    const memberEmail = `t315-xs-member-${stamp}@example.com`;
    const outsiderEmail = `t315-xs-outsider-${stamp}@example.com`;
    const member = await register(memberEmail, "XS Member");
    const outsider = await register(outsiderEmail, "Outsider");
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    expect(memberUser).not.toBeNull();
    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", cookie)
      .send({ name: `XS WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", cookie)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", cookie)
      .send({ name: `XS Project ${stamp}`, slug: `xs-${stamp}` })
      .expect(201);
    const projectId = projRes.body.id as string;
    const ownerMembership = await prisma.membership.findFirst({
      where: { workspaceId, role: "owner" },
    });
    const requirement = await prisma.productEntity.create({
      data: {
        workspaceId,
        projectId,
        type: "REQUIREMENT",
        title: "Cross-studio requirement",
        createdBy: ownerMembership!.userId,
        updatedBy: ownerMembership!.userId,
      },
    });
    const resolved = await api()
      .get(`/api/v1/workspaces/${workspaceId}/comments/resolve-target?targetId=${requirement.id}`)
      .set("Cookie", member)
      .expect(200);
    expect(resolved.body.targetType).toBe("REQUIREMENT");
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/comments/resolve-target?targetId=${requirement.id}`)
      .set("Cookie", outsider)
      .expect(404);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/comments/resolve-target?targetId=does-not-exist`)
      .set("Cookie", member)
      .expect(404);
    const comment = await api()
      .post(`/api/v1/workspaces/${workspaceId}/comments`)
      .set("Cookie", member)
      .send({
        targetType: "REQUIREMENT",
        targetId: requirement.id,
        body: "Entity-tab comment works",
      })
      .expect(201);
    expect(comment.body.targetType).toBe("REQUIREMENT");
    const review = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", cookie)
      .send({
        targetType: "REQUIREMENT",
        targetId: requirement.id,
        title: "Requirement review",
        reviewerIds: [memberUser!.id],
      })
      .expect(201);
    expect(review.body.baseVersion).toBe(requirement.version);
    expect(review.body.stale).toBe(false);
  });

  it("Subphase 3.15.23: hardening — outsider sweep 404, notification dedupe on resubmit, perf medians, oversized ws frame closed, member removal disconnects live ws", async () => {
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
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const ownerEmail = `hard315-owner-${stamp}@example.com`;
    const memberEmail = `hard315-member-${stamp}@example.com`;
    const outsiderEmail = `hard315-outsider-${stamp}@example.com`;
    const ownerCookie = await register(ownerEmail, "Hard Owner");
    const memberCookie = await register(memberEmail, "Hard Member");
    const outsiderCookie = await register(outsiderEmail, "Hard Outsider");
    const ownerUser = await prisma.user.findUnique({ where: { email: ownerEmail } });
    const memberUser = await prisma.user.findUnique({ where: { email: memberEmail } });
    const wsRes = await api()
      .post("/api/v1/workspaces")
      .set("Cookie", ownerCookie)
      .send({ name: `Hardening WS ${stamp}` })
      .expect(201);
    const workspaceId = wsRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Cookie", ownerCookie)
      .send({ email: memberEmail, role: "member" })
      .expect(201);
    const projRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", ownerCookie)
      .send({ name: "Hardening Project" })
      .expect(201);
    const projectId = projRes.body.id as string;
    const artifact = await prisma.artifact.create({
      data: {
        projectId,
        type: "DOCUMENT",
        title: "Hardening Doc",
        createdBy: ownerUser!.id,
        updatedBy: ownerUser!.id,
      },
    });

    // --- Outsider sweep: every workspace-scoped collaboration surface 404s ---
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/shares`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/guests`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/dashboards/summary`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/assistant/summarize`)
      .set("Cookie", outsiderCookie)
      .send({ kind: "pending-approvals" })
      .expect(404);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/agent/runs`)
      .set("Cookie", outsiderCookie)
      .expect(404);
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/activity`)
      .set("Cookie", outsiderCookie)
      .expect(404);

    // --- Notification dedupe: submit → changes requested → resubmit = 1 requested notification ---
    const reviewRes = await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", ownerCookie)
      .send({
        targetType: "ARTIFACT",
        targetId: artifact.id,
        title: "Hardening review",
        reviewerIds: [memberUser!.id],
      })
      .expect(201);
    const reviewId = reviewRes.body.id as string;
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", ownerCookie)
      .send({ action: "submit" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", memberCookie)
      .send({ action: "request_changes", note: "Needs work" })
      .expect(201);
    await api()
      .post(`/api/v1/workspaces/${workspaceId}/reviews/${reviewId}/actions`)
      .set("Cookie", ownerCookie)
      .send({ action: "submit" })
      .expect(201);
    const requestedCount = await prisma.notification.count({
      where: { userId: memberUser!.id, kind: "review.requested", entityId: reviewId },
    });
    expect(requestedCount).toBe(1);

    // --- Perf: median of 5 samples per endpoint, generous local bound ---
    async function medianMs(run: () => Promise<{ status: number }>): Promise<number> {
      const samples: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t0 = Date.now();
        const res = await run();
        expect(res.status).toBe(200);
        samples.push(Date.now() - t0);
      }
      samples.sort((a, b) => a - b);
      return samples[2] ?? 0;
    }
    const medians: Record<string, number> = {
      members: await medianMs(() =>
        api().get(`/api/v1/workspaces/${workspaceId}/members`).set("Cookie", ownerCookie),
      ),
      reviews: await medianMs(() =>
        api().get(`/api/v1/workspaces/${workspaceId}/reviews`).set("Cookie", ownerCookie),
      ),
      activity: await medianMs(() =>
        api().get(`/api/v1/workspaces/${workspaceId}/activity`).set("Cookie", ownerCookie),
      ),
      dashboards: await medianMs(() =>
        api()
          .get(`/api/v1/workspaces/${workspaceId}/dashboards/summary`)
          .set("Cookie", ownerCookie),
      ),
      inbox: await medianMs(() =>
        api().get("/api/v1/notifications/inbox").set("Cookie", ownerCookie),
      ),
    };
    for (const [name, ms] of Object.entries(medians)) {
      expect(ms, `${name} median ${ms}ms`).toBeLessThan(1000);
    }

    // --- WebSocket: oversized frame + revocation during live session ---
    const server = app.getHttpServer() as import("node:net").Server;
    if (!server.listening) {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    }
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const wsUrl = `ws://127.0.0.1:${port}/api/v1/collab/ws`;
    function connect(c: string): Promise<WebSocket> {
      return new Promise((resolve, reject) => {
        const socket = new WebSocket(wsUrl, { headers: { Cookie: c } });
        socket.once("open", () => resolve(socket));
        socket.once("error", reject);
      });
    }

    const sockOwner = await connect(ownerCookie);
    try {
      const ownerClosed = new Promise<number>((resolve) =>
        sockOwner.once("close", (code: number) => resolve(code)),
      );
      sockOwner.send(
        JSON.stringify({
          kind: "join",
          room: `artifact:${artifact.id}`,
          payload: "x".repeat(600 * 1024),
        }),
      );
      const code = await Promise.race([ownerClosed, sleep(3000).then(() => -1)]);
      expect(code).not.toBe(-1);
    } finally {
      try {
        sockOwner.close();
      } catch {
        /* already closed */
      }
    }

    const sockMember = await connect(memberCookie);
    try {
      sockMember.send(JSON.stringify({ kind: "join", room: `artifact:${artifact.id}` }));
      await sleep(300);
      expect(sockMember.readyState).toBe(1);
      const memberClosed = new Promise<number>((resolve) =>
        sockMember.once("close", (code: number) => resolve(code)),
      );
      await api()
        .delete(`/api/v1/workspaces/${workspaceId}/members/${memberUser!.id}`)
        .set("Cookie", ownerCookie)
        .expect(200);
      const code = await Promise.race([memberClosed, sleep(3000).then(() => -1)]);
      expect(code).not.toBe(-1);
    } finally {
      try {
        sockMember.close();
      } catch {
        /* already closed */
      }
    }
    await api()
      .get(`/api/v1/workspaces/${workspaceId}/reviews`)
      .set("Cookie", memberCookie)
      .expect(404);
  });
});
