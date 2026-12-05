import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  HttpError,
  notFound,
  requireOrgRole,
  requireUser,
} from "../platform/http.js";
import type { PlatformStore } from "../platform/store.js";
import type { OperationsStore } from "./operations-store.js";

const uuid = z.string().uuid();
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .default("NGN");
const contact = z
  .object({
    name: z.string().trim().min(1).max(200),
    phone: z.string().trim().min(5).max(50).optional(),
    email: z.string().email().max(320).optional(),
  })
  .refine((value) => value.phone || value.email, {
    message: "Provide a phone number or email address.",
  });

export function registerOperationsRoutes(
  app: FastifyInstance,
  deps: { platform: PlatformStore; operations: OperationsStore },
) {
  const { platform, operations } = deps;
  const siteFor = async (req: FastifyRequest) => {
    const { id } = z.object({ id: uuid }).parse(req.params);
    const site = await platform.getSite(id);
    if (!site) throw notFound();
    requireOrgRole(req, site.orgId, "MEMBER");
    return site;
  };
  const publicSite = async (id: string) => {
    const site = await platform.getSite(id);
    if (!site || !site.publishedVersionId)
      throw new HttpError(404, "not_found", "Published business not found.");
    return site;
  };

  app.get("/api/sites/:id/operations", async (req) => {
    const site = await siteFor(req);
    return {
      data: {
        products: await operations.products(site.id),
        services: await operations.services(site.id),
        bookings: await operations.bookings(site.id),
        orders: await operations.orders(site.id),
      },
    };
  });

  app.post("/api/sites/:id/products", async (req, reply) => {
    const site = await siteFor(req);
    const body = z
      .object({
        name: z.string().trim().min(1).max(160),
        description: z.string().trim().max(1200).default(""),
        priceMinor: z.number().int().min(0).nullable().default(null),
        currency,
        paymentUrl: z
          .string()
          .url()
          .startsWith("https://")
          .nullable()
          .default(null),
      })
      .strict()
      .parse(req.body);
    const id = await operations.createProduct({
      siteId: site.id,
      orgId: site.orgId,
      ...body,
    });
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "catalogue.product_created",
      objectType: "catalogue_product",
      objectId: id,
      requestId: req.id,
    });
    return reply.code(201).send({ data: { id } });
  });

  app.post("/api/sites/:id/booking-services", async (req, reply) => {
    const site = await siteFor(req);
    const body = z
      .object({
        name: z.string().trim().min(1).max(160),
        description: z.string().trim().max(1200).default(""),
        durationMinutes: z
          .number()
          .int()
          .min(5)
          .max(1440)
          .nullable()
          .default(null),
        priceMinor: z.number().int().min(0).nullable().default(null),
        depositMinor: z.number().int().min(0).nullable().default(null),
        currency,
      })
      .strict()
      .refine(
        (value) =>
          value.priceMinor === null ||
          value.depositMinor === null ||
          value.depositMinor <= value.priceMinor,
        { message: "Deposit cannot exceed the service price." },
      )
      .parse(req.body);
    const id = await operations.createService({
      siteId: site.id,
      orgId: site.orgId,
      ...body,
    });
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "booking.service_created",
      objectType: "booking_service",
      objectId: id,
      requestId: req.id,
    });
    return reply.code(201).send({ data: { id } });
  });

  app.get("/api/public/sites/:id/catalogue", async (req) => {
    const { id } = z.object({ id: uuid }).parse(req.params);
    const site = await publicSite(id);
    return {
      data: {
        products: await operations.products(site.id, true),
        services: await operations.services(site.id, true),
      },
    };
  });

  app.post("/api/public/sites/:id/bookings", async (req, reply) => {
    const { id } = z.object({ id: uuid }).parse(req.params);
    const site = await publicSite(id);
    const body = z
      .object({
        serviceId: uuid,
        contact,
        requestedAt: z.string().datetime().optional(),
        note: z.string().trim().max(1200).default(""),
      })
      .strict()
      .parse(req.body);
    const result = await operations.requestBooking({
      siteId: site.id,
      orgId: site.orgId,
      serviceId: body.serviceId,
      name: body.contact.name,
      ...(body.contact.phone ? { phone: body.contact.phone } : {}),
      ...(body.contact.email ? { email: body.contact.email } : {}),
      ...(body.requestedAt ? { requestedAt: new Date(body.requestedAt) } : {}),
      note: body.note,
    });
    if (!result)
      throw new HttpError(
        422,
        "service_unavailable",
        "That service is not available.",
      );
    return reply.code(201).send({
      data: { id: result.id, status: "REQUESTED" },
      message: "Booking request received. The business must confirm it.",
    });
  });

  app.post("/api/public/sites/:id/orders", async (req, reply) => {
    const { id } = z.object({ id: uuid }).parse(req.params);
    const site = await publicSite(id);
    const body = z
      .object({
        contact,
        items: z
          .array(
            z
              .object({
                productId: uuid,
                quantity: z.number().int().min(1).max(100),
              })
              .strict(),
          )
          .min(1)
          .max(50)
          .refine(
            (items) =>
              new Set(items.map((item) => item.productId)).size ===
              items.length,
            { message: "Each product can appear only once." },
          ),
        note: z.string().trim().max(1200).default(""),
      })
      .strict()
      .parse(req.body);
    const result = await operations.requestOrder({
      siteId: site.id,
      orgId: site.orgId,
      name: body.contact.name,
      ...(body.contact.phone ? { phone: body.contact.phone } : {}),
      ...(body.contact.email ? { email: body.contact.email } : {}),
      items: body.items,
      note: body.note,
    });
    if (!result)
      throw new HttpError(
        422,
        "catalogue_changed",
        "One or more products are unavailable, unpriced, or use a different currency.",
      );
    return reply.code(201).send({
      data: {
        id: result.id,
        status: "REQUESTED",
        totalMinor: result.totalMinor,
        currency: result.currency,
      },
      message: "Order request received. Payment is not yet confirmed.",
    });
  });

  app.patch("/api/sites/:id/bookings/:bookingId/status", async (req) => {
    const site = await siteFor(req);
    const { bookingId } = z.object({ bookingId: uuid }).parse(req.params);
    const { status } = z
      .object({
        status: z.enum(["REQUESTED", "CONFIRMED", "COMPLETED", "CANCELLED"]),
      })
      .strict()
      .parse(req.body);
    const transition = await operations.setBookingStatus(
      site.id,
      bookingId,
      status,
    );
    if (transition === "not_found") throw notFound();
    if (transition === "invalid_transition")
      throw new HttpError(
        409,
        "invalid_booking_transition",
        "That booking can no longer move to the requested status.",
      );
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "booking.status_changed",
      objectType: "booking_request",
      objectId: bookingId,
      requestId: req.id,
      metadata: { status },
    });
    return { data: { id: bookingId, status } };
  });

  app.patch("/api/sites/:id/orders/:orderId/status", async (req) => {
    const site = await siteFor(req);
    const { orderId } = z.object({ orderId: uuid }).parse(req.params);
    const { status } = z
      .object({
        status: z.enum([
          "REQUESTED",
          "CONFIRMED",
          "PAYMENT_PENDING",
          "FULFILLED",
          "CANCELLED",
        ]),
      })
      .strict()
      .parse(req.body);
    const transition = await operations.setOrderStatus(
      site.id,
      orderId,
      status,
    );
    if (transition === "not_found") throw notFound();
    if (transition === "invalid_transition")
      throw new HttpError(
        409,
        "invalid_order_transition",
        "That order can no longer move to the requested status.",
      );
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "order.status_changed",
      objectType: "customer_order",
      objectId: orderId,
      requestId: req.id,
      metadata: { status },
    });
    return { data: { id: orderId, status } };
  });
}
