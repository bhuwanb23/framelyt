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
export type IdeTabKind = "artifact" | "entity" | "section" | "research";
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
  // 3.1.8: layout sizes in px and fullscreen editor mode.
  sidebarWidth: number;
  aiPanelWidth: number;
  bottomHeight: number;
  splitWidth: number;
  fullscreenOpen: boolean;
  // 3.1.9: explorer expansion, restored with the session.
  explorerOpenGroups: Record<string, boolean>;
  explorerShowArchived: boolean;
};

// 3.1.8: default and limit values for panel sizes. Starting design values.
export const LAYOUT_DEFAULTS = {
  sidebarWidth: 260,
  aiPanelWidth: 360,
  bottomHeight: 220,
  splitWidth: 420,
} as const;

export const LAYOUT_LIMITS = {
  sidebarWidth: { min: 200, max: 480 },
  aiPanelWidth: { min: 280, max: 640 },
  bottomHeight: { min: 140, max: 480 },
  splitWidth: { min: 280, max: 720 },
  centerMin: 480,
} as const;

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
