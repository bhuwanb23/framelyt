"use client";

import type { RoadmapItemDto } from "@onesource/shared";

/**
 * Stage 3.9.6 static (non-drag) roadmap views: Timeline, Quarterly,
 * Release, Goal-based. Pure renderings of canonical items.
 */
function quarterKey(item: RoadmapItemDto): string {
  const raw = item.startDate ?? item.targetDate;
  if (!raw) return "Unscheduled";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Unscheduled";
  return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}

function StaticCard({
  item,
  onSelectItem,
}: {
  item: RoadmapItemDto;
  onSelectItem: (item: RoadmapItemDto) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelectItem(item)}
      style={{
        display: "block",
        width: "100%",
        textAlign: "left",
        border: "1px solid var(--outline-variant)",
        borderRadius: 6,
        padding: "6px 8px",
        background: "transparent",
        color: "inherit",
        cursor: "pointer",
      }}
    >
      <span className="text-sm font-medium">{item.title}</span>
      <span className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
        {item.itemType} · {item.planningStatus}
        {item.priority != null ? ` · P${item.priority}` : ""}
      </span>
    </button>
  );
}

function StaticColumn({
  title,
  items,
  onSelectItem,
}: {
  title: string;
  items: RoadmapItemDto[];
  onSelectItem: (item: RoadmapItemDto) => void;
}) {
  return (
    <section
      aria-label={`View column ${title}`}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        minWidth: 200,
        flex: "0 0 auto",
      }}
    >
      <h5 className="text-sm font-semibold">{title}</h5>
      {items.map((item) => (
        <StaticCard key={item.id} item={item} onSelectItem={onSelectItem} />
      ))}
      {items.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          No items.
        </p>
      ) : null}
    </section>
  );
}

export function RoadmapsTimelineView({
  items,
  onSelectItem,
}: {
  items: RoadmapItemDto[];
  onSelectItem: (item: RoadmapItemDto) => void;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {[...items]
        .sort((a, b) => (a.startDate ?? "9999").localeCompare(b.startDate ?? "9999"))
        .map((item) => (
          <li key={item.id} className="text-sm">
            <button type="button" onClick={() => onSelectItem(item)}>
              {item.title} — {item.startDate?.slice(0, 10) ?? "no start"} →{" "}
              {item.endDate?.slice(0, 10) ?? "no end"} · {item.planningStatus}
            </button>
          </li>
        ))}
      {items.length === 0 ? <li className="text-sm">No items.</li> : null}
    </ul>
  );
}

export function RoadmapsQuarterlyView({
  items,
  onSelectItem,
}: {
  items: RoadmapItemDto[];
  onSelectItem: (item: RoadmapItemDto) => void;
}) {
  const groups = new Map<string, RoadmapItemDto[]>();
  for (const item of items) {
    const key = quarterKey(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return (
    <div className="flex gap-2" style={{ overflowX: "auto" }}>
      {[...groups.entries()].map(([key, groupItems]) => (
        <StaticColumn key={key} title={key} items={groupItems} onSelectItem={onSelectItem} />
      ))}
    </div>
  );
}

export function RoadmapsReleaseView({
  items,
  onSelectItem,
}: {
  items: RoadmapItemDto[];
  onSelectItem: (item: RoadmapItemDto) => void;
}) {
  const releases = items.filter((i) => i.itemType === "RELEASE");
  const orphans = items.filter(
    (i) => i.itemType !== "RELEASE" && !releases.some((r) => r.id === i.parentId),
  );
  return (
    <div className="flex flex-col gap-2">
      {releases.map((release) => (
        <div key={release.id}>
          <h5 className="text-sm font-semibold">
            {release.title} · {release.planningStatus}
            {release.targetDate ? ` · target ${release.targetDate.slice(0, 10)}` : ""}
            {release.committedDate ? ` · committed ${release.committedDate.slice(0, 10)}` : ""}
          </h5>
          <div className="flex gap-2" style={{ overflowX: "auto" }}>
            <StaticColumn
              title="In release"
              items={items.filter((i) => i.parentId === release.id)}
              onSelectItem={onSelectItem}
            />
          </div>
        </div>
      ))}
      <StaticColumn title="Unassigned" items={orphans} onSelectItem={onSelectItem} />
    </div>
  );
}

export function RoadmapsGoalView({
  items,
  onSelectItem,
  goalTitles,
}: {
  items: RoadmapItemDto[];
  onSelectItem: (item: RoadmapItemDto) => void;
  goalTitles: Map<string, string>;
}) {
  const groups = new Map<string, RoadmapItemDto[]>();
  for (const item of items) {
    const titles =
      item.goalIds.length > 0
        ? item.goalIds.map((g) => goalTitles.get(g) ?? "Unknown goal")
        : ["No goal"];
    for (const title of titles) {
      groups.set(title, [...(groups.get(title) ?? []), item]);
    }
  }
  return (
    <div className="flex gap-2" style={{ overflowX: "auto" }}>
      {[...groups.entries()].map(([key, groupItems]) => (
        <StaticColumn key={key} title={key} items={groupItems} onSelectItem={onSelectItem} />
      ))}
    </div>
  );
}
