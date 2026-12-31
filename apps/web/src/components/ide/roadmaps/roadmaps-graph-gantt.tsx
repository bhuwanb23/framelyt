"use client";

import { useState } from "react";
import type { RoadmapItemDto } from "@onesource/shared";

/**
 * Stage 3.9.6: Gantt-lite date bars and dependency graph renderings.
 * Both are pure read renderings of canonical items — date computation
 * (scheduling) is 3.9.12, dependency authoring is 3.9.9.
 */
const DAY_MS = 86_400_000;
const toIsoDate = (t: number): string => `${new Date(t).toISOString().slice(0, 10)}T00:00:00.000Z`;
/** Stage 3.9.20: roll a weekend start forward to Monday (both dates shift equally). */
function snapOffWeekend(start: number, end: number): [number, number] {
  const day = new Date(start).getUTCDay();
  if (day === 6) return [start + 2 * DAY_MS, end + 2 * DAY_MS];
  if (day === 0) return [start + DAY_MS, end + DAY_MS];
  return [start, end];
}

export function RoadmapsGanttView({
  items,
  onReschedule,
}: {
  items: RoadmapItemDto[];
  onReschedule?: (item: RoadmapItemDto, startDate: string, endDate: string) => void | Promise<void>;
}) {
  const [drag, setDrag] = useState<{
    itemId: string;
    startX: number;
    dx: number;
    trackWidth: number;
  } | null>(null);
  const dated = items.filter((i) => i.startDate && i.endDate);
  if (dated.length === 0) {
    return (
      <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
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
                border: "1px solid var(--outline-variant)",
                borderRadius: 4,
              }}
            >
              <div
                data-gantt-bar={item.id}
                style={{
                  position: "absolute",
                  left: `${left}%`,
                  width: `${width}%`,
                  top: 2,
                  bottom: 2,
                  borderRadius: 3,
                  background: "var(--primary)",
                  opacity: 0.75,
                  cursor: onReschedule ? "grab" : undefined,
                  transform:
                    drag && drag.itemId === item.id ? `translateX(${drag.dx}px)` : undefined,
                  touchAction: "none",
                }}
                onPointerDown={
                  onReschedule
                    ? (e) => {
                        e.preventDefault();
                        try {
                          (e.target as HTMLElement).setPointerCapture(e.pointerId);
                        } catch {
                          // Synthetic pointers may not be capturable; drag still tracks.
                        }
                        setDrag({
                          itemId: item.id,
                          startX: e.clientX,
                          dx: 0,
                          trackWidth: e.currentTarget.parentElement?.clientWidth ?? 0,
                        });
                      }
                    : undefined
                }
                onPointerMove={
                  onReschedule
                    ? (e) => {
                        if (drag && drag.itemId === item.id) {
                          setDrag({ ...drag, dx: e.clientX - drag.startX });
                        }
                      }
                    : undefined
                }
                onPointerUp={
                  onReschedule
                    ? (e) => {
                        if (!drag || drag.itemId !== item.id) return;
                        const dx = e.clientX - drag.startX;
                        const trackWidth = drag.trackWidth || 1;
                        const spanDays = Math.max(span / DAY_MS, 1);
                        const deltaDays = Math.round((dx / trackWidth) * spanDays);
                        setDrag(null);
                        if (deltaDays === 0) return;
                        const startMs = new Date(item.startDate!).getTime() + deltaDays * DAY_MS;
                        const endMs = new Date(item.endDate!).getTime() + deltaDays * DAY_MS;
                        const [s, en] = snapOffWeekend(startMs, endMs);
                        void onReschedule(item, toIsoDate(s), toIsoDate(en));
                      }
                    : undefined
                }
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
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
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
                  stroke="var(--on-surface-variant)"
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
                stroke="var(--outline-variant)"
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
