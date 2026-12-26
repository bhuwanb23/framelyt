"use client";

import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";
import { CollaborationClient } from "./collaboration-client";

// Stage 3.15.8/3.15.9: Yjs room provider over the collaboration gateway.
// Protocol (payload.yjs = base64):
//  - on connect: send state vector as yjs-sync {sync:"step1"}
//  - peer/server replies yjs-sync {sync:"step2", yjs:<state update>}
//  - local doc updates stream as yjs-sync {yjs:<update>}
//  - awareness updates stream as yjs-awareness {yjs:<awareness update>}
// Remote applications use origin "remote" so they never re-emit.

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface YjsRoomProviderOptions {
  userName?: string;
  userColor?: string;
}

export class YjsRoomProvider {
  readonly doc = new Y.Doc();
  readonly awareness: Awareness;
  private client: CollaborationClient | null = null;
  private syncedFlag = false;
  private syncWaiters: Array<() => void> = [];
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  sentUpdates = 0;
  private readonly offs: Array<() => void> = [];

  constructor(
    private readonly room: string,
    options: YjsRoomProviderOptions = {},
  ) {
    this.awareness = new Awareness(this.doc);
    this.awareness.setLocalStateField("user", {
      name: options.userName ?? "Collaborator",
      color: options.userColor ?? "#6366f1",
    });
  }

  get isSynced(): boolean {
    return this.syncedFlag;
  }

  /** Resolves on first remote sync state, or after timeout (offline-local). */
  whenSynced(timeoutMs = 1500): Promise<void> {
    if (this.syncedFlag) return Promise.resolve();
    return new Promise((resolve) => {
      this.syncWaiters.push(resolve);
      this.syncTimer = setTimeout(() => this.markSynced(), timeoutMs);
    });
  }

  private markSynced(): void {
    if (this.syncedFlag) return;
    this.syncedFlag = true;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    for (const waiter of this.syncWaiters) waiter();
    this.syncWaiters = [];
  }

  connect(client: CollaborationClient): void {
    this.client = client;
    this.offs.push(
      client.on("yjs-sync", (message) => {
        const encoded = message.payload?.yjs;
        if (typeof encoded !== "string") return;
        const bytes = base64ToBytes(encoded);
        try {
          Y.applyUpdate(this.doc, bytes, "remote");
        } catch {
          return;
        }
        this.markSynced();
        if (message.payload?.sync === "step1") {
          client.sendSync({
            yjs: bytesToBase64(Y.encodeStateAsUpdate(this.doc, bytes)),
            sync: "step2",
          });
        }
      }),
      client.on("yjs-awareness", (message) => {
        const encoded = message.payload?.yjs;
        if (typeof encoded !== "string") return;
        try {
          applyAwarenessUpdate(this.awareness, base64ToBytes(encoded), "remote");
        } catch {
          /* malformed awareness frame ignored */
        }
      }),
    );
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === "remote" || this.disposed) return;
      this.sentUpdates += 1;
      client.sendSync({ yjs: bytesToBase64(update) });
    });
    this.awareness.on(
      "update",
      (changes: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
        if (origin === "remote" || this.disposed) return;
        const keys = [...changes.added, ...changes.updated, ...changes.removed];
        if (keys.length === 0) return;
        client.sendAwareness({
          yjs: bytesToBase64(encodeAwarenessUpdate(this.awareness, keys)),
        });
      },
    );
    client.sendSync({
      yjs: bytesToBase64(Y.encodeStateVector(this.doc)),
      sync: "step1",
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.doc.destroy();
    this.client = null;
  }

  getRoom(): string {
    return this.room;
  }
}
