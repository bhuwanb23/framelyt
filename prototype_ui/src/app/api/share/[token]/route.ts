import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { shareLinks, artifacts, entities, projects } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";

export async function GET(_req: NextRequest, context: { params: Promise<{ token: string }> }) {
  await ensureSeeded();
  const { token } = await context.params;

  const [link] = await db.select().from(shareLinks).where(eq(shareLinks.token, token)).limit(1);

  if (!link || link.revoked) {
    return NextResponse.json({ available: false, error: "Link unavailable" }, { status: 404 });
  }

  let content = "";
  let kindLabel = link.targetType.toUpperCase();
  let title = link.title;

  if (link.targetType === "artifact") {
    const [art] = await db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, Number(link.targetId)))
      .limit(1);
    if (art) {
      title = art.title;
      content = art.content;
      kindLabel = art.type;
    }
  } else if (link.targetType === "entity") {
    const [ent] = await db
      .select()
      .from(entities)
      .where(eq(entities.id, Number(link.targetId)))
      .limit(1);
    if (ent) {
      title = ent.title;
      content = ent.body;
      kindLabel = ent.kind;
    }
  } else if (link.targetType === "project") {
    const [proj] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, Number(link.targetId)))
      .limit(1);
    if (proj) {
      title = proj.name;
      content = proj.description ?? "";
      kindLabel = "PROJECT";
    }
  }

  return NextResponse.json({
    available: true,
    share: {
      title,
      kind: kindLabel,
      access: link.access,
      createdBy: link.createdBy,
      createdAt: link.createdAt,
      content,
    },
  });
}
