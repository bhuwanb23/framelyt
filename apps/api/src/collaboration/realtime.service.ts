import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { prisma } from "@onesource/database";
import { WebSocketServer, type WebSocket } from "ws";
import * as Y from "yjs";
import { auth } from "../auth/auth.js";
import { AuthorizationService } from "../common/authorization.service.js";

// Stage 3.15.6: Realtime Communication Foundation.
// Raw `ws` gateway on the API HTTP server (same port, upgrade path
// /api/v1/collab/ws). Auth = Better Auth session cookie on upgrade.
// Rooms: "workspace:<id>" and "artifact:<id>", authorized on join.
// Limits: 512KB message size, per-socket token-ish rate bucket,
// 30s ping/pong heartbeat. Single-instance in-process state by design
// (no Redis in this deployment — see doc 181); swap for Redis pub/sub
// behind this same service surface when horizontal scaling lands.

const WS_PATH = "/api/v1/collab/ws";
const MAX_PAYLOAD = 512 * 1024;
const RATE_LIMIT = 200;
const RATE_WINDOW_MS = 10_000;
const HEARTBEAT_MS = 30_000;
const PRESENCE_TTL_MS = 45_000;

interface ClientState {
  userId: string;
  rooms: Set<string>;
  alive: boolean;
  stamps: number[];
}

type RelayKind = "yjs-sync" | "yjs-awareness" | "presence" | "event";

