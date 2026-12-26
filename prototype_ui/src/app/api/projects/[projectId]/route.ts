import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  workspaces,
  projects,
  artifacts,
  entities,
  researchSessions,
  ideas,
  roadmapItems,
  tasks,
  graphNodes,
  graphEdges,
  approvals,
  comments,
  reviews,
  shareLinks,
  teams,
  teamMembers,
  chatThreads,
  chatMessages,
  activityLogs,
  workspaceSettings,
} from "@/db/schema";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";

export async function GET(req: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  await ensureSeeded();
  const { projectId } = await context.params;
  const pId = Number(projectId);
  const wsParam = req.nextUrl.searchParams.get("workspaceId");

  if (!pId) {
    return NextResponse.json({ error: "Invalid project ID" }, { status: 400 });
  }

  const [project] = await db.select().from(projects).where(eq(projects.id, pId)).limit(1);

  if (!project || (wsParam && project.workspaceId !== Number(wsParam))) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, project.workspaceId))
    .limit(1);

  const allWorkspaces = await db.select().from(workspaces).orderBy(asc(workspaces.id));

  const workspaceProjects = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, project.workspaceId))
    .orderBy(asc(projects.id));

  const [
    artifactList,
    entityList,
    researchList,
    ideaList,
    roadmapList,
    taskList,
    nodeList,
    edgeList,
    approvalList,
    commentList,
    reviewList,
    shareList,
    threadList,
    logList,
    teamList,
    settingsList,
  ] = await Promise.all([
    db.select().from(artifacts).where(eq(artifacts.projectId, pId)).orderBy(asc(artifacts.id)),
    db.select().from(entities).where(eq(entities.projectId, pId)).orderBy(asc(entities.id)),
    db
      .select()
      .from(researchSessions)
      .where(eq(researchSessions.projectId, pId))
      .orderBy(desc(researchSessions.id)),
    db.select().from(ideas).where(eq(ideas.projectId, pId)).orderBy(desc(ideas.id)),
    db
      .select()
      .from(roadmapItems)
      .where(eq(roadmapItems.projectId, pId))
      .orderBy(asc(roadmapItems.id)),
    db.select().from(tasks).where(eq(tasks.projectId, pId)).orderBy(asc(tasks.id)),
    db.select().from(graphNodes).where(eq(graphNodes.projectId, pId)).orderBy(asc(graphNodes.id)),
    db.select().from(graphEdges).where(eq(graphEdges.projectId, pId)).orderBy(asc(graphEdges.id)),
    db.select().from(approvals).where(eq(approvals.projectId, pId)).orderBy(desc(approvals.id)),
    db.select().from(comments).where(eq(comments.projectId, pId)).orderBy(asc(comments.id)),
    db.select().from(reviews).where(eq(reviews.projectId, pId)).orderBy(desc(reviews.id)),
    db.select().from(shareLinks).where(eq(shareLinks.projectId, pId)).orderBy(desc(shareLinks.id)),
    db
      .select()
      .from(chatThreads)
      .where(eq(chatThreads.projectId, pId))
      .orderBy(desc(chatThreads.id)),
    db
      .select()
      .from(activityLogs)
      .where(eq(activityLogs.projectId, pId))
      .orderBy(desc(activityLogs.id)),
    db
      .select()
      .from(teams)
      .where(eq(teams.workspaceId, project.workspaceId))
      .orderBy(asc(teams.id)),
    db
      .select()
      .from(workspaceSettings)
      .where(eq(workspaceSettings.workspaceId, project.workspaceId))
      .limit(1),
  ]);

  const threadIds = threadList.map((t) => t.id);
  const messageList =
    threadIds.length > 0
      ? await db
          .select()
          .from(chatMessages)
          .where(inArray(chatMessages.threadId, threadIds))
          .orderBy(asc(chatMessages.id))
      : [];

  const teamIds = teamList.map((t) => t.id);
  const memberList =
    teamIds.length > 0
      ? await db.select().from(teamMembers).where(inArray(teamMembers.teamId, teamIds))
      : [];

  return NextResponse.json({
    workspace,
    workspaces: allWorkspaces,
    workspaceProjects,
    project,
    artifacts: artifactList,
    entities: entityList,
    researchSessions: researchList,
    ideas: ideaList,
    roadmapItems: roadmapList,
    tasks: taskList,
    graphNodes: nodeList,
    graphEdges: edgeList,
    approvals: approvalList,
    comments: commentList,
    reviews: reviewList,
    shareLinks: shareList,
    chatThreads: threadList.map((t) => ({
      ...t,
      messages: messageList.filter((m) => m.threadId === t.id),
    })),
    activityLogs: logList,
    teams: teamList.map((t) => ({
      ...t,
      members: memberList.filter((m) => m.teamId === t.id),
    })),
    settings: settingsList[0] ?? null,
  });
}

