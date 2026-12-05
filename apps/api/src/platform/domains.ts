import { promises as dns } from "node:dns";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { OpsStore } from "./ops-store.js";
import type { PlatformStore } from "./store.js";
import type { BillingService, PaymentProvider } from "./billing.js";
import { sha256Hex } from "./security.js";
import { HttpError, notFound, requireOrgRole, requireUser } from "./http.js";

export type DomainState =
  | "REQUESTED"
  | "AWAITING_PAYMENT"
  | "REGISTERING"
  | "DNS_REQUIRED"
  | "VERIFYING"
  | "ACTIVE"
  | "FAILED";
export type DnsState =
  "UNKNOWN" | "MISCONFIGURED" | "POINTING_ELSEWHERE" | "CORRECT";
export type SslState = "UNKNOWN" | "PENDING" | "ACTIVE" | "FAILED";
export type RoutingState =
  "UNKNOWN" | "CONFIGURED" | "PROVIDER_ROUTING_UNAVAILABLE";

const NEXT: Record<DomainState, DomainState[]> = {
  REQUESTED: ["AWAITING_PAYMENT", "DNS_REQUIRED", "FAILED"],
  AWAITING_PAYMENT: ["REGISTERING", "FAILED"],
  REGISTERING: ["DNS_REQUIRED", "FAILED"],
  DNS_REQUIRED: ["VERIFYING", "FAILED"],
  VERIFYING: ["ACTIVE", "DNS_REQUIRED", "FAILED"],
  ACTIVE: ["DNS_REQUIRED", "VERIFYING", "FAILED"],
  FAILED: ["DNS_REQUIRED", "REQUESTED"],
};
export const canMoveDomain = (from: DomainState, to: DomainState) =>
  from === to || NEXT[from].includes(to);

export class NotConfigured extends Error {
  constructor(
    readonly capability: string,
    message: string,
  ) {
    super(message);
    this.name = "NotConfigured";
  }
}
export interface DomainSearchResult {
  hostname: string;
  available: boolean;
  priceMinor: number | null;
  currency: string | null;
}
/** Registrar / DNS provider contract (Entri and Openprovider implement it when credentialed). */
export interface DomainProvider {
  readonly name: string;
  readonly configured: boolean;
  readonly purchaseConfigured: boolean;
  searchAvailability(query: string): Promise<DomainSearchResult[]>;
  suggest(query: string): Promise<DomainSearchResult[]>;
  /** Registration spends money: callers must hold an explicit, recorded approval. */
  purchase(
    hostname: string,
    approval: {
      approvedBy: string;
      approvedAt: string;
      expectedPriceMinor: number;
      currency: string;
    },
  ): Promise<{ registrarReference: string }>;
  renew(
    hostname: string,
    approval: { approvedBy: string; approvedAt: string },
  ): Promise<void>;
  status(
    hostname: string,
  ): Promise<{ registrarState: string; expiresAt: string | null }>;
}

const unconfigured = (name: string, reason: string): DomainProvider => {
  const fail = (capability: string) => () =>
    Promise.reject(new NotConfigured(capability, reason));
  return {
    name,
    configured: false,
    purchaseConfigured: false,
    searchAvailability: fail("searchAvailability"),
    suggest: fail("suggest"),
    purchase: fail("purchase"),
    renew: fail("renew"),
    status: fail("status"),
  };
};
/** Registrar scaffolds: credentialed API calls need sandbox access that is not configured here. */
export const entriProvider = (applicationId?: string): DomainProvider =>
  unconfigured(
    "entri",
    applicationId
      ? "Entri credentials are present but the Entri flow has not been verified against their sandbox."
      : "ENTRI_APPLICATION_ID is not set.",
  );
type OpenproviderEnvelope<T> = {
  code?: number;
  desc?: string;
  data?: T;
};

type OpenproviderOptions = {
  username?: string | undefined;
  password?: string | undefined;
  contactHandle?: string | undefined;
  nsGroup?: string | undefined;
  baseUrl?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
  now?: (() => number) | undefined;
};

const splitRegistrableName = (hostname: string) => {
  const normalized = hostname
    .trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, "");
  const dot = normalized.indexOf(".");
  if (dot < 1 || dot === normalized.length - 1)
    throw new HttpError(
      422,
      "invalid_hostname",
      "Enter a registrable domain such as example.com.",
    );
  return {
    name: normalized.slice(0, dot),
    extension: normalized.slice(dot + 1),
  };
};

/**
 * Official Openprovider REST adapter. Credentials are exchanged for a short-lived bearer token;
 * token and password are kept process-local and never returned to callers or written to storage.
 */
