"use client";

import { useEffect, useRef, useState } from "react";
import { CollaborationClient } from "./collaboration-client";

// Stage 3.15.7: ephemeral presence hook.
// Joins the artifact room, heartbeats presence every 5s (server TTL 45s),
// and tracks peers from live presence messages + the join snapshot.
// Presence is awareness only — never persisted as activity history.

export interface PresencePeer {
  userId: string;
  name?: string;
  editing?: boolean;
  cursor?: Record<string, unknown> | null;
  selection?: Record<string, unknown> | null;
}

export function usePresence(
  artifactId: string | null,
  local: { name?: string; editing?: boolean } = {},
): PresencePeer[] {
  const [peers, setPeers] = useState<PresencePeer[]>([]);
  const localRef = useRef(local);
  localRef.current = local;

  useEffect(() => {
    if (!artifactId) {
      setPeers([]);
      return;
    }
    const client = new CollaborationClient(`artifact:${artifactId}`);
    client.connect();
    const upsert = (peer: PresencePeer) =>
      setPeers((cur) => {
        const others = cur.filter((p) => p.userId !== peer.userId);
        return [...others, peer];
      });
    const off = client.on("presence", (message) => {
      const payload = message.payload ?? {};
      const type = payload.type as string | undefined;
      if (type === "snapshot" && Array.isArray(payload.peers)) {
        setPeers((payload.peers as PresencePeer[]).filter((p) => p?.userId));
        return;
      }
      if (type === "left" && typeof payload.userId === "string") {
        setPeers((cur) => cur.filter((p) => p.userId !== payload.userId));
        return;
      }
      if (typeof payload.userId === "string") {
        upsert({
          userId: payload.userId,
          name: typeof payload.name === "string" ? payload.name : undefined,
          editing: payload.editing === true,
          cursor: (payload.cursor as PresencePeer["cursor"]) ?? null,
          selection: (payload.selection as PresencePeer["selection"]) ?? null,
        });
      }
    });
    const beat = () =>
      client.sendPresence({
        name: localRef.current.name,
        editing: localRef.current.editing ?? true,
        cursor: null,
        selection: null,
      });
    beat();
    const timer = setInterval(beat, 5000);
    return () => {
      clearInterval(timer);
      off();
      client.dispose();
    };
  }, [artifactId]);

  return peers;
}
