import { db } from "@/db";
import {
  users,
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
import { hashPassword } from "./auth";
import { count, eq } from "drizzle-orm";

export async function ensureSeeded() {
  const existing = await db.select({ total: count() }).from(workspaces);
  if ((existing[0]?.total ?? 0) > 0) {
    return;
  }

  let [demoUser] = await db
    .select()
    .from(users)
    .where(eq(users.email, "allison@framelyt.ai"))
    .limit(1);

  if (!demoUser) {
    [demoUser] = await db
      .insert(users)
      .values({
        name: "Allison Lipshutz",
        email: "allison@framelyt.ai",
        passwordHash: hashPassword("framelyt2026"),
        role: "VP of Product",
      })
      .returning();
  }

  const [ws1] = await db
    .insert(workspaces)
    .values({
      name: "Framelyt Core",
      slug: "framelyt-core",
      description:
        "Next-generation AI-native Product Management IDE & Autonomous Agent Operating System.",
      ownerId: demoUser.id,
    })
    .returning();

  const [ws2] = await db
    .insert(workspaces)
    .values({
      name: "NeuraSphere Growth",
      slug: "neurasphere-growth",
      description:
        "Self-serve onboarding, collaborative multiplayer canvases, and enterprise expansion.",
      ownerId: demoUser.id,
    })
    .returning();

  await db.insert(workspaceSettings).values([
    {
      workspaceId: ws1.id,
      presenceVisible: true,
      quietHours: "22:00 - 07:00",
      defaultModel: "Claude 5.1",
      agentInstructions:
        "Ground all requirement specs in verified user research, maintain strict scope boundaries, and check downstream metric impact before approving roadmap updates.",
      connections: [
        {
          id: "conn-1",
          name: "Higgsfield",
          category: "Media AI",
          connected: true,
          status: "Synced 2m ago",
        },
        {
          id: "conn-2",
          name: "Slack",
          category: "Messaging",
          connected: false,
          status: "Reconnect needed",
        },
        { id: "conn-3", name: "Gmail", category: "Email", connected: true, status: "Active" },
        { id: "conn-4", name: "Figma", category: "Design", connected: true, status: "Live tokens" },
        {
          id: "conn-5",
          name: "Linear",
          category: "Engineering",
          connected: true,
          status: "2-way sync",
        },
      ],
      triggers: [
        {
          id: "trg-1",
          title: "Daily pipeline & blocker digest",
          schedule: "09:30, Mon-Fri",
          enabled: true,
        },
        {
          id: "trg-2",
          title: "New customer interview transcript ingested",
          schedule: "On webhook",
          enabled: true,
        },
        {
          id: "trg-3",
          title: "Spec drift detection on PR merge",
          schedule: "Real-time",
          enabled: false,
        },
      ],
    },
    {
      workspaceId: ws2.id,
      presenceVisible: true,
      quietHours: "21:00 - 08:00",
      defaultModel: "GPT-5 Thinking",
      connections: [
        { id: "conn-6", name: "Figma", category: "Design", connected: true, status: "Active" },
        { id: "conn-7", name: "Slack", category: "Messaging", connected: true, status: "Active" },
      ],
      triggers: [
        {
          id: "trg-4",
          title: "Weekly activation funnel audit",
          schedule: "Monday 08:00",
          enabled: true,
        },
      ],
    },
  ]);

  const [proj1] = await db
    .insert(projects)
    .values({
      workspaceId: ws1.id,
      name: "Framelyt Studio v4",
      key: "FRM",
      description:
        "Unified IDE shell bridging product research, requirements, roadmaps, and execution agents.",
      status: "ACTIVE",
    })
    .returning();

  const [proj2] = await db
    .insert(projects)
    .values({
      workspaceId: ws1.id,
      name: "Autonomous Spec Copilot",
      key: "ASC",
      description:
        "Context-aware AI assistant turning discovery calls into traceable engineering specs.",
      status: "IN_REVIEW",
    })
    .returning();

  await db.insert(projects).values({
    workspaceId: ws2.id,
    name: "Multiplayer Canvas Launch",
    key: "MCL",
    description: "Real-time infinite product architecture board & diagramming engine.",
    status: "ACTIVE",
  });

  // Teams
  const [team1] = await db
    .insert(teams)
    .values({
      workspaceId: ws1.id,
      name: "Core Product Trio",
      description: "PM, Staff Design, and Tech Lead owning the Framelyt IDE experience.",
    })
    .returning();

  await db.insert(teamMembers).values([
    {
      teamId: team1.id,
      email: "allison@framelyt.ai",
      name: "Allison Lipshutz",
      role: "Owner",
      status: "ONLINE",
    },
    {
      teamId: team1.id,
      email: "marcus@framelyt.ai",
      name: "Marcus Vance",
      role: "Staff Engineer",
      status: "ONLINE",
    },
    {
      teamId: team1.id,
      email: "elena@framelyt.ai",
      name: "Elena Rostova",
      role: "Lead Designer",
      status: "IDLE",
    },
    {
      teamId: team1.id,
      email: "agent@framelyt.ai",
      name: "Teton Copilot",
      role: "AI Agent",
      status: "READY",
    },
  ]);

  // Artifacts across sections
  const [prdArtifact] = await db
    .insert(artifacts)
    .values([
      {
        projectId: proj1.id,
        type: "DOCUMENT",
        section: "Documents",
        title: "PRD: Autonomous Context Graph & Traceability",
        content: `# PRD: Autonomous Context Graph & Traceability

## 1. Executive Summary
Product teams waste ~11 hours/week reconciling customer insights, Notion PRDs, Figma mocks, and Linear tickets. Framelyt Studio v4 introduces a live, bidirectional **Product Brain & Impact Graph** that binds every requirement directly to source evidence and engineering tasks.

## 2. Core Objectives
- **Zero-Drift Specifications**: Detect whenever an engineering task or API schema diverges from an approved PRD.
- **Instant Impact Lens**: Simulate how delaying a P0 milestone shifts downstream activation metrics.
- **Multiplayer Review Inbox**: Allow cross-functional leads to approve, request changes, or comment inline with full audit trail.

## 3. Functional Requirements
1. **REQ-101**: Every requirement entity supports parent/child hierarchy, baseline snapshots, and conflict scanning.
2. **REQ-102**: AI Agent proposes sprint decomposition with human-in-the-loop approval cards before committing tasks.
3. **REQ-103**: Split-pane IDE tabs retain unsaved drafts across studio switches.

## 4. Success Metrics
- Time from Discovery Call → Approved Spec reduced by **62%**.
- Weekly active PM engagement > **84%** across enterprise workspaces.`,
        favorited: true,
        authorName: "Allison Lipshutz",
      },
      {
        projectId: proj1.id,
        type: "CANVAS",
        section: "Canvas",
        title: "Product Architecture & Agent Flow",
        content: "Interactive architecture diagram connecting Discovery -> Brain -> Execution.",
        canvasData: {
          nodes: [
            {
              id: "n1",
              type: "card",
              label: "Customer Signals",
              subtitle: "Calls, Slack, Tickets",
              x: 60,
              y: 90,
              color: "#EDE9FE",
            },
            {
              id: "n2",
              type: "card",
              label: "Product Brain",
              subtitle: "Entities & Evidence",
              x: 310,
              y: 90,
              color: "#E0F2FE",
            },
            {
              id: "n3",
              type: "card",
              label: "Spec Copilot",
              subtitle: "Claude 5.1 Agent",
              x: 560,
              y: 90,
              color: "#FCE7F3",
            },
            {
              id: "n4",
              type: "card",
              label: "Execution Sync",
              subtitle: "Linear & GitHub PRs",
              x: 310,
              y: 250,
              color: "#DCFCE7",
            },
          ],
          edges: [
            { id: "e1", from: "n1", to: "n2", label: "Synthesize" },
            { id: "e2", from: "n2", to: "n3", label: "Context Pack" },
            { id: "e3", from: "n3", to: "n4", label: "Decompose" },
          ],
        },
        favorited: true,
        authorName: "Elena Rostova",
      },
      {
        projectId: proj1.id,
        type: "DOCUMENT",
        section: "Strategy",
        title: "FY26 Enterprise AI Product Strategy Memo",
        content: `# FY26 Enterprise AI Product Strategy

## Strategic Thesis
The next era of product management tools is not another passive wiki—it is an **IDE with an active reasoning loop**. Just as Cursor transformed software engineering with codebase-wide context and inline agent edits, Framelyt unifies discovery, strategy, specs, and delivery.

## Strategic Pillars
1. **Unified Product Brain** — Single source of truth across Insights, Requirements, Decisions, and Metrics.
2. **Human-Governed Autonomy** — Agents draft plans, simulate impacts, and queue approval cards; humans stay in control.
3. **Multiplayer Clarity** — Live presence, threaded reviews, and zero-login public stakeholder shares.`,
        favorited: false,
        authorName: "Allison Lipshutz",
      },
      {
        projectId: proj1.id,
        type: "PRESENTATION",
        section: "Presentations",
        title: "Q2 Board Review — Framelyt Velocity & ARR",
        content: `# Slide 1: Framelyt Studio v4 Momentum\n- 3.4x faster spec-to-ship velocity\n- $4.2M Pipeline influenced by AI Context Graph\n\n# Slide 2: Top Customer Wins\n- Acme Cloud consolidated 4 PM tools into Framelyt\n- 94% weekly retention among Product Trios`,
        favorited: false,
        authorName: "Allison Lipshutz",
      },
      {
        projectId: proj1.id,
        type: "REPORT",
        section: "Analytics",
        title: "Activation & AI Copilot Adoption Report",
        content: `# AI Copilot Adoption Summary\n- Daily Active Agents: 1,840\n- Approval Acceptance Rate: 88.4%\n- Median Spec Creation Time: 6m 12s`,
        favorited: false,
        authorName: "Marcus Vance",
      },
    ])
    .returning();

  await db.insert(artifacts).values({
    projectId: proj2.id,
    type: "DOCUMENT",
    section: "Documents",
    title: "Spec: Inline Citation Engine for Discovery Calls",
    content:
      "# Inline Citation Engine\n\nAutomatically attaches timestamped customer quotes to every generated requirement.",
    authorName: "Allison Lipshutz",
  });

  // Entities
  await db.insert(entities).values([
    {
      projectId: proj1.id,
      kind: "REQUIREMENT",
      title: "REQ-101: Bidirectional Linear & GitHub Spec Sync",
      body: "Changes in engineering issue status automatically trigger stale-spec checks and notify the owning PM in the Review Inbox.",
      status: "APPROVED",
      priority: "P0",
      owner: "Marcus Vance",
    },
    {
      projectId: proj1.id,
      kind: "REQUIREMENT",
      title: "REQ-102: Human-in-the-loop Agent Approval Cards",
      body: "Autonomous agent proposals must render interactive approval cards with diff previews before modifying roadmap items or tasks.",
      status: "IN_REVIEW",
      priority: "P0",
      owner: "Allison Lipshutz",
    },
    {
      projectId: proj1.id,
      kind: "REQUIREMENT",
      title: "REQ-103: Multi-tab Split Pane Persistence",
      body: "Editor tabs stay mounted across section switches and support drag-reorder, pin, and side-by-side split view.",
      status: "APPROVED",
      priority: "P1",
      owner: "Elena Rostova",
    },
    {
      projectId: proj1.id,
      kind: "INSIGHT",
      title: "INS-44: Enterprise PMs lose 38% of context between discovery and sprint handoff",
      body: "Synthesized from 18 enterprise customer interviews (Q1 2026). Teams rely on manual copy-pasting between transcripts and Jira.",
      status: "VERIFIED",
      priority: "P0",
      owner: "Allison Lipshutz",
    },
    {
      projectId: proj1.id,
      kind: "DECISION",
      title: "DEC-19: Adopt Optimistic Concurrency Control (OCC) for Task Edits",
      body: "Prevent silent last-write-wins overwrites when AI agents and PMs edit the same task concurrently.",
      status: "ACCEPTED",
      priority: "P0",
      owner: "Marcus Vance",
    },
    {
      projectId: proj1.id,
      kind: "DECISION",
      title: "DEC-22: Daylight-First High-Craft Alabaster IDE Theme",
      body: "Shift primary canvas to calm alabaster daylight surfaces with optional dark mode toggle for long studio sessions.",
      status: "ACCEPTED",
      priority: "P1",
      owner: "Elena Rostova",
    },
    {
      projectId: proj1.id,
      kind: "METRIC",
      title: "MTR-01: Spec-to-Sprint Handoff Time",
      body: "Target: < 15 minutes (Currently 18m, down from 4.5 hours in v3).",
      status: "ON_TRACK",
      priority: "P0",
      owner: "Allison Lipshutz",
    },
    {
      projectId: proj1.id,
      kind: "METRIC",
      title: "MTR-02: Weekly Active Product Trios",
      body: "Target: 85% weekly active collaboration across PM, Design, and Eng leads (Currently 82.6%).",
      status: "ON_TRACK",
      priority: "P0",
      owner: "Allison Lipshutz",
    },
    {
      projectId: proj1.id,
      kind: "FEATURE",
      title: "FTR-08: Impact Graph Lens & Scenario Simulator",
      body: "Visual dependency graph allowing PMs to simulate scope cuts or slip impacts across quarters.",
      status: "IN_PROGRESS",
      priority: "P0",
      owner: "Marcus Vance",
    },
    {
      projectId: proj1.id,
      kind: "STRATEGY",
      title: "STR-01: AI-First Workflow Consolidation",
      body: "Replace fragmented PRD + Whiteboarding + Backlog tools with a unified context-aware IDE.",
      status: "ACTIVE",
      priority: "P0",
      owner: "Allison Lipshutz",
    },
  ]);

  // Research Sessions
  await db.insert(researchSessions).values([
    {
      projectId: proj1.id,
      title: "Enterprise PM Tooling Fragmentation Study",
      question:
        "Where do senior PMs experience the highest cognitive tax during quarterly planning?",
      capability: "Deep Synthesis & Competitive Benchmark",
      geoScope: "North America & EMEA",
      industryScope: "B2B SaaS & FinTech",
      timeScope: "Q1 2026",
      boundaries: "Product orgs with 25-500 engineers",
      sources: [
        {
          id: "src-1",
          title: "2026 State of Product Ops Benchmark",
          url: "https://research.framelyt.ai/product-ops-2026",
          publisher: "Product Ops Collective",
          trust: "HIGH",
          kind: "Industry Report",
          excerpt:
            "74% of product leaders cite disconnected docs and roadmaps as the #1 source of missed launch dates.",
        },
        {
          id: "src-2",
          title: "Enterprise Cohort Interview #14 (Acme Cloud)",
          url: "https://internal.framelyt.ai/calls/acme-14",
          publisher: "Customer Discovery",
          trust: "HIGH",
          kind: "Transcript",
          excerpt:
            "We need an AI that already knows our architecture decisions before drafting a new PRD.",
        },
        {
          id: "src-3",
          title: "Cursor-for-X UX Pattern Analysis",
          url: "https://design.framelyt.ai/ide-patterns",
          publisher: "Framelyt Design Lab",
          trust: "MEDIUM",
          kind: "UX Teardown",
          excerpt:
            "Persistent split-panes and command palettes reduce context switching latency by 48%.",
        },
      ],
      findings: [
        {
          id: "f-1",
          claim: "Teams using unified Product Brain ship specs 2.8x faster",
          confidence: 94,
          evidenceCount: 14,
        },
        {
          id: "f-2",
          claim: "Approval gates are mandatory for enterprise AI adoption",
          confidence: 91,
          evidenceCount: 11,
        },
      ],
    },
    {
      projectId: proj1.id,
      title: "AI Agent Trust & Governance Patterns",
      question: "What level of autonomy do PM leads trust for backlog prioritization?",
      capability: "Behavioral UX Research",
      geoScope: "Global",
      industryScope: "Enterprise Software",
      timeScope: "2026",
      boundaries: "Teams using autonomous coding/PM copilots",
      sources: [
        {
          id: "src-4",
          title: "Human-in-the-loop Guardrails Study",
          url: "https://ai.framelyt.ai/guardrails",
          publisher: "AI Safety UX Group",
          trust: "HIGH",
          kind: "Paper",
          excerpt:
            "Explicit diff previews increase user acceptance of AI plan mutations from 41% to 88%.",
        },
      ],
      findings: [
        {
          id: "f-3",
          claim: "Inline plan cards outperform silent background edits in user trust",
          confidence: 96,
          evidenceCount: 9,
        },
      ],
    },
  ]);

  // Ideas
  await db.insert(ideas).values([
    {
      projectId: proj1.id,
      title: "One-Click Call-to-PRD Synthesizer",
      description:
        "Drop a Zoom/Gong link or transcript into the command bar and automatically generate linked Insights, Requirements, and Figma prompts.",
      problemArea: "Discovery-to-Spec Lag",
      audience: "Principal & Group PMs",
      constraints: [
        "Must cite timestamps",
        "Zero hallucinated metrics",
        "Human approval before publish",
      ],
      clarifications: [
        {
          question: "Which call providers launch in v1?",
          answer: "Zoom, Gong, and raw VTT/Markdown upload.",
        },
        {
          question: "Should it auto-create Linear tickets?",
          answer: "Only after PM approves the generated plan card.",
        },
      ],
      concepts: [
        {
          id: "c1",
          name: "Inline Diff Generator",
          impact: 92,
          effort: 45,
          summary: "Generates side-by-side PRD diff with citation pills.",
        },
        {
          id: "c2",
          name: "Canvas Storyboard Mode",
          impact: 84,
          effort: 60,
          summary: "Extracts user journey directly onto Canvas Studio.",
        },
      ],
      score: 94,
      status: "VALIDATED",
    },
    {
      projectId: proj1.id,
      title: "Predictive Scope Creep Radar",
      description:
        "Monitors PR diffs and Slack threads to warn when implemented behavior drifts from the approved PRD baseline.",
      problemArea: "Execution Drift",
      audience: "Product Trios",
      constraints: ["< 5% false positive rate", "Respects quiet hours"],
      clarifications: [
        {
          question: "How should alerts surface?",
          answer: "As non-blocking diagnostics in BottomPanel + Review Inbox badge.",
        },
      ],
      concepts: [
        {
          id: "c3",
          name: "Semantic PR Comparator",
          impact: 88,
          effort: 55,
          summary: "Compares PR summary against REQ acceptance criteria.",
        },
      ],
      score: 87,
      status: "EXPLORING",
    },
  ]);

  // Roadmaps
  await db.insert(roadmapItems).values([
    {
      projectId: proj1.id,
      roadmapTitle: "2026 Framelyt Platform Roadmap",
      title: "Unified IDE Shell & Multi-Studio Tabs",
      itemType: "INITIATIVE",
      status: "IN_PROGRESS",
      priority: "P0",
      quarter: "Q2 2026",
      progress: 82,
      owner: "Allison Lipshutz",
      dependencies: [],
    },
    {
      projectId: proj1.id,
      roadmapTitle: "2026 Framelyt Platform Roadmap",
      title: "Impact Graph Scenario Simulator",
      itemType: "EPIC",
      status: "IN_PROGRESS",
      priority: "P0",
      quarter: "Q2 2026",
      progress: 64,
      owner: "Marcus Vance",
      dependencies: ["Unified IDE Shell & Multi-Studio Tabs"],
    },
    {
      projectId: proj1.id,
      roadmapTitle: "2026 Framelyt Platform Roadmap",
      title: "Multiplayer Canvas & Yjs Sync",
      itemType: "MILESTONE",
      status: "PLANNED",
      priority: "P1",
      quarter: "Q3 2026",
      progress: 30,
      owner: "Elena Rostova",
      dependencies: ["Unified IDE Shell & Multi-Studio Tabs"],
    },
    {
      projectId: proj1.id,
      roadmapTitle: "2026 Framelyt Platform Roadmap",
      title: "Enterprise SOC2 & Granular Guest Shares",
      itemType: "DELIVERABLE",
      status: "COMPLETED",
      priority: "P0",
      quarter: "Q1 2026",
      progress: 100,
      owner: "Marcus Vance",
      dependencies: [],
    },
  ]);

  // Tasks
  await db.insert(tasks).values([
    {
      projectId: proj1.id,
      sprint: "Sprint 14 — AI Orchestration",
      title: "Implement Ctrl+K dynamic command palette across studios",
      description: "Support fuzzy search over artifacts, brain entities, and studio commands.",
      status: "DONE",
      priority: "HIGH",
      assignee: "Elena Rostova",
      version: 2,
    },
    {
      projectId: proj1.id,
      sprint: "Sprint 14 — AI Orchestration",
      title: "Build approval card state machine in Right AI Dock",
      description: "Allow approve, reject, and revise with audit logging.",
      status: "IN_PROGRESS",
      priority: "CRITICAL",
      assignee: "Allison Lipshutz",
      version: 1,
    },
    {
      projectId: proj1.id,
      sprint: "Sprint 14 — AI Orchestration",
      title: "Add OCC version check to task mutation API",
      description: "Return HTTP 409 structured conflict payload on stale task version.",
      status: "REVIEW",
      priority: "HIGH",
      assignee: "Marcus Vance",
      version: 3,
    },
    {
      projectId: proj1.id,
      sprint: "Sprint 14 — AI Orchestration",
      title: "Wire public read-only share route /share/:token",
      description: "Verify revoked share tokens immediately return unavailable state.",
      status: "TODO",
      priority: "MEDIUM",
      assignee: "Marcus Vance",
      version: 1,
    },
  ]);

  // Graph Nodes & Edges
  await db.insert(graphNodes).values([
    {
      projectId: proj1.id,
      nodeKey: "INS-44",
      kind: "INSIGHT",
      label: "INS-44: Discovery Context Loss",
      summary: "PMs lose 38% of context between calls and sprint handoff.",
      x: 70,
      y: 120,
      impactScore: 95,
    },
    {
      projectId: proj1.id,
      nodeKey: "STR-01",
      kind: "STRATEGY",
      label: "STR-01: Unified Product Brain",
      summary: "Consolidate discovery, specs, and delivery in one IDE.",
      x: 300,
      y: 60,
      impactScore: 92,
    },
    {
      projectId: proj1.id,
      nodeKey: "REQ-101",
      kind: "REQUIREMENT",
      label: "REQ-101: Bidirectional Spec Sync",
      summary: "Auto-sync Linear/GitHub status with PRD freshness.",
      x: 300,
      y: 210,
      impactScore: 89,
    },
    {
      projectId: proj1.id,
      nodeKey: "FTR-08",
      kind: "FEATURE",
      label: "FTR-08: Impact Graph Simulator",
      summary: "Visualizes dependency ripple effects.",
      x: 540,
      y: 130,
      impactScore: 90,
    },
    {
      projectId: proj1.id,
      nodeKey: "MTR-01",
      kind: "METRIC",
      label: "MTR-01: Spec Handoff < 15m",
      summary: "Primary north-star efficiency metric.",
      x: 760,
      y: 130,
      impactScore: 98,
    },
  ]);

  await db.insert(graphEdges).values([
    { projectId: proj1.id, sourceKey: "INS-44", targetKey: "STR-01", relation: "MOTIVATES" },
    { projectId: proj1.id, sourceKey: "INS-44", targetKey: "REQ-101", relation: "EVIDENCES" },
    { projectId: proj1.id, sourceKey: "STR-01", targetKey: "FTR-08", relation: "GUIDES" },
    { projectId: proj1.id, sourceKey: "REQ-101", targetKey: "FTR-08", relation: "ENABLES" },
    { projectId: proj1.id, sourceKey: "FTR-08", targetKey: "MTR-01", relation: "DRIVES" },
  ]);

  // Approvals
  await db.insert(approvals).values([
    {
      projectId: proj1.id,
      title: "Approve AI Sprint 14 Decomposition (4 new engineering tasks)",
      kind: "AGENT_PLAN",
      requestedBy: "Teton Copilot (Claude 5.1)",
      status: "PENDING",
      note: "Derived from REQ-101 & REQ-102. Estimated 18 story points across 2 engineers.",
    },
    {
      projectId: proj1.id,
      title: "Publish Baseline v4.2 of Context Graph PRD",
      kind: "SPEC_BASELINE",
      requestedBy: "Marcus Vance",
      status: "PENDING",
      note: "All security & OCC constraints verified. Ready to freeze baseline.",
    },
  ]);

  // Collaboration comments, reviews, share links
  await db.insert(comments).values([
    {
      projectId: proj1.id,
      targetType: "artifact",
      targetId: String(prdArtifact.id),
      authorName: "Marcus Vance",
      body: "@Allison Lipshutz Confirmed OCC version checks are live for REQ-101 sync payloads.",
      resolved: false,
    },
    {
      projectId: proj1.id,
      targetType: "artifact",
      targetId: String(prdArtifact.id),
      authorName: "Elena Rostova",
      body: "Updated the Canvas architecture flow to match the new daylight alabaster palette.",
      resolved: true,
    },
  ]);

  await db.insert(reviews).values([
    {
      projectId: proj1.id,
      targetType: "artifact",
      targetId: String(prdArtifact.id),
      title: "Architecture & Scope Sign-off: Context Graph PRD",
      reviewerName: "Marcus Vance",
      status: "IN_REVIEW",
      stale: false,
    },
  ]);

  await db.insert(shareLinks).values([
    {
      projectId: proj1.id,
      token: "framelyt-demo-prd-v4",
      targetType: "artifact",
      targetId: String(prdArtifact.id),
      title: prdArtifact.title,
      access: "READ_ONLY",
      revoked: false,
      createdBy: "Allison Lipshutz",
    },
  ]);

  // AI Chat Thread
  const [thread] = await db
    .insert(chatThreads)
    .values({
      projectId: proj1.id,
      title: "Q2 Context Graph Readiness & Spec Audit",
      model: "Claude 5.1",
    })
    .returning();

  await db.insert(chatMessages).values([
    {
      threadId: thread.id,
      role: "user",
      content: "Audit our Q2 roadmap against REQ-101 and flag any missing tasks or risks.",
    },
    {
      threadId: thread.id,
      role: "assistant",
      content:
        "I audited **Framelyt Studio v4** across 10 Product Brain entities and 4 Sprint 14 tasks. Readiness is at **70%** with 2 pending approvals.\n\n**Key Recommendations:**\n1. Freeze baseline for `REQ-101` before Friday's architecture sync.\n2. Resolve the pending Slack webhook reconnection in Connections so spec-drift alerts deliver cleanly.",
      cardData: {
        type: "PLAN_CARD",
        title: "Proposed Readiness Plan",
        steps: [
          "Approve Sprint 14 decomposition",
          "Reconnect Slack integration",
          "Run Conflict Scan across Requirements",
        ],
      },
    },
  ]);

  // Activity Logs
  await db.insert(activityLogs).values([
    {
      projectId: proj1.id,
      kind: "AGENT",
      actor: "Teton Copilot",
      action: "Synthesized 3 discovery sources into INS-44",
      detail: "Confidence 94% • 14 citations attached",
      status: "COMPLETED",
    },
    {
      projectId: proj1.id,
      kind: "JOB",
      actor: "Worker Queue",
      action: "Impact Graph index refresh",
      detail: "5 nodes, 5 edges indexed in 140ms",
      status: "COMPLETED",
    },
    {
      projectId: proj1.id,
      kind: "ACTIVITY",
      actor: "Marcus Vance",
      action: "Updated REQ-101 status to APPROVED",
      detail: "Added OCC concurrency guardrails",
      status: "COMPLETED",
    },
    {
      projectId: proj1.id,
      kind: "DIAGNOSTIC",
      actor: "System Health",
      action: "PostgreSQL & Worker Queue heartbeat",
      detail: "Latency 4ms • All studios operational",
      status: "HEALTHY",
    },
  ]);
}
