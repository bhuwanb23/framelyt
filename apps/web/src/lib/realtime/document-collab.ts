"use client";

import { Extension, type Editor } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import * as Y from "yjs";
import {
  prosemirrorJSONToYDoc,
  yCursorPlugin,
  ySyncPlugin,
  yUndoPlugin,
  ySyncPluginKey,
} from "y-prosemirror";
import { CollaborationClient } from "./collaboration-client";
import { YjsRoomProvider } from "./yjs-room-provider";

// Stage 3.15.8: Tiptap <-> Yjs binding for collaborative documents.
// History: PM history is disabled by the editor (StarterKit history:false)
// and replaced with a Yjs UndoManager scoped to local-origin edits.

const FRAGMENT = "prosemirror";

export interface DocumentCollab {
  provider: YjsRoomProvider;
  extension: Extension;
  /** Seed the Y fragment from initial PM JSON once sync settles. */
  seedIfEmpty: (schema: Schema, json: unknown) => Promise<boolean>;
  dispose: () => void;
}

export function createDocumentCollab(artifactId: string, userName?: string): DocumentCollab {
  const room = `artifact:${artifactId}`;
  const client = new CollaborationClient(room);
  const provider = new YjsRoomProvider(room, { userName });
  const fragment = provider.doc.getXmlFragment(FRAGMENT);
  const undoManager = new Y.UndoManager(fragment, {
    trackedOrigins: new Set([ySyncPluginKey]),
  });
  client.connect();
  provider.connect(client);
  // TEMP DEBUG (3.15.8 probe): expose provider for E2E inspection.
  (globalThis as unknown as { __collab315?: YjsRoomProvider }).__collab315 = provider;

  const extension = Extension.create({
    name: "collaboration315",
    addProseMirrorPlugins() {
      return [
        ySyncPlugin(fragment),
        yCursorPlugin(provider.awareness),
        yUndoPlugin({ undoManager }),
      ];
    },
  });

  return {
    provider,
    extension,
    async seedIfEmpty(schema: Schema, json: unknown): Promise<boolean> {
      await provider.whenSynced();
      if (fragment.length > 0) return false;
      try {
        const seeded = prosemirrorJSONToYDoc(schema, json as never, FRAGMENT);
        Y.applyUpdate(provider.doc, Y.encodeStateAsUpdate(seeded), "seed");
        return true;
      } catch {
        return false;
      }
    },
    dispose() {
      provider.dispose();
      client.dispose();
    },
  };
}

export type { Editor };
