import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.8: AI narrative outline — grounded generation via API
 * (real requirement cited), fabricated citation rejected, then the
 * studio outline panel: generate → edit title → accept creates slides.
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

interface OutlineSlide {
  id: string;
  evidenceEntityIds: string[];
}
interface OutlineSection {
  slides: OutlineSlide[];
}

test("narrative outline: grounded generate, fabrication rejected, accept creates slides", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-narr-${stamp}@example.com`;
  const wsName = `PresNarr WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Narrative User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Narrative Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Narrative Project").first()).toBeVisible({ timeout: 15_000 });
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
  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Narrative deck" },
    }),
  );

  // Grounded generation cites the real requirement.
  const outline = await readJson(
    await request.post(`${API}/presentations/${deck.id}/narrative-outline`, {
      headers,
      data: {
        goal: "Quarterly review for the leadership team",
        audience: "Execs",
        slideCount: 6,
        requirementIds: [requirement.id],
      },
    }),
  );
  const sections = outline.sections as OutlineSection[];
  const slides = sections.flatMap((s) => s.slides);
  expect(slides.length).toBe(6);
  expect(slides.some((s) => s.evidenceEntityIds.includes(requirement.id as string))).toBeTruthy();
  expect(outline.sourceEntityIds).toContain(requirement.id);

  // Fabricated citations are rejected wholesale.
  const fabricated = await request.post(`${API}/presentations/${deck.id}/narrative-outline`, {
    headers,
    data: {
      goal: "Quarterly review FABRICATE_EVIDENCE for the leadership team",
      slideCount: 6,
      requirementIds: [requirement.id],
    },
  });
  expect(fabricated.status()).toBe(400);

  // Studio panel: generate, edit a title, accept.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  await fillSettled(page.getByLabel("Outline goal"), "Quarterly review for the leadership team");
  await fillSettled(page.getByLabel("Outline audience"), "Execs");
  await page.getByRole("button", { name: "Generate outline", exact: true }).click();
  await expect(page.getByRole("button", { name: /Accept outline \(8 slides\)/ })).toBeVisible({
    timeout: 20_000,
  });

  await fillSettled(page.getByLabel("Outline slide 1 title"), "Opening Keynote");
  await page.getByRole("button", { name: /Accept outline/ }).click();

  await expect(page.getByText(/Outline accepted: 8 slides created/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("button", { name: "Slide 8", exact: true })).toBeVisible({
    timeout: 15_000,
  });

  const after = await readJson(await request.get(`${API}/presentations/${deck.id}`, { headers }));
  expect((after.slideIds as string[]).length).toBe(8);
});
