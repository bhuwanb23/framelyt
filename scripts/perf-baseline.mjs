// Phase 2.12.4 performance baseline. Local benchmark only, not a CI gate.
// Needs a running API on PERF_BASE_URL (default http://localhost:4000/api/v1).
// Signs up a throwaway user unless PERF_EMAIL/PERF_PASSWORD are set.
// Times each operation N times and prints median, p95, target, pass or fail.
// AI generate latency is measured and printed separately. It has no target here.

const BASE = process.env.PERF_BASE_URL ?? "http://localhost:4000/api/v1";
const N = Number(process.env.PERF_N ?? 20);
const ORIGIN = "http://localhost:4000";

function pct(sorted, p) {
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)];
}

async function timed(label, targetMs, fn) {
  const times = [];
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    await fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const median = pct(times, 50);
  const p95 = pct(times, 95);
  const ok = targetMs === null ? "n/a" : p95 < targetMs ? "PASS" : "MISS";
  console.log(
    `${label.padEnd(34)} median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms target=${targetMs === null ? "measure only" : `< ${targetMs} ms`} ${ok}`,
  );
  return { label, median, p95, targetMs, ok };
}

async function main() {
  let cookie = "";
  const stamp = Date.now();
  const email = process.env.PERF_EMAIL ?? `perf-${stamp}@example.com`;
  const password = process.env.PERF_PASSWORD ?? "TestPass123!";
  const headers = { "Content-Type": "application/json", Origin: ORIGIN };
  if (process.env.PERF_EMAIL) {
    const res = await fetch(`${BASE}/auth/sign-in/email`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password }),
    });
    cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
    if (!cookie) throw new Error("sign-in failed " + res.status);
  } else {
    const res = await fetch(`${BASE}/auth/sign-up/email`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Perf User", email, password }),
    });
    cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
    if (!cookie) throw new Error("sign-up failed " + res.status);
  }
  const auth = { ...headers, Cookie: cookie };
  const call = async (path, opts = {}) => {
    const res = await fetch(`${BASE}${path}`, {
      ...opts,
      headers: { ...auth, ...(opts.headers ?? {}) },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 201)
      throw new Error(`${opts.method ?? "GET"} ${path} -> ${res.status} ${JSON.stringify(body)}`);
    return body;
  };
  const post = (path, data) => call(path, { method: "POST", body: JSON.stringify(data) });

  const ws = await post("/workspaces", { name: `Perf WS ${stamp}` });
  const project = await post(`/workspaces/${ws.id}/projects`, {
    name: "Perf Project",
    status: "ACTIVE",
  });
  const pid = project.id;
  const req1 = await post(`/projects/${pid}/entities`, {
    type: "REQUIREMENT",
    title: "Perf requirement",
    payload: { statement: "Perf statement text" },
  });
  const task1 = await post(`/projects/${pid}/entities`, {
    type: "TASK",
    title: "Perf task",
    payload: { description: "Perf task text" },
  });
  await post(`/entities/${task1.id}/relationships`, { targetId: req1.id, type: "IMPLEMENTS" });
  const art = await post(`/projects/${pid}/artifacts`, {
    type: "DOCUMENT",
    title: "Perf spec",
    contentFormat: "TEXT",
    content: "Perf requirement content",
  });
  await post(`/projects/${pid}/knowledge/ingest`, {
    sourceKind: "TEXT",
    title: "Perf notes",
    text: "Perf requirement keyword passage for search timing. ".repeat(10),
  });

  console.log(`Base: ${BASE}  N=${N}  project=${pid}`);
  await timed("workspace retrieval", 300, () => call(`/workspaces/${ws.id}`));
  await timed("entity retrieval", 300, () => call(`/entities/${req1.id}`));
  await timed("artifact metadata retrieval", 300, () => call(`/artifacts/${art.id}`));
  await timed("relationship traversal (trace)", 500, () => call(`/entities/${task1.id}/trace`));
  await timed("knowledge retrieval (search)", 1000, () =>
    post(`/projects/${pid}/search`, { query: "perf requirement", mode: "keyword", limit: 5 }),
  );
  await timed("change impact analysis", 1000, () =>
    post(`/entities/${req1.id}/impact`, { maxDepth: 3 }),
  );
  await timed("agent tool dispatch (ask read)", 500, () =>
    post(`/projects/${pid}/agent-runs`, {
      mode: "ASK",
      prompt: "perf read",
      steps: [{ tool: "project.read", input: {} }],
    }),
  );
  await timed("AI generate (test provider)", null, () =>
    post("/ai/generate", { messages: [{ role: "user", content: "perf ping" }] }),
  );
  console.log(
    "Done. Local machine, SQLite, test AI provider. Targets are baselines, not guarantees.",
  );
}

main().catch((e) => {
  console.error("PERF FAILED:", e.message);
  process.exit(1);
});
