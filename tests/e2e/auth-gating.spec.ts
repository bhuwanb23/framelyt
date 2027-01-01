import { expect, test, type Page } from "@playwright/test";

// Wave 6: edge middleware gates protected routes before render and
// login returns users to the attempted path via callbackUrl.

const WEB = "http://localhost:3000";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function signUpViaUi(page: Page, name: string, email: string): Promise<void> {
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(name);
  await page.getByLabel(/email/i).first().fill(email);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
}

test("anonymous users are redirected from every protected route to login with callbackUrl", async ({
  page,
}) => {
  const protectedRoutes: Array<[string, string]> = [
    ["/workspace", "callbackUrl=%2Fworkspace"],
    ["/workspace/some-id", "callbackUrl=%2Fworkspace%2Fsome-id"],
    [
      "/workspace/some-ws/projects/some-pr",
      "callbackUrl=%2Fworkspace%2Fsome-ws%2Fprojects%2Fsome-pr",
    ],
    ["/settings", "callbackUrl=%2Fsettings"],
    ["/settings?section=presence", "callbackUrl=%2Fsettings%3Fsection%3Dpresence"],
  ];
  for (const [route, expectedCallback] of protectedRoutes) {
    await page.goto(route);
    await expect(page, route).toHaveURL(/\/login\?callbackUrl=/, { timeout: 20_000 });
    expect(page.url(), route).toContain(expectedCallback);
    await expect(page.getByRole("heading", { name: /^login$/i })).toBeVisible();
  }
});

test("public routes stay reachable anonymously", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`^${WEB}/$`));
  await expect(page.getByText(/framelyt/i).first()).toBeVisible({ timeout: 20_000 });

  await page.goto("/share/not-a-real-token");
  await expect(page.getByTestId("shared-resource-page")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: /link unavailable/i })).toBeVisible();
  expect(page.url()).toContain("/share/not-a-real-token");

  await page.goto("/shared/presentations/not-a-real-token");
  await expect(page.getByLabel("Shared presentation unavailable")).toBeVisible({
    timeout: 20_000,
  });
  expect(page.url()).toContain("/shared/presentations/not-a-real-token");
});

test("callbackUrl returns the user to the attempted page after sign-up", async ({ browser }) => {
  const tag = uniq();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await page.goto("/settings?section=presence");
    await expect(page).toHaveURL(/\/login\?callbackUrl=/, { timeout: 20_000 });

    await signUpViaUi(page, `Gate User ${tag}`, `gate-${tag}@test.io`);
    await expect(page).toHaveURL(/\/settings\?section=presence/, { timeout: 20_000 });
    await expect(page.getByTestId("settings-section-presence")).toBeVisible({
      timeout: 20_000,
    });

    // Signed-in visit to /login with a callback bounces straight back.
    await page.goto("/login?callbackUrl=%2Fsettings%3Fsection%3Daccessibility");
    await expect(page).toHaveURL(/\/settings\?section=accessibility/, { timeout: 20_000 });
    await expect(page.getByTestId("settings-section-accessibility")).toBeVisible({
      timeout: 20_000,
    });
  } finally {
    await ctx.close();
  }
});
