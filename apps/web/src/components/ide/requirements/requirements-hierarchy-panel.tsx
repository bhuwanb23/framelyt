"use client";

import { useEffect, useState } from "react";
import type { RequirementHierarchyNode } from "@onesource/shared";
import { getHierarchy } from "@/lib/api/requirements";

interface Props {
  projectId: string;
  /** Changes whenever the flat list changes; triggers a refetch. */
  refreshKey: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function NodeList({
  nodes,
  selectedId,
  onSelect,
}: {
  nodes: RequirementHierarchyNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-0.5">
      {nodes.map((node) => (
        <li key={node.requirement.id}>
          <button
            type="button"
            onClick={() => onSelect(node.requirement.id)}
            className={`rounded px-2 py-1 text-left text-sm ${
              node.requirement.id === selectedId
                ? "bg-secondary-container font-medium text-on-secondary-container"
                : ""
            }`}
          >
            <span className="font-medium">{node.requirement.key || "REQ-?"}</span>{" "}
            {node.requirement.title}
            <span className="text-xs text-on-surface-variant"> · {node.requirement.lifecycle}</span>
          </button>
          {node.children.length > 0 ? (
            <div className="ml-5 border-l pl-2">
              <NodeList nodes={node.children} selectedId={selectedId} onSelect={onSelect} />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Stage 3.8.6 hierarchy view: nested parent/child tree (re-parent via the editor). */
export function RequirementsHierarchyPanel({ projectId, refreshKey, selectedId, onSelect }: Props) {
  const [roots, setRoots] = useState<RequirementHierarchyNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getHierarchy(projectId)
      .then((rows) => {
        if (!cancelled) {
          setRoots(rows);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the hierarchy.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, refreshKey]);

  return (
    <div aria-label="Requirements hierarchy" className="flex flex-col gap-1 border-b pb-3">
      <h3 className="text-sm font-semibold">Hierarchy</h3>
      {loading ? <p className="text-xs text-on-surface-variant">Loading hierarchy…</p> : null}
      {error ? (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      ) : null}
      {!loading && roots.length === 0 ? (
        <p className="text-xs text-on-surface-variant">No requirements to organize yet.</p>
      ) : null}
      <NodeList nodes={roots} selectedId={selectedId} onSelect={onSelect} />
    </div>
  );
}
