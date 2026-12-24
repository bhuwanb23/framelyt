import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "@onesource/database";
import { afterAll, describe, expect, it } from "vitest";
import { analyzeGraph } from "./graph/graph-analysis";
import { diffProjections } from "./graph/graph-diff";

/**
 * Stage 3.12.23 opt-in benchmark (NOT part of the normal suite).
 *
 * Run with:
 *   cd packages/database && DATABASE_URL=file:./perf.db pnpm exec prisma db push
 *   cd ../../apps/api && GRAPH_BENCH=1 DATABASE_URL=file:./perf.db \
 *     pnpm exec vitest run src/graph-benchmark.test.ts
 *
 * Timings are (a) the exact Prisma queries the projection engine issues and
 * (b) the pure engines (analyze/diff) on capped 500-node DTO projections,
 * plus an in-memory level-BFS replica of the traversal shape. Full HTTP p95
 * needs a deployed server and is out of scope for this local script.
 * Results are written to brag-output/work/graph-benchmark.json.
 */

const RUN = process.env.GRAPH_BENCH === "1";
const KINDS = ["REQUIREMENT", "TASK", "DECISION", "GOAL", "FEATURE", "INSIGHT"] as const;
const EDGE_TYPES = ["SUPPORTED_BY", "RELATES_TO", "BLOCKS", "REFERENCES"] as const;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

async function timedMedian(fn: () => Promise<void> | void, runs = 3): Promise<number> {
  const times: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const started = Date.now();
    await fn();
    times.push(Date.now() - started);
  }
  return median(times);
}

interface SeededGraph {
  projectId: string;
  ids: string[];
  edges: Array<{ source: string; target: string }>;
}

