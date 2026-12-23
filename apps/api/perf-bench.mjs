/**
 * Stage 3.10.23 perf benchmark harness (throwaway-safe: uses its own perf.db).
 *
 * Boots the built API against a scratch SQLite DB, seeds deterministic
 * datasets (100 / 200 / 500 / 1k / 2k / 10k tasks + a 500-node dependency
 * chain), then measures HTTP latency distributions for the budgeted paths:
 *   - task lookup      p95 < 200ms
 *   - task list        p95 < 500ms   (2k and 10k projects)
 *   - board 200        < 2s          (list fetch + client-side filterTasks)
 *   - graph traversal  p95 < 1s      (500 nodes)
 *   - CSV export 1000  p95 < 5s
 *
 * Usage (from apps/api, after `pnpm --filter @onesource/api build`):
 *   $env:DATABASE_URL='file:./perf.db'  (migrate deploy first, from packages/database)
 *   node perf-bench.mjs
 * Results print as JSON and are written to perf-results.json beside this file.
 */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "@onesource/database";
import { filterTasks } from "@onesource/shared";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4100;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const DATABASE_URL = process.env.DATABASE_URL ?? "file:./perf.db";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stats(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? 0;
  return {
    samples: sorted.length,
    p50: round(pick(0.5)),
    p95: round(pick(0.95)),
    max: round(sorted[sorted.length - 1] ?? 0),
  };
}
const round = (n) => Math.round(n * 10) / 10;

async function timed(fn) {
  const t0 = performance.now();
  const out = await fn();
  return { ms: performance.now() - t0, out };
}

async function bench(name, samples, warmup, fn) {
  for (let i = 0; i < warmup; i++) await fn();
  const times = [];
  for (let i = 0; i < samples; i++) times.push((await timed(fn)).ms);
  return { name, ...stats(times) };
}

async function waitForServer(child, timeoutMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (child.exitCode !== null) throw new Error(`api exited early with code ${child.exitCode}`);
    try {
      await fetch(`${BASE}/projects/perf-probe/tasks`, { redirect: "manual" });
      return;
    } catch {
      await sleep(500);
    }
  }
  throw new Error("api did not come up in time");
}

