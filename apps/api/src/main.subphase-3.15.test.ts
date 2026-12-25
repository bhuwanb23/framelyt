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
});
