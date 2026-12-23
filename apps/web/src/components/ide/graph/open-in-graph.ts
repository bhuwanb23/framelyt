/**
 * Stage 3.12.4 deep-link: open the Impact Graph tab centered on an entity.
 * Mirrors the canvas reveal CustomEvent pattern from left-sidebar; the
 * GraphExplorer listens for "framelyt:focus-graph-node".
 */
export interface OpenGraphIde {
  projectId: string;
  openTab: (tab: { kind: "section"; id: string; title: string; projectId: string }) => void;
}

export const GRAPH_FOCUS_EVENT = "framelyt:focus-graph-node";

export function openEntityInGraph(ide: OpenGraphIde, entityId: string): void {
  ide.openTab({ kind: "section", id: "section:Graph", title: "Graph", projectId: ide.projectId });
  window.dispatchEvent(new CustomEvent(GRAPH_FOCUS_EVENT, { detail: { entityId } }));
}
