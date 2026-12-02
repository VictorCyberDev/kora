export interface EmailTenantInput {
  domain: string;
  businessName: string;
  adminEmail: string;
  firstName: string;
  lastName: string;
}

export interface EmailDomainStatus {
  verified: boolean;
  mxVerified: boolean;
  spfVerified: boolean;
  dkimVerified: boolean;
  dkim: Array<{ selector: string; publicKey: string; verified: boolean }>;
}

export interface EmailDnsRecord {
  type: "MX" | "TXT";
  name: string;
  value: string;
  priority?: number;
  purpose: "mail" | "spf" | "dkim" | "dmarc";
}

export interface EmailProvider {
  readonly name: string;
  readonly configured: boolean;
  dnsInstructions(domain: string, status?: EmailDomainStatus): EmailDnsRecord[];
  createTenant(input: EmailTenantInput): Promise<{ providerOrgId: string }>;
  domainStatus(
    providerOrgId: string,
    domain: string,
  ): Promise<EmailDomainStatus>;
  createMailbox(input: {
    providerOrgId: string;
    address: string;
    displayName: string;
    firstName: string;
    lastName: string;
    temporaryPassword: string;
  }): Promise<{ providerAccountId: string; providerUserId: string | null }>;
  suspendMailbox(input: {
    providerOrgId: string;
    providerAccountId: string;
    providerUserId: string;
  }): Promise<void>;
  deleteMailbox(input: {
    providerOrgId: string;
    address: string;
  }): Promise<void>;
}

export class EmailProviderError extends Error {
  constructor(
    readonly httpStatus: number,
    message: string,
  ) {
    super(message);
    this.name = "EmailProviderError";
  }
}

export const unconfiguredEmailProvider: EmailProvider = {
  name: "not-configured",
  configured: false,
  dnsInstructions: () => [],
  createTenant: () =>
    Promise.reject(
      new EmailProviderError(501, "Business email is not configured."),
    ),
  domainStatus: () =>
    Promise.reject(
      new EmailProviderError(501, "Business email is not configured."),
    ),
  createMailbox: () =>
    Promise.reject(
      new EmailProviderError(501, "Business email is not configured."),
    ),
  suspendMailbox: () =>
    Promise.reject(
      new EmailProviderError(501, "Business email is not configured."),
    ),
  deleteMailbox: () =>
    Promise.reject(
      new EmailProviderError(501, "Business email is not configured."),
    ),
};

interface ZohoConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accountsBaseUrl: string;
  mailBaseUrl: string;
}

/**
 * Zoho Mail partner adapter. Passwords are sent once to Zoho and never returned or persisted by this class.
 * A deployment must hold a partner-approved OAuth refresh token with organization, domain and account scopes.
 */
