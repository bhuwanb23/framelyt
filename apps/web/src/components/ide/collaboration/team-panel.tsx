"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type {
  CollaborationRole,
  InvitationDto,
  MemberDto,
  TeamDto,
  TeamMemberDto,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import {
  addTeamMember,
  createInvitation,
  createTeam,
  listInvitations,
  listTeamMembers,
  listTeams,
  listWorkspaceMembers,
  removeTeamMember,
  resendInvitation,
  revokeInvitation,
  updateTeamMember,
} from "@/lib/api/collaboration";

const ROLES: CollaborationRole[] = ["owner", "admin", "editor", "reviewer", "viewer", "guest"];

/**
 * Stage 3.15.5: Team Sidebar.
 * Teams + members + invitations without leaving the current workspace.
 * The plaintext invitation token is shown once after create/resend so an
 * admin can share the link (email delivery lands with 3.16 integrations).
 */
export function TeamPanel(): JSX.Element {
  const ide = useIde();
  const workspaceId = ide.workspaceId;
  const [teams, setTeams] = useState<TeamDto[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMemberDto[]>([]);
  const [workspaceMembers, setWorkspaceMembers] = useState<MemberDto[]>([]);
  const [invitations, setInvitations] = useState<InvitationDto[]>([]);
  const [newTeamName, setNewTeamName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<CollaborationRole>("editor");
  const [lastToken, setLastToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const nameByUserId = useCallback(
    (userId: string) =>
      workspaceMembers.find((m) => m.userId === userId)?.name ?? userId.slice(0, 8),
    [workspaceMembers],
  );

  const refreshInvitations = useCallback(async () => {
    if (!workspaceId) return;
    try {
      setInvitations(await listInvitations(workspaceId));
    } catch {
      // No member.invite permission: invitation admin stays hidden.
    }
  }, [workspaceId]);

  const refreshMembers = useCallback(
    async (teamId: string) => {
      if (!workspaceId) return;
      setMembers(await listTeamMembers(workspaceId, teamId));
    },
    [workspaceId],
  );

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    (async () => {
      try {
        const [teamList, memberList] = await Promise.all([
          listTeams(workspaceId),
          listWorkspaceMembers(workspaceId),
        ]);
        if (cancelled) return;
        setTeams(teamList);
        setWorkspaceMembers(memberList);
        if (teamList[0]) setSelectedTeamId((cur) => cur ?? teamList[0].id);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load teams");
      }
    })();
    void refreshInvitations();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, refreshInvitations]);

  useEffect(() => {
    if (selectedTeamId) void refreshMembers(selectedTeamId);
  }, [selectedTeamId, refreshMembers]);

  async function onCreateTeam() {
    if (!workspaceId || !newTeamName.trim()) return;
    setError(null);
    try {
      const team = await createTeam(workspaceId, { name: newTeamName.trim() });
      setTeams((cur) => [...cur, team]);
      setSelectedTeamId(team.id);
      setNewTeamName("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create team");
    }
  }

  async function onAddMember(userId: string) {
    if (!workspaceId || !selectedTeamId) return;
    setError(null);
    try {
      await addTeamMember(workspaceId, selectedTeamId, { userId, role: "editor" });
      await refreshMembers(selectedTeamId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add member");
    }
  }

  async function onInvite() {
    if (!workspaceId || !inviteEmail.trim()) return;
    setError(null);
    try {
      const result = await createInvitation(workspaceId, {
        email: inviteEmail.trim(),
        role: inviteRole,
        teamId: selectedTeamId ?? undefined,
        projectIds: [],
      });
      setLastToken(result.token);
      setInviteEmail("");
      await refreshInvitations();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create invitation");
    }
  }

  return (
    <section data-testid="team-panel" aria-label="Teams" className="flex flex-col gap-2">
      <p
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        TEAMS
      </p>

      <div className="flex gap-1">
        <input
          data-testid="team-name-input"
          value={newTeamName}
          onChange={(e) => setNewTeamName(e.target.value)}
          placeholder="New team name"
          className="min-w-0 flex-1 rounded-lg border border-outline-variant px-2 py-1 text-sm"
        />
        <button
          type="button"
          data-testid="team-create-button"
          onClick={() => void onCreateTeam()}
          className="rounded-lg border border-outline-variant px-2 py-1 text-sm"
        >
          Create
        </button>
      </div>

      <ul data-testid="team-list" className="flex flex-col gap-1">
        {teams.map((team) => (
          <li key={team.id}>
            <button
              type="button"
              data-testid="team-row"
              data-team-id={team.id}
              onClick={() => setSelectedTeamId(team.id)}
              className={
                selectedTeamId === team.id
                  ? "w-full rounded-lg bg-secondary-container px-2 py-1 text-left text-sm font-medium text-on-secondary-container"
                  : "w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
              }
            >
              {team.name}
            </button>
          </li>
        ))}
      </ul>

      {selectedTeamId ? (
        <>
          <p
            className="text-xs font-semibold tracking-wide"
            style={{ color: "var(--on-surface-variant)" }}
          >
            MEMBERS
          </p>
          <ul data-testid="team-members" className="flex flex-col gap-1">
            {members.map((member) => (
              <li
                key={member.id}
                data-testid="team-member-row"
                data-user-id={member.userId}
                className="flex items-center gap-1 text-sm"
              >
                <span className="min-w-0 flex-1 truncate">
                  {nameByUserId(member.userId)}
                  {member.status !== "ACTIVE" ? ` (${member.status})` : ""}
                </span>
                <select
                  aria-label={`Role for ${nameByUserId(member.userId)}`}
                  value={member.role}
                  onChange={(e) => {
                    if (!workspaceId) return;
                    void updateTeamMember(workspaceId, selectedTeamId, member.userId, {
                      role: e.target.value as CollaborationRole,
                    }).then(() => refreshMembers(selectedTeamId));
                  }}
                  className="rounded-lg border border-outline-variant px-1 py-0.5 text-xs"
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid="team-member-remove"
                  onClick={() => {
                    if (!workspaceId) return;
                    void removeTeamMember(workspaceId, selectedTeamId, member.userId).then(() =>
                      refreshMembers(selectedTeamId),
                    );
                  }}
                  className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-xs"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-1">
            <p
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              ADD WORKSPACE MEMBER
            </p>
            {workspaceMembers
              .filter(
                (m) => !members.some((tm) => tm.userId === m.userId && tm.status === "ACTIVE"),
              )
              .slice(0, 5)
              .map((m) => (
                <button
                  key={m.userId}
                  type="button"
                  data-testid="team-add-workspace-member"
                  onClick={() => void onAddMember(m.userId)}
                  className="rounded-lg border border-outline-variant px-2 py-1 text-left text-sm"
                >
                  + {m.name} ({m.email})
                </button>
              ))}
          </div>

          <div className="flex flex-col gap-1">
            <p
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              INVITE BY EMAIL
            </p>
            <input
              data-testid="team-invite-email"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@example.com"
              className="rounded-lg border border-outline-variant px-2 py-1 text-sm"
            />
            <div className="flex gap-1">
              <select
                data-testid="team-invite-role"
                aria-label="Invitation role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as CollaborationRole)}
                className="rounded-lg border border-outline-variant px-1 py-1 text-sm"
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="team-invite-button"
                onClick={() => void onInvite()}
                className="flex-1 rounded-lg border border-outline-variant px-2 py-1 text-sm"
              >
                Invite
              </button>
            </div>
            {lastToken ? (
              <p data-testid="invitation-token-output" className="break-all text-xs">
                Invitation token (share once): {lastToken}
              </p>
            ) : null}
          </div>

          <ul className="flex flex-col gap-1">
            {invitations
              .filter((i) => i.status === "PENDING")
              .map((inv) => (
                <li
                  key={inv.id}
                  data-testid="invitation-row"
                  className="flex items-center gap-1 text-xs"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {inv.email} · {inv.role}
                  </span>
                  <button
                    type="button"
                    data-testid="invitation-resend"
                    onClick={() => {
                      if (!workspaceId) return;
                      void resendInvitation(workspaceId, inv.id).then(async (r) => {
                        setLastToken(r.token);
                        await refreshInvitations();
                      });
                    }}
                    className="rounded-lg border border-outline-variant px-1.5 py-0.5"
                  >
                    Resend
                  </button>
                  <button
                    type="button"
                    data-testid="invitation-revoke"
                    onClick={() => {
                      if (!workspaceId) return;
                      void revokeInvitation(workspaceId, inv.id).then(() => refreshInvitations());
                    }}
                    className="rounded-lg border border-outline-variant px-1.5 py-0.5"
                  >
                    Revoke
                  </button>
                </li>
              ))}
          </ul>
        </>
      ) : null}

      {error ? (
        <p data-testid="team-panel-error" className="text-xs text-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
