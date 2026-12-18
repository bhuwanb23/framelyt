import type { IdeCommand, PaletteContext } from "./registry";

/**
 * 3.1.6 (extracted): per-record dynamic commands — projects,
 * artifacts, canvases (3.6.5), entities, documents, recent tabs.
 * Split from registry.ts to hold the ~400-line file rule; types and
 * buildCommands live there (this module imports types only).
 */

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
  const canvasIds = new Set(ctx.canvases.map((canvas) => canvas.id));

  for (const artifact of ctx.artifacts) {
    if (artifact.status === "ARCHIVED") continue;
    // 3.4.4: documents get their own command set below.
    if (documentIds.has(artifact.id)) continue;
    // 3.6.5: canvases likewise (open/rename/duplicate below).
    if (canvasIds.has(artifact.id)) continue;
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

  for (const canvas of ctx.canvases) {
    if (canvas.status === "ARCHIVED") continue;
    const artifactId = canvas.id;
    commands.push(
      {
        id: `canvas.open:${artifactId}`,
        label: `Open canvas: ${canvas.title}`,
        category: "Canvas",
        available: () => ctx.hasProject,
        run: () =>
          ctx.openTab({ kind: "artifact", id: `artifact:${artifactId}`, title: canvas.title }),
      },
      {
        id: `canvas.rename:${artifactId}`,
        label: `Rename canvas: ${canvas.title}`,
        category: "Canvas",
        available: () => ctx.hasProject,
        run: () => ctx.renameCanvasByArtifactId(artifactId),
      },
      {
        id: `canvas.duplicate:${artifactId}`,
        label: `Duplicate canvas: ${canvas.title}`,
        category: "Canvas",
        available: () => ctx.hasProject,
        run: () => void ctx.duplicateCanvasByArtifactId(artifactId),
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
