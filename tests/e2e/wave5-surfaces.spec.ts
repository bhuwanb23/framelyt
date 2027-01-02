import { expect, test, type Page } from "@playwright/test";

// Wave 5 (docs 21–25): tabbed collaboration dock, explorer favorites +
// entity deep link, real /settings sections, public share pages.

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupIde(
  page: Page,
): Promise<{ workspaceId: string; projectId: string; headers: Record<string, string> }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Wave5 ${tag}`);
  await page.getByLabel(/email/i).first().fill(`wave5-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Wave5 WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Wave5 Project ${tag}`, slug: `wave5-${tag}` },
    })
  ).json()) as { id: string };
  await page.goto(`${WEB}/workspace/${ws.id}/projects/${proj.id}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  return { workspaceId: ws.id, projectId: proj.id, headers };
}

const collabTab = (page: Page, name: RegExp) =>
  page.getByRole("tablist", { name: /collaboration tabs/i }).getByRole("tab", { name });

test("collaboration tabs: share tab reveals slot, Alt+R lands on reviews, prefs persist", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setupIde(page);

  const tablist = page.getByRole("tablist", { name: /collaboration tabs/i });
  await expect(tablist).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("collab-comments-slot")).toBeVisible();
  await expect(page.getByTestId("collab-share-slot")).toBeHidden();

  await collabTab(page, /^share$/i).click();
  await expect(page.getByTestId("collab-share-slot")).toBeVisible({ timeout: 20_000 });

  await page.keyboard.press("Alt+r");
  await expect(collabTab(page, /reviews/i)).toHaveAttribute("aria-selected", "true", {
    timeout: 20_000,
  });
  await expect(page.getByTestId("collab-reviews-slot")).toBeVisible();

  // Team tab hosts collaboration preferences; quiet hours persist server-side.
  await collabTab(page, /^team$/i).click();
  const quiet = page.getByTestId("pref-quiet-enabled");
  await expect(quiet).toBeVisible({ timeout: 20_000 });
  await quiet.check();
  await expect(page.getByTestId("pref-quiet-window")).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  await collabTab(page, /^team$/i).click();
  await expect(page.getByTestId("pref-quiet-enabled")).toBeChecked({ timeout: 20_000 });
});

test("explorer: favorite pins section; entity preview deep-links to studio", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const { projectId, headers } = await setupIde(page);
  const title = "Wave5 favorite req";
  const seed = await request.post(`${API}/projects/${projectId}/entities`, {
    headers,
    data: { type: "REQUIREMENT", title, payload: { statement: "Wave5 probe" } },
  });
  expect(seed.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  const explorer = page.getByLabel("Project explorer");
  await explorer
    .getByRole("button", { name: new RegExp(title) })
    .first()
    .waitFor({
      timeout: 20_000,
    });
  await explorer
    .getByRole("button", { name: `Add ${title} to favorites` })
    .first()
    .click();
  await expect(explorer.getByText("FAVORITES (1)")).toBeVisible({ timeout: 20_000 });

  await explorer
    .getByRole("button", { name: new RegExp(title) })
    .first()
    .click();
  await expect(page.getByRole("button", { name: /edit in requirements/i })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: /edit in requirements/i }).click();
  const nav = page.getByRole("navigation", { name: /feature navigation/i });
  await expect(nav.getByRole("button", { name: /^requirements$/i })).toHaveAttribute(
    "aria-current",
    "page",
    { timeout: 20_000 },
  );
});

