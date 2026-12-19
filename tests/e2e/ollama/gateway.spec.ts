import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 1 (Ollama/MiMo validation): Stage 3.2 AI gateway contract on the
 * real local model. Opt-in suite — run with:
 *   $env:OLLAMA_E2E=1; pnpm exec playwright test tests/e2e/ollama/gateway.spec.ts
 * Assertions are semantic (codes, counts, structure), never exact prose:
 * a local 9B's wording is not a contract, its JSON shape and the gateway's
 * gating/error behaviour are.
 */
const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
const OLLAMA_TAGS = "http://localhost:11434/api/tags";
const MODEL = "mimo-v2.6:9b";
const PROVIDER = "openai-compatible";

test.describe.configure({ mode: "serial" });

type Setup = { projectId: string; headers: Record<string, string> };

async function setupProject(page: Page): Promise<Setup> {
  const tag = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Gw Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`ollama-gw-${tag}@test.io`);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const ws = (await (
    await page.request.post(`${API}/workspaces`, {
      headers,
      data: { name: `GW WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `GW Project ${tag}`, slug: `gw-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, headers };
}

function codeOf(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const b = body as { code?: unknown; error?: { code?: unknown } };
  if (typeof b.code === "string") return b.code;
  if (typeof b.error?.code === "string") return b.error.code;
  return undefined;
}

// Environmental gate: distinguish "Ollama not running / model not pulled"
// (environment) from product failures in every test below.
test.beforeAll(async () => {
  const res = await fetch(OLLAMA_TAGS, { signal: AbortSignal.timeout(10_000) });
  expect(res.ok(), "Ollama must be reachable on :11434 (start the Ollama app)").toBeTruthy();
  const body = (await res.json()) as { models?: Array<{ name: string }> };
  const names = (body.models ?? []).map((m) => m.name);
  expect(names, `model ${MODEL} must be pulled (ollama pull ${MODEL})`).toContain(MODEL);
});

test("gateway: models registry reports configured MiMo with full capabilities", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const { headers } = await setupProject(page);
  const res = await request.get(`${API}/ai/models`, { headers });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as {
    providers?: Array<{ id: string; configured: boolean }>;
    models?: Array<{
      provider: string;
      id: string;
      configured?: boolean;
      capabilities?: string[];
    }>;
  };
  const byId = new Map((body.providers ?? []).map((p) => [p.id, p.configured]));
  expect(byId.get(PROVIDER), "openai-compatible must report configured").toBe(true);
  expect(byId.get("anthropic")).toBe(false);
  expect(byId.get("google")).toBe(false);

  const mimo = (body.models ?? []).find((m) => m.provider === PROVIDER && m.id === MODEL);
  expect(mimo, `${MODEL} must be listed by the live registry`).toBeTruthy();
  expect(mimo?.configured).not.toBe(false);
  for (const cap of ["text", "streaming", "structured-output", "tool-calling"]) {
    expect(mimo?.capabilities ?? []).toContain(cap);
  }
});

test("gateway: selection gating rejects bad provider/model before persistence", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const { projectId, headers } = await setupProject(page);
  const send = (extra: Record<string, unknown>) =>
    request.post(`${API}/projects/${projectId}/chat`, {
      headers,
      data: { mode: "ASK", prompt: "gating probe", ...extra },
    });

  const unknownProvider = await send({ provider: "nope-provider" });
  expect(unknownProvider.status()).toBe(400);
  expect(codeOf(await unknownProvider.json())).toBe("AI_PROVIDER_UNKNOWN");

  const unconfigured = await send({ provider: "anthropic" });
  expect(unconfigured.status()).toBe(400);
  expect(codeOf(await unconfigured.json())).toBe("AI_PROVIDER_NOT_CONFIGURED");

  const unknownModel = await send({ provider: PROVIDER, model: "no-such-model-xyz" });
  expect(unknownModel.status()).toBe(400);
  expect(codeOf(await unknownModel.json())).toBe("AI_MODEL_UNKNOWN");

  // Gating happens before persistence: no conversation was created.
  const list = await request.get(`${API}/projects/${projectId}/conversations`, { headers });
  expect(list.ok()).toBeTruthy();
  const listBody = (await list.json()) as { conversations?: unknown[] };
  expect(listBody.conversations ?? []).toHaveLength(0);
});

test("gateway: explicit MiMo ASK send answers through the real model", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const { projectId, headers } = await setupProject(page);
  const res = await request.post(`${API}/projects/${projectId}/chat`, {
    headers,
    data: {
      mode: "ASK",
      prompt: "Reply with one short sentence stating what this project is about.",
      provider: PROVIDER,
      model: MODEL,
    },
  });
  expect(res.status(), await res.text().catch(() => "")).toBe(201);
  const body = (await res.json()) as {
    provider: string;
    model: string;
    assistantMessage?: { content?: string };
  };
  expect(body.provider).toBe(PROVIDER);
  expect(body.model).toBe(MODEL);
  expect((body.assistantMessage?.content ?? "").trim().length).toBeGreaterThan(0);
});