export class OpenproviderDomainProvider implements DomainProvider {
  readonly name = "openprovider";
  readonly configured: boolean;
  readonly purchaseConfigured: boolean;
  private token: { value: string; expiresAt: number } | null = null;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly options: OpenproviderOptions) {
    this.configured = Boolean(options.username && options.password);
    this.purchaseConfigured = Boolean(
      this.configured && options.contactHandle && options.nsGroup,
    );
    this.baseUrl = (
      options.baseUrl ?? "https://api.openprovider.eu/v1"
    ).replace(/\/$/, "");
    if (new URL(this.baseUrl).protocol !== "https:")
      throw new Error("Openprovider API must use HTTPS.");
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? Date.now;
  }

  private async login() {
    if (!this.configured)
      throw new NotConfigured(
        "authentication",
        "OPENPROVIDER_USERNAME / OPENPROVIDER_PASSWORD are not set.",
      );
    if (this.token && this.token.expiresAt > this.now())
      return this.token.value;
    const response = await this.fetchImpl(`${this.baseUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: this.options.username,
        password: this.options.password,
        ip: "0.0.0.0",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json()) as OpenproviderEnvelope<{
      token?: string;
    }>;
    if (!response.ok || body.code !== 0 || !body.data?.token)
      throw new Error(
        `Openprovider authentication failed: ${body.desc ?? response.status}`,
      );
    this.token = {
      value: body.data.token,
      // Openprovider tokens are short lived; conservative caching also avoids repeated login rate limits.
      expiresAt: this.now() + 45 * 60_000,
    };
    return this.token.value;
  }

  private async api<T>(path: string, init: RequestInit = {}) {
    const token = await this.login();
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        ...init.headers,
      },
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await response.json()) as OpenproviderEnvelope<T>;
    if (!response.ok || body.code !== 0 || !body.data)
      throw new Error(
        `Openprovider request failed: ${body.desc ?? response.status}`,
      );
    return body.data;
  }

  async searchAvailability(query: string): Promise<DomainSearchResult[]> {
    const clean = query.trim().toLowerCase().replace(/\s+/g, "-");
    const domains = clean.includes(".")
      ? [splitRegistrableName(clean)]
      : ["com", "net", "org", "co", "ng"].map((extension) => ({
          name: clean,
          extension,
        }));
    const data = await this.api<{
      results?: Array<{
        domain?: string;
        status?: string;
        price?: { reseller?: { price?: number; currency?: string } };
      }>;
    }>("/domains/check", {
      method: "POST",
      body: JSON.stringify({ domains, with_price: true }),
    });
    return (data.results ?? []).map((result) => {
      const price = result.price?.reseller;
      return {
        hostname: String(result.domain ?? "").toLowerCase(),
        available: result.status?.toLowerCase() === "free",
        priceMinor:
          typeof price?.price === "number"
            ? Math.round(price.price * 100)
            : null,
        currency: price?.currency?.toUpperCase() ?? null,
      };
    });
  }

  async suggest(query: string): Promise<DomainSearchResult[]> {
    const data = await this.api<{ results?: Array<{ name?: string }> }>(
      "/domains/suggest-name",
      {
        method: "POST",
        body: JSON.stringify({
          name: query.trim(),
          language: "eng",
          limit: 8,
          sensitive: true,
          tlds: ["com", "net", "org", "co", "ng"],
        }),
      },
    );
    const names = (data.results ?? [])
      .map((result) => result.name)
      .filter((name): name is string => Boolean(name))
      .slice(0, 8);
    if (!names.length) return [];
    const checked = await Promise.all(
      names.map((name) => this.searchAvailability(name)),
    );
    return checked.flat();
  }

  async purchase(
    hostname: string,
    approval: {
      approvedBy: string;
      approvedAt: string;
      expectedPriceMinor: number;
      currency: string;
    },
  ) {
    if (!this.options.contactHandle || !this.options.nsGroup)
      throw new NotConfigured(
        "purchase",
        "OPENPROVIDER_CONTACT_HANDLE / OPENPROVIDER_NS_GROUP are required for registration.",
      );
    if (!approval.approvedBy || !approval.approvedAt)
      throw new Error(
        "A recorded owner approval is required before registration.",
      );
    const [quote] = await this.searchAvailability(hostname);
    if (!quote?.available)
      throw new Error("The domain is no longer available.");
    if (
      quote.priceMinor !== approval.expectedPriceMinor ||
      quote.currency !== approval.currency.toUpperCase()
    )
      throw new Error(
        "The registrar price changed; request a new owner approval.",
      );
    const domain = splitRegistrableName(hostname);
    const data = await this.api<{ id?: number; status?: string }>("/domains", {
      method: "POST",
      body: JSON.stringify({
        domain,
        owner_handle: this.options.contactHandle,
        admin_handle: this.options.contactHandle,
        billing_handle: this.options.contactHandle,
        tech_handle: this.options.contactHandle,
        ns_group: this.options.nsGroup,
        period: 1,
        unit: "y",
        autorenew: "off",
      }),
    });
    if (!data.id)
      throw new Error("Openprovider did not return a registration id.");
    return { registrarReference: String(data.id) };
  }

  private async providerStatus(hostname: string) {
    const domain = splitRegistrableName(hostname);
    return this.api<{
      id?: number;
      status?: string;
      renewal_date?: string;
      expiration_date?: string;
    }>(
      `/domains/0?domain.name=${encodeURIComponent(domain.name)}&domain.extension=${encodeURIComponent(domain.extension)}`,
    );
  }

  async renew(
    hostname: string,
    approval: { approvedBy: string; approvedAt: string },
  ) {
    if (!approval.approvedBy || !approval.approvedAt)
      throw new Error("A recorded owner approval is required before renewal.");
    const current = await this.providerStatus(hostname);
    if (!current.id) throw new Error("Registrar domain id was not found.");
    await this.api(`/domains/${current.id}/renew`, {
      method: "POST",
      body: JSON.stringify({ id: current.id, period: 1 }),
    });
  }

  async status(hostname: string) {
    const current = await this.providerStatus(hostname);
    const date = current.renewal_date || current.expiration_date;
    return {
      registrarState: current.status ?? "UNKNOWN",
      expiresAt: date
        ? new Date(date.replace(" ", "T") + "Z").toISOString()
        : null,
    };
  }
}

export const openproviderProvider = (
  username?: string,
  password?: string,
  options: Omit<OpenproviderOptions, "username" | "password"> = {},
): DomainProvider =>
  new OpenproviderDomainProvider({ ...options, username, password });

export interface DnsResolver {
  resolveCname(h: string): Promise<string[]>;
  resolve4(h: string): Promise<string[]>;
}
export const systemResolver: DnsResolver = {
  resolveCname: (h) => dns.resolveCname(h),
  resolve4: (h) => dns.resolve4(h),
};

/** What the owner must create at their DNS provider. */
export function requiredRecord(hostname: string, targetHost: string) {
  const labels = hostname.split(".");
  const apex = labels.length === 2;
  return apex
    ? {
        type: "A/ALIAS",
        name: "@",
        value: targetHost,
        note: "Apex domains cannot use a CNAME at most DNS hosts; use an ALIAS/ANAME record to this host, or the www name.",
      }
    : {
        type: "CNAME",
        name: labels[0]!,
        value: targetHost,
        note: "Create this record at your DNS provider.",
      };
}

export async function checkDns(
  resolver: DnsResolver,
  hostname: string,
  targetHost: string,
): Promise<{ dns: DnsState; detail: string }> {
  const target = targetHost.toLowerCase().replace(/\.$/, "");
  try {
    const cnames = (await resolver.resolveCname(hostname)).map((c) =>
      c.toLowerCase().replace(/\.$/, ""),
    );
    return cnames.includes(target)
      ? { dns: "CORRECT", detail: `CNAME points to ${target}` }
      : {
          dns: "POINTING_ELSEWHERE",
          detail: `CNAME points to ${cnames.join(", ")}`,
        };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "ENODATA" || code === "ENOTFOUND") {
      try {
        const [mine, theirs] = await Promise.all([
          resolver.resolve4(target),
          resolver.resolve4(hostname),
        ]);
        return theirs.some((a) => mine.includes(a))
          ? { dns: "CORRECT", detail: "A record matches the Kora host" }
          : {
              dns: "POINTING_ELSEWHERE",
              detail: `A record points to ${theirs.join(", ")}`,
            };
      } catch {
        return {
          dns: "MISCONFIGURED",
          detail: "no DNS record found for this name yet",
        };
      }
    }
    return { dns: "UNKNOWN", detail: "DNS lookup failed; try again shortly" };
  }
}

export interface DomainRow {
  id: string;
  orgId: string;
  siteId: string;
  hostname: string;
  flow: string;
  provider: string;
  state: DomainState;
  registrarState: string;
  dnsState: DnsState;
  sslState: SslState;
  routingState: RoutingState;
  target: string;
  lastVerifiedAt: string | null;
}
const mapDomain = (r: Record<string, unknown>): DomainRow => ({
  id: String(r.id),
  orgId: String(r.org_id),
  siteId: String(r.site_id),
  hostname: String(r.hostname),
  flow: String(r.flow),
  provider: String(r.provider),
  state: r.state as DomainState,
  registrarState: String(r.registrar_state),
  dnsState: r.dns_state as DnsState,
  sslState: r.ssl_state as SslState,
  routingState: r.routing_state as RoutingState,
  target: String(r.target),
  lastVerifiedAt: r.last_verified_at
    ? new Date(r.last_verified_at as string).toISOString()
    : null,
});

interface DomainOrderRow {
  id: string;
  orgId: string;
  siteId: string;
  domainId: string | null;
  hostname: string;
  provider: string;
  state:
    | "PAYMENT_PENDING"
    | "PAYMENT_VERIFIED"
    | "REGISTERING"
    | "DNS_REQUIRED"
    | "FAILED";
  amountMinor: number;
  currency: string;
  paymentReference: string;
  registrarReference: string | null;
  failureCode: string | null;
  approvedBy: string;
  approvedAt: string;
}

const mapDomainOrder = (row: Record<string, unknown>): DomainOrderRow => ({
  id: String(row.id),
  orgId: String(row.org_id),
  siteId: String(row.site_id),
  domainId: typeof row.domain_id === "string" ? row.domain_id : null,
  hostname: String(row.hostname),
  provider: String(row.provider),
  state: row.state as DomainOrderRow["state"],
  amountMinor: Number(row.amount_minor),
  currency: String(row.currency),
  paymentReference: String(row.payment_reference),
  registrarReference:
    typeof row.registrar_reference === "string"
      ? row.registrar_reference
      : null,
  failureCode: typeof row.failure_code === "string" ? row.failure_code : null,
  approvedBy: String(row.approved_by),
  approvedAt: new Date(row.approved_at as string).toISOString(),
});

export class DomainService {
  constructor(
    private readonly d: {
      platform: PlatformStore;
      ops: OpsStore;
      resolver: DnsResolver;
      targetHost: string;
      providers: DomainProvider[];
      payments: PaymentProvider;
      publicUrl?: string | undefined;
      fetchImpl?: typeof fetch;
      /** The published index.html a correctly routed domain must return. */
      expectedIndex: (siteId: string) => Promise<string | null>;
    },
  ) {}
  providerStatus() {
    return this.d.providers.map((p) => ({
      name: p.name,
      configured: p.configured,
      purchaseConfigured: p.purchaseConfigured,
    }));
  }
  private configuredProvider() {
    const provider = this.d.providers.find((candidate) => candidate.configured);
    if (!provider)
      throw new NotConfigured(
        "searchAvailability",
        "No domain registrar is configured.",
      );
    return provider;
  }
  search(query: string) {
    return this.configuredProvider().searchAvailability(query);
  }
  suggest(query: string) {
    return this.configuredProvider().suggest(query);
  }
  private purchaseProvider() {
    const provider = this.d.providers.find(
      (candidate) => candidate.purchaseConfigured,
    );
    if (!provider)
      throw new NotConfigured(
        "purchase",
        "Registrar registration contacts are not configured.",
      );
    return provider;
  }
  async listOrders(siteId: string) {
    return (
      await this.d.platform
        .sql`SELECT * FROM domain_orders WHERE site_id=${siteId} ORDER BY created_at DESC`
    ).map(mapDomainOrder);
  }
  private async orderEvent(
    orderId: string,
    kind: string,
    detail: Record<string, unknown>,
  ) {
    await this.d.platform
      .sql`INSERT INTO domain_order_events(id,order_id,kind,detail) VALUES(${crypto.randomUUID()},${orderId},${kind},${this.d.platform.sql.json(detail as never)})`;
  }
  async startPurchase(input: {
    site: { id: string; orgId: string };
    hostname: string;
    expectedPriceMinor: number;
    currency: string;
    actorUserId: string;
    email: string;
  }) {
    const provider = this.purchaseProvider();
    if (!this.d.payments.configured)
      throw new NotConfigured(
        "payment",
        "PAYSTACK_SECRET_KEY is not configured for domain checkout.",
      );
    const [quote] = await provider.searchAvailability(input.hostname);
    const currency = input.currency.toUpperCase();
    if (!quote?.available)
      throw new HttpError(
        409,
        "domain_unavailable",
        "That domain is no longer available.",
      );
    if (
      quote.priceMinor !== input.expectedPriceMinor ||
      quote.currency !== currency
    )
      throw new HttpError(
        409,
        "domain_price_changed",
        "The registrar price changed. Review the current quote before approving payment.",
      );
    const orderId = crypto.randomUUID();
    const reference = `domain_${crypto.randomUUID().replaceAll("-", "")}`;
    const callbackBase = (this.d.publicUrl ?? "").replace(/\/+$/, "");
    const callbackUrl = `${callbackBase}/app/sites/${input.site.id}/domains?domainOrder=${orderId}&reference=${reference}`;
    const checkout = await this.d.payments.initializeCheckout({
      email: input.email,
      amountMinor: input.expectedPriceMinor,
      currency,
      reference,
      callbackUrl,
    });
    await this.d.platform
      .sql`INSERT INTO domain_orders(id,org_id,site_id,hostname,provider,state,amount_minor,currency,payment_provider,payment_reference,approved_by,approved_at) VALUES(${orderId},${input.site.orgId},${input.site.id},${input.hostname},${provider.name},'PAYMENT_PENDING',${input.expectedPriceMinor},${currency},${this.d.payments.name},${reference},${input.actorUserId},now())`;
    await this.orderEvent(orderId, "PAYMENT_CHECKOUT_STARTED", {
      by: input.actorUserId,
      hostname: input.hostname,
      amountMinor: input.expectedPriceMinor,
      currency,
    });
    await this.d.platform.audit({
      orgId: input.site.orgId,
      actorUserId: input.actorUserId,
      action: "domain.purchase_checkout_started",
      objectType: "domain_order",
      objectId: orderId,
      metadata: {
        hostname: input.hostname,
        amountMinor: input.expectedPriceMinor,
        currency,
      },
    });
    const saved = (
      await this.d.platform.sql`SELECT * FROM domain_orders WHERE id=${orderId}`
    )[0]!;
    return { order: mapDomainOrder(saved), checkout };
  }
  async getOrder(id: string) {
    const row = (
      await this.d.platform.sql`SELECT * FROM domain_orders WHERE id=${id}`
    )[0];
    return row ? mapDomainOrder(row) : null;
  }
  async confirmPurchase(order: DomainOrderRow) {
    if (order.state === "DNS_REQUIRED") return order;
    if (order.state === "REGISTERING")
      throw new HttpError(
        409,
        "registrar_reconciliation_required",
        "Registration is already in progress or needs provider reconciliation; it will not be charged twice.",
      );
    if (order.state === "FAILED")
      throw new HttpError(
        409,
        "domain_order_failed",
        order.failureCode ?? undefined,
      );
    const verified = await this.d.payments.verifyTransaction(
      order.paymentReference,
    );
    if (verified.status === "pending") return order;
    if (
      verified.status !== "success" ||
      verified.amountMinor !== order.amountMinor ||
      verified.currency !== order.currency
    ) {
      await this.d.platform
        .sql`UPDATE domain_orders SET state='FAILED',failure_code='PAYMENT_MISMATCH_OR_FAILED',updated_at=now() WHERE id=${order.id}`;
      await this.orderEvent(order.id, "PAYMENT_REJECTED", {
        status: verified.status,
        amountMinor: verified.amountMinor,
        currency: verified.currency,
      });
      throw new HttpError(
        409,
        "payment_not_verified",
        "The server-verified payment does not match this domain order.",
      );
    }
    const provider = this.d.providers.find(
      (candidate) =>
        candidate.name === order.provider && candidate.purchaseConfigured,
    );
    if (!provider)
      throw new NotConfigured(
        "purchase",
        `The ${order.provider} registration provider is not configured.`,
      );
    const domainId = crypto.randomUUID();
    const claimed = await this.d.platform
      .sql`UPDATE domain_orders SET state='REGISTERING',payment_verified_at=now(),updated_at=now() WHERE id=${order.id} AND state IN ('PAYMENT_PENDING','PAYMENT_VERIFIED') RETURNING id`;
    if (!claimed.length)
      throw new HttpError(
        409,
        "domain_order_changed",
        "Refresh the domain order.",
      );
    try {
      await this.d.platform
        .sql`INSERT INTO domains(id,org_id,site_id,hostname,flow,provider,state,registrar_state,target) VALUES(${domainId},${order.orgId},${order.siteId},${order.hostname},'PURCHASE',${provider.name},'REGISTERING','PENDING',${this.d.targetHost})`;
      await this.d.platform
        .sql`UPDATE domain_orders SET domain_id=${domainId} WHERE id=${order.id}`;
      await this.orderEvent(order.id, "PAYMENT_VERIFIED", {
        reference: order.paymentReference,
      });
      const purchased = await provider.purchase(order.hostname, {
        approvedBy: order.approvedBy,
        approvedAt: order.approvedAt,
        expectedPriceMinor: order.amountMinor,
        currency: order.currency,
      });
      await this.d.platform
        .sql`UPDATE domains SET state='DNS_REQUIRED',registrar_state='REGISTERED',updated_at=now() WHERE id=${domainId}`;
      await this.d.platform
        .sql`UPDATE domain_orders SET state='DNS_REQUIRED',registrar_reference=${purchased.registrarReference},updated_at=now() WHERE id=${order.id}`;
      await this.orderEvent(order.id, "REGISTERED", {
        registrarReference: purchased.registrarReference,
      });
      await this.d.platform.audit({
        orgId: order.orgId,
        actorKind: "SYSTEM",
        action: "domain.registered",
        objectType: "domain_order",
        objectId: order.id,
        metadata: { hostname: order.hostname, provider: provider.name },
      });
      return (await this.getOrder(order.id))!;
    } catch (error) {
      // Never auto-retry an unknown registrar outcome: doing so could spend twice.
      await this.d.platform
        .sql`UPDATE domain_orders SET state='FAILED',failure_code='REGISTRAR_RECONCILIATION_REQUIRED',updated_at=now() WHERE id=${order.id}`;
      await this.d.platform
        .sql`UPDATE domains SET state='FAILED',registrar_state='UNKNOWN',updated_at=now() WHERE id=${domainId}`;
      await this.orderEvent(order.id, "REGISTRAR_OUTCOME_UNKNOWN", {
        message: error instanceof Error ? error.message : "unknown",
      });
      throw error;
    }
  }
  async list(siteId: string) {
    return (
      await this.d.platform
        .sql`SELECT * FROM domains WHERE site_id=${siteId} ORDER BY created_at`
    ).map(mapDomain);
  }
  async get(id: string) {
    const r = (
      await this.d.platform.sql`SELECT * FROM domains WHERE id=${id}`
    )[0];
    return r ? mapDomain(r) : null;
  }
  async byHostname(hostname: string) {
    const r = (
      await this.d.platform
        .sql`SELECT * FROM domains WHERE hostname=${hostname.toLowerCase()} AND state IN ('ACTIVE','VERIFYING')`
    )[0];
    return r ? mapDomain(r) : null;
  }
  private async event(
    domainId: string,
    kind: string,
    detail: Record<string, unknown>,
  ) {
    await this.d.platform
      .sql`INSERT INTO domain_status_events(id,domain_id,kind,detail) VALUES(${crypto.randomUUID()},${domainId},${kind},${this.d.platform.sql.json(detail as never)})`;
  }
  async connectExisting(
    site: { id: string; orgId: string },
    hostname: string,
    actorUserId: string,
  ) {
    const host = hostname.toLowerCase();
    try {
      const id = crypto.randomUUID();
      await this.d.platform
        .sql`INSERT INTO domains(id,org_id,site_id,hostname,flow,provider,state,target) VALUES(${id},${site.orgId},${site.id},${host},'CONNECT_EXISTING','manual-dns','DNS_REQUIRED',${this.d.targetHost})`;
      await this.event(id, "REQUESTED", { by: actorUserId });
      await this.d.platform.audit({
        orgId: site.orgId,
        actorUserId,
        action: "domain.connect_requested",
        objectType: "domain",
        objectId: id,
        metadata: { hostname: host },
      });
      return {
        domain: (await this.get(id))!,
        record: requiredRecord(host, this.d.targetHost),
      };
    } catch (e) {
      if ((e as { code?: string }).code === "23505")
        throw new HttpError(
          409,
          "domain_in_use",
          "That domain is already connected to a Kora site.",
        );
      throw e;
    }
  }
  /** Re-observes DNS and HTTPS and moves the state machine from what it sees. */
  async verify(domain: DomainRow) {
    const dnsResult = await checkDns(
      this.d.resolver,
      domain.hostname,
      domain.target,
    );
    let ssl: SslState = "UNKNOWN";
    let routing: RoutingState = "UNKNOWN";
    let probe = "";
    let state: DomainState = domain.state;
    if (dnsResult.dns === "CORRECT") {
      const expected = await this.d.expectedIndex(domain.siteId);
      try {
        // fetch validates the certificate, so reaching a response means TLS is valid.
        const res = await (this.d.fetchImpl ?? fetch)(
          `https://${domain.hostname}/`,
          { signal: AbortSignal.timeout(6000), redirect: "manual" },
        );
        ssl = "ACTIVE";
        const body = await res.text();
        if (
          expected &&
          res.status === 200 &&
          sha256Hex(body) === sha256Hex(expected)
        )
          routing = "CONFIGURED";
        else {
          routing = "PROVIDER_ROUTING_UNAVAILABLE";
          probe =
            " HTTPS works, but the response is not this website: the domain is not routed to Kora's Site Host.";
        }
      } catch {
        ssl = "PENDING";
        probe =
          " HTTPS is not reachable yet (no valid certificate or no route).";
      }
      // ACTIVE needs all three facts: DNS correct, host routing observed, TLS valid.
      state =
        ssl === "ACTIVE" && routing === "CONFIGURED" ? "ACTIVE" : "VERIFYING";
    } else state = domain.state === "FAILED" ? "FAILED" : "DNS_REQUIRED";
    if (!canMoveDomain(domain.state, state)) state = domain.state;
    await this.d.platform
      .sql`UPDATE domains SET dns_state=${dnsResult.dns},ssl_state=${ssl},routing_state=${routing},state=${state},last_verified_at=now(),updated_at=now() WHERE id=${domain.id}`;
    if (state !== domain.state) {
      await this.event(domain.id, "STATE_CHANGED", {
        from: domain.state,
        to: state,
        dns: dnsResult.dns,
        detail: dnsResult.detail,
      });
      const serviceId = await this.d.ops.serviceForSite(domain.siteId);
      await this.d.ops.recordChange({
        orgId: domain.orgId,
        siteId: domain.siteId,
        serviceId,
        kind: "DOMAIN_STATUS_CHANGED",
        source: "kora-domains",
        provider: "manual-dns",
        metadata: {
          hostname: domain.hostname,
          from: domain.state,
          to: state,
          dns: dnsResult.dns,
        },
        provenance: "kora:domain-verifier",
      });
      await this.d.platform.notify({
        orgId: domain.orgId,
        siteId: domain.siteId,
        kind: state === "ACTIVE" ? "DOMAIN_CONNECTED" : "DOMAIN_PROBLEM",
        title:
          state === "ACTIVE"
            ? `${domain.hostname} is connected`
            : `${domain.hostname} needs attention`,
        body:
          state === "ACTIVE" ? "DNS and HTTPS are working." : dnsResult.detail,
        objectType: "domain",
        objectId: domain.id,
        dedupeKey: `domain:${domain.id}:${state}:${Date.now() >> 16}`,
      });
    }
    return {
      domain: (await this.get(domain.id))!,
      detail: dnsResult.detail + probe,
      routingNote:
        routing === "CONFIGURED"
          ? null
          : "CUSTOM_DOMAIN_PROVIDER_ROUTING_UNAVAILABLE: RumptyCloud documents no custom-domain binding, so Kora cannot route or issue TLS for your domain. It becomes active only once your hosting provider routes it to the Site Host and Kora observes this website over valid HTTPS.",
      record: requiredRecord(domain.hostname, domain.target),
    };
  }
  /** Periodic re-check so a broken record becomes a change event and a notification. */
  async recheckActive() {
    const rows = (
      await this.d.platform
        .sql`SELECT * FROM domains WHERE state IN ('ACTIVE','VERIFYING','DNS_REQUIRED')`
    ).map(mapDomain);
    for (const row of rows) await this.verify(row).catch(() => undefined);
    return rows.length;
  }
}

