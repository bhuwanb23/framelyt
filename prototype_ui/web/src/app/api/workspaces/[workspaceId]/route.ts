import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  workspaces,
  projects,
  teams,
  teamMembers,
  workspaceSettings,
  artifacts,
  entities,
  approvals,
} from "@/db/schema";
import { eq, asc, inArray } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> },
) {
  await ensureSeeded();
  const { workspaceId } = await context.params;
  const wsId = Number(workspaceId);
  if (!wsId) {
    return NextResponse.json({ error: "Invalid workspace ID" }, { status: 400 });
  }

  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, wsId)).limit(1);

  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const projectList = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, wsId))
    .orderBy(asc(projects.id));

  const teamList = await db
    .select()
    .from(teams)
    .where(eq(teams.workspaceId, wsId))
    .orderBy(asc(teams.id));

  const teamIds = teamList.map((t) => t.id);
  const memberList =
    teamIds.length > 0
      ? await db.select().from(teamMembers).where(inArray(teamMembers.teamId, teamIds))
      : [];

  const [settings] = await db
    .select()
    .from(workspaceSettings)
    .where(eq(workspaceSettings.workspaceId, wsId))
    .limit(1);

  const projectIds = projectList.map((p) => p.id);
  const wsEntities =
    projectIds.length > 0
      ? await db.select().from(entities).where(inArray(entities.projectId, projectIds))
      : [];
  const wsArtifacts =
    projectIds.length > 0
      ? await db.select().from(artifacts).where(inArray(artifacts.projectId, projectIds))
      : [];
  const wsApprovals =
    projectIds.length > 0
      ? await db.select().from(approvals).where(inArray(approvals.projectId, projectIds))
      : [];

  return NextResponse.json({
    workspace,
    projects: projectList,
    teams: teamList.map((t) => ({
      ...t,
      members: memberList.filter((m) => m.teamId === t.id),
    })),
    settings: settings ?? null,
    entities: wsEntities,
    artifacts: wsArtifacts,
    approvals: wsApprovals,
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const { workspaceId } = await context.params;
  const wsId = Number(workspaceId);
  const body = await req.json();
  const action = body.action as string;

  if (action === "createProject") {
    const name = String(body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "Project name is required" }, { status: 400 });
    }
    const [created] = await db
      .insert(projects)
      .values({
        workspaceId: wsId,
        name,
        key:
          String(body.key ?? name.slice(0, 3))
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, "") || "FRM",
        description: String(body.description ?? ""),
        status: "ACTIVE",
      })
      .returning();
    return NextResponse.json({ project: created });
  }

  if (action === "createTeam") {
    const name = String(body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "Team name is required" }, { status: 400 });
    }
    const [created] = await db
      .insert(teams)
      .values({
        workspaceId: wsId,
        name,
        description: String(body.description ?? ""),
      })
      .returning();
    return NextResponse.json({ team: { ...created, members: [] } });
  }

  if (action === "inviteMember") {
    const teamId = Number(body.teamId);
    const email = String(body.email ?? "").trim();
    const role = String(body.role ?? "Editor");
    if (!teamId || !email) {
      return NextResponse.json({ error: "Team and email are required" }, { status: 400 });
    }
    const name = email.split("@")[0].replace(/[._]/g, " ");
    const [member] = await db
      .insert(teamMembers)
      .values({
        teamId,
        email,
        name: name.charAt(0).toUpperCase() + name.slice(1),
        role,
        status: "INVITED",
      })
      .returning();
    return NextResponse.json({ member });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const { workspaceId } = await context.params;
  const wsId = Number(workspaceId);
  const body = await req.json();

  if (body.action === "updateSettings") {
    const [existing] = await db
      .select()
      .from(workspaceSettings)
      .where(eq(workspaceSettings.workspaceId, wsId))
      .limit(1);

    const payload = {
      presenceVisible:
        typeof body.presenceVisible === "boolean"
          ? body.presenceVisible
          : (existing?.presenceVisible ?? true),
      quietHours:
        typeof body.quietHours === "string"
          ? body.quietHours
          : (existing?.quietHours ?? "22:00 - 07:00"),
      defaultModel:
        typeof body.defaultModel === "string"
          ? body.defaultModel
          : (existing?.defaultModel ?? "Claude 5.1"),
      agentInstructions:
        typeof body.agentInstructions === "string"
          ? body.agentInstructions
          : (existing?.agentInstructions ?? ""),
      connections: Array.isArray(body.connections)
        ? body.connections
        : (existing?.connections ?? []),
      triggers: Array.isArray(body.triggers) ? body.triggers : (existing?.triggers ?? []),
      updatedAt: new Date(),
    };

    if (existing) {
      const [updated] = await db
        .update(workspaceSettings)
        .set(payload)
        .where(eq(workspaceSettings.id, existing.id))
        .returning();
      return NextResponse.json({ settings: updated });
    } else {
      const [created] = await db
        .insert(workspaceSettings)
        .values({ workspaceId: wsId, ...payload })
        .returning();
      return NextResponse.json({ settings: created });
    }
  }

  if (body.action === "updateProject") {
    const projectId = Number(body.projectId);
    const updates: Partial<{
      status: string;
      archived: boolean;
      name: string;
      updatedAt: Date;
    }> = { updatedAt: new Date() };
    if (typeof body.status === "string") updates.status = body.status;
    if (typeof body.archived === "boolean") updates.archived = body.archived;
    if (typeof body.name === "string") updates.name = body.name;

    const [updated] = await db
      .update(projects)
      .set(updates)
      .where(eq(projects.id, projectId))
      .returning();
    return NextResponse.json({ project: updated });
  }

  return NextResponse.json({ error: "Unknown patch action" }, { status: 400 });
}
