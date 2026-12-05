import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

const BASE = `http://127.0.0.1:${process.env.E2E_V3_PORT ?? "3212"}`;
const headers = { "x-requested-with": "kora" };
test.use({ baseURL: BASE });

test("owner previews, saves and applies a premium template with BrandOS", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  mkdirSync("test-results/template-gallery", { recursive: true });
  try {
    await page.goto("/signup");
    const token = Date.now().toString(36);
    await page.getByLabel("Your name").fill("Template Test Owner");
    await page.getByLabel("Business name").fill("Meridian Bakes");
    await page.getByLabel("Email").fill(`kora-template-${token}@example.com`);
    await page.getByLabel("Password").fill("correct horse battery");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(
      page.getByRole("heading", {
        name: /Tell Krevstudio about your business/,
      }),
    ).toBeVisible();

    const me = (await (await context.request.get("/api/auth/me")).json()).data;
    const created = await context.request.post("/api/sites", {
      headers,
      data: {
        orgId: me.orgs[0].id,
        name: "Meridian Bakes",
        description:
          "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
      },
    });
    expect(created.status()).toBe(201);
    const siteId = (await created.json()).data.id as string;
    const generated = await context.request.post(
      `/api/sites/${siteId}/generate`,
      {
        headers,
        data: {
          description:
            "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
          industry: "Bakery and cakes",
          services: ["Celebration cakes", "Dessert boxes"],
          whatsapp: "+2348012345678",
        },
      },
    );
    expect(generated.status()).toBe(201);

    await page.goto(`/app/sites/${siteId}/templates`);
    await expect(
      page.getByRole("heading", { name: "Choose a design worth keeping" }),
    ).toBeVisible();
    await expect(page.getByText("100 premium designs")).toBeVisible();
    await page.getByLabel("Industry").selectOption("bakery-cakes");
    await expect(page.locator("article")).toHaveCount(4);

    const first = page.locator("article").first();
    await first.getByRole("button", { name: "Save favorite" }).click();
    await expect(first.getByRole("button", { name: "Saved" })).toBeVisible();
    await page.getByLabel("Collection").selectOption("favorites");
    await expect(page.locator("article")).toHaveCount(1);
    await page.getByLabel("Collection").selectOption("all");

    await page.getByLabel("Creation mode").selectOption("ai-guided");
    await page
      .getByLabel("Direction request (optional)")
      .fill("Make it more premium");
    await first.getByRole("button", { name: "Preview with my brand" }).click();
    const preview = page.frameLocator("iframe");
    await expect(preview.getByText("Meridian Bakes").first()).toBeVisible({
      timeout: 20_000,
    });
    await page.screenshot({
      path: "test-results/template-gallery/branded-preview.png",
      fullPage: true,
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Close preview" }).click();

    await page.getByLabel("Creation mode").selectOption("expert-edit");
    await first.getByRole("button", { name: "Use design" }).click();
    await expect(page.getByText(/is now an editable draft/)).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("link", { name: "Open Website Studio" }).click();
    await expect(
      page.getByRole("heading", { name: "Visual website editor" }),
    ).toBeVisible();

    const state = await context.request.get(
      `/api/sites/${siteId}/templates/state`,
    );
    expect(state.status()).toBe(200);
    const selected = (await state.json()).data.find(
      (entry: { selectedCount: number }) => entry.selectedCount > 0,
    );
    expect(selected.favorite).toBe(true);
    expect(selected.viewCount).toBeGreaterThan(0);

    await page.goto("/app");
    await expect(
      page.getByText("Stage 2 of 5 · Brand established"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByRole("link", { name: "Preview templates with my brand" }),
    ).toHaveAttribute("href", `/app/sites/${siteId}/templates`);
    await page.screenshot({
      path: "test-results/template-gallery/progressive-dashboard.png",
      fullPage: true,
      animations: "disabled",
    });
  } finally {
    await context.close();
  }
});
