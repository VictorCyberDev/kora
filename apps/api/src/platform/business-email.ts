import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { PlatformStore } from "./store.js";
import { HttpError, notFound, requireOrgRole, requireUser } from "./http.js";
import {
  EmailProviderError,
  type EmailDomainStatus,
  type EmailProvider,
} from "./email-provider.js";

interface EmailTenantRow {
  id: string;
  siteId: string;
  orgId: string;
  domainId: string;
  domain: string;
  provider: string;
  providerOrgId: string | null;
  state: string;
  lastError: string | null;
  lastVerifiedAt: string | null;
}

const nullableScalar = (value: unknown): string | null =>
  typeof value === "string" || typeof value === "number" ? String(value) : null;

const mapTenant = (row: Record<string, unknown>): EmailTenantRow => ({
  id: String(row.id),
  siteId: String(row.site_id),
  orgId: String(row.org_id),
  domainId: String(row.domain_id),
  domain: String(row.domain),
  provider: String(row.provider),
  providerOrgId: nullableScalar(row.provider_org_id),
  state: String(row.state),
  lastError: nullableScalar(row.last_error),
  lastVerifiedAt: row.last_verified_at
    ? new Date(row.last_verified_at as string).toISOString()
    : null,
});

export class BusinessEmailService {
  constructor(
    private readonly platform: PlatformStore,
    private readonly provider: EmailProvider,
  ) {}

  capability() {
    return {
      provider: this.provider.name,
      configured: this.provider.configured,
    };
  }

  async list(siteId: string) {
    const tenants = (
      await this.platform
        .sql`SELECT * FROM business_email_tenants WHERE site_id=${siteId} ORDER BY created_at`
    ).map(mapTenant);
    const mailboxes = await this.platform
      .sql`SELECT id,tenant_id,address,display_name,state,created_at FROM business_mailboxes WHERE site_id=${siteId} ORDER BY created_at`;
    return {
      tenants: tenants.map((tenant) => ({
        ...tenant,
        dnsRecords: this.provider.dnsInstructions(tenant.domain),
      })),
      mailboxes: mailboxes.map((row) => ({
        id: String(row.id),
        tenantId: String(row.tenant_id),
        address: String(row.address),
        displayName: String(row.display_name),
        state: String(row.state),
        createdAt: new Date(row.created_at as string).toISOString(),
      })),
    };
  }

  async get(tenantId: string) {
    const row = (
      await this.platform
        .sql`SELECT * FROM business_email_tenants WHERE id=${tenantId}`
    )[0];
    return row ? mapTenant(row) : null;
  }

  private async event(
    tenantId: string,
    kind: string,
    actorUserId: string,
    detail: Record<string, unknown>,
    mailboxId?: string,
  ) {
    await this.platform.sql`INSERT INTO business_email_events
      (id,tenant_id,mailbox_id,kind,detail,actor_user_id)
      VALUES (${crypto.randomUUID()},${tenantId},${mailboxId ?? null},${kind},${this.platform.sql.json(detail as never)},${actorUserId})`;
  }

