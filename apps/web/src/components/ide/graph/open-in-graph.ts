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

/**
 * Stage 3.12.20: event detail for a cross-studio deep-link. `from` is the
 * human label of the originating studio (e.g. "Research"); the explorer
 * shows it as a dismissible chip while its breadcrumb stack provides the
 * return path to the previous context. Pure — unit-tested directly.
 */
export function graphFocusDetail(
  entityId: string,
  from?: string,
): { entityId: string; from?: string } {
  const trimmed = from?.trim();
  return trimmed ? { entityId, from: trimmed } : { entityId };
}

/**
 * 3.12.20 fix for a 3.12.4 handoff flaw: section tabs unmount while inactive
 * (editor-area renders only the active non-artifact tab), so a synchronous
 * CustomEvent dispatched as the Graph tab opens is lost. The detail is
 * stashed here and consumed by the explorer on mount (and cleared when the
 * live event handles it while mounted).
 */
let pendingFocus: { entityId: string; from?: string } | null = null;

export function takePendingGraphFocus(): { entityId: string; from?: string } | null {
  const pending = pendingFocus;
  pendingFocus = null;
  return pending;
}

export function openEntityInGraph(ide: OpenGraphIde, entityId: string, from?: string): void {
  const detail = graphFocusDetail(entityId, from);
  pendingFocus = detail;
  ide.openTab({ kind: "section", id: "section:Graph", title: "Graph", projectId: ide.projectId });
  window.dispatchEvent(new CustomEvent(GRAPH_FOCUS_EVENT, { detail }));
}