export function registerDomainRoutes(
  app: FastifyInstance,
  d: {
    domains: DomainService;
    platform: PlatformStore;
    billing: BillingService;
  },
) {
  const uuid = z.string().uuid();
  const siteFor = async (
    req: FastifyRequest,
    id: string,
    min: "VIEWER" | "ADMIN",
  ) => {
    const site = await d.platform.getSite(id);
    if (!site) throw notFound();
    requireOrgRole(req, site.orgId, min);
    return site;
  };
  app.get("/api/sites/:id/domains", async (req) => {
    const site = await siteFor(
      req,
      z.object({ id: uuid }).parse(req.params).id,
      "VIEWER",
    );
    const domains = await d.domains.list(site.id);
    const orders = await d.domains.listOrders(site.id);
    const providers = d.domains.providerStatus();
    const searchProvider = providers.find((provider) => provider.configured);
    const purchaseProvider = providers.find(
      (provider) => provider.purchaseConfigured,
    );
    return {
      data: {
        domains: domains.map((x) => ({
          ...x,
          record: requiredRecord(x.hostname, x.target),
        })),
        orders,
        providers,
        search: {
          available: Boolean(searchProvider),
          provider: searchProvider?.name ?? null,
          reason: searchProvider
            ? null
            : "Connect a registrar account to search live availability and pricing.",
        },
        purchase: {
          available: Boolean(purchaseProvider && d.billing.paymentsConfigured),
          reason: !purchaseProvider
            ? "Registrar registration contacts are not configured. You can connect a domain you already own."
            : !d.billing.paymentsConfigured
              ? "Paystack is not configured, so Krevstudio cannot collect and verify domain payment."
              : null,
        },
      },
    };
  });
  app.post("/api/sites/:id/domains/connect", async (req, reply) => {
    const site = await siteFor(
      req,
      z.object({ id: uuid }).parse(req.params).id,
      "ADMIN",
    );
    const { entitlements } = await d.billing.entitlements(site.orgId);
    if (!entitlements.canUseCustomDomain)
      throw new HttpError(
        402,
        "plan_restriction",
        entitlements.restrictedReason ??
          "Custom domains are not included in your plan.",
      );
    const body = z
      .object({ hostname: z.string().trim().toLowerCase().max(253) })
      .parse(req.body);
    if (
      !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
        body.hostname,
      )
    )
      throw new HttpError(
        422,
        "invalid_hostname",
        "Enter a domain like example.com or www.example.com.",
      );
    return reply.code(201).send({
      data: await d.domains.connectExisting(
        site,
        body.hostname,
        requireUser(req).userId,
      ),
    });
  });
  const notConfigured = async (
    req: FastifyRequest,
    fn: () => Promise<unknown>,
  ) => {
    try {
      return { data: await fn() };
    } catch (e) {
      if (e instanceof NotConfigured)
        throw new HttpError(
          501,
          "not_configured",
          `${e.message} Domain ${e.capability} is unavailable until a registrar is configured.`,
        );
      throw e;
    }
  };
  app.post("/api/sites/:id/domains/search", async (req) => {
    await siteFor(req, z.object({ id: uuid }).parse(req.params).id, "VIEWER");
    const q = z
      .object({ query: z.string().trim().min(2).max(63) })
      .parse(req.body).query;
    return notConfigured(req, () => d.domains.search(q));
  });
  app.post("/api/sites/:id/domains/suggest", async (req) => {
    await siteFor(req, z.object({ id: uuid }).parse(req.params).id, "VIEWER");
    const q = z
      .object({ query: z.string().trim().min(2).max(63) })
      .parse(req.body).query;
    return notConfigured(req, () => d.domains.suggest(q));
  });
  app.post("/api/sites/:id/domains/purchase", async (req) => {
    const site = await siteFor(
      req,
      z.object({ id: uuid }).parse(req.params).id,
      "ADMIN",
    );
    const { entitlements } = await d.billing.entitlements(site.orgId);
    if (!entitlements.canUseCustomDomain)
      throw new HttpError(
        402,
        "plan_restriction",
        entitlements.restrictedReason ??
          "Custom domains are not included in your plan.",
      );
    const body = z
      .object({
        hostname: z
          .string()
          .trim()
          .toLowerCase()
          .max(253)
          .regex(
            /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/,
            "Enter a valid domain name.",
          ),
        expectedPriceMinor: z.number().int().positive(),
        currency: z
          .string()
          .length(3)
          .transform((value) => value.toUpperCase()),
        approvalText: z.string(),
      })
      .strict()
      .parse(req.body);
    const expectedApproval = `REGISTER ${body.hostname} FOR ${body.expectedPriceMinor} ${body.currency}`;
    if (body.approvalText !== expectedApproval)
      throw new HttpError(
        422,
        "explicit_approval_required",
        `Type exactly: ${expectedApproval}`,
      );
    const user = requireUser(req);
    return notConfigured(req, () =>
      d.domains.startPurchase({
        site,
        hostname: body.hostname,
        expectedPriceMinor: body.expectedPriceMinor,
        currency: body.currency,
        actorUserId: user.userId,
        email: user.email,
      }),
    );
  });
  app.post("/api/domain-orders/:id/confirm", async (req) => {
    const order = await d.domains.getOrder(
      z.object({ id: uuid }).parse(req.params).id,
    );
    if (!order) throw notFound();
    requireOrgRole(req, order.orgId, "ADMIN");
    return notConfigured(req, () => d.domains.confirmPurchase(order));
  });
  app.get("/api/domains/:id/status", async (req) => {
    const domain = await d.domains.get(
      z.object({ id: uuid }).parse(req.params).id,
    );
    if (!domain) throw notFound();
    requireOrgRole(req, domain.orgId, "VIEWER");
    return { data: await d.domains.verify(domain) };
  });
}