  async provision(input: {
    siteId: string;
    orgId: string;
    domainId: string;
    businessName: string;
    adminEmail: string;
    firstName: string;
    lastName: string;
    actorUserId: string;
  }) {
    if (!this.provider.configured)
      throw new HttpError(
        501,
        "email_not_configured",
        "Business email needs an approved provider connection before provisioning.",
      );
    const domain = (
      await this.platform
        .sql`SELECT id,hostname,state FROM domains WHERE id=${input.domainId} AND site_id=${input.siteId} AND org_id=${input.orgId}`
    )[0];
    if (!domain) throw notFound();
    if (domain.state !== "ACTIVE")
      throw new HttpError(
        409,
        "domain_not_active",
        "Verify the connected domain and HTTPS before provisioning email.",
      );
    const hostname = String(domain.hostname);
    if (!input.adminEmail.toLowerCase().endsWith(`@${hostname}`))
      throw new HttpError(
        422,
        "email_domain_mismatch",
        "The administrator address must use the selected domain.",
      );
    const id = crypto.randomUUID();
    try {
      await this.platform.sql`INSERT INTO business_email_tenants
        (id,site_id,org_id,domain_id,domain,provider,state)
        VALUES (${id},${input.siteId},${input.orgId},${input.domainId},${hostname},${this.provider.name},'PROVISIONING')`;
    } catch (error) {
      if ((error as { code?: string }).code === "23505")
        throw new HttpError(
          409,
          "email_tenant_exists",
          "Email is already configured for this domain.",
        );
      throw error;
    }
    try {
      const created = await this.provider.createTenant({
        domain: hostname,
        businessName: input.businessName,
        adminEmail: input.adminEmail.toLowerCase(),
        firstName: input.firstName,
        lastName: input.lastName,
      });
      await this.platform.sql`UPDATE business_email_tenants
        SET provider_org_id=${created.providerOrgId},state='DNS_REQUIRED',updated_at=now()
        WHERE id=${id}`;
      await this.event(id, "TENANT_PROVISIONED", input.actorUserId, {
        provider: this.provider.name,
        domain: hostname,
      });
      await this.platform.audit({
        orgId: input.orgId,
        actorUserId: input.actorUserId,
        action: "email.tenant_provisioned",
        objectType: "business_email_tenant",
        objectId: id,
        metadata: { provider: this.provider.name, domain: hostname },
      });
      return (await this.get(id))!;
    } catch (error) {
      const message =
        error instanceof EmailProviderError
          ? error.message
          : "The email provider did not complete provisioning.";
      await this.platform
        .sql`UPDATE business_email_tenants SET state='FAILED',last_error=${message},updated_at=now() WHERE id=${id}`;
      throw error;
    }
  }

  async verify(tenant: EmailTenantRow, actorUserId: string) {
    if (!tenant.providerOrgId)
      throw new HttpError(409, "email_not_provisioned");
    const status = await this.provider.domainStatus(
      tenant.providerOrgId,
      tenant.domain,
    );
    const active =
      status.verified &&
      status.mxVerified &&
      status.spfVerified &&
      status.dkimVerified;
    const state = active ? "ACTIVE" : "DNS_REQUIRED";
    await this.platform.sql`UPDATE business_email_tenants
      SET state=${state},last_error=NULL,last_verified_at=now(),updated_at=now()
      WHERE id=${tenant.id}`;
    await this.event(tenant.id, "DNS_VERIFIED", actorUserId, {
      state,
      ...status,
    });
    return {
      tenant: (await this.get(tenant.id))!,
      status,
      dnsRecords: this.provider.dnsInstructions(tenant.domain, status),
    };
  }

  async createMailbox(
    tenant: EmailTenantRow,
    input: {
      localPart: string;
      displayName: string;
      firstName: string;
      lastName: string;
      temporaryPassword: string;
      actorUserId: string;
    },
  ) {
    if (tenant.state !== "ACTIVE" || !tenant.providerOrgId)
      throw new HttpError(
        409,
        "email_dns_not_verified",
        "Verify MX, SPF and DKIM before creating another mailbox.",
      );
    const address = `${input.localPart.toLowerCase()}@${tenant.domain}`;
    const created = await this.provider.createMailbox({
      providerOrgId: tenant.providerOrgId,
      address,
      displayName: input.displayName,
      firstName: input.firstName,
      lastName: input.lastName,
      temporaryPassword: input.temporaryPassword,
    });
    const id = crypto.randomUUID();
    try {
      await this.platform.sql`INSERT INTO business_mailboxes
        (id,tenant_id,site_id,org_id,address,display_name,provider_account_id,provider_user_id,state)
        VALUES (${id},${tenant.id},${tenant.siteId},${tenant.orgId},${address},${input.displayName},${created.providerAccountId},${created.providerUserId},'ACTIVE')`;
    } catch (error) {
      // The provider succeeded but local persistence failed: remove the new
      // mailbox immediately so an untracked paid seat is not left behind.
      await this.provider
        .deleteMailbox({ providerOrgId: tenant.providerOrgId, address })
        .catch(() => undefined);
      throw error;
    }
    await this.event(
      tenant.id,
      "MAILBOX_CREATED",
      input.actorUserId,
      { address },
      id,
    );
    return { id, address, displayName: input.displayName, state: "ACTIVE" };
  }