export class ZohoMailProvider implements EmailProvider {
  readonly name = "zoho-mail";
  readonly configured = true;
  private token: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly config: ZohoConfig,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    for (const value of [config.accountsBaseUrl, config.mailBaseUrl]) {
      const url = new URL(value);
      if (url.protocol !== "https:")
        throw new Error("Zoho API base URLs must use HTTPS.");
    }
  }

  private async accessToken() {
    if (this.token && this.token.expiresAt - 60_000 > this.now())
      return this.token.value;
    const response = await this.fetchImpl(
      new URL("/oauth/v2/token", this.config.accountsBaseUrl),
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          refresh_token: this.config.refreshToken,
        }),
      },
    );
    const payload = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!response.ok || !payload.access_token)
      throw new EmailProviderError(
        response.status,
        payload.error ?? "Zoho rejected the email-provider credentials.",
      );
    this.token = {
      value: payload.access_token,
      expiresAt: this.now() + (payload.expires_in ?? 3600) * 1000,
    };
    return this.token.value;
  }

  private async request(
    path: string,
    init: { method?: string; body?: Record<string, unknown> } = {},
  ) {
    const token = await this.accessToken();
    const response = await this.fetchImpl(
      new URL(path, this.config.mailBaseUrl),
      {
        method: init.method ?? "GET",
        headers: {
          accept: "application/json",
          authorization: `Zoho-oauthtoken ${token}`,
          ...(init.body ? { "content-type": "application/json" } : {}),
        },
        ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      },
    );
    const payload = (await response.json().catch(() => ({}))) as {
      status?: { code?: number; description?: string };
      data?: Record<string, unknown>;
    };
    if (!response.ok || (payload.status?.code && payload.status.code >= 400))
      throw new EmailProviderError(
        response.status,
        payload.status?.description ?? "Zoho rejected the email operation.",
      );
    return payload.data ?? {};
  }

  dnsInstructions(
    domain: string,
    status?: EmailDomainStatus,
  ): EmailDnsRecord[] {
    const host = new URL(this.config.mailBaseUrl).hostname;
    const zone = host.endsWith(".eu")
      ? "zoho.eu"
      : host.endsWith(".in")
        ? "zoho.in"
        : host.endsWith(".com.au")
          ? "zoho.com.au"
          : "zoho.com";
    const spf = zone === "zoho.com" ? "zohomail.com" : zone;
    return [
      {
        type: "MX",
        name: "@",
        value: `mx.${zone}`,
        priority: 10,
        purpose: "mail",
      },
      {
        type: "MX",
        name: "@",
        value: `mx2.${zone}`,
        priority: 20,
        purpose: "mail",
      },
      {
        type: "MX",
        name: "@",
        value: `mx3.${zone}`,
        priority: 50,
        purpose: "mail",
      },
      {
        type: "TXT",
        name: "@",
        value: `v=spf1 include:${spf} ~all`,
        purpose: "spf",
      },
      ...(status?.dkim ?? []).map((record) => ({
        type: "TXT" as const,
        name: `${record.selector}._domainkey`,
        value: record.publicKey,
        purpose: "dkim" as const,
      })),
      {
        type: "TXT",
        name: "_dmarc",
        value: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
        purpose: "dmarc",
      },
    ];
  }

  async createTenant(input: EmailTenantInput) {
    const data = await this.request("/api/organization", {
      method: "POST",
      body: {
        domainName: input.domain,
        orgName: input.businessName,
        emailId: input.adminEmail,
        firstName: input.firstName,
        lastName: input.lastName,
      },
    });
    const id = data.zoid ?? data.organizationId ?? data.orgId;
    if (typeof id !== "string" && typeof id !== "number")
      throw new EmailProviderError(
        502,
        "Zoho created no identifiable child organization.",
      );
    return { providerOrgId: String(id) };
  }

  async domainStatus(providerOrgId: string, domain: string) {
    const data = await this.request(
      `/api/organization/${encodeURIComponent(providerOrgId)}/domains/${encodeURIComponent(domain)}`,
    );
    const dkim = Array.isArray(data.dkimDetailList)
      ? data.dkimDetailList.flatMap((entry) => {
          if (!entry || typeof entry !== "object") return [];
          const item = entry as Record<string, unknown>;
          return typeof item.selector === "string" &&
            typeof item.publicKey === "string"
            ? [
                {
                  selector: item.selector,
                  publicKey: item.publicKey,
                  verified: item.isVerified === true,
                },
              ]
            : [];
        })
      : [];
    return {
      verified: data.verificationStatus === true,
      mxVerified: data.mxstatus === true || data.mxstatus === "true",
      spfVerified: data.spfstatus === true,
      dkimVerified: dkim.some((record) => record.verified),
      dkim,
    };
  }

  async createMailbox(input: {
    providerOrgId: string;
    address: string;
    displayName: string;
    firstName: string;
    lastName: string;
    temporaryPassword: string;
  }) {
    const data = await this.request(
      `/api/organization/${encodeURIComponent(input.providerOrgId)}/accounts`,
      {
        method: "POST",
        body: {
          primaryEmailAddress: input.address,
          password: input.temporaryPassword,
          firstName: input.firstName,
          lastName: input.lastName,
          displayName: input.displayName,
          role: "member",
          oneTimePassword: true,
        },
      },
    );
    const id = data.accountId ?? data.zuid ?? data.accountID;
    if (typeof id !== "string" && typeof id !== "number")
      throw new EmailProviderError(
        502,
        "Zoho created no identifiable mailbox.",
      );
    return {
      providerAccountId: String(id),
      providerUserId:
        typeof data.zuid === "string" || typeof data.zuid === "number"
          ? String(data.zuid)
          : null,
    };
  }

  async suspendMailbox(input: {
    providerOrgId: string;
    providerAccountId: string;
    providerUserId: string;
  }) {
    await this.request(
      `/api/organization/${encodeURIComponent(input.providerOrgId)}/accounts/${encodeURIComponent(input.providerAccountId)}`,
      {
        method: "PUT",
        body: {
          mode: "disableUser",
          zuid: input.providerUserId,
          blockIncoming: true,
          removeMailforward: false,
          removeGroupMembership: false,
          removeAlias: false,
        },
      },
    );
  }

  async deleteMailbox(input: { providerOrgId: string; address: string }) {
    await this.request(
      `/api/organization/${encodeURIComponent(input.providerOrgId)}/accounts`,
      { method: "DELETE", body: { emailList: [input.address] } },
    );
  }
}
