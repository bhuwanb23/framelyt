import { PrismaClient } from "@prisma/client";

// Repeatable seed (1.5.5): upsert by stable keys, so re-runs create no duplicates.
const prisma = new PrismaClient();

async function main(): Promise<void> {
  const demoUser = await prisma.user.upsert({
    where: { email: "demo@framelyt.local" },
    update: {},
    create: {
      name: "Demo User",
      email: "demo@framelyt.local",
      emailVerified: true,
    },
  });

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

  console.log(
    `Seed done. User ${demoUser.id}, workspace ${demoWorkspace.id}, project ${demoProject.id}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
