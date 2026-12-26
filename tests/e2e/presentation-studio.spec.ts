import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.3 (Wave 3) — Presentation Studio UI shell:
 * create a deck from the IDE, add/duplicate/reorder/delete slides
 * in the navigator, edit speaker notes, reload persistence.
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

test("presentation studio: create deck, slide ops, notes persistence", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-studio-${stamp}@example.com`;
  const wsName = `PresStudio WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Studio User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Studio Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Studio Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const openStudio = async () => {
    await page
      .getByRole("navigation")
      .getByRole("button", { name: "Presentations", exact: true })
      .click({ timeout: 20_000 });
    await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });
  };
  await openStudio();

  const studio = page.getByLabel("Presentation studio");
  await fillSettled(studio.getByLabel(/new presentation title/i), "Launch Narrative");
  await studio.getByRole("button", { name: "Create presentation", exact: true }).click();
  await expect(studio.getByRole("heading", { name: "Launch Narrative" })).toBeVisible({
    timeout: 20_000,
  });

  await studio.getByRole("button", { name: "Add slide", exact: true }).click();
  await expect(studio.getByRole("button", { name: /^Slide 1$/ }).first()).toBeVisible({
    timeout: 20_000,
  });
  await studio.getByRole("button", { name: "Add slide", exact: true }).click();
  await expect(studio.getByRole("button", { name: /^Slide 2$/ }).first()).toBeVisible({
    timeout: 20_000,
  });

  // Duplicate the first slide -> third thumbnail appears.
  await studio.getByRole("button", { name: "Duplicate slide" }).first().click();
  await expect(studio.getByRole("button", { name: /^Slide 3$/ }).first()).toBeVisible({
    timeout: 20_000,
  });

  // Move first slide down: deck order changes (checked through the API).
  const deckId = await studio.getByLabel(/presentation deck/i).inputValue();
  expect(deckId).toBeTruthy();
  const before = (await (
    await request.get(`${API}/presentations/${deckId}`, { headers: owner })
  ).json()) as { slideIds: string[] };
  await studio.getByRole("button", { name: "Move slide down" }).first().click();
  await expect
    .poll(async () => {
      const now = (await (
        await request.get(`${API}/presentations/${deckId}`, { headers: owner })
      ).json()) as { slideIds: string[] };
      return now.slideIds[0] === before.slideIds[1];
    })
    .toBe(true);

  // Speaker notes save + persistence across reload.
  const notes = studio.getByLabel("Speaker notes", { exact: true });
  await notes.fill("Opening line for executives");
  await studio.getByRole("button", { name: "Save notes", exact: true }).click();
  await expect(studio.getByText("Speaker notes saved")).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await openStudio();
  await expect(
    page.getByLabel("Presentation studio").getByLabel("Speaker notes", { exact: true }),
  ).toHaveValue("Opening line for executives", { timeout: 20_000 });

  // Delete one slide -> two remain.
  await page
    .getByLabel("Presentation studio")
    .getByRole("button", { name: "Delete slide" })
    .first()
    .click();
  await expect
    .poll(async () => {
      const now = (await (
        await request.get(`${API}/presentations/${deckId}`, { headers: owner })
      ).json()) as { slideIds: string[] };
      return now.slideIds.length;
    })
    .toBe(2);
});
