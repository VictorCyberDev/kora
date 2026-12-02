import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startHarness, type Harness } from "./test-support/platform-harness.js";

const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;
let harness: Harness;

beforeAll(async () => {
  if (enabled) harness = await startHarness();
});
afterAll(async () => {
  if (enabled) await harness.close();
});

async function publishedSite(email: string) {
  const owner = await harness.signup(email, "Operations Org");
  const site = (
    await harness.call("POST", "/api/sites", {
      cookie: owner.cookie,
      body: { orgId: owner.orgId, name: "Meridian Bakes" },
    })
  ).json.data;
  const generated = await harness.call(
    "POST",
    `/api/sites/${site.id}/generate`,
    {
      cookie: owner.cookie,
      body: {
        name: "Meridian Bakes",
        description:
          "Celebration cakes and dessert boxes baked for customer orders.",
        services: ["Celebration cakes", "Dessert boxes"],
        email: "orders@example.com",
      },
    },
  );
  await harness.call(
    "POST",
    `/api/sites/${site.id}/versions/${generated.json.data.version.id}/publish`,
    { cookie: owner.cookie },
  );
  return { owner, site };
}

d("business operations", () => {
  it("turns a published catalogue into truthful booking and order enquiries", async () => {
    const { owner, site } = await publishedSite("operations@example.com");
    const product = await harness.call(
      "POST",
      `/api/sites/${site.id}/products`,
      {
        cookie: owner.cookie,
        body: {
          name: "Celebration cake",
          description: "Made to the customer's confirmed brief.",
          priceMinor: 2500000,
          currency: "NGN",
          paymentUrl: "https://pay.example.com/meridian",
        },
      },
    );
    expect(product.status).toBe(201);
    const service = await harness.call(
      "POST",
      `/api/sites/${site.id}/booking-services`,
      {
        cookie: owner.cookie,
        body: {
          name: "Cake consultation",
          durationMinutes: 30,
          priceMinor: 100000,
          depositMinor: 50000,
          currency: "NGN",
        },
      },
    );
    expect(service.status).toBe(201);

    const catalogue = await harness.call(
      "GET",
      `/api/public/sites/${site.id}/catalogue`,
    );
    expect(catalogue.status).toBe(200);
    expect(catalogue.json.data.products).toHaveLength(1);
    expect(catalogue.json.data.services).toHaveLength(1);

    const booking = await harness.call(
      "POST",
      `/api/public/sites/${site.id}/bookings`,
      {
        body: {
          serviceId: service.json.data.id,
          contact: { name: "Amara", phone: "+2348012345678" },
          requestedAt: new Date(Date.now() + 86_400_000).toISOString(),
          note: "Wedding consultation",
        },
      },
    );
    expect(booking.status).toBe(201);
    expect(booking.json.data.status).toBe("REQUESTED");

    const order = await harness.call(
      "POST",
      `/api/public/sites/${site.id}/orders`,
      {
        body: {
          contact: { name: "Amara", email: "amara@example.com" },
          items: [{ productId: product.json.data.id, quantity: 2 }],
          note: "Two cakes for Saturday",
        },
      },
    );
    expect(order.status).toBe(201);
    expect(order.json.data).toMatchObject({
      status: "REQUESTED",
      totalMinor: 5000000,
      currency: "NGN",
    });
    expect(order.json.message).toMatch(/Payment is not yet confirmed/);

    expect(
      (
        await harness.call(
          "PATCH",
          `/api/sites/${site.id}/orders/${order.json.data.id}/status`,
          { cookie: owner.cookie, body: { status: "FULFILLED" } },
        )
      ).status,
    ).toBe(409);

    const operations = await harness.call(
      "GET",
      `/api/sites/${site.id}/operations`,
      { cookie: owner.cookie },
    );
    expect(operations.json.data.bookings).toHaveLength(1);
    expect(operations.json.data.orders).toHaveLength(1);
    expect(operations.json.data.orders[0].paymentVerifiedAt).toBeNull();
    expect(
      (
        await harness.call(
          "PATCH",
          `/api/sites/${site.id}/orders/${order.json.data.id}/status`,
          { cookie: owner.cookie, body: { status: "PAID" } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await harness.call(
          "PATCH",
          `/api/sites/${site.id}/bookings/${booking.json.data.id}/status`,
          { cookie: owner.cookie, body: { status: "CONFIRMED" } },
        )
      ).json.data.status,
    ).toBe("CONFIRMED");

    const audit = (
      await harness.call("GET", `/api/orgs/${owner.orgId}/audit`, {
        cookie: owner.cookie,
      })
    ).json.data as Array<{ action: string }>;
    expect(audit.map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        "catalogue.product_created",
        "booking.service_created",
        "booking.status_changed",
      ]),
    );

    const leads = await harness.call("GET", `/api/sites/${site.id}/leads`, {
      cookie: owner.cookie,
    });
    expect(leads.json.data.leads).toHaveLength(2);
  });

  it("keeps drafts private and operations isolated by tenant", async () => {
    const first = await harness.signup(
      "operations-private@example.com",
      "Private",
    );
    const draft = (
      await harness.call("POST", "/api/sites", {
        cookie: first.cookie,
        body: { orgId: first.orgId, name: "Draft shop" },
      })
    ).json.data;
    expect(
      (await harness.call("GET", `/api/public/sites/${draft.id}/catalogue`))
        .status,
    ).toBe(404);

    const other = await publishedSite("operations-other@example.com");
    expect(
      (
        await harness.call("GET", `/api/sites/${other.site.id}/operations`, {
          cookie: first.cookie,
        })
      ).status,
    ).toBe(404);
  });
});