  async cancelMailbox(
    tenant: EmailTenantRow,
    mailboxId: string,
    confirmAddress: string,
    actorUserId: string,
  ) {
    if (!tenant.providerOrgId)
      throw new HttpError(409, "email_not_provisioned");
    const row = (
      await this.platform
        .sql`SELECT id,address,state FROM business_mailboxes WHERE id=${mailboxId} AND tenant_id=${tenant.id}`
    )[0];
    if (!row) throw notFound();
    const address = String(row.address);
    if (confirmAddress.toLowerCase() !== address)
      throw new HttpError(
        422,
        "email_confirmation_mismatch",
        "Type the full mailbox address to confirm cancellation.",
      );
    if (row.state !== "CANCELLED") {
      await this.provider.deleteMailbox({
        providerOrgId: tenant.providerOrgId,
        address,
      });
      await this.platform
        .sql`UPDATE business_mailboxes SET state='CANCELLED',updated_at=now() WHERE id=${mailboxId}`;
      await this.event(
        tenant.id,
        "MAILBOX_CANCELLED",
        actorUserId,
        { address },
        mailboxId,
      );
    }
    return { id: mailboxId, address, state: "CANCELLED" };
  }
}

export function registerBusinessEmailRoutes(
  app: FastifyInstance,
  d: { email: BusinessEmailService; platform: PlatformStore },
) {
  const uuid = z.string().uuid();
  const siteFor = async (req: FastifyRequest, siteId: string) => {
    const site = await d.platform.getSite(siteId);
    if (!site) throw notFound();
    requireOrgRole(req, site.orgId, "ADMIN");
    return site;
  };
  const tenantFor = async (req: FastifyRequest, tenantId: string) => {
    const tenant = await d.email.get(tenantId);
    if (!tenant) throw notFound();
    requireOrgRole(req, tenant.orgId, "ADMIN");
    return tenant;
  };

  app.get("/api/sites/:id/business-email", async (req) => {
    const site = await siteFor(
      req,
      z.object({ id: uuid }).parse(req.params).id,
    );
    return {
      data: {
        capability: d.email.capability(),
        ...(await d.email.list(site.id)),
      },
    };
  });

  app.post("/api/sites/:id/business-email/provision", async (req, reply) => {
    const site = await siteFor(
      req,
      z.object({ id: uuid }).parse(req.params).id,
    );
    const body = z
      .object({
        domainId: uuid,
        businessName: z.string().trim().min(1).max(120),
        adminEmail: z.string().trim().toLowerCase().email().max(254),
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        providerTermsAccepted: z.literal(true),
        paidProvisioningApproved: z.literal(true),
      })
      .parse(req.body);
    return reply.code(201).send({
      data: await d.email.provision({
        siteId: site.id,
        orgId: site.orgId,
        ...body,
        actorUserId: requireUser(req).userId,
      }),
    });
  });

  app.post("/api/business-email/:tenantId/verify", async (req) => {
    const tenant = await tenantFor(
      req,
      z.object({ tenantId: uuid }).parse(req.params).tenantId,
    );
    return {
      data: await d.email.verify(tenant, requireUser(req).userId),
    };
  });

  app.post("/api/business-email/:tenantId/mailboxes", async (req, reply) => {
    const tenant = await tenantFor(
      req,
      z.object({ tenantId: uuid }).parse(req.params).tenantId,
    );
    const body = z
      .object({
        localPart: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9][a-z0-9.!#$%&'*+/=?^_`{|}~-]{0,63}$/),
        displayName: z.string().trim().min(1).max(120),
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        temporaryPassword: z.string().min(12).max(128),
        paidSeatApproved: z.literal(true),
      })
      .parse(req.body);
    return reply.code(201).send({
      data: await d.email.createMailbox(tenant, {
        ...body,
        actorUserId: requireUser(req).userId,
      }),
    });
  });

  app.post(
    "/api/business-email/:tenantId/mailboxes/:mailboxId/cancel",
    async (req) => {
      const params = z
        .object({ tenantId: uuid, mailboxId: uuid })
        .parse(req.params);
      const tenant = await tenantFor(req, params.tenantId);
      const { confirmAddress } = z
        .object({ confirmAddress: z.string().trim().toLowerCase().email() })
        .parse(req.body);
      return {
        data: await d.email.cancelMailbox(
          tenant,
          params.mailboxId,
          confirmAddress,
          requireUser(req).userId,
        ),
      };
    },
  );
}

export type { EmailTenantRow, EmailDomainStatus };
