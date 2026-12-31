"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { GuestAccessDto, MemberDto, ShareLinkDto } from "@onesource/shared";
import { useSession } from "@/lib/auth-client";
import {
  createGuestAccess,
  type CollabTarget,
  createShareLink,
  listGuestAccesses,
  listShareLinks,
  listWorkspaceMembers,
  revokeGuestAccess,
  revokeShareLink,
} from "@/lib/api/collaboration";

// Stage 3.15.19: share dialog content — read-only link creation
// (token shown once), link/guest lists with revocation, and guest
// invites scoped to the active artifact.

export function SharePanel({
  workspaceId,
  target,
}: {
  workspaceId: string;
  target: CollabTarget | null;
}): JSX.Element {
  const artifactId = target?.targetId ?? null;
  const session = useSession();
  const currentUserId = session.data?.user?.id ?? null;
  const [links, setLinks] = useState<ShareLinkDto[]>([]);
  const [guests, setGuests] = useState<GuestAccessDto[]>([]);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const bump = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!workspaceId) return;
    listShareLinks(workspaceId)
      .then(setLinks)
      .catch(() => setLinks([]));
    listGuestAccesses(workspaceId)
      .then(setGuests)
      .catch(() => setGuests([]));
    listWorkspaceMembers(workspaceId)
      .then(setMembers)
      .catch(() => setMembers([]));
  }, [workspaceId, reloadKey]);

  const nameOf = (userId: string): string =>
    members.find((m) => m.userId === userId)?.name ?? userId.slice(0, 8);

  async function createLink(): Promise<void> {
    if (!workspaceId || !artifactId) return;
    setError(null);
    try {
      const res = await createShareLink(workspaceId, {
        targetType: (target?.targetType ?? "ARTIFACT") as never,
        targetId: artifactId,
      });
      setToken(res.token);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create share link");
    }
  }

  async function inviteGuest(userId: string, access: "READ" | "COMMENT"): Promise<void> {
    if (!workspaceId || !artifactId) return;
    setError(null);
    try {
      await createGuestAccess(workspaceId, {
        userId,
        targetType: (target?.targetType ?? "ARTIFACT") as never,
        targetId: artifactId,
        access,
      });
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to invite guest");
    }
  }

  if (!artifactId) {
    return (
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Open an artifact to share it.
      </p>
    );
  }

  const activeLinks = links.filter((l) => l.targetId === artifactId && !l.revokedAt);
  const activeGuests = guests.filter((g) => g.targetId === artifactId && !g.revokedAt);

  return (
    <div data-testid="share-panel" className="flex flex-col gap-2 text-xs">
      {error ? (
        <p data-testid="share-error" className="text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          data-testid="share-create-link"
          className="rounded-lg border border-outline-variant px-2 py-0.5"
          onClick={() => void createLink()}
        >
          Create read-only link
        </button>
        {token ? (
          <span data-testid="share-token" className="break-all">
            {typeof window !== "undefined" ? `${window.location.origin}/share/${token}` : token}
          </span>
        ) : null}
      </div>
      <ul data-testid="share-link-list" className="flex flex-col gap-1">
        {activeLinks.map((link) => (
          <li
            key={link.id}
            data-testid="share-link-item"
            data-share-id={link.id}
            className="flex items-center gap-2"
          >
            <span>
              {link.access} link{link.expiresAt ? ` · expires ${link.expiresAt.slice(0, 10)}` : ""}
            </span>
            <button
              type="button"
              data-testid="share-revoke"
              className="rounded-lg border border-outline-variant px-2 py-0.5"
              onClick={() => void revokeShareLink(workspaceId, link.id).then(bump)}
            >
              Revoke
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1">
        <p className="font-medium">Guest access (this artifact)</p>
        <ul data-testid="guest-access-list" className="flex flex-col gap-1">
          {activeGuests.map((g) => (
            <li key={g.id} data-testid="guest-access-item" className="flex items-center gap-2">
              <span>
                {nameOf(g.userId)} · {g.access}
              </span>
              <button
                type="button"
                data-testid="guest-revoke"
                className="rounded-lg border border-outline-variant px-2 py-0.5"
                onClick={() => void revokeGuestAccess(workspaceId, g.id).then(bump)}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-1" data-testid="guest-invite-picker">
          {members
            .filter((m) => m.userId !== currentUserId)
            .slice(0, 6)
            .map((m) => (
              <span key={m.userId} className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="guest-invite-read"
                  data-user-id={m.userId}
                  className="rounded-lg border border-outline-variant px-2 py-0.5"
                  onClick={() => void inviteGuest(m.userId, "READ")}
                >
                  {m.name} (read)
                </button>
                <button
                  type="button"
                  data-testid="guest-invite-comment"
                  data-user-id={m.userId}
                  className="rounded-lg border border-outline-variant px-2 py-0.5"
                  onClick={() => void inviteGuest(m.userId, "COMMENT")}
                >
                  comment
                </button>
              </span>
            ))}
        </div>
      </div>
    </div>
  );
}
