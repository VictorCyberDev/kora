import { expect, test } from "@playwright/test";

const BASE = `http://127.0.0.1:${process.env.E2E_V3_PORT ?? "3212"}`;
test.use({ baseURL: BASE });

for (const entry of [
  { link: "Build my website", goal: "website" },
  { link: "Create a logo", goal: "logo" },
  { link: "Design a flyer", goal: "flyer" },
  { link: "Social designs", goal: "social" },
  { link: "Make a video", goal: "video" },
  { link: "Launch a campaign", goal: "campaign" },
] as const) {
  test(`landing ${entry.goal} CTA preserves its creation intent`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("link", { name: entry.link }).click();
    await expect(page).toHaveURL(new RegExp(`/signup\\?goal=${entry.goal}$`));
    await expect(page.getByLabel("First creative goal")).toHaveValue(
      entry.goal,
    );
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
