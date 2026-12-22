/**
 * 3.1.6: command registry.
 * One command shape for the palette. Future feature modules register more
 * commands with registerCommand(). Handlers run only authorized actions
 * through existing hooks and IdeContext; they never bypass the backend.
 */

export type IdeCommand = {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  available: () => boolean;
  run: () => void | Promise<void>;
};

let extraCommands: IdeCommand[] = [];

/** Register a command from a future feature module. */
export function registerCommand(command: IdeCommand): void {
  extraCommands = [...extraCommands.filter((item) => item.id !== command.id), command];
}

/** Commands registered by feature modules after the built-ins. */
export function getExtraCommands(): IdeCommand[] {
  return extraCommands;
}

import { buildDynamicCommands } from "./registry-dynamic";

export { buildDynamicCommands };

export type PaletteContext = {
  openTab: (tab: { kind: "artifact" | "entity" | "section"; id: string; title: string }) => void;
  setActiveTabId: (id: string | null) => void;
  toggleSidebar: () => void;
  toggleBottom: () => void;
  toggleSplit: () => void;
  toggleAiPanel: () => void;
  setAiPanelOpen: (open: boolean) => void;
  setChatMode: (mode: "Ask" | "Plan" | "Agent") => void;
  session: {
    sidebarOpen: boolean;
    bottomOpen: boolean;
    splitOpen: boolean;
    aiPanelOpen: boolean;
    chatMode: "Ask" | "Plan" | "Agent";
  };
  tabs: { id: string; title: string }[];
  workspaceId: string;
  projectId: string;
  pushRoute: (path: string) => void;
  // 3.4.4: Document Studio commands. `id` values are artifact ids
  // (documents are artifacts 1:1); `activeTabId` is the shell tab id.
  documents: { id: string; title: string; documentType: string; status: string }[];
  activeTabId: string | null;
  createStudioDocument: (documentType: string) => Promise<void>;
  renameDocumentById: (artifactId: string) => void;
  duplicateDocumentById: (artifactId: string) => Promise<void>;
  saveActiveDocument: () => void;
  showDocumentHistory: (artifactId: string) => void;
  notifyDocumentExport: (artifactId: string) => void;
  // 3.6.5: Canvas Studio commands (`id` values are artifact ids).
  canvases: { id: string; title: string; canvasType: string; status: string }[];
  createStudioCanvas: (canvasType: string) => Promise<void>;
  renameCanvasByArtifactId: (artifactId: string) => void;
  duplicateCanvasByArtifactId: (artifactId: string) => Promise<void>;
  saveActiveCanvas: () => void;
  /** 3.6.20: dispatch a framelyt:canvas-action to the active canvas studio. */
  canvasAction: (action: string, layout?: string) => void;
  focusChatInput: () => void;
  focusExplorerSearch: () => void;
  openGlobalSearch: () => void;
  toggleFullscreen: () => void;
  resetLayout: () => void;
  resetSession: () => void;
  openActivityCenter: () => void;
  toggleTheme: () => void;
  hasProject: boolean;
  projects: { id: string; name: string }[];
  artifacts: { id: string; title: string; type: string; status: string }[];
  entities: { id: string; title: string; type: string; status: string }[];
  recentTabs: { id: string; title: string }[];
};

const modHint = "Ctrl+K";

/** 3.4.4: artifact id of the active tab when it is a document, else null. */
function activeDocumentId(ctx: PaletteContext): string | null {
  const tabId = ctx.activeTabId;
  if (!tabId || !tabId.startsWith("artifact:")) return null;
  const artifactId = tabId.slice("artifact:".length);
  return ctx.documents.some((doc) => doc.id === artifactId) ? artifactId : null;
}

/** 3.6.5: artifact id of the active tab when it is a canvas, else null. */
function activeCanvasId(ctx: PaletteContext): string | null {
  const tabId = ctx.activeTabId;
  if (!tabId || !tabId.startsWith("artifact:")) return null;
  const artifactId = tabId.slice("artifact:".length);
  return ctx.canvases.some((canvas) => canvas.id === artifactId) ? artifactId : null;
}

