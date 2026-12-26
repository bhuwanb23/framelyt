import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { projects, artifacts, entities } from "@/db/schema";
import { ensureSeeded } from "@/lib/seed";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();

  const [allProjects, allArtifacts, allEntities] = await Promise.all([
    db.select().from(projects),
    db.select().from(artifacts),
    db.select().from(entities),
  ]);

  const projectMap = new Map(allProjects.map((p) => [p.id, p]));

  if (!q) {
    return NextResponse.json({
      hits: [
        ...allArtifacts.slice(0, 6).map((a) => ({
          id: `artifact:${a.id}`,
          kind: "ARTIFACT",
          subType: a.type,
          title: a.title,
          snippet: a.content.slice(0, 140),
          projectId: a.projectId,
          workspaceId: projectMap.get(a.projectId)?.workspaceId ?? 1,
          projectName: projectMap.get(a.projectId)?.name ?? "Project",
          tabId: `artifact:${a.id}`,
        })),
        ...allEntities.slice(0, 6).map((e) => ({
          id: `entity:${e.id}`,
          kind: "ENTITY",
          subType: e.kind,
          title: e.title,
          snippet: e.body.slice(0, 140),
          projectId: e.projectId,
          workspaceId: projectMap.get(e.projectId)?.workspaceId ?? 1,
          projectName: projectMap.get(e.projectId)?.name ?? "Project",
          tabId: `entity:${e.id}`,
        })),
      ],
    });
  }

  const hits = [
    ...allProjects
      .filter(
        (p) => p.name.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q),
      )
      .map((p) => ({
        id: `project:${p.id}`,
        kind: "PROJECT",
        subType: p.status,
        title: p.name,
        snippet: p.description ?? "",
        projectId: p.id,
        workspaceId: p.workspaceId,
        projectName: p.name,
        tabId: "section:Overview",
      })),
    ...allArtifacts
      .filter((a) => a.title.toLowerCase().includes(q) || a.content.toLowerCase().includes(q))
      .map((a) => ({
        id: `artifact:${a.id}`,
        kind: "ARTIFACT",
        subType: a.type,
        title: a.title,
        snippet: a.content.slice(0, 180),
        projectId: a.projectId,
        workspaceId: projectMap.get(a.projectId)?.workspaceId ?? 1,
        projectName: projectMap.get(a.projectId)?.name ?? "Project",
        tabId: `artifact:${a.id}`,
      })),
    ...allEntities
      .filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.body.toLowerCase().includes(q) ||
          e.kind.toLowerCase().includes(q),
      )
      .map((e) => ({
        id: `entity:${e.id}`,
        kind: "ENTITY",
        subType: e.kind,
        title: e.title,
        snippet: e.body.slice(0, 180),
        projectId: e.projectId,
        workspaceId: projectMap.get(e.projectId)?.workspaceId ?? 1,
        projectName: projectMap.get(e.projectId)?.name ?? "Project",
        tabId: `entity:${e.id}`,
      })),
  ];

  return NextResponse.json({ hits });
}
