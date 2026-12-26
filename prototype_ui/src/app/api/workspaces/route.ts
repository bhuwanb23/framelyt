import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { workspaces, projects, workspaceSettings } from "@/db/schema";
import { ensureSeeded } from "@/lib/seed";
import { asc, eq } from "drizzle-orm";

export async function GET() {
  await ensureSeeded();
  const wsList = await db.select().from(workspaces).orderBy(asc(workspaces.id));

  const projList = await db.select().from(projects).orderBy(asc(projects.id));

  const enriched = wsList.map((w) => ({
    ...w,
    projects: projList.filter((p) => p.workspaceId === w.id),
  }));

  return NextResponse.json({ workspaces: enriched });
}

export async function POST(req: NextRequest) {
  await ensureSeeded();
  const body = await req.json();
  const name = String(body.name ?? "").trim();
  const description = String(body.description ?? "").trim();

  if (!name) {
    return NextResponse.json({ error: "Workspace name is required" }, { status: 400 });
  }

  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") +
    "-" +
    Math.floor(Math.random() * 900 + 100);

  const [created] = await db
    .insert(workspaces)
    .values({
      name,
      slug,
      description: description || "AI-powered Product Management workspace.",
    })
    .returning();

  // Create default starter project & settings
  const [starterProject] = await db
    .insert(projects)
    .values({
      workspaceId: created.id,
      name: `${name} Core`,
      key: name.slice(0, 3).toUpperCase() || "FRM",
      description: "Initial product workspace & knowledge graph.",
      status: "ACTIVE",
    })
    .returning();

  await db.insert(workspaceSettings).values({
    workspaceId: created.id,
    connections: [
      { id: "c1", name: "Slack", category: "Messaging", connected: true, status: "Active" },
      { id: "c2", name: "Figma", category: "Design", connected: true, status: "Active" },
      {
        id: "c3",
        name: "Linear",
        category: "Engineering",
        connected: false,
        status: "Not connected",
      },
    ],
    triggers: [
      { id: "t1", title: "Daily morning brief", schedule: "09:00, Mon-Fri", enabled: true },
    ],
  });

  return NextResponse.json({
    workspace: { ...created, projects: [starterProject] },
  });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const id = Number(body.id);
  if (!id) {
    return NextResponse.json({ error: "Invalid workspace id" }, { status: 400 });
  }

  const updates: Partial<{
    name: string;
    description: string;
    archived: boolean;
    updatedAt: Date;
  }> = { updatedAt: new Date() };

  if (typeof body.name === "string" && body.name.trim()) {
    updates.name = body.name.trim();
  }
  if (typeof body.description === "string") {
    updates.description = body.description;
  }
  if (typeof body.archived === "boolean") {
    updates.archived = body.archived;
  }

  const [updated] = await db
    .update(workspaces)
    .set(updates)
    .where(eq(workspaces.id, id))
    .returning();

  return NextResponse.json({ workspace: updated });
}