/** Built-in commands that do not depend on one record. */
export function buildStaticCommands(ctx: PaletteContext): IdeCommand[] {
  const always = () => true;
  const hasProject = () => ctx.hasProject;
  const commands: IdeCommand[] = [
    {
      id: "view.toggle-sidebar",
      label: "Toggle sidebar",
      category: "View",
      shortcut: "Ctrl+B",
      available: always,
      run: () => ctx.toggleSidebar(),
    },
    {
      id: "view.toggle-bottom",
      label: "Toggle bottom panel",
      category: "View",
      shortcut: "Ctrl+J",
      available: always,
      run: () => ctx.toggleBottom(),
    },
    {
      id: "view.toggle-split",
      label: "Toggle split editor",
      category: "View",
      available: hasProject,
      run: () => ctx.toggleSplit(),
    },
    {
      id: "view.toggle-fullscreen",
      label: "Toggle fullscreen editor",
      category: "View",
      available: hasProject,
      run: () => ctx.toggleFullscreen(),
    },
    {
      id: "view.reset-layout",
      label: "Reset layout",
      category: "View",
      available: always,
      run: () => ctx.resetLayout(),
    },
    {
      id: "view.reset-session",
      label: "Reset session",
      category: "View",
      available: hasProject,
      run: () => ctx.resetSession(),
    },
    {
      id: "view.activity-center",
      label: "Open activity center",
      category: "View",
      shortcut: "Ctrl+J",
      available: hasProject,
      run: () => ctx.openActivityCenter(),
    },
    {
      id: "ai.open",
      label: "Open AI assistant",
      category: "AI",
      available: hasProject,
      run: () => {
        if (!ctx.session.aiPanelOpen) ctx.toggleAiPanel();
        ctx.focusChatInput();
      },
    },
    {
      id: "ai.toggle",
      label: "Toggle AI panel",
      category: "AI",
      available: hasProject,
      run: () => ctx.toggleAiPanel(),
    },
    {
      id: "ai.mode.ask",
      label: "Switch AI mode to Ask",
      category: "AI",
      available: hasProject,
      run: () => {
        ctx.setAiPanelOpen(true);
        ctx.setChatMode("Ask");
      },
    },
    {
      id: "ai.mode.plan",
      label: "Switch AI mode to Plan",
      category: "AI",
      available: hasProject,
      run: () => {
        ctx.setAiPanelOpen(true);
        ctx.setChatMode("Plan");
      },
    },
    {
      id: "ai.mode.agent",
      label: "Switch AI mode to Agent",
      category: "AI",
      available: hasProject,
      run: () => {
        ctx.setAiPanelOpen(true);
        ctx.setChatMode("Agent");
      },
    },
    {
      id: "theme.toggle",
      label: "Change theme",
      category: "View",
      available: always,
      run: () => ctx.toggleTheme(),
    },
    {
      id: "search.workspace",
      label: "Search workspace",
      category: "Search",
      shortcut: "Ctrl+Shift+F",
      available: hasProject,
      run: () => ctx.openGlobalSearch(),
    },
    {
      id: "document.create",
      label: "Create document",
      category: "Documents",
      available: hasProject,
      run: () => void ctx.createStudioDocument("PRD"),
    },
    {
      id: "document.create-custom",
      label: "Create custom document",
      category: "Documents",
      available: hasProject,
      run: () => void ctx.createStudioDocument("CUSTOM"),
    },
    {
      id: "document.save",
      label: "Save document",
      category: "Documents",
      shortcut: "Ctrl+S",
      available: () => activeDocumentId(ctx) !== null,
      run: () => ctx.saveActiveDocument(),
    },
    {
      id: "canvas.create",
      label: "Create canvas",
      category: "Canvas",
      available: hasProject,
      run: () => void ctx.createStudioCanvas("FREEFORM"),
    },
    {
      id: "canvas.create-diagram",
      label: "Create diagram",
      category: "Canvas",
      available: hasProject,
      run: () => void ctx.createStudioCanvas("FLOWCHART"),
    },
    {
      id: "canvas.save",
      label: "Save canvas",
      category: "Canvas",
      shortcut: "Ctrl+S",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.saveActiveCanvas(),
    },
    {
      id: "canvas.history",
      label: "Canvas history & branches",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("open-history"),
    },
    {
      id: "canvas.comments",
      label: "Canvas comments",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("open-comments"),
    },
    {
      id: "canvas.critique",
      label: "Run AI canvas critique",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("open-critique"),
    },
    {
      id: "canvas.export",
      label: "Export canvas",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("open-export"),
    },
    {
      id: "canvas.addNode",
      label: "Add node to canvas",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("add-node"),
    },
    {
      id: "canvas.layoutTree",
      label: "Apply tree layout",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("layout", "TREE"),
    },
    {
      id: "canvas.layoutSwimlane",
      label: "Apply swimlane layout",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("layout", "SWIMLANE"),
    },
    {
      id: "canvas.focus",
      label: "Toggle canvas focus mode",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("toggle-focus"),
    },
    {
      id: "canvas.present",
      label: "Present canvas",
      category: "Canvas",
      available: () => activeCanvasId(ctx) !== null,
      run: () => ctx.canvasAction("toggle-presentation"),
    },
    {
      id: "document.askAI",
      label: "Ask AI about document",
      category: "Documents",
      available: () => activeDocumentId(ctx) !== null,
      run: () => {
        ctx.setAiPanelOpen(true);
        ctx.focusChatInput();
      },
    },
    {
      id: "nav.overview",
      label: "Go to Overview",
      category: "Navigate",
      available: hasProject,
      run: () => ctx.setActiveTabId("section:Overview"),
    },
  ];
  return commands;
}

/** All commands for the current palette state, in display order. */
export function buildCommands(ctx: PaletteContext): IdeCommand[] {
  return [...buildStaticCommands(ctx), ...buildDynamicCommands(ctx), ...getExtraCommands()].filter(
    (command) => command.available(),
  );
}

export function filterCommands(commands: IdeCommand[], query: string): IdeCommand[] {
  const text = query.trim().toLowerCase();
  if (!text) return commands;
  return commands.filter((command) =>
    `${command.label} ${command.category}`.toLowerCase().includes(text),
  );
}

export { modHint };
