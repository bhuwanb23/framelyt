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

/** One command per project, artifact, entity, and recent tab. */
export function buildDynamicCommands(ctx: PaletteContext): IdeCommand[] {
  const commands: IdeCommand[] = [];

  for (const project of ctx.projects) {
    if (project.id === ctx.projectId) continue;
    commands.push({
      id: `project.open:${project.id}`,
      label: `Open project: ${project.name}`,
      category: "Projects",
      available: () => true,
      run: () => ctx.pushRoute(`/workspace/${ctx.workspaceId}/projects/${project.id}`),
    });
  }

  const documentIds = new Set(ctx.documents.map((doc) => doc.id));

  for (const artifact of ctx.artifacts) {
    if (artifact.status === "ARCHIVED") continue;
    // 3.4.4: documents get their own command set below.
    if (documentIds.has(artifact.id)) continue;
    commands.push({
      id: `artifact.open:${artifact.id}`,
      label: `Open artifact: ${artifact.title}`,
      category: "Artifacts",
      available: () => ctx.hasProject,
      run: () =>
        ctx.openTab({ kind: "artifact", id: `artifact:${artifact.id}`, title: artifact.title }),
    });
  }

  for (const entity of ctx.entities) {
    if (entity.status === "ARCHIVED") continue;
    commands.push({
      id: `entity.open:${entity.id}`,
      label: `Open record: ${entity.title}`,
      category: "Product Brain",
      available: () => ctx.hasProject,
      run: () => ctx.openTab({ kind: "entity", id: `entity:${entity.id}`, title: entity.title }),
    });
  }

  for (const doc of ctx.documents) {
    if (doc.status === "ARCHIVED") continue;
    const artifactId = doc.id;
    commands.push(
      {
        id: `document.open:${artifactId}`,
        label: `Open document: ${doc.title}`,
        category: "Documents",
        available: () => ctx.hasProject,
        run: () =>
          ctx.openTab({ kind: "artifact", id: `artifact:${artifactId}`, title: doc.title }),
      },
      {
        id: `document.rename:${artifactId}`,
        label: `Rename document: ${doc.title}`,
        category: "Documents",
        available: () => ctx.hasProject,
        run: () => ctx.renameDocumentById(artifactId),
      },
      {
        id: `document.duplicate:${artifactId}`,
        label: `Duplicate document: ${doc.title}`,
        category: "Documents",
        available: () => ctx.hasProject,
        run: () => void ctx.duplicateDocumentById(artifactId),
      },
      {
        id: `document.showHistory:${artifactId}`,
        label: `Document history: ${doc.title}`,
        category: "Documents",
        available: () => ctx.hasProject,
        run: () => ctx.showDocumentHistory(artifactId),
      },
      {
        id: `document.export:${artifactId}`,
        label: `Export document: ${doc.title}`,
        category: "Documents",
        available: () => ctx.hasProject,
        run: () => ctx.notifyDocumentExport(artifactId),
      },
    );
  }

  for (const tab of ctx.recentTabs) {
    commands.push({
      id: `recent.open:${tab.id}`,
      label: `Open recent tab: ${tab.title}`,
      category: "Recent",
      available: () => true,
      run: () => ctx.setActiveTabId(tab.id),
    });
  }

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
