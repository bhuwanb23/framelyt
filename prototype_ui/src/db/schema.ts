import { pgTable, serial, text, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  avatarUrl: text("avatar_url"),
  role: text("role").notNull().default("Product Lead"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const sessions = pgTable("sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const workspaces = pgTable("workspaces", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").default(""),
  ownerId: integer("owner_id").references(() => users.id, {
    onDelete: "set null",
  }),
  archived: boolean("archived").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  key: text("key").notNull().default("FRM"),
  description: text("description").default(""),
  status: text("status").notNull().default("ACTIVE"),
  archived: boolean("archived").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const artifacts = pgTable("artifacts", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  type: text("type").notNull().default("DOCUMENT"),
  section: text("section").notNull().default("Documents"),
  title: text("title").notNull(),
  content: text("content").notNull().default(""),
  canvasData: jsonb("canvas_data").$type<Record<string, unknown>>(),
  archived: boolean("archived").default(false).notNull(),
  favorited: boolean("favorited").default(false).notNull(),
  authorName: text("author_name").notNull().default("Allison Lipshutz"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const entities = pgTable("entities", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  status: text("status").notNull().default("ACTIVE"),
  priority: text("priority").notNull().default("P1"),
  owner: text("owner").notNull().default("Allison Lipshutz"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  archived: boolean("archived").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const researchSessions = pgTable("research_sessions", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  question: text("question").notNull(),
  capability: text("capability").notNull().default("Market & User Synthesis"),
  geoScope: text("geo_scope").notNull().default("Global"),
  industryScope: text("industry_scope").notNull().default("B2B SaaS"),
  timeScope: text("time_scope").notNull().default("2025-2026"),
  boundaries: text("boundaries").notNull().default("Enterprise PM teams > 20 seats"),
  sources: jsonb("sources")
    .$type<
      Array<{
        id: string;
        title: string;
        url: string;
        publisher: string;
        trust: "HIGH" | "MEDIUM" | "LOW";
        kind: string;
        excerpt: string;
      }>
    >()
    .default([])
    .notNull(),
  findings: jsonb("findings")
    .$type<
      Array<{
        id: string;
        claim: string;
        confidence: number;
        evidenceCount: number;
      }>
    >()
    .default([])
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const ideas = pgTable("ideas", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  problemArea: text("problem_area").notNull().default("Workflow Friction"),
  audience: text("audience").notNull().default("Product Managers"),
  constraints: jsonb("constraints").$type<string[]>().default([]).notNull(),
  clarifications: jsonb("clarifications")
    .$type<Array<{ question: string; answer: string }>>()
    .default([])
    .notNull(),
  concepts: jsonb("concepts")
    .$type<
      Array<{
        id: string;
        name: string;
        impact: number;
        effort: number;
        summary: string;
      }>
    >()
    .default([])
    .notNull(),
  score: integer("score").default(82).notNull(),
  status: text("status").notNull().default("EXPLORING"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const roadmapItems = pgTable("roadmap_items", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  roadmapTitle: text("roadmap_title").notNull().default("2026 Core Platform"),
  title: text("title").notNull(),
  itemType: text("item_type").notNull().default("INITIATIVE"),
  status: text("status").notNull().default("PLANNED"),
  priority: text("priority").notNull().default("HIGH"),
  quarter: text("quarter").notNull().default("Q2 2026"),
  progress: integer("progress").default(35).notNull(),
  owner: text("owner").notNull().default("Allison Lipshutz"),
  dependencies: jsonb("dependencies").$type<string[]>().default([]).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  sprint: text("sprint").notNull().default("Sprint 14 — AI Orchestration"),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  status: text("status").notNull().default("TODO"),
  priority: text("priority").notNull().default("HIGH"),
  assignee: text("assignee").notNull().default("Allison Lipshutz"),
  version: integer("version").default(1).notNull(),
  requirementId: integer("requirement_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const graphNodes = pgTable("graph_nodes", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  nodeKey: text("node_key").notNull(),
  kind: text("kind").notNull(),
  label: text("label").notNull(),
  summary: text("summary").notNull().default(""),
  x: integer("x").notNull().default(120),
  y: integer("y").notNull().default(120),
  impactScore: integer("impact_score").notNull().default(80),
});

export const graphEdges = pgTable("graph_edges", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  sourceKey: text("source_key").notNull(),
  targetKey: text("target_key").notNull(),
  relation: text("relation").notNull().default("DRIVES"),
});

export const approvals = pgTable("approvals", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("SPEC_APPROVAL"),
  requestedBy: text("requested_by").notNull().default("Framelyt Agent"),
  status: text("status").notNull().default("PENDING"),
  note: text("note").notNull().default(""),
  decisionNote: text("decision_note").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const comments = pgTable("comments", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  authorName: text("author_name").notNull(),
  body: text("body").notNull(),
  resolved: boolean("resolved").default(false).notNull(),
  parentId: integer("parent_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const reviews = pgTable("reviews", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  title: text("title").notNull(),
  reviewerName: text("reviewer_name").notNull(),
  status: text("status").notNull().default("OPEN"),
  stale: boolean("stale").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const shareLinks = pgTable("share_links", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  title: text("title").notNull(),
  access: text("access").notNull().default("READ_ONLY"),
  revoked: boolean("revoked").default(false).notNull(),
  createdBy: text("created_by").notNull().default("Allison Lipshutz"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const teams = pgTable("teams", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const teamMembers = pgTable("team_members", {
  id: serial("id").primaryKey(),
  teamId: integer("team_id")
    .notNull()
    .references(() => teams.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull().default("Editor"),
  status: text("status").notNull().default("ONLINE"),
});

export const chatThreads = pgTable("chat_threads", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  model: text("model").notNull().default("Claude 5.1"),
  archived: boolean("archived").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  threadId: integer("thread_id")
    .notNull()
    .references(() => chatThreads.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  cardData: jsonb("card_data").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const activityLogs = pgTable("activity_logs", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("ACTIVITY"),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  detail: text("detail").notNull().default(""),
  status: text("status").notNull().default("COMPLETED"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const workspaceSettings = pgTable("workspace_settings", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  presenceVisible: boolean("presence_visible").default(true).notNull(),
  quietHours: text("quiet_hours").notNull().default("22:00 - 07:00"),
  defaultModel: text("default_model").notNull().default("Claude 5.1"),
  agentInstructions: text("agent_instructions")
    .notNull()
    .default(
      "Always link PRDs to verifiable customer evidence, flag scope creep, and surface metric impact before proposing roadmap shifts.",
    ),
  connections: jsonb("connections")
    .$type<
      Array<{
        id: string;
        name: string;
        category: string;
        connected: boolean;
        status: string;
      }>
    >()
    .default([])
    .notNull(),
  triggers: jsonb("triggers")
    .$type<
      Array<{
        id: string;
        title: string;
        schedule: string;
        enabled: boolean;
      }>
    >()
    .default([])
    .notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