test("gateway: canvas structured output assembles a valid diagram preview", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const { projectId, headers } = await setupProject(page);
  const res = await request.post(`${API}/projects/${projectId}/canvases/generate-preview`, {
    headers,
    data: {
      prompt: "Create a simple three-step user flow for booking a dentist appointment.",
      title: "Gateway Smoke Flow",
    },
  });
  expect(res.status(), await res.text().catch(() => "")).toBe(201);
  const body = (await res.json()) as {
    document?: {
      elements?: Array<{ id: string }>;
      connections?: Array<{ fromElementId?: string; toElementId?: string }>;
    };
    assumptions?: string[];
  };
  const elements = body.document?.elements ?? [];
  expect(elements.length).toBeGreaterThanOrEqual(2);
  const ids = new Set(elements.map((e) => e.id));
  expect(ids.size).toBe(elements.length);
  for (const conn of body.document?.connections ?? []) {
    if (conn.fromElementId) expect(ids.has(conn.fromElementId)).toBeTruthy();
    if (conn.toElementId) expect(ids.has(conn.toElementId)).toBeTruthy();
  }
  expect(Array.isArray(body.assumptions)).toBeTruthy();
});

test("gateway: document structured output returns a schema-shaped preview", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const { projectId, headers } = await setupProject(page);
  const res = await request.post(`${API}/projects/${projectId}/documents/generate`, {
    headers,
    data: { prompt: "Write a short project brief for a dentist appointment booking flow." },
  });
  expect(res.status(), await res.text().catch(() => "")).toBe(201);
  const body = (await res.json()) as {
    title?: string;
    content?: unknown;
    assumptions?: string[];
  };
  expect((body.title ?? "").trim().length).toBeGreaterThan(0);
  expect(JSON.stringify(body.content ?? "").length).toBeGreaterThan(50);
  expect(Array.isArray(body.assumptions)).toBeTruthy();
});

test("gateway: streaming turn emits deltas, completes, and persists", async ({ page, request }) => {
  test.setTimeout(600_000);
  const { projectId, headers } = await setupProject(page);
  const started = await request.post(`${API}/projects/${projectId}/chat/stream`, {
    headers,
    data: {
      mode: "ASK",
      prompt: "Count from one to five, one number per short phrase.",
      provider: PROVIDER,
      model: MODEL,
    },
  });
  expect(started.status(), await started.text().catch(() => "")).toBe(201);
  const startBody = (await started.json()) as {
    assistantMessage?: { id: string };
    conversation?: { id: string };
  };
  const messageId = startBody.assistantMessage?.id ?? "";
  const conversationId = startBody.conversation?.id ?? "";
  expect(messageId).toBeTruthy();

  // Read the persisted-event SSE replay/follow until the terminal event.
  const sse = await fetch(`${API}/projects/${projectId}/chat/messages/${messageId}/stream`, {
    headers: { Cookie: headers.Cookie },
  });
  expect(sse.ok).toBeTruthy();
  expect(sse.headers.get("content-type") ?? "").toContain("text/event-stream");

  const events: Array<{ type?: string; text?: string; delta?: string }> = [];
  const reader = sse.body?.getReader();
  expect(reader).toBeTruthy();
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + 420_000;
  let completed = false;
  while (!completed && Date.now() < deadline && reader) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf("\n\n");
    while (idx >= 0) {
      const frame = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      idx = buffer.indexOf("\n\n");
      const dataLine = frame
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("\n");
      if (!dataLine) continue;
      try {
        const ev = JSON.parse(dataLine) as { type?: string; text?: string; delta?: string };
        events.push(ev);
        if (ev.type === "message.completed" || ev.type === "message.failed") completed = true;
      } catch {
        // Partial frame across reads: keep buffering.
      }
    }
  }
  await reader?.cancel().catch(() => undefined);

  const types = events.map((e) => e.type);
  expect(types).toContain("message.started");
  expect(types.filter((t) => t === "message.delta").length).toBeGreaterThanOrEqual(1);
  expect(types).toContain("message.completed");
  expect(types).not.toContain("message.failed");
  const completedEvent = events.find((e) => e.type === "message.completed");
  expect((completedEvent?.text ?? "").trim().length).toBeGreaterThan(0);

  // The persisted conversation holds exactly the user/assistant pair.
  const detail = await request.get(`${API}/conversations/${conversationId}`, { headers });
  expect(detail.ok()).toBeTruthy();
  const detailBody = (await detail.json()) as {
    messages?: Array<{ role: string; content: string }>;
  };
  expect(detailBody.messages).toHaveLength(2);
  expect(detailBody.messages?.[1]?.role).toBe("assistant");
  expect((detailBody.messages?.[1]?.content ?? "").trim().length).toBeGreaterThan(0);
});