export async function POST(req: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await context.params;
  const pId = Number(projectId);
  const body = await req.json();
  const action = String(body.action ?? "");

  const logActivity = async (kind: string, actor: string, summary: string, detail = "") => {
    await db.insert(activityLogs).values({
      projectId: pId,
      kind,
      actor,
      action: summary,
      detail,
      status: "COMPLETED",
    });
  };

  // --- ARTIFACTS ---
  if (action === "createArtifact") {
    const type = String(body.type ?? "DOCUMENT");
    const section = String(
      body.section ?? (type === "CANVAS" || type === "DIAGRAM" ? "Canvas" : "Documents"),
    );
    const title = String(body.title ?? "Untitled Artifact").trim() || "Untitled Artifact";
    const defaultCanvas =
      type === "CANVAS" || type === "DIAGRAM"
        ? {
            nodes: [
              {
                id: "n-1",
                type: "card",
                label: title,
                subtitle: "Initial Node",
                x: 140,
                y: 120,
                color: "#EDE9FE",
              },
              {
                id: "n-2",
                type: "card",
                label: "Outcome Target",
                subtitle: "Linked Metric",
                x: 420,
                y: 120,
                color: "#DCFCE7",
              },
            ],
            edges: [{ id: "e-1", from: "n-1", to: "n-2", label: "Impacts" }],
          }
        : null;

    const [created] = await db
      .insert(artifacts)
      .values({
        projectId: pId,
        type,
        section,
        title,
        content: String(
          body.content ?? `# ${title}\n\nStart drafting product specifications or insights here...`,
        ),
        canvasData: (body.canvasData as Record<string, unknown>) ?? defaultCanvas,
        authorName: String(body.authorName ?? "Allison Lipshutz"),
      })
      .returning();
    await logActivity(
      "ACTIVITY",
      "Allison Lipshutz",
      `Created ${type.toLowerCase()} "${title}"`,
      section,
    );
    return NextResponse.json({ artifact: created });
  }

  if (action === "updateArtifact") {
    const id = Number(body.id);
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof body.title === "string") updates.title = body.title;
    if (typeof body.content === "string") updates.content = body.content;
    if (body.canvasData !== undefined) updates.canvasData = body.canvasData;
    if (typeof body.archived === "boolean") updates.archived = body.archived;
    if (typeof body.favorited === "boolean") updates.favorited = body.favorited;

    const [updated] = await db
      .update(artifacts)
      .set(updates)
      .where(eq(artifacts.id, id))
      .returning();
    return NextResponse.json({ artifact: updated });
  }

  if (action === "duplicateArtifact") {
    const id = Number(body.id);
    const [src] = await db.select().from(artifacts).where(eq(artifacts.id, id)).limit(1);
    if (!src) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const [copy] = await db
      .insert(artifacts)
      .values({
        projectId: pId,
        type: src.type,
        section: src.section,
        title: `${src.title} (Copy)`,
        content: src.content,
        canvasData: src.canvasData,
        authorName: src.authorName,
      })
      .returning();
    return NextResponse.json({ artifact: copy });
  }

  // --- ENTITIES (Product Brain) ---
  if (action === "createEntity") {
    const [created] = await db
      .insert(entities)
      .values({
        projectId: pId,
        kind: String(body.kind ?? "REQUIREMENT"),
        title: String(body.title ?? "Untitled Entity"),
        body: String(body.body ?? ""),
        status: String(body.status ?? "ACTIVE"),
        priority: String(body.priority ?? "P1"),
        owner: String(body.owner ?? "Allison Lipshutz"),
      })
      .returning();
    await logActivity("ACTIVITY", "Allison Lipshutz", `Added ${created.kind} "${created.title}"`);
    return NextResponse.json({ entity: created });
  }

  if (action === "updateEntity") {
    const id = Number(body.id);
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof body.title === "string") updates.title = body.title;
    if (typeof body.body === "string") updates.body = body.body;
    if (typeof body.status === "string") updates.status = body.status;
    if (typeof body.priority === "string") updates.priority = body.priority;
    if (typeof body.archived === "boolean") updates.archived = body.archived;

    const [updated] = await db.update(entities).set(updates).where(eq(entities.id, id)).returning();
    return NextResponse.json({ entity: updated });
  }

  // --- RESEARCH ---
  if (action === "createResearch") {
    const [created] = await db
      .insert(researchSessions)
      .values({
        projectId: pId,
        title: String(body.title ?? "New Investigation"),
        question: String(body.question ?? "What user friction blocks adoption?"),
        capability: String(body.capability ?? "Deep Synthesis"),
        geoScope: String(body.geoScope ?? "Global"),
        industryScope: String(body.industryScope ?? "B2B SaaS"),
        timeScope: String(body.timeScope ?? "2026"),
        boundaries: String(body.boundaries ?? "Mid-market & Enterprise"),
        sources: [],
        findings: [],
      })
      .returning();
    await logActivity("AGENT", "Research Agent", `Started investigation "${created.title}"`);
    return NextResponse.json({ researchSession: created });
  }

  if (action === "addResearchSource") {
    const sessionId = Number(body.sessionId);
    const [session] = await db
      .select()
      .from(researchSessions)
      .where(eq(researchSessions.id, sessionId))
      .limit(1);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const newSource = {
      id: `src-${Date.now()}`,
      title: String(body.title ?? body.url ?? "Captured Source"),
      url: String(body.url ?? "https://example.com"),
      publisher: String(body.publisher ?? "Web Capture"),
      trust: (body.trust as "HIGH" | "MEDIUM" | "LOW") ?? "HIGH",
      kind: String(body.kind ?? "Article"),
      excerpt: String(
        body.excerpt ??
          "Captured source evidence for product synthesis and requirements grounding.",
      ),
    };
    const [updated] = await db
      .update(researchSessions)
      .set({ sources: [...(session.sources ?? []), newSource] })
      .where(eq(researchSessions.id, sessionId))
      .returning();
    return NextResponse.json({ researchSession: updated });
  }

  // --- IDEATION ---
  if (action === "createIdea") {
    const [created] = await db
      .insert(ideas)
      .values({
        projectId: pId,
        title: String(body.title ?? "Untitled Idea"),
        description: String(body.description ?? ""),
        problemArea: String(body.problemArea ?? "Product Discovery"),
        audience: String(body.audience ?? "Product Managers"),
        constraints: Array.isArray(body.constraints) ? body.constraints : ["Shippable in 1 sprint"],
        clarifications: [],
        concepts: [
          {
            id: `c-${Date.now()}`,
            name: "AI-First Concept Alpha",
            impact: 88,
            effort: 42,
            summary: "Lightweight autonomous workflow integrated into the command palette.",
          },
        ],
        score: 85,
      })
      .returning();
    return NextResponse.json({ idea: created });
  }

  if (action === "clarifyIdea") {
    const ideaId = Number(body.ideaId);
    const [idea] = await db.select().from(ideas).where(eq(ideas.id, ideaId)).limit(1);
    if (!idea) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const nextClarifications = [
      ...(idea.clarifications ?? []),
      {
        question: String(body.question ?? "What is the primary activation metric?"),
        answer: String(body.answer ?? "Time-to-first-approved-spec under 10 minutes."),
      },
    ];
    const [updated] = await db
      .update(ideas)
      .set({ clarifications: nextClarifications, score: Math.min(99, idea.score + 4) })
      .where(eq(ideas.id, ideaId))
      .returning();
    return NextResponse.json({ idea: updated });
  }

  // --- ROADMAPS ---
  if (action === "createRoadmapItem") {
    const [created] = await db
      .insert(roadmapItems)
      .values({
        projectId: pId,
        roadmapTitle: String(body.roadmapTitle ?? "2026 Framelyt Platform Roadmap"),
        title: String(body.title ?? "New Initiative"),
        itemType: String(body.itemType ?? "INITIATIVE"),
        status: String(body.status ?? "PLANNED"),
        priority: String(body.priority ?? "P1"),
        quarter: String(body.quarter ?? "Q3 2026"),
        progress: Number(body.progress ?? 15),
        owner: String(body.owner ?? "Allison Lipshutz"),
      })
      .returning();
    return NextResponse.json({ roadmapItem: created });
  }

  if (action === "updateRoadmapItem") {
    const id = Number(body.id);
    const updates: Record<string, unknown> = {};
    if (typeof body.status === "string") updates.status = body.status;
    if (typeof body.priority === "string") updates.priority = body.priority;
    if (typeof body.quarter === "string") updates.quarter = body.quarter;
    if (typeof body.progress === "number") updates.progress = body.progress;
    const [updated] = await db
      .update(roadmapItems)
      .set(updates)
      .where(eq(roadmapItems.id, id))
      .returning();
    return NextResponse.json({ roadmapItem: updated });
  }

  // --- TASKS (with OCC version check) ---
  if (action === "createTask") {
    const [created] = await db
      .insert(tasks)
      .values({
        projectId: pId,
        sprint: String(body.sprint ?? "Sprint 14 — AI Orchestration"),
        title: String(body.title ?? "New Engineering Task"),
        description: String(body.description ?? ""),
        status: String(body.status ?? "TODO"),
        priority: String(body.priority ?? "MEDIUM"),
        assignee: String(body.assignee ?? "Marcus Vance"),
        version: 1,
      })
      .returning();
    await logActivity("ACTIVITY", "Allison Lipshutz", `Created task "${created.title}"`);
    return NextResponse.json({ task: created });
  }

  if (action === "updateTask") {
    const id = Number(body.id);
    const expectedVersion = body.version !== undefined ? Number(body.version) : undefined;
    const [existing] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
    if (!existing) return NextResponse.json({ error: "Task not found" }, { status: 404 });

    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      return NextResponse.json(
        {
          error: "OCC_CONFLICT",
          message: `Conflict detected: task version is v${existing.version}, expected v${expectedVersion}.`,
          serverTask: existing,
        },
        { status: 409 },
      );
    }

    const [updated] = await db
      .update(tasks)
      .set({
        status: typeof body.status === "string" ? body.status : existing.status,
        priority: typeof body.priority === "string" ? body.priority : existing.priority,
        title: typeof body.title === "string" ? body.title : existing.title,
        description: typeof body.description === "string" ? body.description : existing.description,
        assignee: typeof body.assignee === "string" ? body.assignee : existing.assignee,
        version: existing.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, id))
      .returning();
    return NextResponse.json({ task: updated });
  }

  // --- GRAPH ---
  if (action === "addGraphNode") {
    const key = String(body.nodeKey ?? `NOD-${Math.floor(Math.random() * 90 + 10)}`);
    const [created] = await db
      .insert(graphNodes)
      .values({
        projectId: pId,
        nodeKey: key,
        kind: String(body.kind ?? "FEATURE"),
        label: String(body.label ?? "New Graph Node"),
        summary: String(body.summary ?? "Added via Impact Graph Studio"),
        x: Number(body.x ?? 380),
        y: Number(body.y ?? 260),
        impactScore: Number(body.impactScore ?? 85),
      })
      .returning();
    if (body.connectFromKey) {
      await db.insert(graphEdges).values({
        projectId: pId,
        sourceKey: String(body.connectFromKey),
        targetKey: key,
        relation: "DRIVES",
      });
    }
    return NextResponse.json({ graphNode: created });
  }

  // --- APPROVALS ---
  if (action === "actApproval") {
    const id = Number(body.id);
    const status = String(body.status ?? "APPROVED");
    const decisionNote = String(body.decisionNote ?? "");
    const [updated] = await db
      .update(approvals)
      .set({ status, decisionNote, updatedAt: new Date() })
      .where(eq(approvals.id, id))
      .returning();
    await logActivity(
      "AGENT",
      "Allison Lipshutz",
      `Marked approval #${id} as ${status}`,
      decisionNote,
    );
    return NextResponse.json({ approval: updated });
  }

  if (action === "createApproval") {
    const [created] = await db
      .insert(approvals)
      .values({
        projectId: pId,
        title: String(body.title ?? "Agent Plan Approval"),
        kind: String(body.kind ?? "AGENT_PLAN"),
        requestedBy: String(body.requestedBy ?? "Teton Copilot"),
        note: String(body.note ?? ""),
        status: "PENDING",
      })
      .returning();
    return NextResponse.json({ approval: created });
  }

  // --- COMMENTS & REVIEWS & SHARES ---
  if (action === "addComment") {
    const [created] = await db
      .insert(comments)
      .values({
        projectId: pId,
        targetType: String(body.targetType ?? "artifact"),
        targetId: String(body.targetId ?? "1"),
        authorName: String(body.authorName ?? "Allison Lipshutz"),
        body: String(body.body ?? ""),
        parentId: body.parentId ? Number(body.parentId) : null,
      })
      .returning();
    return NextResponse.json({ comment: created });
  }

  if (action === "resolveComment") {
    const id = Number(body.id);
    const [updated] = await db
      .update(comments)
      .set({ resolved: Boolean(body.resolved ?? true) })
      .where(eq(comments.id, id))
      .returning();
    return NextResponse.json({ comment: updated });
  }

  if (action === "createReview") {
    const [created] = await db
      .insert(reviews)
      .values({
        projectId: pId,
        targetType: String(body.targetType ?? "artifact"),
        targetId: String(body.targetId ?? "1"),
        title: String(body.title ?? "Spec Review"),
        reviewerName: String(body.reviewerName ?? "Marcus Vance"),
        status: "OPEN",
      })
      .returning();
    return NextResponse.json({ review: created });
  }

  if (action === "actReview") {
    const id = Number(body.id);
    const [updated] = await db
      .update(reviews)
      .set({ status: String(body.status ?? "APPROVED") })
      .where(eq(reviews.id, id))
      .returning();
    return NextResponse.json({ review: updated });
  }

  if (action === "createShareLink") {
    const token = crypto.randomBytes(10).toString("hex");
    const [created] = await db
      .insert(shareLinks)
      .values({
        projectId: pId,
        token,
        targetType: String(body.targetType ?? "artifact"),
        targetId: String(body.targetId ?? "1"),
        title: String(body.title ?? "Shared Resource"),
        access: "READ_ONLY",
        revoked: false,
      })
      .returning();
    return NextResponse.json({ shareLink: created });
  }

  if (action === "revokeShareLink") {
    const id = Number(body.id);
    const [updated] = await db
      .update(shareLinks)
      .set({ revoked: true })
      .where(eq(shareLinks.id, id))
      .returning();
    return NextResponse.json({ shareLink: updated });
  }

  // --- AI CHAT & AGENT EXECUTION ---
  if (action === "createChatThread") {
    const [created] = await db
      .insert(chatThreads)
      .values({
        projectId: pId,
        title: String(body.title ?? "New Copilot Session"),
        model: String(body.model ?? "Claude 5.1"),
      })
      .returning();
    return NextResponse.json({ thread: { ...created, messages: [] } });
  }

  if (action === "sendChatMessage") {
    let threadId = Number(body.threadId);
    const prompt = String(body.content ?? "").trim();
    const model = String(body.model ?? "Claude 5.1");

    if (!threadId) {
      const [newThread] = await db
        .insert(chatThreads)
        .values({
          projectId: pId,
          title: prompt.slice(0, 42) || "Agent Session",
          model,
        })
        .returning();
      threadId = newThread.id;
    }

    const [userMsg] = await db
      .insert(chatMessages)
      .values({
        threadId,
        role: "user",
        content: prompt,
      })
      .returning();

    // Build context-grounded PM assistant response from real DB entities
    const [projEntities, projTasks, projApprovals] = await Promise.all([
      db.select().from(entities).where(eq(entities.projectId, pId)),
      db.select().from(tasks).where(eq(tasks.projectId, pId)),
      db.select().from(approvals).where(eq(approvals.projectId, pId)),
    ]);

    const pendingCount = projApprovals.filter((a) => a.status === "PENDING").length;
    const reqCount = projEntities.filter((e) => e.kind === "REQUIREMENT").length;
    const doneTasks = projTasks.filter((t) => t.status === "DONE").length;

    let replyText = `Using **${model}** across **${projEntities.length} Product Brain entities** (${reqCount} requirements) and **${projTasks.length} sprint tasks** (${doneTasks} completed):\n\n`;

    const lower = prompt.toLowerCase();
    if (lower.includes("prd") || lower.includes("spec") || lower.includes("doc")) {
      replyText += `I drafted a structured specification outline grounded in your verified insights (\`INS-44\`). You can open it in the **Documents** studio or approve the generated execution tasks below.`;
    } else if (lower.includes("roadmap") || lower.includes("risk") || lower.includes("graph")) {
      replyText += `Simulated downstream ripple effects on your **Impact Graph**: prioritizing \`REQ-101\` accelerates \`MTR-01\` (Spec Handoff < 15m) by an estimated 24%. Currently **${pendingCount} approval(s)** await review.`;
    } else {
      replyText += `Analyzed **"${prompt}"** against your workspace context. Recommended next step: align \`REQ-102\` approval card with Sprint 14 capacity and verify Figma design tokens.`;
    }

    const [assistantMsg] = await db
      .insert(chatMessages)
      .values({
        threadId,
        role: "assistant",
        content: replyText,
        cardData: {
          type: "PLAN_CARD",
          title: "Agent Action Plan",
          model,
          steps: [
            "Bind response to Product Brain context pack",
            `Verify ${reqCount} active requirements & ${pendingCount} pending approvals`,
            "Ready to generate artifact or decompose into Sprint tasks",
          ],
        },
      })
      .returning();

    await logActivity("AGENT", `Teton Copilot (${model})`, `Responded to "${prompt.slice(0, 48)}"`);

    return NextResponse.json({
      threadId,
      messages: [userMsg, assistantMsg],
    });
  }

  return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
}
