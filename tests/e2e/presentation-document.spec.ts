import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.13: document-to-presentation conversion — a PRD
 * document converts into a DRAFT deck + grounded outline (headings
 * preserved), fabricated citations are rejected, and the studio
 * convert flow lands the outline in the review panel.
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

function pmDoc(headingsAndParas: Array<{ heading?: string; text: string }>): string {
  const content = headingsAndParas.flatMap((item, i) => {
    const nodes: unknown[] = [];
    if (item.heading) {
      nodes.push({
        type: "heading",
        attrs: { level: 1, id: `h-${i}` },
        content: [{ type: "text", text: item.heading }],
      });
    }
    nodes.push({
      type: "paragraph",
      attrs: { id: `p-${i}` },
      content: [{ type: "text", text: item.text }],
    });
    return nodes;
  });
  return JSON.stringify({ type: "doc", content });
}

test("document conversion: PRD to deck + outline, fabrication rejected, UI accept", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-doc-${stamp}@example.com`;
  const wsName = `PresDoc WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Document User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Document Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Document Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const prd = await readJson(
    await request.post(`${API}/projects/${projectId}/documents`, {
      headers,
      data: {
        documentType: "PRD",
        title: "Booking PRD",
        content: pmDoc([
          { heading: "Problem", text: "Clinics lose bookings to phone tag." },
          { heading: "Proposal", text: "Online booking in under a minute." },
          { heading: "Success metrics", text: "Bookings up 18% in one quarter." },
        ]),
      },
    }),
  );
  const bait = await readJson(
    await request.post(`${API}/projects/${projectId}/documents`, {
      headers,
      data: {
        documentType: "PRODUCT_BRIEF",
        title: "Bait Brief",
        content: pmDoc([{ heading: "Scope", text: "FABRICATE_EVIDENCE everywhere." }]),
      },
    }),
  );

  // API conversion: deck created with the document's headings as slides.
  const converted = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations/from-document`, {
      headers,
      data: { documentId: prd.id, audience: "Execs" },
    }),
  );
  const deck = converted.deck as Json;
  const outline = converted.outline as {
    sections: Array<{ slides: Array<{ title: string; evidenceEntityIds: string[] }> }>;
  };
  expect(deck.title).toContain("Booking PRD");
  const flat = outline.sections.flatMap((s) => s.slides);
  expect(flat.length).toBeGreaterThanOrEqual(3);
  expect(flat.map((s) => s.title)).toContain("Problem");
  expect(flat.every((s) => s.evidenceEntityIds.length === 0)).toBeTruthy();

  // Fabricated citations from the bait document are rejected wholesale.
  const fabricated = await request.post(
    `${API}/projects/${projectId}/presentations/from-document`,
    {
      headers,
      data: { documentId: bait.id },
    },
  );
  expect(fabricated.status()).toBe(400);

  // Studio convert flow: pick the PRD, convert, accept the outline.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const docSelect = page.getByLabel("Conversion document");
  await expect(docSelect.locator("option")).toHaveCount(3, { timeout: 20_000 });
  await docSelect.selectOption(String(prd.id));
  await page.getByRole("button", { name: "Convert document", exact: true }).click();
  await expect(page.getByText(/Converted document into/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel("Outline slide 2 title")).toHaveValue("Proposal", {
    timeout: 20_000,
  });

  await page.getByRole("button", { name: /Accept outline/ }).click();
  await expect(page.getByText(/Outline accepted:/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel("Slide navigator")).toContainText("Problem");
});
