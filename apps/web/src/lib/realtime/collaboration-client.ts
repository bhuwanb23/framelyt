"use client";

// Stage 3.15.6/3.15.7: browser client for the collaboration gateway.
// Same-origin cookie auth (Better Auth session) rides the WS upgrade.
// This client is the transport shared by presence (3.15.7), the Yjs
// providers for documents (3.15.8) and canvas (3.15.9).

export interface RealtimeMessage {
  kind: string;
  room: string;
  payload?: Record<string, unknown>;
}

type Handler = (message: RealtimeMessage) => void;

const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";
const wsUrl = `${apiBase.replace(/^http/, "ws")}/collab/ws`;

export class CollaborationClient {
  private socket: WebSocket | null = null;
  private readonly handlers = new Map<string, Set<Handler>>();
  private disposed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly outbox: string[] = [];

  constructor(private readonly room: string) {}

  connect(): void {
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return;
    const socket = new WebSocket(wsUrl);
    this.socket = socket;
    socket.onopen = () => {
      socket.send(JSON.stringify({ kind: "join", room: this.room }));
      // Flush queued sends (e.g. the provider's initial sync step1,
      // issued before the socket finished connecting) after joining.
      for (const frame of this.outbox) socket.send(frame);
      this.outbox.length = 0;
    };
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as RealtimeMessage;
        for (const handler of this.handlers.get(message.kind) ?? []) {
          handler(message);
        }
        for (const handler of this.handlers.get("*") ?? []) {
          handler(message);
        }
      } catch {
        /* non-JSON frames are ignored */
      }
    };
    socket.onclose = () => {
      if (this.socket === socket) this.socket = null;
      if (!this.disposed) {
        this.reconnectTimer = setTimeout(() => this.connect(), 2000);
      }
    };
  }

  on(kind: string, handler: Handler): () => void {
    let set = this.handlers.get(kind);
    if (!set) {
      set = new Set();
      this.handlers.set(kind, set);
    }
    set.add(handler);
    return () => {
      set.delete(handler);
    };
  }

  send(kind: string, payload: Record<string, unknown>): void {
    const frame = JSON.stringify({ kind, room: this.room, payload });
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(frame);
    } else if (!this.disposed) {
      this.outbox.push(frame);
    }
  }

  sendPresence(state: Record<string, unknown>): void {
    this.send("presence", state);
  }

  sendSync(payload: Record<string, unknown>): void {
    this.send("yjs-sync", payload);
  }

  sendAwareness(payload: Record<string, unknown>): void {
    this.send("yjs-awareness", payload);
  }

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    try {
      this.socket?.send(JSON.stringify({ kind: "leave", room: this.room }));
      this.socket?.close();
    } catch {
      /* already closed */
    }
    this.socket = null;
    this.handlers.clear();
  }
}
