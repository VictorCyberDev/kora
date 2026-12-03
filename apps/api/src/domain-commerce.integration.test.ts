import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  PaymentProvider,
  VerifiedTransaction,
} from "./platform/billing.js";
import type { DomainProvider } from "./platform/domains.js";
import { startHarness, type Harness } from "./test-support/platform-harness.js";

const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;
let harness: Harness;
let paymentStatus: VerifiedTransaction["status"] = "pending";
let registrations = 0;

const payments: PaymentProvider = {
  name: "test-payments",
  configured: true,
  initializeCheckout: (input) =>
    Promise.resolve({
      authorizationUrl: `https://checkout.example/${input.reference}`,
      reference: input.reference,
    }),
  verifyTransaction: () =>
    Promise.resolve({
      status: paymentStatus,
      amountMinor: 806,
      currency: "USD",
      customerCode: "customer-1",
      subscriptionCode: null,
    }),
  verifyWebhookSignature: () => true,
  parseWebhook: (raw) => ({
    eventKey: "event-1",
    type: "IGNORED",
    reference: null,
    customerCode: null,
    subscriptionCode: null,
    raw,
  }),
};

const registrar: DomainProvider = {
  name: "test-registrar",
  configured: true,
  purchaseConfigured: true,
  searchAvailability: (query) =>
    Promise.resolve([
      {
        hostname: query,
        available: true,
        priceMinor: 806,
        currency: "USD",
      },
    ]),
  suggest: () => Promise.resolve([]),
  purchase: () => {
    registrations += 1;
    return Promise.resolve({ registrarReference: "registration-1" });
  },
  renew: () => Promise.resolve(),
  status: () => Promise.resolve({ registrarState: "ACT", expiresAt: null }),
};

beforeAll(async () => {
  if (enabled)
    harness = await startHarness({ payments, domainProvider: registrar });
});
afterAll(async () => {
  if (enabled) await harness.close();
});

d("paid domain registration", () => {
  it("requires exact approval, verifies payment server-side and registers once", async () => {
    const owner = await harness.signup("domain-buyer@example.com");
    const site = (
      await harness.call("POST", "/api/sites", {
        cookie: owner.cookie,
        body: { orgId: owner.orgId, name: "Meridian Bakes" },
      })
    ).json.data;

    const invalid = await harness.call(
      "POST",
      `/api/sites/${site.id}/domains/purchase`,
      {
        cookie: owner.cookie,
        body: {
          hostname: "meridianbakes.com",
          expectedPriceMinor: 806,
          currency: "USD",
          approvalText: "yes",
        },
      },
    );
    expect(invalid.status).toBe(422);

    const started = await harness.call(
      "POST",
      `/api/sites/${site.id}/domains/purchase`,
      {
        cookie: owner.cookie,
        body: {
          hostname: "meridianbakes.com",
          expectedPriceMinor: 806,
          currency: "USD",
          approvalText: "REGISTER meridianbakes.com FOR 806 USD",
        },
      },
    );
    expect(started.status).toBe(200);
    expect(started.json.data.order.state).toBe("PAYMENT_PENDING");
    expect(started.json.data.checkout.authorizationUrl).toMatch(
      /^https:\/\/checkout\.example\//,
    );

    const orderId = started.json.data.order.id as string;
    const pending = await harness.call(
      "POST",
      `/api/domain-orders/${orderId}/confirm`,
      { cookie: owner.cookie, body: {} },
    );
    expect(pending.json.data.state).toBe("PAYMENT_PENDING");
    expect(registrations).toBe(0);

    paymentStatus = "success";
    const confirmed = await harness.call(
      "POST",
      `/api/domain-orders/${orderId}/confirm`,
      { cookie: owner.cookie, body: {} },
    );
    expect(confirmed.json.data).toMatchObject({
      state: "DNS_REQUIRED",
      registrarReference: "registration-1",
    });
    expect(registrations).toBe(1);

    const repeated = await harness.call(
      "POST",
      `/api/domain-orders/${orderId}/confirm`,
      { cookie: owner.cookie, body: {} },
    );
    expect(repeated.json.data.state).toBe("DNS_REQUIRED");
    expect(registrations).toBe(1);

    const listed = (
      await harness.call("GET", `/api/sites/${site.id}/domains`, {
        cookie: owner.cookie,
      })
    ).json.data;
    expect(listed.domains).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          hostname: "meridianbakes.com",
          flow: "PURCHASE",
          state: "DNS_REQUIRED",
        }),
      ]),
    );
  });
});
