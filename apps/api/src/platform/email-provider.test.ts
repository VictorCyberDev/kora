import { describe, expect, it } from "vitest";
import { EmailProviderError, ZohoMailProvider } from "./email-provider.js";

const requestUrl = (input: string | URL | Request) =>
  typeof input === "string"
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url;

describe("Zoho business email provider", () => {
  it("provisions an isolated organization and mailbox without retaining the password", async () => {
    const calls: Array<{ url: string; method: string; body: string }> = [];
    const fake: typeof fetch = (input, init) => {
      const url = requestUrl(input);
      const body =
        typeof init?.body === "string"
          ? init.body
          : init?.body instanceof URLSearchParams
            ? init.body.toString()
            : "";
      calls.push({ url, method: init?.method ?? "GET", body });
      if (url.includes("/oauth/v2/token"))
        return Promise.resolve(
          Response.json({ access_token: "ACCESS", expires_in: 3600 }),
        );
      if (url.endsWith("/api/organization"))
        return Promise.resolve(
          Response.json({
            status: { code: 201 },
            data: { zoid: "org-17" },
          }),
        );
      if (url.endsWith("/api/organization/org-17/accounts"))
        return Promise.resolve(
          Response.json({
            status: { code: 201 },
            data: { accountId: "acct-5" },
          }),
        );
      return Promise.resolve(Response.json({}, { status: 404 }));
    };
    const provider = new ZohoMailProvider(
      {
        clientId: "client",
        clientSecret: "secret",
        refreshToken: "refresh",
        accountsBaseUrl: "https://accounts.zoho.com",
        mailBaseUrl: "https://mail.zoho.com",
      },
      fake,
      () => 10_000,
    );
    expect(
      await provider.createTenant({
        domain: "meridian.example",
        businessName: "Meridian Bakes",
        adminEmail: "owner@meridian.example",
        firstName: "Ada",
        lastName: "Okafor",
      }),
    ).toEqual({ providerOrgId: "org-17" });
    expect(
      await provider.createMailbox({
        providerOrgId: "org-17",
        address: "orders@meridian.example",
        displayName: "Meridian Orders",
        firstName: "Ada",
        lastName: "Okafor",
        temporaryPassword: "Temporary-Only-47!",
      }),
    ).toEqual({ providerAccountId: "acct-5", providerUserId: null });
    expect(
      calls.filter((call) => call.url.includes("/oauth/v2/token")),
    ).toHaveLength(1);
    const account = calls.find((call) => call.url.endsWith("/accounts"))!;
    expect(JSON.parse(account.body)).toMatchObject({
      primaryEmailAddress: "orders@meridian.example",
      oneTimePassword: true,
    });
    expect(JSON.stringify(provider)).not.toContain("Temporary-Only-47!");
  });

  it("reads verified MX, SPF and DKIM state from the provider", async () => {
    const fake: typeof fetch = (input) => {
      const url = requestUrl(input);
      if (url.includes("/oauth/v2/token"))
        return Promise.resolve(
          Response.json({ access_token: "ACCESS", expires_in: 3600 }),
        );
      return Promise.resolve(
        Response.json({
          status: { code: 200 },
          data: {
            verificationStatus: true,
            mxstatus: true,
            spfstatus: true,
            dkimDetailList: [
              {
                selector: "zmail",
                publicKey: "v=DKIM1; k=rsa; p=PUBLIC",
                isVerified: true,
              },
            ],
          },
        }),
      );
    };
    const provider = new ZohoMailProvider(
      {
        clientId: "client",
        clientSecret: "secret",
        refreshToken: "refresh",
        accountsBaseUrl: "https://accounts.zoho.com",
        mailBaseUrl: "https://mail.zoho.com",
      },
      fake,
    );
    await expect(
      provider.domainStatus("17", "meridian.example"),
    ).resolves.toEqual({
      verified: true,
      mxVerified: true,
      spfVerified: true,
      dkimVerified: true,
      dkim: [
        {
          selector: "zmail",
          publicKey: "v=DKIM1; k=rsa; p=PUBLIC",
          verified: true,
        },
      ],
    });
  });

  it("fails closed on insecure endpoints and provider errors", async () => {
    expect(
      () =>
        new ZohoMailProvider({
          clientId: "client",
          clientSecret: "secret",
          refreshToken: "refresh",
          accountsBaseUrl: "http://accounts.invalid",
          mailBaseUrl: "https://mail.zoho.com",
        }),
    ).toThrow(/HTTPS/);
    const failingFetch: typeof fetch = () =>
      Promise.resolve(
        Response.json({ error: "invalid_client" }, { status: 401 }),
      );
    const provider = new ZohoMailProvider(
      {
        clientId: "client",
        clientSecret: "secret",
        refreshToken: "refresh",
        accountsBaseUrl: "https://accounts.zoho.com",
        mailBaseUrl: "https://mail.zoho.com",
      },
      failingFetch,
    );
    await expect(
      provider.createTenant({
        domain: "meridian.example",
        businessName: "Meridian Bakes",
        adminEmail: "owner@meridian.example",
        firstName: "Ada",
        lastName: "Okafor",
      }),
    ).rejects.toBeInstanceOf(EmailProviderError);
  });
});
