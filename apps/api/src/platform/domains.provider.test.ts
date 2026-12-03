import { describe, expect, it, vi } from "vitest";
import { OpenproviderDomainProvider } from "./domains.js";

const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

const parsedBody = (init: RequestInit) => {
  if (typeof init.body !== "string")
    throw new Error("Expected JSON request body");
  return JSON.parse(init.body) as Record<string, unknown>;
};

describe("OpenproviderDomainProvider", () => {
  it("authenticates once and returns live availability with minor-unit prices", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({ code: 0, data: { token: "registrar-token" } }),
      )
      .mockResolvedValueOnce(
        response({
          code: 0,
          data: {
            results: [
              {
                domain: "meridianbakes.com",
                status: "free",
                price: { reseller: { price: 8.06, currency: "USD" } },
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        response({
          code: 0,
          data: {
            results: [
              {
                domain: "meridianbakes.net",
                status: "active",
                price: { reseller: { price: 10, currency: "USD" } },
              },
            ],
          },
        }),
      );
    const provider = new OpenproviderDomainProvider({
      username: "api-user",
      password: "secret",
      baseUrl: "https://api.openprovider.test/v1",
      fetchImpl,
      now: () => 1_000,
    });

    await expect(
      provider.searchAvailability("meridianbakes.com"),
    ).resolves.toEqual([
      {
        hostname: "meridianbakes.com",
        available: true,
        priceMinor: 806,
        currency: "USD",
      },
    ]);
    await expect(
      provider.searchAvailability("meridianbakes.net"),
    ).resolves.toEqual([
      {
        hostname: "meridianbakes.net",
        available: false,
        priceMinor: 1000,
        currency: "USD",
      },
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls[0]![0]).toBe(
      "https://api.openprovider.test/v1/auth/login",
    );
    const check = fetchImpl.mock.calls[1]![1] as RequestInit;
    expect(check.headers).toMatchObject({
      authorization: "Bearer registrar-token",
    });
    expect(parsedBody(check)).toEqual({
      domains: [{ name: "meridianbakes", extension: "com" }],
      with_price: true,
    });
  });

  it("will not register after availability or price changes", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ code: 0, data: { token: "token" } }))
      .mockResolvedValueOnce(
        response({
          code: 0,
          data: {
            results: [
              {
                domain: "meridianbakes.com",
                status: "free",
                price: { reseller: { price: 9.25, currency: "USD" } },
              },
            ],
          },
        }),
      );
    const provider = new OpenproviderDomainProvider({
      username: "api-user",
      password: "secret",
      contactHandle: "XX123-XX",
      nsGroup: "krevstudio",
      baseUrl: "https://api.openprovider.test/v1",
      fetchImpl,
    });

    await expect(
      provider.purchase("meridianbakes.com", {
        approvedBy: "owner-id",
        approvedAt: new Date().toISOString(),
        expectedPriceMinor: 806,
        currency: "USD",
      }),
    ).rejects.toThrow(/price changed/i);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("registers only the owner-approved current quote and never enables autorenew", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ code: 0, data: { token: "token" } }))
      .mockResolvedValueOnce(
        response({
          code: 0,
          data: {
            results: [
              {
                domain: "meridianbakes.com",
                status: "free",
                price: { reseller: { price: 8.06, currency: "USD" } },
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        response({ code: 0, data: { id: 12345, status: "ACT" } }),
      );
    const provider = new OpenproviderDomainProvider({
      username: "api-user",
      password: "secret",
      contactHandle: "XX123-XX",
      nsGroup: "krevstudio",
      baseUrl: "https://api.openprovider.test/v1",
      fetchImpl,
    });

    await expect(
      provider.purchase("meridianbakes.com", {
        approvedBy: "owner-id",
        approvedAt: new Date().toISOString(),
        expectedPriceMinor: 806,
        currency: "USD",
      }),
    ).resolves.toEqual({ registrarReference: "12345" });
    const create = fetchImpl.mock.calls[2]![1] as RequestInit;
    expect(parsedBody(create)).toMatchObject({
      domain: { name: "meridianbakes", extension: "com" },
      owner_handle: "XX123-XX",
      admin_handle: "XX123-XX",
      billing_handle: "XX123-XX",
      tech_handle: "XX123-XX",
      ns_group: "krevstudio",
      autorenew: "off",
      period: 1,
    });
  });
});
