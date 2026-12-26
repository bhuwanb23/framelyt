import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.21: presentation mode & sharing — hashed-token
 * share links (create/list/revoke, expiry), the unauthenticated
 * public bundle (notes excluded, uniform 404s), the studio
 * share panel + public page, and fullscreen presentation mode
 * (keyboard nav, timer, overview, speaker-notes pane).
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

const textEl = (id: string, text: string) => ({
  id,
  kind: "TEXT",
  text,
  x: 60,
  y: 60,
  width: 900,
  height: 100,
});

test("mode+sharing: token lifecycle, public bundle, panel, presenter mode", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-mode-${stamp}@example.com`;
  const wsName = `PresMode WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Mode User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Mode Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Mode Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Mode Outsider", `pres-mode-out-${stamp}@example.com`);
  const anon = await pwRequest.newContext();

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers: owner,
      data: { title: "Mode Deck" },
    }),
  );
  const deckId = deck.id as string;
  const slide1 = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data: {
        expectedVersion: deck.version,
        speakerNotes: "Opener notes secret",
        elements: [textEl("t-1", "Mode opener")],
      },
    }),
  );
  await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data: {
        expectedVersion: (
          await readJson(await request.get(`${API}/presentations/${deckId}`, { headers: owner }))
        ).version,
        speakerNotes: "Closer notes secret",
        elements: [textEl("t-2", "Mode closer")],
      },
    }),
  );
  void slide1;

  const sharesUrl = `${API}/presentations/${deckId}/shares`;

  // Create + public bundle (no auth), notes excluded.
  const shareA = await readJson(await request.post(sharesUrl, { headers: owner, data: {} }));
  const tokenA = shareA.token as string;
  expect(tokenA.length).toBeGreaterThan(20);
  const bundleRes = await anon.get(`${API}/shared-presentations/${tokenA}`);
  expect(bundleRes.ok()).toBeTruthy();
  const bundleText = await bundleRes.text();
  const bundle = JSON.parse(bundleText) as {
    deck: { title: string };
    slides: Array<{ elements: Array<{ text?: string }> }>;
  };
  expect(bundle.deck.title).toBe("Mode Deck");
  expect(bundle.slides).toHaveLength(2);
  expect(bundleText).toContain("Mode opener");
  expect(bundleText).not.toContain("Opener notes secret");

  // Uniform 404s: bogus + expired tokens.
  expect((await anon.get(`${API}/shared-presentations/not-a-real-token`)).status()).toBe(404);
  const expired = await readJson(
    await request.post(sharesUrl, { headers: owner, data: { expiresInDays: 0 } }),
  );
  expect((await anon.get(`${API}/shared-presentations/${expired.token as string}`)).status()).toBe(
    404,
  );
  const shares = (await readJson(
    await request.get(sharesUrl, { headers: owner }),
  )) as unknown as Array<{ id: string; status: string }>;
  expect(shares.find((s) => s.id === expired.id)?.status).toBe("EXPIRED");
  expect(shares.find((s) => s.id === shareA.id)?.status).toBe("ACTIVE");
  expect(JSON.stringify(shares)).not.toContain(tokenA);

  // Outsider cannot mint shares.
  const outsiderCreate = await request.post(sharesUrl, {
    headers: outsider,
    data: {},
  });
  expect([403, 404]).toContain(outsiderCreate.status());

  // UI: studio share panel creates a link; revoke A from the panel.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const sharePanel = page.getByLabel("Presentation sharing");
  await expect(sharePanel).toBeVisible({ timeout: 20_000 });
  await sharePanel.getByRole("button", { name: `Revoke share ${shareA.id as string}` }).click();
  await expect(sharePanel).toContainText("REVOKED", { timeout: 20_000 });
  expect((await anon.get(`${API}/shared-presentations/${tokenA}`)).status()).toBe(404);

  await sharePanel.getByRole("button", { name: "Create share link" }).click();
  const linkInput = sharePanel.locator('input[aria-label="Share link"]');
  await expect(linkInput).toBeVisible({ timeout: 20_000 });
  const shareUrl = await linkInput.inputValue();
  expect(shareUrl).toContain("/shared/presentations/");
  const tokenB = shareUrl.split("/shared/presentations/")[1] ?? "";
  expect(tokenB.length).toBeGreaterThan(20);

  // UI: presentation mode — counter, keyboard nav, timer, notes, overview.
  await page.getByRole("button", { name: "Start presentation" }).click();
  const mode = page.getByRole("dialog", { name: "Presentation mode" });
  await expect(mode).toBeVisible({ timeout: 20_000 });
  await expect(mode).toContainText("Slide 1 of 2");

  await mode.getByRole("button", { name: "Toggle speaker notes" }).click();
  await expect(mode).toContainText("Opener notes secret", { timeout: 20_000 });

  await mode.getByRole("button", { name: "Toggle presentation timer" }).click();
  await page.waitForTimeout(1300);
  await expect(mode.getByLabel("Presentation timer", { exact: true })).toContainText(/^0:0[12]$/);

  await page.keyboard.press("ArrowRight");
  await expect(mode).toContainText("Slide 2 of 2");
  await expect(mode).toContainText("Closer notes secret", { timeout: 20_000 });

  await mode.getByRole("button", { name: "Toggle slide overview" }).click();
  await mode.getByRole("button", { name: "Go to slide 1" }).click();
  await expect(mode).toContainText("Slide 1 of 2");
  await page.keyboard.press("Escape");
  await expect(mode).toBeHidden({ timeout: 20_000 });

  // Public page renders for token B; revoke -> unavailable page.
  await page.goto(shareUrl);
  await expect(page.getByLabel("Shared presentation", { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByLabel("Shared presentation", { exact: true })).toContainText("Mode Deck");
  await expect(page.getByLabel("Shared presentation", { exact: true })).toContainText(
    "Mode opener",
  );

  const listNow = (await readJson(
    await request.get(sharesUrl, { headers: owner }),
  )) as unknown as Array<{ id: string; status: string }>;
  const shareB = listNow.find((s) => s.status === "ACTIVE");
  expect(shareB).toBeTruthy();
  await readJson(
    await request.post(`${sharesUrl}/${shareB?.id}/revoke`, { headers: owner, data: {} }),
  );
  await page.reload();
  await expect(page.getByLabel("Shared presentation unavailable")).toBeVisible({
    timeout: 20_000,
  });
});