async function seedGraph(
  label: string,
  userId: string,
  workspaceId: string,
  nodeCount: number,
  edgeCount: number,
): Promise<SeededGraph> {
  const project = await prisma.project.create({
    data: { name: `bench-${label}`, workspaceId, ownerId: userId },
  });
  const ids = Array.from({ length: nodeCount }, () => randomUUID());
  for (let start = 0; start < ids.length; start += 1000) {
    const chunk = ids.slice(start, start + 1000);
    await prisma.productEntity.createMany({
      data: chunk.map((id, i) => ({
        id,
        workspaceId,
        projectId: project.id,
        type: KINDS[(start + i) % KINDS.length],
        title: `Bench ${label} ${start + i}`,
        status: "ACTIVE",
        payloadJson: "{}",
        createdBy: userId,
        updatedBy: userId,
      })),
    });
  }
  // Deterministic stride construction, deduped on the unique triple.
  // Each round r emits one edge per node: i -> (7919i + 104729r + 13) mod N
  // with type rotating by (i + r). 7919 is coprime with the dataset sizes
  // used here, so a round yields ~N distinct pairs; rounds accumulate until
  // the target count or a safety bound (found the hard way: sequential-LCG
  // pairs collapse onto a lattice and starve dedupe).
  const seen = new Set<string>();
  const rels: Array<{ sourceId: string; targetId: string; type: string }> = [];
  for (let round = 0; rels.length < edgeCount && round < 500; round += 1) {
    for (let i = 0; i < nodeCount && rels.length < edgeCount; i += 1) {
      const source = ids[i]!;
      const target = ids[(i * 7919 + round * 104729 + 13) % nodeCount]!;
      if (source === target) continue;
      const type = EDGE_TYPES[(i + round) % EDGE_TYPES.length]!;
      const key = `${source}|${target}|${type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rels.push({ sourceId: source, targetId: target, type });
    }
  }
  for (let start = 0; start < rels.length; start += 2000) {
    await prisma.relationship.createMany({
      data: rels.slice(start, start + 2000).map((r) => ({ ...r, createdBy: userId })),
    });
  }
  return { projectId: project.id, ids, edges: rels };
}

describe.skipIf(!RUN)("graph benchmark (opt-in, 3.12.23)", () => {
  const results: Record<string, unknown> = {};
  let userId = "";
  let workspaceId = "";

  afterAll(async () => {
    const outPath = fileURLToPath(
      new URL("../../../brag-output/work/graph-benchmark.json", import.meta.url),
    );
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(results, null, 2));
    // eslint-disable-next-line no-console
    console.log("GRAPH_BENCH_JSON", JSON.stringify(results));
    if (workspaceId) await prisma.workspace.delete({ where: { id: workspaceId } }).catch(() => {});
    if (userId) await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    await prisma.$disconnect();
  });

  it("seeds datasets and times projection queries + engines", async () => {
    const user = await prisma.user.create({
      data: { name: "Bench", email: `bench-${Date.now()}@example.test` },
    });
    userId = user.id;
    const workspace = await prisma.workspace.create({ data: { name: "Bench WS" } });
    workspaceId = workspace.id;

    const datasets = [
      { label: "small-100", nodes: 100, edges: 400 },
      { label: "medium-1k", nodes: 1000, edges: 4000 },
      { label: "large-10k", nodes: 10000, edges: 40000 },
      { label: "dense-100k-rels", nodes: 2500, edges: 100000 },
    ];

    for (const dataset of datasets) {
      const seeded = await seedGraph(
        dataset.label,
        userId,
        workspaceId,
        dataset.nodes,
        dataset.edges,
      );
      try {
        const projectionQueryMs = await timedMedian(async () => {
          const entities = await prisma.productEntity.findMany({
            where: { projectId: seeded.projectId, status: { not: "ARCHIVED" } },
            select: { id: true, type: true, title: true, status: true },
            orderBy: { updatedAt: "desc" },
            take: 501,
          });
          const ids = entities.slice(0, 500).map((e) => e.id);
          await prisma.relationship.findMany({
            where: { sourceId: { in: ids }, targetId: { in: ids } },
            select: { id: true, sourceId: true, targetId: true, type: true },
          });
        });

        const capIds = seeded.ids.slice(0, 500);
        const capSet = new Set(capIds);
        const dtoProjection = {
          centerId: null,
          truncated: dataset.nodes > 500,
          nodes: capIds.map((id, i) => ({
            id,
            kind: KINDS[i % KINDS.length],
            title: `Bench node ${i}`,
            status: "ACTIVE" as const,
            depth: 0,
            stale: false,
            evidenceCount: i % 3,
          })),
          edges: seeded.edges
            .filter((e) => capSet.has(e.source) && capSet.has(e.target))
            .slice(0, 5000)
            .map((e, i) => ({
              id: `be${i}`,
              sourceId: e.source,
              targetId: e.target,
              type: "SUPPORTED_BY" as const,
              provenance: "CONFIRMED" as const,
              verificationStatus: "UNVERIFIED" as const,
            })),
        };
        const analyzeMs = await timedMedian(() =>
          analyzeGraph(dtoProjection as never, { extended: true }),
        );
        const mutated = {
          ...dtoProjection,
          nodes: dtoProjection.nodes.slice(0, 490),
        };
        const diffMs = await timedMedian(() =>
          diffProjections(dtoProjection as never, mutated as never),
        );

        // In-memory level-BFS replica of the neighborhood traversal shape.
        const adjacency = new Map<string, string[]>();
        for (const e of seeded.edges) {
          const list = adjacency.get(e.source) ?? [];
          list.push(e.target);
          adjacency.set(e.source, list);
          const back = adjacency.get(e.target) ?? [];
          back.push(e.source);
          adjacency.set(e.target, back);
        }
        const bfsMs = await timedMedian(() => {
          const visited = new Set<string>([seeded.ids[0]!]);
          let frontier = [seeded.ids[0]!];
          for (let depth = 0; depth < 5 && frontier.length > 0; depth += 1) {
            const nextFrontier: string[] = [];
            for (const id of frontier) {
              for (const neighbor of adjacency.get(id) ?? []) {
                if (!visited.has(neighbor)) {
                  visited.add(neighbor);
                  nextFrontier.push(neighbor);
                }
              }
            }
            frontier = nextFrontier;
          }
        });

        results[dataset.label] = {
          nodes: dataset.nodes,
          edges: seeded.edges.length,
          projectionQueryMs,
          analyze500Ms: analyzeMs,
          diff500Ms: diffMs,
          bfsReplicaDepth5Ms: bfsMs,
        };
        // eslint-disable-next-line no-console
        console.log(
          `BENCH ${dataset.label}: projectionQuery=${projectionQueryMs}ms analyze500=${analyzeMs}ms diff500=${diffMs}ms bfs5=${bfsMs}ms`,
        );
      } finally {
        await prisma.project.delete({ where: { id: seeded.projectId } });
      }
    }
    expect(Object.keys(results)).toHaveLength(datasets.length);
  }, 900_000);
});
