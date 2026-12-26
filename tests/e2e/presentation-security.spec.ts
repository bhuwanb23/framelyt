import { existsSync, statSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.23: security audit — outsider denied on every
 * guarded presentation route, viewer (read-only member) can
 * read but never write, IMAGE src allowlist, payload byte cap,
 * export retention sweep, and notes autosave.
 */

async function fillSettled(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await locator.fill(value);
    try {
      await expect(locator).toHaveValue(value, { timeout: 5_000 });
      return;
    } catch {
      // Hydration reset the value; refill.
    }
  }
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

const API = "http://localhost:4000/api/v1";
type Hdrs = { Cookie: string };
type Json = Record<string, unknown>;

async function signupViaApi(name: string, email: string): Promise<Hdrs> {
  const ctx = await pwRequest.newContext();
  try {
    const res = await ctx.post(`${API}/auth/sign-up/email`, {
      data: { name, email, password: "TestPass123!" },
    });
    expect([200, 201], `signup ${email}`).toContain(res.status());
    const setCookie = res.headers()["set-cookie"] ?? "";
    const Cookie = setCookie
      .split(/,(?=\s*[^;]+?=)/)
      .map((c) => c.split(";")[0]!.trim())
      .filter(Boolean)
      .join("; ");
    expect(Cookie).toBeTruthy();
    return { Cookie };
  } finally {
    await ctx.dispose();
  }
}

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

const denied = (status: number) => [403, 404].includes(status);

test("security: outsider/viewer authz audit, image allowlist, payload cap, retention, autosave", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-sec-${stamp}@example.com`;
  const wsName = `PresSec WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Security User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Security Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Security Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Sec Outsider", `pres-sec-out-${stamp}@example.com`);
  const viewerEmail = `pres-sec-view-${stamp}@example.com`;
  const viewer = await signupViaApi("Sec Viewer", viewerEmail);

  const workspaces = (await readJson(
    await request.get(`${API}/workspaces`, { headers: owner }),
  )) as unknown as Array<{ id: string; name: string }>;
  const ws = workspaces.find((w) => w.name === wsName);
  expect(ws).toBeTruthy();
  const addMember = await request.post(`${API}/workspaces/${ws?.id}/members`, {
    headers: owner,
    data: { email: viewerEmail, role: "viewer" },
  });
  expect(addMember.status(), await addMember.text()).toBe(201);

  const deckRes = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers: owner,
      data: { title: "Security Deck" },
    }),
  );
  const deckId = deckRes.id as string;
  const freshDeck = async (): Promise<Json> =>
    readJson(await request.get(`${API}/presentations/${deckId}`, { headers: owner }));
  const slide1 = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data: {
        expectedVersion: deckRes.version,
        elements: [
          { id: "t-1", kind: "TEXT", text: "Guarded", x: 60, y: 60, width: 600, height: 80 },
        ],
      },
    }),
  );
  const slide1Id = slide1.id as string;
  const slide1Version = slide1.version as number;

  // ── Outsider: every guarded route denies (403/404) ──────────
  const outsiderReads = [
    `${API}/presentations/${deckId}`,
    `${API}/presentations/${deckId}/slides`,
    `${API}/slides/${slide1Id}`,
    `${API}/presentations/${deckId}/history`,
    `${API}/presentations/${deckId}/comments`,
    `${API}/presentations/${deckId}/activity`,
    `${API}/presentations/${deckId}/exports`,
    `${API}/presentations/${deckId}/quality`,
    `${API}/presentations/${deckId}/stale`,
    `${API}/presentations/${deckId}/branches`,
    `${API}/presentations/${deckId}/diff?fromVersion=1&toVersion=1`,
    `${API}/presentations/${deckId}/shares`,
    `${API}/presentations/${deckId}/references`,
    `${API}/presentations/${deckId}/slides/${slide1Id}/visuals`,
  ];
  for (const url of outsiderReads) {
    const res = await request.get(url, { headers: outsider });
    expect(denied(res.status()), `outsider GET ${url} -> ${res.status()}`).toBe(true);
  }
  const outsiderWrites: Array<{ method: "patch" | "post"; url: string; data: unknown }> = [
    { method: "post", url: `${API}/presentations/${deckId}/comments`, data: { body: "intrusion" } },
    { method: "post", url: `${API}/presentations/${deckId}/exports`, data: { format: "JSON" } },
    { method: "post", url: `${API}/presentations/${deckId}/shares`, data: {} },
    {
      method: "patch",
      url: `${API}/slides/${slide1Id}`,
      data: { expectedVersion: slide1Version, speakerNotes: "pwned" },
    },
  ];
  for (const w of outsiderWrites) {
    const res = await request[w.method](w.url, { headers: outsider, data: w.data });
    expect(
      denied(res.status()),
      `outsider ${w.method.toUpperCase()} ${w.url} -> ${res.status()}`,
    ).toBe(true);
  }

  // ── Viewer: reads pass, writes are 403 ──────────────────────
  for (const url of [
    `${API}/presentations/${deckId}`,
    `${API}/presentations/${deckId}/slides`,
    `${API}/slides/${slide1Id}`,
    `${API}/presentations/${deckId}/comments`,
    `${API}/presentations/${deckId}/quality`,
  ]) {
    const res = await request.get(url, { headers: viewer });
    expect(res.status(), `viewer GET ${url}`).toBe(200);
  }
  const viewerWrites: Array<{ method: "patch" | "post" | "delete"; url: string; data: unknown }> = [
    {
      method: "patch",
      url: `${API}/presentations/${deckId}`,
      data: { title: "Viewer edit", expectedVersion: (await freshDeck()).version },
    },
    {
      method: "post",
      url: `${API}/presentations/${deckId}/slides`,
      data: { expectedVersion: (await freshDeck()).version },
    },
    {
      method: "patch",
      url: `${API}/slides/${slide1Id}`,
      data: { expectedVersion: slide1Version, speakerNotes: "viewer was here" },
    },
    {
      method: "post",
      url: `${API}/slides/${slide1Id}/elements`,
      data: {
        expectedVersion: slide1Version,
        element: { id: "vx-1", kind: "TEXT", text: "nope", x: 0, y: 0, width: 100, height: 40 },
      },
    },
    {
      method: "post",
      url: `${API}/presentations/${deckId}/comments`,
      data: { body: "viewer comment" },
    },
    { method: "post", url: `${API}/presentations/${deckId}/exports`, data: { format: "JSON" } },
    { method: "post", url: `${API}/presentations/${deckId}/shares`, data: {} },
    { method: "post", url: `${API}/presentations/${deckId}/speaker-notes`, data: {} },
    {
      method: "post",
      url: `${API}/presentations/${deckId}/narrative-outline`,
      data: { goal: "Viewer tries to generate an outline" },
    },
    { method: "post", url: `${API}/presentations/${deckId}/quality-review`, data: {} },
    { method: "post", url: `${API}/presentations/${deckId}/refresh-proposals`, data: {} },
    {
      method: "post",
      url: `${API}/presentations/${deckId}/branches`,
      data: { name: "Viewer branch" },
    },
    {
      method: "post",
      url: `${API}/presentations/${deckId}/transition`,
      data: { action: "submit", expectedVersion: (await freshDeck()).version },
    },
  ];
  for (const w of viewerWrites) {
    const res = await request[w.method](w.url, { headers: viewer, data: w.data });
    expect(res.status(), `viewer ${w.method.toUpperCase()} ${w.url} -> ${res.status()}`).toBe(403);
  }

  // ── IMAGE src allowlist (schema-level, owner writes) ───────
  const imgSlide = (src: string) => ({
    expectedVersion: -1, // replaced below with fresh deck version
    elements: [{ id: "im-1", kind: "IMAGE", src, x: 0, y: 0, width: 200, height: 120 }],
  });
  for (const bad of [
    "javascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "ftp://x/y.png",
  ]) {
    const data = { ...imgSlide(bad), expectedVersion: (await freshDeck()).version };
    const res = await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data,
    });
    expect(res.status(), `bad src ${bad}`).toBe(400);
  }
  const good = await request.post(`${API}/presentations/${deckId}/slides`, {
    headers: owner,
    data: {
      ...imgSlide("https://example.com/pic.png"),
      expectedVersion: (await freshDeck()).version,
    },
  });
  expect(good.status(), await good.text()).toBeLessThan(300);

  // ── Payload byte cap: oversized slide update -> 413 ────────
  const bigText = "x".repeat(4900);
  const bigElements = Array.from({ length: 150 }, (_, i) => ({
    id: `big-${i}`,
    kind: "TEXT",
    text: bigText,
    x: 0,
    y: 0,
    width: 100,
    height: 40,
  }));
  const capRes = await request.patch(`${API}/slides/${slide1Id}`, {
    headers: owner,
    data: { expectedVersion: slide1Version, elements: bigElements },
  });
  expect(capRes.status(), `oversized slide -> ${capRes.status()}`).toBe(413);

  // ── Export retention sweep ──────────────────────────────────
  const exportAndWait = async (format: string): Promise<Json> => {
    const created = await readJson(
      await request.post(`${API}/presentations/${deckId}/exports`, {
        headers: owner,
        data: { format },
      }),
    );
    const jobId = created.id as string;
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API}/presentations/${deckId}/exports/${jobId}`, {
            headers: owner,
          });
          const body = JSON.parse(await res.text()) as { status: string };
          return body.status;
        },
        { timeout: 60_000 },
      )
      .toBe("COMPLETED");
    return created;
  };
  const jsonJob = await exportAndWait("JSON");
  const candidates = [
    join(process.cwd(), "apps/api/exports", `${jsonJob.id as string}.json`),
    join(process.cwd(), "exports", `${jsonJob.id as string}.json`),
  ];
  const stored = candidates.find((c) => existsSync(c));
  expect(stored, "export artifact on disk").toBeTruthy();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  utimesSync(stored as string, thirtyDaysAgo, thirtyDaysAgo);
  expect(statSync(stored as string).mtime.getTime()).toBeLessThan(
    Date.now() - 7 * 24 * 60 * 60 * 1000,
  );
  await page.waitForTimeout(6000); // clear the 5s sweep throttle
  await exportAndWait("SVG"); // triggers the sweep
  await expect.poll(() => !existsSync(stored as string), { timeout: 15_000 }).toBe(true);
  const sweptDownload = await request.get(
    `${API}/presentations/${deckId}/exports/${jsonJob.id as string}/download`,
    { headers: owner },
  );
  expect(sweptDownload.status()).toBe(404);

  // ── Notes autosave (UI, no Save click) ──────────────────────
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });
  const notes = page.locator('textarea[aria-label="Speaker notes"]');
  await expect(notes).toBeVisible({ timeout: 20_000 });
  await fillSettled(notes, "Autosave probe 6789");
  await expect
    .poll(
      async () => {
        const res = await request.get(`${API}/slides/${slide1Id}`, { headers: owner });
        const body = JSON.parse(await res.text()) as { speakerNotes?: string | null };
        return body.speakerNotes ?? "";
      },
      { timeout: 20_000 },
    )
    .toContain("Autosave probe 6789");
  await expect(page.getByText(/Autosaved/)).toBeVisible({ timeout: 20_000 });
});
