import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  EmailDomainStatus,
  EmailProvider,
} from "./platform/email-provider.js";
import { startHarness, type Harness } from "./test-support/platform-harness.js";

const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;
let harness: Harness;
const deleted: string[] = [];
const status: EmailDomainStatus = {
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
};
const provider: EmailProvider = {
  name: "test-mail",
  configured: true,
  dnsInstructions: (_domain, current) => [
    {
      type: "TXT",
      name: "zmail._domainkey",
      value: current?.dkim[0]?.publicKey ?? "pending",
      purpose: "dkim",
    },
  ],
  createTenant: () => Promise.resolve({ providerOrgId: "org-1" }),
  domainStatus: () => Promise.resolve(status),
  createMailbox: () =>
    Promise.resolve({
      providerAccountId: "account-1",
      providerUserId: "user-1",
    }),
  suspendMailbox: () => Promise.resolve(),
  deleteMailbox: ({ address }) => {
    deleted.push(address);
    return Promise.resolve();
  },
};

beforeAll(async () => {
  if (enabled) harness = await startHarness({ emailProvider: provider });
});
afterAll(async () => {
  if (enabled) await harness.close();
});

d("professional business email", () => {
  it("requires an active owned domain, explicit approval, verified DNS and confirmed cancellation", async () => {
    const owner = await harness.signup(
      "mail-owner@example.com",
      "Meridian Bakes",
    );
    const site = (
      await harness.call("POST", "/api/sites", {
        cookie: owner.cookie,
        body: { orgId: owner.orgId, name: "Meridian Bakes" },
      })
    ).json.data;
    const domainId = crypto.randomUUID();
    await harness.sql`INSERT INTO domains
      (id,org_id,site_id,hostname,flow,provider,state,dns_state,ssl_state,target)
      VALUES (${domainId},${owner.orgId},${site.id},'meridian.example','CONNECT_EXISTING','manual-dns','ACTIVE','CORRECT','ACTIVE','host.example')`;

    const missingApproval = await harness.call(
      "POST",
      `/api/sites/${site.id}/business-email/provision`,
      {
        cookie: owner.cookie,
        body: {
          domainId,
          businessName: "Meridian Bakes",
          adminEmail: "owner@meridian.example",
          firstName: "Ada",
          lastName: "Okafor",
        },
      },
    );
    expect(missingApproval.status).toBe(400);

    const provisioned = await harness.call(
      "POST",
      `/api/sites/${site.id}/business-email/provision`,
      {
        cookie: owner.cookie,
        body: {
          domainId,
          businessName: "Meridian Bakes",
          adminEmail: "owner@meridian.example",
          firstName: "Ada",
          lastName: "Okafor",
          providerTermsAccepted: true,
          paidProvisioningApproved: true,
        },
      },
    );
    expect(provisioned.status).toBe(201);
    expect(provisioned.json.data.state).toBe("DNS_REQUIRED");
    const tenantId = provisioned.json.data.id as string;

    const verified = await harness.call(
      "POST",
      `/api/business-email/${tenantId}/verify`,
      { cookie: owner.cookie, body: {} },
    );
    expect(verified.status).toBe(200);
    expect(verified.json.data.tenant.state).toBe("ACTIVE");
    expect(verified.json.data.status.dkimVerified).toBe(true);

    const mailbox = await harness.call(
      "POST",
      `/api/business-email/${tenantId}/mailboxes`,
      {
        cookie: owner.cookie,
        body: {
          localPart: "orders",
          displayName: "Meridian Orders",
          firstName: "Ada",
          lastName: "Okafor",
          temporaryPassword: "Temporary-Only-47!",
          paidSeatApproved: true,
        },
      },
    );
    expect(mailbox.status).toBe(201);
    expect(mailbox.json.data.address).toBe("orders@meridian.example");
    expect(
      await harness.sql`SELECT column_name FROM information_schema.columns
        WHERE table_schema='public' AND table_name='business_mailboxes'
        AND column_name LIKE '%password%'`,
    ).toEqual([]);

    const wrong = await harness.call(
      "POST",
      `/api/business-email/${tenantId}/mailboxes/${mailbox.json.data.id}/cancel`,
      {
        cookie: owner.cookie,
        body: { confirmAddress: "wrong@meridian.example" },
      },
    );
    expect(wrong.status).toBe(422);
    const cancelled = await harness.call(
      "POST",
      `/api/business-email/${tenantId}/mailboxes/${mailbox.json.data.id}/cancel`,
      {
        cookie: owner.cookie,
        body: { confirmAddress: "orders@meridian.example" },
      },
    );
    expect(cancelled.json.data.state).toBe("CANCELLED");
    expect(deleted).toContain("orders@meridian.example");

    const events =
      await harness.sql`SELECT kind FROM business_email_events WHERE tenant_id=${tenantId} ORDER BY occurred_at`;
    expect(events.map((event) => String(event.kind))).toEqual([
      "TENANT_PROVISIONED",
      "DNS_VERIFIED",
      "MAILBOX_CREATED",
      "MAILBOX_CANCELLED",
    ]);
  });
});