@Injectable()
export class RealtimeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeService.name);
  private wss: WebSocketServer | null = null;
  private readonly clients = new Map<WebSocket, ClientState>();
  private readonly rooms = new Map<string, Set<WebSocket>>();
  // Ephemeral presence (3.15.7): room -> userId -> stamped state.
  // Never persisted as history; entries expire via TTL sweep.
  // Server-side room docs (3.15.8/9): replayed from CollabDocUpdate rows,
  // kept in memory per room; new updates append + persist.
  private readonly roomDocs = new Map<string, Y.Doc>();
  private readonly roomDocLoads = new Map<string, Promise<Y.Doc>>();
  private readonly presence = new Map<
    string,
    Map<string, { state: Record<string, unknown>; updatedAt: number }>
  >();
  private heartbeat: NodeJS.Timeout | null = null;

  constructor(
    @Inject(HttpAdapterHost) private readonly httpAdapterHost: HttpAdapterHost,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  onModuleInit(): void {
    const httpAdapter = this.httpAdapterHost.httpAdapter;
    const server = httpAdapter.getHttpServer() as import("node:http").Server;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
    server.on("upgrade", (request, socket, head) => {
      void this.handleUpgrade(request, socket, head);
    });
    this.wss.on("connection", (ws, userId: string) => {
      this.onConnection(ws, userId);
    });
    this.heartbeat = setInterval(() => this.pingAll(), HEARTBEAT_MS);
    this.heartbeat.unref?.();
    this.logger.log(`Realtime gateway listening for upgrades on ${WS_PATH}`);
  }

  onModuleDestroy(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const ws of this.clients.keys()) {
      try {
        ws.close(1001, "server shutting down");
      } catch {
        /* already closed */
      }
    }
    this.wss?.close();
  }

  getStats(): { connections: number; rooms: Record<string, number> } {
    const rooms: Record<string, number> = {};
    for (const [room, members] of this.rooms) rooms[room] = members.size;
    return { connections: this.clients.size, rooms };
  }

  /** Revoke all live sockets for a user (membership removal, 3.15.2 hook). */
  disconnectUser(userId: string): number {
    let closed = 0;
    for (const [ws, state] of this.clients) {
      if (state.userId === userId) {
        try {
          ws.close(1008, "access revoked");
          closed += 1;
        } catch {
          /* already closed */
        }
      }
    }
    return closed;
  }

  /** Broadcast a server-originated event into a room (comments, mentions). */
  broadcastToRoom(room: string, kind: RelayKind, payload: Record<string, unknown>): void {
    this.send(room, { kind, room, payload });
  }

  private async handleUpgrade(
    request: import("node:http").IncomingMessage,
    socket: import("node:stream").Duplex,
    head: Buffer,
  ): Promise<void> {
    try {
      const url = new URL(request.url ?? "", "http://localhost");
      if (url.pathname !== WS_PATH) return;
      const cookie = request.headers.cookie ?? "";
      const session = await auth.api.getSession({
        headers: { cookie } as never,
      });
      if (!session?.user) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      this.wss?.handleUpgrade(request, socket, head, (ws) => {
        this.wss?.emit("connection", ws, session.user.id);
      });
    } catch {
      try {
        socket.destroy();
      } catch {
        /* noop */
      }
    }
  }

  private onConnection(ws: WebSocket, userId: string): void {
    const state: ClientState = {
      userId,
      rooms: new Set(),
      alive: true,
      stamps: [],
    };
    this.clients.set(ws, state);
    ws.on("pong", () => {
      state.alive = true;
    });
    ws.on("message", (data) => {
      void this.onMessage(ws, state, data.toString());
    });
    ws.on("close", () => this.removeClient(ws));
    ws.on("error", () => this.removeClient(ws));
    this.sendTo(ws, {
      kind: "event",
      room: "system",
      payload: { type: "connected" },
    });
  }

  private removeClient(ws: WebSocket): void {
    const state = this.clients.get(ws);
    if (!state) return;
    for (const room of state.rooms) {
      this.presence.get(room)?.delete(state.userId);
      this.send(room, {
        kind: "presence",
        room,
        payload: { type: "left", userId: state.userId },
      });
      const members = this.rooms.get(room);
      members?.delete(ws);
      if (members && members.size === 0) this.rooms.delete(room);
    }
    this.clients.delete(ws);
  }

  /** Authorized ephemeral presence snapshot for an artifact room. */
  async getPresenceForArtifact(actorId: string, artifactId: string) {
    const artifact = await prisma.artifact.findUnique({
      where: { id: artifactId },
      select: { project: { select: { workspaceId: true } } },
    });
    if (!artifact) return [];
    await this.authz.assertWorkspaceAccess(actorId, artifact.project.workspaceId);
    const now = Date.now();
    const roomPresence = this.presence.get(`artifact:${artifactId}`);
    if (!roomPresence) return [];
    const out: Record<string, unknown>[] = [];
    for (const [userId, entry] of roomPresence) {
      if (now - entry.updatedAt > PRESENCE_TTL_MS) continue;
      out.push({ ...entry.state, userId });
    }
    return out;
  }

  private async loadRoomDoc(room: string): Promise<Y.Doc> {
    const cached = this.roomDocs.get(room);
    if (cached) return cached;
    let pending = this.roomDocLoads.get(room);
    if (!pending) {
      pending = (async () => {
        const doc = new Y.Doc();
        const rows = await prisma.collabDocUpdate.findMany({
          where: { room },
          orderBy: { createdAt: "asc" },
        });
        for (const row of rows) {
          Y.applyUpdate(doc, new Uint8Array(row.update), "replay");
        }
        this.roomDocs.set(room, doc);
        return doc;
      })();
      this.roomDocLoads.set(room, pending);
    }
    return pending;
  }

  /**
   * Yjs sync over the room envelope: payload.yjs is base64.
   * sync=step1 carries a state vector -> reply step2 state update.
   * Other payloads are incremental updates: apply + persist + relay
   * (relay happens in onMessage). step1 vectors are never persisted.
   */
  private async handleYjsSync(
    ws: WebSocket,
    room: string,
    payload: Record<string, unknown> | undefined,
  ): Promise<void> {
    const encoded = payload?.yjs;
    if (typeof encoded !== "string") return;
    const bytes = new Uint8Array(Buffer.from(encoded, "base64"));
    const doc = await this.loadRoomDoc(room);
    if (payload?.sync === "step1") {
      const reply = Y.encodeStateAsUpdate(doc, bytes);
      this.sendTo(ws, {
        kind: "yjs-sync",
        room,
        payload: { yjs: Buffer.from(reply).toString("base64"), sync: "step2" },
      });
      return;
    }
    try {
      Y.applyUpdate(doc, bytes, "remote");
    } catch (err) {
      this.logger.warn(`ignoring malformed yjs update for ${room}: ${String(err)}`);
      return;
    }
    void prisma.collabDocUpdate
      .create({ data: { room, update: Buffer.from(bytes) } })
      .catch((err) => this.logger.warn(`persist failed for ${room}: ${String(err)}`));
  }

  private sweepPresence(): void {
    const now = Date.now();
    for (const [room, roomPresence] of this.presence) {
      for (const [userId, entry] of roomPresence) {
        if (now - entry.updatedAt > PRESENCE_TTL_MS) {
          roomPresence.delete(userId);
          this.send(room, {
            kind: "presence",
            room,
            payload: { type: "left", userId, reason: "timeout" },
          });
        }
      }
      if (roomPresence.size === 0) this.presence.delete(room);
    }
  }

  private pingAll(): void {
    this.sweepPresence();
    for (const [ws, state] of this.clients) {
      if (!state.alive) {
        ws.terminate();
        this.removeClient(ws);
        continue;
      }
      state.alive = false;
      try {
        ws.ping();
      } catch {
        this.removeClient(ws);
      }
    }
  }

  private rateOk(state: ClientState): boolean {
    const now = Date.now();
    state.stamps = state.stamps.filter((t) => now - t < RATE_WINDOW_MS);
    if (state.stamps.length >= RATE_LIMIT) return false;
    state.stamps.push(now);
    return true;
  }

  private async presenceVisible(userId: string): Promise<boolean> {
    try {
      const row = await prisma.collaborationPreference.findUnique({
        where: { userId },
        select: { prefsJson: true },
      });
      return !row || JSON.parse(row.prefsJson)?.presenceVisible !== false;
    } catch {
      return true;
    }
  }

  private async authorizeRoom(state: ClientState, room: string): Promise<boolean> {
    try {
      // Stage 3.15.19: guests are REST-scoped only — never admitted to
      // realtime rooms (no presence leakage, no CRDT writes).
      const roomWorkspaceId = room.startsWith("workspace:")
        ? room.slice("workspace:".length)
        : room.startsWith("artifact:")
          ? ((
              await prisma.artifact.findUnique({
                where: { id: room.slice("artifact:".length) },
                select: { project: { select: { workspaceId: true } } },
              })
            )?.project.workspaceId ?? "")
          : "";
      if (roomWorkspaceId) {
        const effective = await this.authz.effectiveCollaborationRole(
          state.userId,
          roomWorkspaceId,
        );
        if (effective === "guest") return false;
      }
      if (room.startsWith("workspace:")) {
        const workspaceId = room.slice("workspace:".length);
        await this.authz.assertWorkspaceAccess(state.userId, workspaceId);
        return true;
      }
      if (room.startsWith("artifact:")) {
        const artifactId = room.slice("artifact:".length);
        const artifact = await prisma.artifact.findUnique({
          where: { id: artifactId },
          select: { project: { select: { workspaceId: true } } },
        });
        if (!artifact) return false;
        await this.authz.assertWorkspaceAccess(state.userId, artifact.project.workspaceId);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  private async onMessage(ws: WebSocket, state: ClientState, raw: string): Promise<void> {
    if (!this.rateOk(state)) {
      ws.close(1008, "rate limit exceeded");
      return;
    }
    let parsed: { kind?: string; room?: string; payload?: Record<string, unknown> };
    try {
      parsed = JSON.parse(raw) as typeof parsed;
    } catch {
      this.sendTo(ws, {
        kind: "event",
        room: "system",
        payload: { type: "error", message: "invalid JSON" },
      });
      return;
    }
    const { kind, room, payload } = parsed;
    if (!room) return;

    if (kind === "join") {
      if (!(await this.authorizeRoom(state, room))) {
        this.sendTo(ws, {
          kind: "event",
          room,
          payload: { type: "join-denied" },
        });
        return;
      }
      state.rooms.add(room);
      let members = this.rooms.get(room);
      if (!members) {
        members = new Set();
        this.rooms.set(room, members);
      }
      members.add(ws);
      this.sendTo(ws, {
        kind: "event",
        room,
        payload: { type: "joined", clients: members.size },
      });
      // Push persisted CRDT state to artifact joiners so a lost client
      // step1 cannot strand them on a divergent local seed (3.15.8).
      if (room.startsWith("artifact:")) {
        void this.loadRoomDoc(room).then((doc) => {
          this.sendTo(ws, {
            kind: "yjs-sync",
            room,
            payload: {
              yjs: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
              sync: "step2",
            },
          });
        });
      }
      const existing = this.presence.get(room);
      if (existing && existing.size > 0) {
        this.sendTo(ws, {
          kind: "presence",
          room,
          payload: {
            type: "snapshot",
            peers: [...existing.values()].map((e) => e.state),
          },
        });
      }
      this.send(room, {
        kind: "event",
        room,
        payload: { type: "peer-joined", clients: members.size },
        exclude: ws,
      });
      return;
    }

    if (kind === "leave") {
      state.rooms.delete(room);
      this.rooms.get(room)?.delete(ws);
      return;
    }

    if (kind === "presence") {
      if (!state.rooms.has(room)) return;
      // Stage 3.15.21: honor presence-visibility preference.
      if (!(await this.presenceVisible(state.userId))) return;
      // Server stamps identity: clients cannot spoof another user's presence.
      const stamped: Record<string, unknown> = { ...(payload ?? {}), userId: state.userId };
      let roomPresence = this.presence.get(room);
      if (!roomPresence) {
        roomPresence = new Map();
        this.presence.set(room, roomPresence);
      }
      roomPresence.set(state.userId, { state: stamped, updatedAt: Date.now() });
      this.send(room, { kind, room, payload: stamped }, ws);
      return;
    }

    if (kind === "yjs-sync") {
      if (!state.rooms.has(room)) return;
      await this.handleYjsSync(ws, room, payload);
      this.send(room, { kind, room, payload: payload ?? {} }, ws);
      return;
    }

    if (kind === "yjs-awareness" || kind === "event") {
      if (!state.rooms.has(room)) return;
      this.send(room, { kind, room, payload: payload ?? {} }, ws);
    }
  }

  private send(
    room: string,
    message: {
      kind: RelayKind | "event";
      room: string;
      payload: Record<string, unknown>;
      exclude?: WebSocket;
    },
    excludeFrom?: WebSocket,
  ): void {
    const exclude = message.exclude ?? excludeFrom;
    const text = JSON.stringify({
      kind: message.kind,
      room: message.room,
      payload: message.payload,
    });
    for (const member of this.rooms.get(room) ?? []) {
      if (exclude && member === exclude) continue;
      if (member.readyState === member.OPEN) member.send(text);
    }
  }

  private sendTo(ws: WebSocket, message: Record<string, unknown>): void {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  }
}
