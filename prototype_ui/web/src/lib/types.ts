export type FeatureSection =
  | "Overview"
  | "Research"
  | "Ideation"
  | "Canvas"
  | "Documents"
  | "Strategy"
  | "Requirements"
  | "Roadmaps"
  | "Tasks"
  | "Decisions"
  | "Analytics"
  | "Graph";

export const FEATURE_SECTIONS: FeatureSection[] = [
  "Overview",
  "Research",
  "Ideation",
  "Canvas",
  "Documents",
  "Strategy",
  "Requirements",
  "Roadmaps",
  "Tasks",
  "Decisions",
  "Analytics",
  "Graph",
];

export interface UserInfo {
  id: number;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: string;
}

export interface WorkspaceRecord {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  archived: boolean;
  projects?: ProjectRecord[];
}

export interface ProjectRecord {
  id: number;
  workspaceId: number;
  name: string;
  key: string;
  description: string | null;
  status: string;
  archived: boolean;
}

export interface CanvasNodeItem {
  id: string;
  type: string;
  label: string;
  subtitle?: string;
  x: number;
  y: number;
  color?: string;
}

export interface CanvasEdgeItem {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface ArtifactRecord {
  id: number;
  projectId: number;
  type: string;
  section: string;
  title: string;
  content: string;
  canvasData?: {
    nodes?: CanvasNodeItem[];
    edges?: CanvasEdgeItem[];
  } | null;
  archived: boolean;
  favorited: boolean;
  authorName: string;
  updatedAt: string;
}

export interface EntityRecord {
  id: number;
  projectId: number;
  kind: string;
  title: string;
  body: string;
  status: string;
  priority: string;
  owner: string;
  archived: boolean;
  updatedAt: string;
}

export interface ResearchSessionRecord {
  id: number;
  projectId: number;
  title: string;
  question: string;
  capability: string;
  geoScope: string;
  industryScope: string;
  timeScope: string;
  boundaries: string;
  sources: Array<{
    id: string;
    title: string;
    url: string;
    publisher: string;
    trust: "HIGH" | "MEDIUM" | "LOW";
    kind: string;
    excerpt: string;
  }>;
  findings: Array<{
    id: string;
    claim: string;
    confidence: number;
    evidenceCount: number;
  }>;
}

export interface IdeaRecord {
  id: number;
  projectId: number;
  title: string;
  description: string;
  problemArea: string;
  audience: string;
  constraints: string[];
  clarifications: Array<{ question: string; answer: string }>;
  concepts: Array<{
    id: string;
    name: string;
    impact: number;
    effort: number;
    summary: string;
  }>;
  score: number;
  status: string;
}

export interface RoadmapItemRecord {
  id: number;
  projectId: number;
  roadmapTitle: string;
  title: string;
  itemType: string;
  status: string;
  priority: string;
  quarter: string;
  progress: number;
  owner: string;
  dependencies: string[];
}

export interface TaskRecord {
  id: number;
  projectId: number;
  sprint: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  assignee: string;
  version: number;
  requirementId?: number | null;
}

export interface GraphNodeRecord {
  id: number;
  projectId: number;
  nodeKey: string;
  kind: string;
  label: string;
  summary: string;
  x: number;
  y: number;
  impactScore: number;
}

export interface GraphEdgeRecord {
  id: number;
  projectId: number;
  sourceKey: string;
  targetKey: string;
  relation: string;
}

export interface ApprovalRecord {
  id: number;
  projectId: number;
  title: string;
  kind: string;
  requestedBy: string;
  status: string;
  note: string;
  decisionNote: string;
  createdAt: string;
}

export interface CommentRecord {
  id: number;
  projectId: number;
  targetType: string;
  targetId: string;
  authorName: string;
  body: string;
  resolved: boolean;
  parentId?: number | null;
  createdAt: string;
}

export interface ReviewRecord {
  id: number;
  projectId: number;
  targetType: string;
  targetId: string;
  title: string;
  reviewerName: string;
  status: string;
  stale: boolean;
  createdAt: string;
}

export interface ShareLinkRecord {
  id: number;
  projectId: number;
  token: string;
  targetType: string;
  targetId: string;
  title: string;
  access: string;
  revoked: boolean;
  createdBy: string;
  createdAt: string;
}

export interface TeamRecord {
  id: number;
  workspaceId: number;
  name: string;
  description: string;
  members: Array<{
    id: number;
    teamId: number;
    email: string;
    name: string;
    role: string;
    status: string;
  }>;
}

export interface ChatThreadRecord {
  id: number;
  projectId: number;
  title: string;
  model: string;
  archived: boolean;
  messages: Array<{
    id: number;
    threadId: number;
    role: string;
    content: string;
    cardData?: Record<string, unknown> | null;
    createdAt: string;
  }>;
}

export interface ActivityLogRecord {
  id: number;
  projectId: number;
  kind: string;
  actor: string;
  action: string;
  detail: string;
  status: string;
  createdAt: string;
}

export interface WorkspaceSettingsRecord {
  id: number;
  workspaceId: number;
  presenceVisible: boolean;
  quietHours: string;
  defaultModel: string;
  agentInstructions: string;
  connections: Array<{
    id: string;
    name: string;
    category: string;
    connected: boolean;
    status: string;
  }>;
  triggers: Array<{
    id: string;
    title: string;
    schedule: string;
    enabled: boolean;
  }>;
}

export interface ProjectBundle {
  workspace: WorkspaceRecord;
  workspaces: WorkspaceRecord[];
  workspaceProjects: ProjectRecord[];
  project: ProjectRecord;
  artifacts: ArtifactRecord[];
  entities: EntityRecord[];
  researchSessions: ResearchSessionRecord[];
  ideas: IdeaRecord[];
  roadmapItems: RoadmapItemRecord[];
  tasks: TaskRecord[];
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
  approvals: ApprovalRecord[];
  comments: CommentRecord[];
  reviews: ReviewRecord[];
  shareLinks: ShareLinkRecord[];
  chatThreads: ChatThreadRecord[];
  activityLogs: ActivityLogRecord[];
  teams: TeamRecord[];
  settings: WorkspaceSettingsRecord | null;
}

export interface IdeTab {
  id: string;
  kind: "section" | "artifact" | "entity" | "research";
  title: string;
  section?: FeatureSection;
  resourceId?: number;
  pinned?: boolean;
  dirty?: boolean;
}
