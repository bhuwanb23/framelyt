import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.14: cross-studio generation — REQUIREMENTS/ROADMAP/
 * TASKS sources assemble grounded context (anchor first, roadmap
 * items included), wrong-kind and unknown anchors 404, and the
 * studio source picker lands the outline in the review panel.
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

type Json = Record<string, unknown>;

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

test("cross-studio: kinds assemble grounded context, bad anchors 404, UI flow", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-xstudio-${stamp}@example.com`;
  const wsName = `PresXStudio WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Cross Studio User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Cross Studio Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Cross Studio Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const requirement = await readJson(
    await request.post(`${API}/projects/${projectId}/requirements`, {
      headers,
      data: {
        title: "Patient can book appointments",
        description: "Patients book an available slot and see a confirmation.",
      },
    }),
  );
  const roadmap = await readJson(
    await request.post(`${API}/projects/${projectId}/roadmaps`, {
      headers,
      data: { title: "2026 Launch Plan" },
    }),
  );
  const roadmapId = roadmap.id as string;
  const item = await readJson(
    await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, title: "Ship beta", itemType: "MILESTONE" },
    }),
  );
  const taskRes = await request.post(`${API}/projects/${projectId}/tasks`, {
    headers,
    data: {
      title: "Build booking page",
      sourceLinks: [{ kind: "REQUIREMENT", id: requirement.id }],
    },
  });
  const task = await readJson(taskRes);
  const taskId = task.id as string;
  expect(taskId).toBeTruthy();

  const fromSource = `${API}/projects/${projectId}/presentations/from-source`;

  // REQUIREMENTS anchor: deck titled after the anchor, context grounded.
  const reqDeck = await readJson(
    await request.post(fromSource, {
      headers,
      data: { sourceKind: "REQUIREMENTS", sourceId: requirement.id },
    }),
  );
  expect((reqDeck.deck as Json).title).toBe("Patient can book appointments");
  expect(reqDeck.contextEntityIds).toContain(requirement.id);
  expect((reqDeck.outline as Json).sourceEntityIds).toContain(requirement.id);

  // ROADMAP anchor pulls its items into context.
  const roadDeck = await readJson(
    await request.post(fromSource, {
      headers,
      data: { sourceKind: "ROADMAP", sourceId: roadmapId },
    }),
  );
  expect(roadDeck.contextEntityIds).toContain(roadmapId);
  expect(roadDeck.contextEntityIds).toContain(item.id);

  // TASKS: tasks live in their own table — the digest rides in the
  // goal, and the task's source-linked requirement is citable.
  const taskDeck = await readJson(
    await request.post(fromSource, { headers, data: { sourceKind: "TASKS" } }),
  );
  expect(taskDeck.contextEntityIds).toContain(requirement.id);
  expect(String((taskDeck.outline as Json).goal)).toContain("Build booking page");
  expect(taskId).toBeTruthy();

  // Wrong-kind anchor and unknown anchor are 404; bogus kind is 400.
  const wrongKind = await request.post(fromSource, {
    headers,
    data: { sourceKind: "DECISIONS", sourceId: requirement.id },
  });
  expect(wrongKind.status()).toBe(404);
  const unknown = await request.post(fromSource, {
    headers,
    data: { sourceKind: "GRAPH", sourceId: "no-such-entity" },
  });
  expect(unknown.status()).toBe(404);
  const bogus = await request.post(fromSource, {
    headers,
    data: { sourceKind: "BLOG" },
  });
  expect(bogus.status()).toBe(400);

  // Studio flow: ROADMAP kind + anchor id → outline review panel.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  await page.getByLabel("Source studio").selectOption("ROADMAP");
  await fillSettled(page.getByLabel("Source entity id"), roadmapId);
  await page.getByRole("button", { name: "Generate from source", exact: true }).click();
  await expect(page.getByText(/Generated .* from ROADMAP/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel("Outline slide 2 title")).toHaveValue("Ship beta (v1, DRAFT)", {
    timeout: 20_000,
  });
});
