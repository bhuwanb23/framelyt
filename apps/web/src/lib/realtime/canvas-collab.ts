"use client";

import type { CanvasConnection, CanvasDocument, CanvasElement } from "@onesource/shared";
import * as Y from "yjs";
import { CollaborationClient } from "./collaboration-client";
import { YjsRoomProvider } from "./yjs-room-provider";

// Stage 3.15.9: collaborative canvas binding.
//
// Sync model (per spec §3): freeform canvas is CRDT territory. Each
// element/connection is one Y.Map entry (id -> JSON string), so edits
// to different elements merge without conflict and edits to the same
// element converge last-writer-wins *per element* (moves/labels are
// consequential only via revision snapshots, which the existing
// canvas save path still writes). Array order (z-order) lives in a
// separate index map. Updates persist server-side as CollabDocUpdate
// rows keyed by room, same as documents (3.15.8).

const ELEMENTS = "elements";
const CONNECTIONS = "connections";
const ORDER = "order";
const META = "meta";
const BACKGROUND_KEY = "background";
const LOCAL_ORIGIN = "local";

export interface CanvasCollab {
  provider: YjsRoomProvider;
  /** Resolve once the initial sync step settled (or timed out). */
  whenReady: () => Promise<void>;
  /** True when the room already holds canvas content from peers/DB. */
  isSeeded: () => boolean;
  /** Rebuild a CanvasDocument from the shared maps (null if broken). */
  toDocument: () => CanvasDocument | null;
  /** Seed empty maps from the loaded document (first opener). */
  seedIfEmpty: (document: CanvasDocument) => Promise<boolean>;
  /** Publish a locally-mutated document (diffed per element). */
  publish: (document: CanvasDocument) => void;
  /** Observe remote-origin changes (not local publishes). */
  onRemote: (handler: () => void) => () => void;
  /** Publish this client's element selection via Awareness. */
  setSelection: (ids: string[]) => void;
  /** Peer selections keyed by user id. */
  peerSelections: () => Record<string, string[]>;
  onAwarenessChange: (handler: () => void) => () => void;
  dispose: () => void;
}

function parseEntry<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function createCanvasCollab(artifactId: string, userName?: string): CanvasCollab {
  const room = `artifact:${artifactId}`;
  const client = new CollaborationClient(room);
  const provider = new YjsRoomProvider(room, { userName });
  const doc = provider.doc;
  const elements = doc.getMap<string>(ELEMENTS);
  const connections = doc.getMap<string>(CONNECTIONS);
  const order = doc.getMap<number>(ORDER);
  const meta = doc.getMap<string>(META);
  client.connect();
  provider.connect(client);

  const publish = (document: CanvasDocument): void => {
    doc.transact(() => {
      const seenElements = new Set<string>();
      document.elements.forEach((el: CanvasElement, index: number) => {
        seenElements.add(el.id);
        const json = JSON.stringify(el);
        if (elements.get(el.id) !== json) elements.set(el.id, json);
        if (order.get(el.id) !== index) order.set(el.id, index);
      });
      for (const id of Array.from(elements.keys())) {
        if (!seenElements.has(id)) {
          elements.delete(id);
          order.delete(id);
        }
      }
      const seenConnections = new Set<string>();
      document.connections.forEach((conn: CanvasConnection) => {
        seenConnections.add(conn.id);
        const json = JSON.stringify(conn);
        if (connections.get(conn.id) !== json) connections.set(conn.id, json);
      });
      for (const id of Array.from(connections.keys())) {
        if (!seenConnections.has(id)) connections.delete(id);
      }
      const background = document.background ? JSON.stringify(document.background) : "";
      if (meta.get(BACKGROUND_KEY) !== background) meta.set(BACKGROUND_KEY, background);
    }, LOCAL_ORIGIN);
  };

  const toDocument = (): CanvasDocument | null => {
    const parsed: Array<{ index: number; el: CanvasElement }> = [];
    for (const [id, raw] of elements.entries()) {
      const el = parseEntry<CanvasElement>(raw);
      if (!el || el.id !== id) return null;
      parsed.push({ index: order.get(id) ?? Number.MAX_SAFE_INTEGER, el });
    }
    parsed.sort((a, b) => a.index - b.index);
    const conns: CanvasConnection[] = [];
    for (const [id, raw] of connections.entries()) {
      const conn = parseEntry<CanvasConnection>(raw);
      if (!conn || conn.id !== id) return null;
      conns.push(conn);
    }
    const backgroundRaw = meta.get(BACKGROUND_KEY);
    const background = backgroundRaw
      ? parseEntry<CanvasDocument["background"]>(backgroundRaw)
      : null;
    return {
      schemaVersion: 1,
      elements: parsed.map((p) => p.el),
      connections: conns,
      ...(background ? { background } : {}),
    };
  };

  const peerSelections = (): Record<string, string[]> => {
    const out: Record<string, string[]> = {};
    provider.awareness.getStates().forEach((state, clientId) => {
      if (clientId === provider.awareness.clientID) return;
      const userId = (state as { user?: { id?: string } }).user?.id ?? String(clientId);
      const selection = (state as { canvasSelection?: unknown }).canvasSelection;
      if (Array.isArray(selection)) {
        out[userId] = selection.filter((v): v is string => typeof v === "string");
      }
    });
    return out;
  };

  return {
    provider,
    async whenReady() {
      if (provider.isSynced) return;
      await provider.whenSynced();
    },
    isSeeded() {
      return elements.size > 0 || connections.size > 0;
    },
    toDocument,
    async seedIfEmpty(document: CanvasDocument): Promise<boolean> {
      await provider.whenSynced();
      if (elements.size > 0 || connections.size > 0) return false;
      publish(document);
      return true;
    },
    publish,
    onRemote(handler) {
      const listener = (_update: Uint8Array, origin: unknown) => {
        if (origin === "remote") handler();
      };
      doc.on("update", listener);
      return () => doc.off("update", listener);
    },
    setSelection(ids) {
      provider.awareness.setLocalStateField("canvasSelection", ids);
    },
    peerSelections,
    onAwarenessChange(handler) {
      provider.awareness.on("change", handler);
      return () => provider.awareness.off("change", handler);
    },
    dispose() {
      provider.dispose();
      client.dispose();
    },
  };
}
