import type {
  AgentRunDto,
  ArtifactSummaryDto,
  BuildContextResultDto,
  ApprovalDto,
  ProductEntityDto,
  ProjectDto,
  SearchHitDto,
  WorkspaceDto,
} from "@onesource/shared";

export type {
  AgentRunDto,
  ArtifactSummaryDto,
  BuildContextResultDto,
  ApprovalDto,
  ProductEntityDto,
  ProjectDto,
  SearchHitDto,
  WorkspaceDto,
};

export type { ProductEntityType, ProjectStatus } from "@onesource/shared";

// 3.1.2: tab ids are real. section tabs use the section name; artifact and
// entity tabs use the record id. The prefix keeps the three kinds apart.
export type IdeTabKind = "artifact" | "entity" | "section";
export type IdeTab = {
  kind: IdeTabKind;
  id: string;
  title: string;
  projectId: string;
};

export type ChatMode = "Ask" | "Plan" | "Agent";
export type BottomTab = "logs" | "jobs" | "activity" | "diagnostics";

export type IdeSession = {
  openTabIds: string[];
  activeTabId: string | null;
  aiPanelOpen: boolean;
  chatMode: ChatMode;
  // 3.1.2 shell state. Split editor is a foundation flag only (no split UI yet).
  splitOpen: boolean;
  bottomOpen: boolean;
  bottomTab: BottomTab;
  sidebarOpen: boolean;
};

export type IdePanelState =
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: unknown; error: null }
  | { status: "error"; data: null; error: string }
  | { status: "idle"; data: null; error: null };

// 3.1.3: one row type for the explorer tree. Holds ids and titles only.
// The explorer never stores artifact or entity content.
export type ExplorerItem =
  | {
      kind: "artifact";
      id: string;
      title: string;
      type: string;
      status: string;
      version: number;
      updatedAt: string;
    }
  | {
      kind: "entity";
      id: string;
      title: string;
      type: string;
      status: string;
      version: number;
      updatedAt: string;
      payload: Record<string, unknown>;
    };

export type ExplorerGroup = {
  id: string;
  label: string;
  items: ExplorerItem[];
};
