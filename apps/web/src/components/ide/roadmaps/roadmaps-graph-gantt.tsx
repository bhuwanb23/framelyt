"use client";

import type { RoadmapItemDto } from "@onesource/shared";

/**
 * Stage 3.9.6: Gantt-lite date bars and dependency graph renderings.
 * Both are pure read renderings of canonical items — date computation
 * (scheduling) is 3.9.12, dependency authoring is 3.9.9.
 */
export function RoadmapsGanttView({ items }: { items: RoadmapItemDto[] }) {
  const dated = items.filter((i) => i.startDate && i.endDate);
  if (dated.length === 0) {
    return (
      <p className="text-sm" style={{ color: "var(--muted)" }}>
        No items with both start and end dates yet — add dates to see bars.
      </p>
    );
  }
  const times = dated.flatMap((i) => [
    new Date(i.startDate!).getTime(),
    new Date(i.endDate!).getTime(),
  ]);
  const min = Math.min(...times);
  const max = Math.max(...times);
  const span = Math.max(max - min, 1);
  return (
    <div className="flex flex-col gap-1">
      {dated.map((item) => {
        const left = ((new Date(item.startDate!).getTime() - min) / span) * 100;
        const width = Math.max(
          2,
          ((new Date(item.endDate!).getTime() - new Date(item.startDate!).getTime()) / span) * 100,
        );
        return (
          <div key={item.id} className="flex gap-2" style={{ alignItems: "center" }}>
            <span className="text-sm" style={{ width: 180, flexShrink: 0 }}>
              {item.title}
            </span>
            <div
              aria-label={`Gantt bar ${item.title}`}
              style={{
                position: "relative",
                flex: 1,
                height: 18,
                border: "1px solid var(--border, #e4e4e7)",
                borderRadius: 4,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: `${left}%`,
                  width: `${width}%`,
                  top: 2,
                  bottom: 2,
                  borderRadius: 3,
                  background: "var(--accent, #2563eb)",
                  opacity: 0.75,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function RoadmapsGraphView({ items }: { items: RoadmapItemDto[] }) {
  const nodes = items.slice(0, 40);
  const nodeIds = new Set(nodes.map((n) => n.id));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depthMemo = new Map<string, number>();
  const depth = (item: RoadmapItemDto, seen: Set<string>): number => {
    const memo = depthMemo.get(item.id);
    if (memo !== undefined) return memo;
    if (seen.has(item.id)) return 0;
    seen.add(item.id);
    let d = 0;
    for (const depId of item.dependencyIds) {
      const dep = byId.get(depId);
      if (dep && nodeIds.has(depId)) d = Math.max(d, depth(dep, seen) + 1);
    }
    depthMemo.set(item.id, d);
    return d;
  };
  const pos = new Map<string, { x: number; y: number }>();
  nodes.forEach((node, idx) => {
    pos.set(node.id, { x: 16 + depth(node, new Set()) * 210, y: 16 + idx * 36 });
  });
  const width = Math.max(640, ...[...pos.values()].map((p) => p.x + 190));
  const height = 32 + nodes.length * 36;
  return (
    <div>
      {items.length > nodes.length ? (
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Showing first {nodes.length} of {items.length} items.
        </p>
      ) : null}
      <svg width={width} height={height} role="img" aria-label="Dependency graph">
        {nodes.flatMap((node) =>
          node.dependencyIds
            .filter((d) => pos.has(d))
            .map((d) => {
              const a = pos.get(node.id)!;
              const b = pos.get(d)!;
              return (
                <line
                  key={`${node.id}-to-${d}`}
                  x1={a.x}
                  y1={a.y + 12}
                  x2={b.x + 170}
                  y2={b.y + 12}
                  stroke="var(--muted)"
                  strokeWidth={1}
                />
              );
            }),
        )}
        {nodes.map((node) => {
          const p = pos.get(node.id)!;
          return (
            <g key={node.id}>
              <rect
                x={p.x}
                y={p.y}
                width={170}
                height={24}
                rx={4}
                fill="none"
                stroke="var(--border, #a1a1aa)"
              />
              <text x={p.x + 6} y={p.y + 16} fontSize={11} fill="currentColor">
                {node.title.length > 26 ? `${node.title.slice(0, 26)}…` : node.title}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
