import type postgres from "postgres";
import type { CustomersStore } from "./customers-store.js";

const iso = (value: unknown) =>
  value ? new Date(value as string | Date).toISOString() : null;

export type BookingStatus =
  "REQUESTED" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
export type OrderStatus =
  | "REQUESTED"
  | "CONFIRMED"
  | "PAYMENT_PENDING"
  | "PAID"
  | "FULFILLED"
  | "CANCELLED";
export type TransitionResult = "updated" | "not_found" | "invalid_transition";

export class OperationsStore {
  constructor(
    readonly sql: postgres.Sql,
    readonly customers: CustomersStore,
  ) {}

  private tx<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
    return this.sql.begin((transaction) =>
      fn(transaction as unknown as postgres.Sql),
    ) as Promise<T>;
  }

  async products(siteId: string, publicOnly = false) {
    const rows = publicOnly
      ? await this
          .sql`SELECT id,name,description,price_minor,currency,payment_url,active,created_at,updated_at FROM catalogue_products WHERE site_id=${siteId} AND active=true ORDER BY created_at,id`
      : await this
          .sql`SELECT id,name,description,price_minor,currency,payment_url,active,created_at,updated_at FROM catalogue_products WHERE site_id=${siteId} ORDER BY created_at,id`;
    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      description: String(row.description),
      priceMinor: row.price_minor === null ? null : Number(row.price_minor),
      currency: String(row.currency),
      paymentUrl: (row.payment_url as string | null) ?? null,
      active: Boolean(row.active),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    }));
  }

  async createProduct(input: {
    siteId: string;
    orgId: string;
    name: string;
    description: string;
    priceMinor: number | null;
    currency: string;
    paymentUrl: string | null;
  }) {
    const id = crypto.randomUUID();
    await this
      .sql`INSERT INTO catalogue_products(id,site_id,org_id,name,description,price_minor,currency,payment_url)
      VALUES(${id},${input.siteId},${input.orgId},${input.name},${input.description},${input.priceMinor},${input.currency},${input.paymentUrl})`;
    return id;
  }

  async services(siteId: string, publicOnly = false) {
    const rows = publicOnly
      ? await this
          .sql`SELECT id,name,description,duration_minutes,price_minor,deposit_minor,currency,active,created_at,updated_at FROM booking_services WHERE site_id=${siteId} AND active=true ORDER BY created_at,id`
      : await this
          .sql`SELECT id,name,description,duration_minutes,price_minor,deposit_minor,currency,active,created_at,updated_at FROM booking_services WHERE site_id=${siteId} ORDER BY created_at,id`;
    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      description: String(row.description),
      durationMinutes:
        row.duration_minutes === null ? null : Number(row.duration_minutes),
      priceMinor: row.price_minor === null ? null : Number(row.price_minor),
      depositMinor:
        row.deposit_minor === null ? null : Number(row.deposit_minor),
      currency: String(row.currency),
      active: Boolean(row.active),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    }));
  }

  async createService(input: {
    siteId: string;
    orgId: string;
    name: string;
    description: string;
    durationMinutes: number | null;
    priceMinor: number | null;
    depositMinor: number | null;
    currency: string;
  }) {
    const id = crypto.randomUUID();
    await this
      .sql`INSERT INTO booking_services(id,site_id,org_id,name,description,duration_minutes,price_minor,deposit_minor,currency)
      VALUES(${id},${input.siteId},${input.orgId},${input.name},${input.description},${input.durationMinutes},${input.priceMinor},${input.depositMinor},${input.currency})`;
    return id;
  }

  async requestBooking(input: {
    siteId: string;
    orgId: string;
    serviceId: string;
    name: string;
    phone?: string;
    email?: string;
    requestedAt?: Date;
    note: string;
  }) {
    return this.tx(async (sql) => {
      const service = (
        await sql`SELECT name FROM booking_services WHERE id=${input.serviceId} AND site_id=${input.siteId} AND active=true FOR SHARE`
      )[0];
      if (!service) return null;
      const id = crypto.randomUUID();
      const lead = await this.customers.ingest(
        {
          siteId: input.siteId,
          orgId: input.orgId,
          source: "MANUAL",
          sourceRef: `booking:${id}`,
          channel: "website",
          name: input.name,
          ...(input.phone ? { phone: input.phone } : {}),
          ...(input.email ? { email: input.email } : {}),
          summary: `Booking request: ${String(service.name)}`,
          body: input.note || `Requested ${String(service.name)}`,
        },
        sql,
      );
      await sql`INSERT INTO booking_requests(id,site_id,org_id,service_id,lead_id,requested_at,note)
        VALUES(${id},${input.siteId},${input.orgId},${input.serviceId},${lead.leadId},${input.requestedAt?.toISOString() ?? null},${input.note})`;
      return { id, leadId: lead.leadId };
    });
  }

  async requestOrder(input: {
    siteId: string;
    orgId: string;
    name: string;
    phone?: string;
    email?: string;
    note: string;
    items: Array<{ productId: string; quantity: number }>;
  }) {
    return this.tx(async (sql) => {
      const ids = input.items.map((item) => item.productId);
      const rows =
        await sql`SELECT id,name,price_minor,currency FROM catalogue_products WHERE site_id=${input.siteId} AND active=true AND id = ANY(${ids}::uuid[]) FOR SHARE`;
      if (
        rows.length !== ids.length ||
        rows.some((row) => row.price_minor === null)
      )
        return null;
      const currencies = new Set(rows.map((row) => String(row.currency)));
      if (currencies.size !== 1) return null;
      const byId = new Map(rows.map((row) => [String(row.id), row]));
      const total = input.items.reduce((sum, item) => {
        const row = byId.get(item.productId)!;
        return sum + Number(row.price_minor) * item.quantity;
      }, 0);
      const id = crypto.randomUUID();
      const lead = await this.customers.ingest(
        {
          siteId: input.siteId,
          orgId: input.orgId,
          source: "MANUAL",
          sourceRef: `order:${id}`,
          channel: "website",
          name: input.name,
          ...(input.phone ? { phone: input.phone } : {}),
          ...(input.email ? { email: input.email } : {}),
          summary: `Order request (${input.items.length} item${input.items.length === 1 ? "" : "s"})`,
          body: input.note || "New catalogue order request",
        },
        sql,
      );
      const currency = [...currencies][0]!;
      await sql`INSERT INTO customer_orders(id,site_id,org_id,lead_id,total_minor,currency,note)
        VALUES(${id},${input.siteId},${input.orgId},${lead.leadId},${total},${currency},${input.note})`;
      for (const item of input.items) {
        const row = byId.get(item.productId)!;
        await sql`INSERT INTO customer_order_items(order_id,site_id,product_id,name_snapshot,unit_price_minor,quantity)
          VALUES(${id},${input.siteId},${item.productId},${String(row.name)},${Number(row.price_minor)},${item.quantity})`;
      }
      return { id, leadId: lead.leadId, totalMinor: total, currency };
    });
  }

  async bookings(siteId: string) {
    return this
      .sql`SELECT b.id,b.lead_id,b.requested_at,b.note,b.status,b.created_at,b.updated_at,
      s.id AS service_id,s.name AS service_name
      FROM booking_requests b JOIN booking_services s ON s.id=b.service_id
      WHERE b.site_id=${siteId} ORDER BY b.created_at DESC`;
  }

  async orders(siteId: string) {
    const rows = await this
      .sql`SELECT id,lead_id,status,total_minor,currency,payment_reference,payment_verified_at,note,created_at,updated_at
      FROM customer_orders WHERE site_id=${siteId} ORDER BY created_at DESC`;
    return Promise.all(
      rows.map(async (row) => ({
        id: String(row.id),
        leadId: String(row.lead_id),
        status: String(row.status),
        totalMinor: Number(row.total_minor),
        currency: String(row.currency),
        paymentReference: (row.payment_reference as string | null) ?? null,
        paymentVerifiedAt: iso(row.payment_verified_at),
        note: String(row.note),
        createdAt: iso(row.created_at),
        updatedAt: iso(row.updated_at),
        items: await this
          .sql`SELECT product_id,name_snapshot,unit_price_minor,quantity FROM customer_order_items WHERE order_id=${String(row.id)} AND site_id=${siteId} ORDER BY name_snapshot`,
      })),
    );
  }

  async setBookingStatus(
    siteId: string,
    id: string,
    status: BookingStatus,
  ): Promise<TransitionResult> {
    return this.tx(async (sql) => {
      const row = (
        await sql`SELECT status FROM booking_requests WHERE id=${id} AND site_id=${siteId} FOR UPDATE`
      )[0];
      if (!row) return "not_found";
      const current = String(row.status) as BookingStatus;
      const allowed: Record<BookingStatus, BookingStatus[]> = {
        REQUESTED: ["CONFIRMED", "CANCELLED"],
        CONFIRMED: ["COMPLETED", "CANCELLED"],
        COMPLETED: [],
        CANCELLED: [],
      };
      if (current !== status && !allowed[current].includes(status))
        return "invalid_transition";
      await sql`UPDATE booking_requests SET status=${status},updated_at=now() WHERE id=${id} AND site_id=${siteId}`;
      return "updated";
    });
  }

  async setOrderStatus(
    siteId: string,
    id: string,
    status: Exclude<OrderStatus, "PAID">,
  ): Promise<TransitionResult> {
    return this.tx(async (sql) => {
      const row = (
        await sql`SELECT status FROM customer_orders WHERE id=${id} AND site_id=${siteId} FOR UPDATE`
      )[0];
      if (!row) return "not_found";
      const current = String(row.status) as OrderStatus;
      const allowed: Record<OrderStatus, OrderStatus[]> = {
        REQUESTED: ["CONFIRMED", "CANCELLED"],
        CONFIRMED: ["PAYMENT_PENDING", "FULFILLED", "CANCELLED"],
        PAYMENT_PENDING: ["FULFILLED", "CANCELLED"],
        PAID: ["FULFILLED"],
        FULFILLED: [],
        CANCELLED: [],
      };
      if (current !== status && !allowed[current].includes(status))
        return "invalid_transition";
      await sql`UPDATE customer_orders SET status=${status},updated_at=now() WHERE id=${id} AND site_id=${siteId}`;
      return "updated";
    });
  }
}
