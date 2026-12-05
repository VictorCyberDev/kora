import { expect, test } from "@playwright/test";

const BASE = `http://127.0.0.1:${process.env.E2E_V3_PORT ?? "3212"}`;
const headers = { "x-requested-with": "kora" };
test.use({ baseURL: BASE });

test("published business receives and manages real booking and order requests", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  await page.goto("/signup");
  const token = Date.now().toString(36);
  await page.getByLabel("Your name").fill("Operations Test Owner");
  await page.getByLabel("Business name").fill("Meridian Bakes");
  await page.getByLabel("Email").fill(`operations-${token}@example.com`);
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: /Tell Krevstudio about your business/ }),
  ).toBeVisible();

  const me = (await (await context.request.get("/api/auth/me")).json()).data;
  const created = await context.request.post("/api/sites", {
    headers,
    data: { orgId: me.orgs[0].id, name: "Meridian Bakes" },
  });
  const siteId = (await created.json()).data.id as string;
  const generated = await context.request.post(
    `/api/sites/${siteId}/generate`,
    {
      headers,
      data: {
        name: "Meridian Bakes",
        description:
          "Celebration cakes and dessert boxes baked for customer orders.",
        services: ["Celebration cakes", "Cake consultations"],
        whatsapp: "+2348012345678",
      },
    },
  );
  const versionId = (await generated.json()).data.version.id as string;
  expect(
    (
      await context.request.post(
        `/api/sites/${siteId}/versions/${versionId}/publish`,
        { headers },
      )
    ).status(),
  ).toBe(200);

  await page.goto(`/app/sites/${siteId}/customers`);
  await expect(
    page.getByRole("heading", { name: "Products, services and requests" }),
  ).toBeVisible();
  const product = page.getByRole("form", { name: "Add a product" });
  await product.getByLabel("Product name").fill("Celebration cake");
  await product.getByLabel("Description").fill("Made to a confirmed brief.");
  await product.getByLabel("Price in naira (optional)").fill("25000");
  await product.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByText("Product added.")).toBeVisible();

  const service = page.getByRole("form", { name: "Add a bookable service" });
  await service.getByLabel("Service name").fill("Cake consultation");
  await service.getByLabel("Duration in minutes (optional)").fill("30");
  await service.getByRole("button", { name: "Add service" }).click();
  await expect(page.getByText("Service added.")).toBeVisible();

  const catalogueResponse = await context.request.get(
    `/api/public/sites/${siteId}/catalogue`,
  );
  expect(catalogueResponse.status()).toBe(200);
  const catalogue = (await catalogueResponse.json()).data;
  const booking = await context.request.post(
    `/api/public/sites/${siteId}/bookings`,
    {
      headers,
      data: {
        serviceId: catalogue.services[0].id,
        contact: { name: "Amara", phone: "+2348055500002" },
        note: "Wedding consultation",
      },
    },
  );
  expect(booking.status()).toBe(201);
  const order = await context.request.post(
    `/api/public/sites/${siteId}/orders`,
    {
      headers,
      data: {
        contact: { name: "Amara", email: "amara@example.com" },
        items: [{ productId: catalogue.products[0].id, quantity: 2 }],
        note: "Two cakes for Saturday",
      },
    },
  );
  expect(order.status()).toBe(201);
  expect((await order.json()).data.totalMinor).toBe(5_000_000);

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Booking requests" }),
  ).toBeVisible();
  await expect(page.getByText("Cake consultation").last()).toBeVisible();
  await page.getByRole("button", { name: "Confirm" }).first().click();
  await expect(page.getByText("Status updated.")).toBeVisible();
  await expect(page.getByText("CONFIRMED").first()).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Order requests" }),
  ).toBeVisible();
  await expect(page.getByText("₦50,000.00")).toBeVisible();
});