test("settings: sections switch, deep link works, reduced motion persists", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);

  await page.goto(`${WEB}/settings?section=notifications`);
  await expect(page.getByTestId("settings-section-notifications")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("pref-quiet-enabled")).toBeVisible({ timeout: 20_000 });

  await page.getByTestId("settings-nav-presence").click();
  await expect(page.getByTestId("settings-section-presence")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("pref-presence-visible")).toBeVisible({ timeout: 20_000 });

  await page.getByTestId("settings-nav-profile").click();
  const nameInput = page.getByTestId("settings-name-input");
  await expect(nameInput).toBeVisible({ timeout: 20_000 });
  // Poll: the prefill effect flushes after first paint, so an immediate
  // read can race it (exposed by the faster AppFrame shell, 2027-01).
  await expect.poll(async () => (await nameInput.inputValue()).length).toBeGreaterThan(0);

  await page.getByTestId("settings-nav-appearance").click();
  await expect(
    page.getByTestId("settings-section-appearance").getByRole("button", { name: /dark theme/i }),
  ).toBeVisible({ timeout: 20_000 });

  await page.goto(`${WEB}/settings?section=accessibility`);
  const reducedMotion = page.getByTestId("settings-reduced-motion");
  await expect(reducedMotion).toBeVisible({ timeout: 20_000 });
  await reducedMotion.check();
  await page.reload();
  await expect(page.getByTestId("settings-reduced-motion")).toBeChecked({ timeout: 20_000 });
});

test("share pages: generic link renders title; presentation viewer navigates", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { workspaceId, projectId, headers } = await setupIde(page);

  const textEl = (id: string, text: string) => ({
    id,
    kind: "TEXT",
    text,
    x: 60,
    y: 60,
    width: 900,
    height: 100,
  });
  const readJson = async (r: { ok(): boolean; json(): Promise<unknown> }) => {
    expect(r.ok()).toBeTruthy();
    return (await r.json()) as Record<string, unknown>;
  };

  // Presentation deck with two slides, shared via API.
  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Wave5 Deck" },
    }),
  );
  const deckId = deck.id as string;
  await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: { expectedVersion: deck.version, elements: [textEl("t-1", "Wave5 opener")] },
    }),
  );
  const deckNow = await readJson(await request.get(`${API}/presentations/${deckId}`, { headers }));
  await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: { expectedVersion: deckNow.version, elements: [textEl("t-2", "Wave5 closer")] },
    }),
  );
  const share = await readJson(
    await request.post(`${API}/presentations/${deckId}/shares`, { headers, data: {} }),
  );
  const presToken = share.token as string;
  expect(presToken.length).toBeGreaterThan(20);

  await page.goto(`${WEB}/shared/presentations/${presToken}`);
  const viewer = page.getByLabel("Shared presentation", { exact: true });
  await expect(viewer).toBeVisible({ timeout: 20_000 });
  await expect(viewer).toContainText("Wave5 Deck");
  await expect(page.getByTestId("shared-slide-counter")).toHaveText("Slide 1 of 2");
  await page.getByRole("button", { name: /next slide/i }).click();
  await expect(page.getByTestId("shared-slide-counter")).toHaveText("Slide 2 of 2");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("shared-slide-counter")).toHaveText("Slide 1 of 2");

  // Generic resource share via the IDE Share tab on a document artifact.
  const title = "Wave5 shared doc";
  const doc = await readJson(
    await request.post(`${API}/projects/${projectId}/documents`, {
      headers,
      data: { title, documentType: "PRODUCT_STRATEGY" },
    }),
  );
  expect(typeof doc.artifactId).toBe("string");
  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel("Project explorer");
  await explorer
    .getByRole("button", { name: new RegExp(title) })
    .first()
    .waitFor({
      timeout: 20_000,
    });
  await explorer
    .getByRole("button", { name: new RegExp(title) })
    .first()
    .click();
  await expect(page.getByLabel(/editor/i)).toBeVisible({ timeout: 20_000 });
  await collabTab(page, /^share$/i).click();
  const shareSlot = page.getByTestId("collab-share-slot");
  await shareSlot.getByTestId("share-create-link").click();
  const tokenText = shareSlot.getByTestId("share-token");
  await expect(tokenText).toBeVisible({ timeout: 20_000 });
  const shareUrl = (await tokenText.textContent()) ?? "";
  expect(shareUrl).toContain("/share/");
  await page.goto(shareUrl);
  await expect(page.getByTestId("shared-resource-title")).toContainText(title, {
    timeout: 20_000,
  });
});
