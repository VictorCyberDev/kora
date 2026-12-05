import { expect, test } from "@playwright/test";

const BASE = `http://127.0.0.1:${process.env.E2E_V3_PORT ?? "3212"}`;
test.use({ baseURL: BASE });

for (const goal of [
  "website",
  "logo",
  "flyer",
  "social",
  "video",
  "campaign",
] as const) {
  test(`landing ${goal} CTA preserves its creation intent`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.locator(`a[href="/signup?goal=${goal}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/signup\\?goal=${goal}$`));
    await expect(page.getByLabel("First creative goal")).toHaveValue(goal);
  });
}

for (const goal of [
  "website",
  "logo",
  "flyer",
  "social",
  "video",
  "campaign",
] as const) {
  test(`${goal} intent survives the public-to-signup boundary`, async ({
    page,
  }) => {
    await page.goto(`/signup?goal=${goal}`);
    await expect(page.getByLabel("First creative goal")).toHaveValue(goal);
  });
}

for (const scenario of [
  { goal: "logo", destination: /\/creative-studio\?format=logo$/ },
  { goal: "social", destination: /\/creative-studio\?format=social$/ },
  { goal: "campaign", destination: /\/campaigns$/ },
] as const) {
  test(`${scenario.goal}-first signup creates only the correct draft workspace`, async ({
    page,
    context,
  }) => {
    const token = `${scenario.goal}-${Date.now().toString(36)}`;
    await page.goto(`/signup?goal=${scenario.goal}`);
    await page.getByLabel("Your name").fill("Goal Test Owner");
    await page.getByLabel("Business name").fill("Meridian Bakes");
    await page.getByLabel("Email").fill(`${token}@example.com`);
    await page.getByLabel("Password").fill("correct horse battery");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(scenario.destination, { timeout: 20000 });
    const siteId = new URL(page.url()).pathname.split("/")[3];
    const site = await context.request.get(`/api/sites/${siteId}`);
    expect(site.status()).toBe(200);
    const workspace = (await site.json()).data;
    expect(workspace.name).toBe("Meridian Bakes");
    expect(workspace.publishedVersionId).toBeNull();
    expect(workspace.currentVersionId).toBeNull();
    if (scenario.goal !== "campaign") {
      await expect(page.getByLabel("Format")).toHaveValue(scenario.goal);
    }
  });
}

test("flyer-first signup opens a creative workspace without generating a website", async ({
  page,
  context,
}) => {
  await page.goto("/signup");
  const token = Date.now().toString(36);
  await page.getByLabel("Your name").fill("Flyer Test Owner");
  await page.getByLabel("Business name").fill("Meridian Bakes");
  await page.getByLabel("First creative goal").selectOption("flyer");
  await page.getByLabel("Email").fill(`flyer-first-${token}@example.com`);
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(
    /\/app\/sites\/[^/]+\/creative-studio\?format=flyer$/,
    {
      timeout: 20000,
    },
  );
  const siteId = new URL(page.url()).pathname.split("/")[3];
  const site = await context.request.get(`/api/sites/${siteId}`);
  expect(site.status()).toBe(200);
  const workspace = (await site.json()).data;
  expect(workspace.name).toBe("Meridian Bakes");
  expect(workspace.publishedVersionId).toBeNull();
  expect(workspace.currentVersionId).toBeNull();
});

test("creation workspace starts from business outcomes instead of internal tools", async ({
  page,
}) => {
  const token = `intent-board-${Date.now().toString(36)}`;
  await page.goto("/signup?goal=logo");
  await page.getByLabel("Your name").fill("Intent Board Owner");
  await page.getByLabel("Business name").fill("Meridian Bakes");
  await page.getByLabel("Email").fill(`${token}@example.com`);
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/creative-studio\?format=logo$/, {
    timeout: 20_000,
  });

  await page.goto("/app/create");
  await expect(
    page.getByRole("heading", { name: "What are we building today?" }),
  ).toBeVisible();
  const board = page.getByRole("navigation", {
    name: "Create for Meridian Bakes",
  });
  for (const action of [
    "Launch my business",
    "Build a website",
    "Create my brand",
    "Improve my business",
    "Create a campaign",
    "Make a promotional video",
    "Start selling",
    "Get more customers",
  ])
    await expect(
      board.getByRole("link", { name: new RegExp(action) }),
    ).toBeVisible();
  await expect(board.getByRole("link")).toHaveCount(8);
});