async function main() {
  const child = spawn("node", [path.join(here, "dist/main.js")], {
    cwd: here,
    env: { ...process.env, DATABASE_URL, API_PORT: String(PORT), PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", (d) => process.stderr.write(`[api] ${d}`));
  child.stdout.on("data", (d) => process.stderr.write(`[api-out] ${d}`));

  const results = { databaseUrl: DATABASE_URL, budgets: {} };
  try {
    await waitForServer(child);

    // Auth: create the bench owner through the real API.
    const stamp = Date.now();
    const email = `perf-owner-${stamp}@example.com`;
    const signup = await fetch(`${BASE}/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:4000" },
      body: JSON.stringify({ name: "Perf Owner", email, password: "TestPass123!" }),
    });
    if (!signup.ok) throw new Error(`signup failed: ${signup.status} ${await signup.text()}`);
    const cookie = (signup.headers.get("set-cookie") ?? "").split(";")[0];
    const authHeaders = {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: "http://localhost:4000",
    };
    const owner = await prisma.user.findUnique({ where: { email } });
    if (!owner) throw new Error("seeded owner not found");

    const wsRes = await fetch(`${BASE}/workspaces`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ name: `Perf WS ${stamp}` }),
    });
    const ws = await wsRes.json();
    const workspaceId = ws.id;

    async function mkProject(name) {
      const res = await fetch(`${BASE}/workspaces/${workspaceId}/projects`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ name, status: "ACTIVE" }),
      });
      const body = await res.json();
      return body.id;
    }

    const STATUSES = ["BACKLOG", "READY", "IN_PROGRESS", "IN_REVIEW", "DONE"];
    async function seedTasks(projectId, tag, count) {
      const seed = [];
      for (let i = 0; i < count; i++) {
        seed.push({
          id: `pb-${tag}-${stamp}-${i}`,
          key: `PB${tag}-${i}`,
          projectId,
          workspaceId,
          title: `Perf task ${tag} number ${i}`,
          status: STATUSES[i % STATUSES.length],
          priority: ["LOW", "MEDIUM", "HIGH", "CRITICAL"][i % 4],
          priorityRank: i,
          estimateValue: 2,
          estimateUnit: "HOURS",
          estimateUncertain: i % 5 === 0,
          acceptanceCriteriaJson: JSON.stringify([`criteria ${i}`]),
        });
      }
      for (let off = 0; off < seed.length; off += 1000) {
        await prisma.task.createMany({ data: seed.slice(off, off + 1000) });
      }
      return seed.map((t) => t.id);
    }

    const sizes = { p100: 100, p200: 200, p500: 500, p1000: 1000, p2k: 2000, p10k: 10000 };
    const projects = {};
    const ids = {};
    for (const [name, count] of Object.entries(sizes)) {
      const pid = await mkProject(`Perf ${name}`);
      projects[name] = pid;
      ids[name] = await seedTasks(pid, name, count);
    }
    // 500-node dependency chain project.
    const graphPid = await mkProject("Perf graph500");
    projects.graph = graphPid;
    const graphIds = await seedTasks(graphPid, "graph", 500);
    const deps = [];
    for (let i = 0; i < graphIds.length - 1; i++) {
      deps.push({
        fromTaskId: graphIds[i],
        toTaskId: graphIds[i + 1],
        type: "BLOCKS",
        createdById: owner.id,
      });
    }
    for (let off = 0; off < deps.length; off += 500) {
      await prisma.taskDependency.createMany({ data: deps.slice(off, off + 500) });
    }
    results.seeded = { ...sizes, graphChain: 500 };

    const get = async (p) => {
      const res = await fetch(`${BASE}${p}`, { headers: authHeaders });
      if (!res.ok) throw new Error(`GET ${p} -> ${res.status}`);
      return res;
    };

    // 1) Task lookup p95 (2k project, spread of ids).
    const lookupIds = ids.p2k.filter((_, i) => i % 33 === 0);
    let li = 0;
    results.budgets.lookup = await bench("lookup", 60, 5, async () => {
      const id = lookupIds[li++ % lookupIds.length];
      await (await get(`/tasks/${id}`)).json();
    });

    // 2) List p95 on 2k and 10k.
    results.budgets.list2k = await bench("list-2k", 25, 3, async () => {
      await (await get(`/projects/${projects.p2k}/tasks`)).json();
    });
    results.budgets.list10k = await bench("list-10k", 15, 2, async () => {
      await (await get(`/projects/${projects.p10k}/tasks`)).json();
    });
    // Diagnostic: split server TTFB vs body transfer+parse for the 10k list.
    {
      const ttfb = [];
      const total = [];
      const parse = [];
      for (let i = 0; i < 7; i++) {
        const t0 = performance.now();
        const res = await fetch(`${BASE}/projects/${projects.p10k}/tasks`, {
          headers: authHeaders,
        });
        const t1 = performance.now();
        const text = await res.text();
        const t2 = performance.now();
        JSON.parse(text);
        const t3 = performance.now();
        ttfb.push(t1 - t0);
        total.push(t2 - t0);
        parse.push(t3 - t2);
      }
      results.diagnostics = {
        list10kTtfb: stats(ttfb),
        list10kTotal: stats(total),
        list10kClientParse: stats(parse),
      };
    }

    // 3) Board-200 path: list fetch + client-side filterTasks over the payload.
    const board = await timed(async () => {
      const tasks = await (await get(`/projects/${projects.p200}/tasks`)).json();
      return filterTasks(tasks, { statuses: ["READY", "IN_PROGRESS"] }).length;
    });
    results.budgets.board200 = { ms: round(board.ms), filtered: board.out, budgetMs: 2000 };

    // 4) Dependency graph traversal (500 nodes).
    results.budgets.graph500 = await bench("graph-500", 15, 3, async () => {
      await (await get(`/projects/${projects.graph}/tasks/dependency-graph`)).json();
    });

    // 5) CSV export of 1000 rows.
    results.budgets.csv1000 = await bench("csv-1000", 8, 2, async () => {
      const text = await (await get(`/projects/${projects.p1000}/tasks/export?format=csv`)).text();
      return text.length;
    });

    const checks = [
      ["lookup p95 < 200ms", results.budgets.lookup.p95 < 200, results.budgets.lookup.p95],
      ["list-2k p95 < 500ms", results.budgets.list2k.p95 < 500, results.budgets.list2k.p95],
      ["list-10k p95 < 500ms", results.budgets.list10k.p95 < 500, results.budgets.list10k.p95],
      ["board-200 < 2000ms", results.budgets.board200.ms < 2000, results.budgets.board200.ms],
      ["graph-500 p95 < 1000ms", results.budgets.graph500.p95 < 1000, results.budgets.graph500.p95],
      ["csv-1000 p95 < 5000ms", results.budgets.csv1000.p95 < 5000, results.budgets.csv1000.p95],
    ];
    results.verdicts = checks.map(([name, pass, measured]) => ({ name, pass, measured }));
    results.allPass = checks.every(([, pass]) => pass);
  } finally {
    child.kill("SIGTERM");
    await sleep(500);
    await prisma.$disconnect();
  }

  const outPath = path.join(here, "perf-results.json");
  writeFileSync(outPath, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  console.log(`\nwritten: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
