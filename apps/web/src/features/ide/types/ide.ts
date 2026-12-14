import type {
  AgentRunDto,
  ArtifactSummaryDto,
  BuildContextResultDto,
  ApprovalDto,
  ProductEntityDto,
  ProjectDto,
  SearchHitDto,
} from "@onesource/shared";

export type {
  AgentRunDto,
  ArtifactSummaryDto,
  BuildContextResultDto,
  ApprovalDto,
  ProductEntityDto,
  ProjectDto,
  SearchHitDto,
};

export type { ProductEntityType, ProjectStatus } from "@onesource/shared";

export type IdeTabKind = "artifact" | "entity" | "section";
export type IdeTab = {
  kind: IdeTabKind;
  id: string;
  title: string;
  projectId: string;
};

export type ChatMode = "Ask" | "Plan" | "Agent";
export type IdeSession = {
  openTabIds: string[];
  activeTabId: string | null;
  aiPanelOpen: boolean;
  chatMode: ChatMode;
};

export type IdePanelState =
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: unknown; error: null }
  | { status: "error"; data: null; error: string }
  | { status: "idle"; data: null; error: null };
