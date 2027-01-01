import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";

// Repeatable seed (1.5.5, set extended in 3.1.12): upsert by stable keys,
// so re-runs create no duplicates. StudyLoop set is for a local manual
// demo. The demo user also gets a static LOCAL-DEV-ONLY login (below) so
// `pnpm dev` always has a ready account; never reuse it outside local dev.
// Override with SEED_DEMO_PASSWORD. The E2E integration test builds its
// own StudyLoop copy with a fresh account and the same names and shape.
const prisma = new PrismaClient();

const DEMO_EMAIL = "demo@framelyt.local";
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "DemoPass123!";

const RESEARCH_TEXT =
  "Interview with students at Northgate College. Students said they forget assignment deadlines. " +
  "A first ranking idea: remind students about due dates on the home screen.";

function chunkId(projectId: string, index: number, text: string): string {
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 32);
  return `seed-${projectId}-${index}-${hash}`;
}

async function main(): Promise<void> {
  const demoUser = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {},
    create: {
      name: "Demo User",
      email: DEMO_EMAIL,
      emailVerified: true,
    },
  });

  // Static local-dev credential for the demo user (Better Auth credential
  // account shape: providerId "credential", accountId = userId). Reset on
  // every seed run so the known local password always works after `pnpm dev`.
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const existingAccount = await prisma.account.findFirst({
    where: { userId: demoUser.id, providerId: "credential" },
    select: { id: true },
  });
  if (existingAccount) {
    await prisma.account.update({
      where: { id: existingAccount.id },
      data: { password: passwordHash },
    });
  } else {
    await prisma.account.create({
      data: {
        userId: demoUser.id,
        providerId: "credential",
        accountId: demoUser.id,
        password: passwordHash,
      },
    });
  }

  const demoWorkspace = await prisma.workspace.upsert({
    where: { id: "demo-workspace" },
    update: {},
    create: { id: "demo-workspace", name: "Demo Workspace" },
  });

  await prisma.membership.upsert({
    where: { userId_workspaceId: { userId: demoUser.id, workspaceId: demoWorkspace.id } },
    update: {},
    create: { userId: demoUser.id, workspaceId: demoWorkspace.id, role: "owner" },
  });

  const demoProject = await prisma.project.upsert({
    where: { id: "demo-project" },
    update: {},
    create: {
      id: "demo-project",
      name: "Demo Project",
      description: "Seeded demo project (Phase 1.5).",
      status: "ACTIVE",
      ownerId: demoUser.id,
      workspaceId: demoWorkspace.id,
    },
  });

  // 3.1.12: StudyLoop set. Project "StudyLoop" in the demo workspace.
  const project = await prisma.project.upsert({
    where: { id: "studyloop-project" },
    update: {},
    create: {
      id: "studyloop-project",
      name: "StudyLoop",
      description: "Student productivity app. Team of five with no full-time PM.",
      status: "ACTIVE",
      ownerId: demoUser.id,
      workspaceId: demoWorkspace.id,
    },
  });

  // Nested revision creates duplicate on re-run, so find first, create once.
  async function ensureArtifact(id: string, title: string, content: string): Promise<void> {
    const existing = await prisma.artifact.findUnique({ where: { id } });
    if (existing) return;
    await prisma.artifact.create({
      data: {
        id,
        projectId: project.id,
        type: "DOCUMENT",
        title,
        status: "DRAFT",
        createdBy: demoUser.id,
        updatedBy: demoUser.id,
        revisions: {
          create: { version: 1, contentFormat: "TEXT", content, createdBy: demoUser.id },
        },
      },
    });
  }
  await ensureArtifact(
    "studyloop-research-artifact",
    "Research notes: students forget due dates",
    RESEARCH_TEXT,
  );
  await ensureArtifact(
    "studyloop-spec-artifact",
    "StudyLoop spec",
    "StudyLoop spec v1. Remind students about due dates.",
  );

  await prisma.productEntity.upsert({
    where: { id: "studyloop-source" },
    update: {},
    create: {
      id: "studyloop-source",
      workspaceId: demoWorkspace.id,
      projectId: project.id,
      type: "SOURCE",
      title: "Student interviews at Northgate College",
      payloadJson: JSON.stringify({ summary: "Students forget due dates." }),
      createdBy: demoUser.id,
      updatedBy: demoUser.id,
    },
  });

  await prisma.productEntity.upsert({
    where: { id: "studyloop-requirement" },
    update: {},
    create: {
      id: "studyloop-requirement",
      workspaceId: demoWorkspace.id,
      projectId: project.id,
      type: "REQUIREMENT",
      title: "Remind students about due dates",
      payloadJson: JSON.stringify({ statement: "The app reminds students about due dates." }),
      createdBy: demoUser.id,
      updatedBy: demoUser.id,
    },
  });

  const text = RESEARCH_TEXT;
  await prisma.knowledgeChunk.upsert({
    where: { id: chunkId(project.id, 0, text) },
    update: {},
    create: {
      id: chunkId(project.id, 0, text),
      projectId: project.id,
      sourceKind: "TEXT",
      sourceTitle: "StudyLoop research notes",
      sourceVersion: 1,
      chunkIndex: 0,
      startOffset: 0,
      endOffset: text.length,
      contentHash: createHash("sha256").update(text).digest("hex"),
      text,
      createdBy: demoUser.id,
    },
  });

  console.log(
    `Seed done. User ${demoUser.id}, workspace ${demoWorkspace.id}, project ${demoProject.id}, StudyLoop ${project.id}`,
  );
  console.log(`Demo login (local dev only): ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
