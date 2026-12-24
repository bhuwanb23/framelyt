import type { ProductEntityType } from "@onesource/shared";
import type { GraphFlowEdge, GraphFlowNode } from "./graph-flow";

/**
 * Stage 3.12.22: Impact Lens presets + saved views/bookmarks persistence
 * helpers. Lenses are filtered views of the same underlying graph — this
 * module is pure (no fetch, no DOM); localStorage access lives in the
 * explorer and only via the serialize/parse pair below.
 */

export type GraphLensId = "ALL" | "ENGINEERING" | "PRODUCT" | "EVIDENCE" | "DELIVERY";

export const GRAPH_LENS_ORDER: GraphLensId[] = [
  "ALL",
  "ENGINEERING",
  "PRODUCT",
  "EVIDENCE",
  "DELIVERY",
];

export const GRAPH_LENSES: Record<
  GraphLensId,
  { label: string; kinds: ProductEntityType[] | null }
> = {
  ALL: { label: "All", kinds: null },
  ENGINEERING: {
    label: "Engineering",
    kinds: ["REQUIREMENT", "TASK"],
  },
  PRODUCT: {
    label: "Product",
    kinds: ["GOAL", "FEATURE", "DECISION", "ROADMAP", "ROADMAP_ITEM"],
  },
  EVIDENCE: {
    label: "Evidence",
    kinds: ["SOURCE", "INSIGHT", "ASSUMPTION"],
  },
  DELIVERY: {
    label: "Delivery",
    kinds: ["MILESTONE", "TASK", "ROADMAP_ITEM"],
  },
};

/** Kinds admitted by a lens; null means "no restriction" (ALL). */
export function lensKinds(lensId: GraphLensId): ReadonlySet<ProductEntityType> | null {
  const kinds = GRAPH_LENSES[lensId]?.kinds;
  return kinds ? new Set(kinds) : null;
}

/**
 * Filter flow nodes/edges by lens + individually collapsed kinds. Edges
 * survive only when both endpoints stay visible. Canonical graph untouched.
 */
export function applyLens(
  nodes: GraphFlowNode[],
  edges: GraphFlowEdge[],
  lensId: GraphLensId,
  hiddenKinds: ReadonlySet<ProductEntityType>,
): { nodes: GraphFlowNode[]; edges: GraphFlowEdge[] } {
  const allowed = lensKinds(lensId);
  const visibleNodes = nodes.filter(
    (node) => (!allowed || allowed.has(node.data.kind)) && !hiddenKinds.has(node.data.kind),
  );
  const visibleIds = new Set(visibleNodes.map((n) => n.id));
  const visibleEdges = edges.filter(
    (edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target),
  );
  return { nodes: visibleNodes, edges: visibleEdges };
}

// ---------------------------------------------------------------------------
// Saved views + bookmarks (localStorage JSON shape; parse is defensive).
// ---------------------------------------------------------------------------

export interface GraphSavedView {
  id: string;
  name: string;
  lensId: GraphLensId;
  hiddenKinds: ProductEntityType[];
  centerId: string | null;
  selectedId: string | null;
  savedAt: string;
}

export interface GraphBookmark {
  entityId: string;
  title: string;
  savedAt: string;
}

export function graphViewsStorageKey(projectId: string): string {
  return `framelyt:graph-views:${projectId}`;
}

export function graphBookmarksStorageKey(projectId: string): string {
  return `framelyt:graph-bookmarks:${projectId}`;
}

const LENS_IDS = new Set<string>(GRAPH_LENS_ORDER);

export function parseSavedViews(text: string | null): GraphSavedView[] {
  if (!text) return [];
  try {
    const raw = JSON.parse(text) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const view = item as Partial<GraphSavedView>;
      if (typeof view.id !== "string" || typeof view.name !== "string") return [];
      return [
        {
          id: view.id,
          name: view.name,
          lensId: view.lensId && LENS_IDS.has(view.lensId) ? view.lensId : "ALL",
          hiddenKinds: Array.isArray(view.hiddenKinds)
            ? view.hiddenKinds.filter((k): k is ProductEntityType => typeof k === "string")
            : [],
          centerId: typeof view.centerId === "string" ? view.centerId : null,
          selectedId: typeof view.selectedId === "string" ? view.selectedId : null,
          savedAt: typeof view.savedAt === "string" ? view.savedAt : "",
        },
      ];
    });
  } catch {
    return [];
  }
}

export function parseBookmarks(text: string | null): GraphBookmark[] {
  if (!text) return [];
  try {
    const raw = JSON.parse(text) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const bookmark = item as Partial<GraphBookmark>;
      if (typeof bookmark.entityId !== "string" || typeof bookmark.title !== "string") return [];
      return [
        {
          entityId: bookmark.entityId,
          title: bookmark.title,
          savedAt: typeof bookmark.savedAt === "string" ? bookmark.savedAt : "",
        },
      ];
    });
  } catch {
    return [];
  }
}
