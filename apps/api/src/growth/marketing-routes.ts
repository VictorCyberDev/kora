import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  AssetSpecSchema,
  BundleError,
  CampaignInputSchema,
  NotEnoughFacts,
  buildContentContext,
  buildGrowthBrief,
  interpretIntent,
  summarizeAttribution,
  trackedUrl,
  buildPresenceGraph,
  checkPublishable,
  contentHash,
  decide,
  deriveBrandKit,
  draftContent,
  isBlocked,
  planBundle,
  planBusinessObjective,
  recommend,
  renderAssetSvg,
  validateDraft,
  type AgentInputs,
  type ChannelProvider,
  type ContentChannel,
  motionDirectionsFor,
} from "@kora/growth";
import { parseAnySiteSpec } from "@kora/site-schema";
import {
  HttpError,
  notFound,
  requireOrgRole,
  requireUser,
  type Role,
} from "../platform/http.js";
import type { PlatformStore } from "../platform/store.js";
import type { OpsStore } from "../platform/ops-store.js";
import type { BillingService } from "../platform/billing.js";
import type { CalendarStore } from "./calendar-store.js";
import { recentItems } from "./calendar-store.js";
import type { ChannelsStore } from "./channels-store.js";
import type { CustomersStore } from "./customers-store.js";
import type { createGatherer } from "./gather.js";
import type { GrowthStore } from "./store.js";
import type { MarketingStore } from "./marketing-store.js";
import type { ProviderRegistry } from "./providers.js";
import type { Rasterizer } from "./rasterizer.js";
import type { StudioStore } from "./studio-store.js";
import { requireFeature } from "./entitlements.js";
import type { IntelStore } from "./intel-store.js";
import { recordCampaignOutcomes } from "./intel-routes.js";
import { BrandOsStore } from "../platform/brand-os-store.js";
import {
  buildCreativeDocument,
  creativeDocumentSchema,
} from "../platform/creative-documents.js";
import { MotionProjectStore } from "./motion-project-store.js";
import type postgres from "postgres";
import { RateLimiter } from "../platform/security.js";

export interface MarketingDeps {
  platform: PlatformStore;
  ops: OpsStore;
  billing: BillingService;
  growth: GrowthStore;
  marketing: MarketingStore;
  intel: IntelStore;
  calendar: CalendarStore;
  channels: ChannelsStore;
  customers: CustomersStore;
  studio: StudioStore;
  providers: ProviderRegistry;
  gather: ReturnType<typeof createGatherer>;
  raster: () => Promise<Rasterizer>;
  now?: () => Date;
}
const uuid = z.string().uuid();
const DAY = 86_400_000;
const asJson = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as postgres.JSONValue;
type Site = NonNullable<Awaited<ReturnType<PlatformStore["getSite"]>>>;

export function registerMarketingRoutes(
  app: FastifyInstance,
  d: MarketingDeps,
) {
  const {
    platform,
    ops,
    billing,
    growth,
    marketing,
    calendar,
    channels,
    customers,
    studio,
    providers,
    gather,
  } = d;
  const now = d.now ?? (() => new Date());
  const brandOs = new BrandOsStore(platform.sql);
  const motionProjects = new MotionProjectStore(platform.sql);
  const campaignLimiter = new RateLimiter(10, 60 * 60_000);
  const siteFor = async (req: FastifyRequest, min: Role = "VIEWER") => {
    const { id } = z.object({ id: uuid }).parse(req.params);
    const site = await platform.getSite(id);
    if (!site) throw notFound();
    requireOrgRole(req, site.orgId, min);
    return site;
  };
  const contextSnapshot = async (siteId: string) => {
    const row = (
      await platform.sql`SELECT
        COALESCE((SELECT max(revision) FROM business_profiles WHERE site_id=${siteId}),0)::int AS business_profile,
        COALESCE((SELECT max(version) FROM brand_os_versions WHERE site_id=${siteId}),0)::int AS brand_os,
        COALESCE((SELECT max(number) FROM site_versions WHERE site_id=${siteId}),0)::int AS website,
        COALESCE((SELECT count(*) FROM creative_documents WHERE site_id=${siteId}),0)::int AS graphics_documents,
        COALESCE((SELECT max(revision) FROM creative_documents WHERE site_id=${siteId}),0)::int AS graphics_revision,
        COALESCE((SELECT count(*) FROM motion_projects WHERE site_id=${siteId} AND deleted_at IS NULL),0)::int AS motion_projects,
        COALESCE((SELECT max(revision) FROM motion_projects WHERE site_id=${siteId} AND deleted_at IS NULL),0)::int AS motion_revision,
        COALESCE((SELECT count(*) FROM campaigns WHERE site_id=${siteId}),0)::int AS campaigns`
    )[0];
    return {
      businessProfile: Number(row?.business_profile ?? 0),
      brandOs: Number(row?.brand_os ?? 0),
      website: Number(row?.website ?? 0),
      graphicsDocuments: Number(row?.graphics_documents ?? 0),
      graphicsRevision: Number(row?.graphics_revision ?? 0),
      motionProjects: Number(row?.motion_projects ?? 0),
      motionRevision: Number(row?.motion_revision ?? 0),
      campaigns: Number(row?.campaigns ?? 0),
    };
  };
  const need = async (site: Site) => {
    const g = await gather(site);
    if (!g.profile || !g.inputs)
      throw new HttpError(
        409,
        "no_profile",
        "Add your business details in Presence first.",
      );
    if (!g.kit)
      throw new HttpError(409, "no_brand_kit", "Create your Brand Kit first.");
    const graph = buildPresenceGraph(g.inputs);
    return { g, graph, kit: g.kit, ctx: buildContentContext(graph, g.kit.kit) };
  };

  const agentInputs = async (site: Site): Promise<AgentInputs> => {
    const g = await gather(site);
    if (!g.inputs)
      throw new HttpError(
        409,
        "no_profile",
        "Add your business details in Presence first.",
      );
    const t = now();
    const graph = buildPresenceGraph(g.inputs);
    const c = await customers.counts(site.id, t);
    const stats = await calendar.stats(
      site.id,
      new Date(t.getTime() - 14 * DAY),
    );
    const recent = await recentItems(
      platform.sql,
      site.id,
      new Date(t.getTime() - 60 * DAY),
    );
    const upcoming = recent.filter(
      (r) =>
        ["SCHEDULED", "APPROVED", "APPROVAL_NEEDED"].includes(r.state) &&
        r.at &&
        Date.parse(r.at) >= t.getTime() &&
        Date.parse(r.at) < t.getTime() + 7 * DAY,
    ).length;
    const conns = await channels.list(site.id);
    return {
      now: t,
      graph,
      customers: {
        waiting: c.waiting,
        waitingOverDay: c.waitingOverDay,
        oldestWaitingAt: c.oldestWaitingAt,
      },
      calendar: {
        publishedLast14d: stats.published,
        lastPublishedAt: stats.lastPublishedAt,
        scheduledNext7d: upcoming,
        pending: stats.pending,
      },
      offerCoverage: graph.offer.activeOffers.map((o) => {
        const mentions = recent
          .filter((r) => r.text.includes(o.title.toLowerCase()))
          .map((r) => r.at)
          .filter((x): x is string => Boolean(x))
          .sort();
        return {
          id: o.id,
          title: o.title,
          lastPostAt: mentions.at(-1) ?? null,
          endsOn: o.endsOn ?? null,
        };
      }),
      connectedPostingChannels: conns
        .filter(
          (x) =>
            x.state === "CONNECTED" &&
            ["instagram", "facebook", "google_business"].includes(x.provider),
        )
        .map((x) => x.provider as "instagram" | "facebook" | "google_business"),
      openIncidents: g.inputs.operations.openIncidents,
      hasBrandKit: g.kit !== null,
    };
  };

  // ---- voice-first foundation ------------------------------------------------
  /** Text in, structured intent out. It only routes; it never runs anything. */
  app.post("/api/sites/:id/intent", async (req) => {
    await siteFor(req);
    const b = z
      .object({ text: z.string().trim().max(300) })
      .strict()
      .parse(req.body);
    return { data: interpretIntent(b.text) };
  });
  app.post("/api/sites/:id/plan", async (req) => {
    const site = await siteFor(req, "MEMBER");
    const body = z
      .object({ objective: z.string().trim().min(3).max(500) })
      .strict()
      .parse(req.body);
    const gathered = await gather(site);
    const graph = gathered.inputs ? buildPresenceGraph(gathered.inputs) : null;
    const approvedBrand = await brandOs.latest(site.id);
    const plan = planBusinessObjective(body.objective, {
      hasProfile: Boolean(gathered.profile && gathered.inputs),
      hasApprovedBrand: Boolean(approvedBrand ?? gathered.kit),
      hasPublishedWebsite: graph?.distribution.website.published ?? false,
      hasContactPath: graph?.contact.reachable ?? false,
    });
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "orchestration.planned",
      objectType: "site",
      objectId: site.id,
      requestId: req.id,
      metadata: {
        objective: plan.objective,
        specialists: plan.specialists,
        missing: plan.missing.length,
        mode: plan.mode,
      },
    });
    return { data: plan };
  });

  // A Build/Improve session is a durable, approval-gated handoff into the
  // existing studios. It coordinates tasks and recovery without giving a
  // model provider credentials or permission to publish, charge or message.
  app.post("/api/sites/:id/orchestration-runs", async (req, reply) => {
    const site = await siteFor(req, "MEMBER");
    const actor = requireUser(req);
    const body = z
      .object({
        objective: z.string().trim().min(3).max(500),
        mode: z.enum(["BUILD", "IMPROVE"]),
        approved: z.literal(true),
        idempotencyKey: z.string().trim().min(8).max(120),
      })
      .strict()
      .parse(req.body);
    const gathered = await gather(site);
    const graph = gathered.inputs ? buildPresenceGraph(gathered.inputs) : null;
    const approvedBrand = await brandOs.latest(site.id);
    const plan = planBusinessObjective(body.objective, {
      hasProfile: Boolean(gathered.profile && gathered.inputs),
      hasApprovedBrand: Boolean(approvedBrand ?? gathered.kit),
      hasPublishedWebsite: graph?.distribution.website.published ?? false,
      hasContactPath: graph?.contact.reachable ?? false,
    });
    if (plan.objective === "unknown")
      throw new HttpError(
        422,
        "objective_unclear",
        "Clarify the business outcome before starting Build or Improve mode.",
      );
    const planWithContext = {
      ...plan,
      contextSnapshot: await contextSnapshot(site.id),
    };
    const runId = crypto.randomUUID();
    const state = plan.missing.length > 0 ? "BLOCKED" : "ACTIVE";
    const inserted = (
      await platform.sql`INSERT INTO orchestration_runs
        (id,org_id,site_id,created_by,mode,objective,objective_kind,plan,state,idempotency_key)
        VALUES (${runId},${site.orgId},${site.id},${actor.userId},${body.mode},
          ${body.objective},${plan.objective},${platform.sql.json(asJson(planWithContext))},${state},${body.idempotencyKey})
        ON CONFLICT (org_id,idempotency_key) DO NOTHING RETURNING id`
    )[0];
    if (!inserted) {
      const existing = (
        await platform.sql`SELECT id,site_id,mode,objective,state,plan FROM orchestration_runs
          WHERE org_id=${site.orgId} AND idempotency_key=${body.idempotencyKey}`
      )[0];
      if (!existing || String(existing.site_id) !== site.id)
        throw new HttpError(409, "idempotency_key_conflict");
      if (
        String(existing.mode) !== body.mode ||
        String(existing.objective) !== body.objective
      )
        throw new HttpError(
          409,
          "idempotency_key_conflict",
          "This idempotency key already belongs to a different orchestration request.",
        );
      const rows = await platform.sql`SELECT * FROM orchestration_tasks
        WHERE run_id=${String(existing.id)} ORDER BY position`;
      return reply.send({
        data: {
          id: String(existing.id),
          mode: String(existing.mode),
          state: String(existing.state),
          plan: existing.plan as unknown,
          tasks: rows.map((row) => ({
            id: String(row.id),
            title: String(row.title),
            capability: String(row.capability),
            route: String(row.route),
            state: String(row.state),
            approvalRequired: Boolean(row.approval_required),
          })),
          replayed: true,
        },
      });
    }
    const tasks = [];
    for (const [position, step] of plan.steps.entries()) {
      const id = crypto.randomUUID();
      await platform.sql`INSERT INTO orchestration_tasks
        (id,run_id,org_id,position,title,capability,route,state,approval_required)
        VALUES (${id},${runId},${site.orgId},${position},${step.title},
          ${step.capability},${plan.route},${step.status},${step.approvalRequired})`;
      tasks.push({
        id,
        title: step.title,
        capability: step.capability,
        route: plan.route,
        state: step.status,
        approvalRequired: step.approvalRequired,
      });
    }
    await platform.sql`INSERT INTO orchestration_events
      (id,run_id,org_id,kind,detail) VALUES
      (${crypto.randomUUID()},${runId},${site.orgId},
        ${state === "BLOCKED" ? "RUN_BLOCKED" : "RUN_STARTED"},
        ${platform.sql.json(asJson({ missing: plan.missing, mode: body.mode }))})`;
    await platform.audit({
      orgId: site.orgId,
      actorUserId: actor.userId,
      action: "orchestration.run_started",
      objectType: "orchestration_run",
      objectId: runId,
      requestId: req.id,
      metadata: { mode: body.mode, objective: plan.objective, state },
    });
    return reply.code(201).send({
      data: {
        id: runId,
        mode: body.mode,
        state,
        plan: planWithContext,
        tasks,
        replayed: false,
      },
    });
  });

  app.get("/api/sites/:id/orchestration-runs", async (req) => {
    const site = await siteFor(req, "VIEWER");
    const runs = await platform.sql`SELECT r.*,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',t.id,'title',t.title,'capability',t.capability,'route',t.route,
        'state',t.state,'approvalRequired',t.approval_required,'attempts',t.attempts
      ) ORDER BY t.position) FROM orchestration_tasks t WHERE t.run_id=r.id),'[]'::jsonb) AS tasks
      FROM orchestration_runs r WHERE r.site_id=${site.id} AND r.org_id=${site.orgId}
      ORDER BY r.created_at DESC LIMIT 25`;
    return {
      data: runs.map((run) => ({
        id: String(run.id),
        mode: String(run.mode),
        objective: String(run.objective),
        objectiveKind: String(run.objective_kind),
        state: String(run.state),
        plan: run.plan as unknown,
        tasks: run.tasks as unknown,
        createdAt: z.coerce.date().parse(run.created_at).toISOString(),
      })),
    };
  });

  app.get(
    "/api/sites/:id/orchestration-runs/:runId/version-comparison",
    async (req) => {
      const site = await siteFor(req, "VIEWER");
      const { runId } = z.object({ runId: uuid }).parse(req.params);
      const run = (
        await platform.sql`SELECT plan FROM orchestration_runs
          WHERE id=${runId} AND site_id=${site.id} AND org_id=${site.orgId}`
      )[0];
      if (!run) throw notFound();
      const plan = z
        .object({
          contextSnapshot: z
            .record(z.string(), z.number().int().nonnegative())
            .optional(),
        })
        .passthrough()
        .parse(run.plan);
      const baseline = plan.contextSnapshot ?? {};
      const current = await contextSnapshot(site.id);
      const changes = Object.entries(current)
        .filter(([key, value]) => baseline[key] !== value)
        .map(([capability, value]) => ({
          capability,
          before: baseline[capability] ?? 0,
          after: value,
        }));
      return {
        data: {
          runId,
          baseline,
          current,
          changed: changes.length > 0,
          changes,
        },
      };
    },
  );

  app.post(
    "/api/sites/:id/orchestration-runs/:runId/reconcile",
    async (req) => {
      const site = await siteFor(req, "MEMBER");
      const { runId } = z.object({ runId: uuid }).parse(req.params);
      const run = (
        await platform.sql`SELECT id,state,created_at FROM orchestration_runs
          WHERE id=${runId} AND site_id=${site.id} AND org_id=${site.orgId}`
      )[0];
      if (!run) throw notFound();
      if (String(run.state) === "CANCELLED")
        throw new HttpError(409, "run_cancelled");
      const startedAt = z.coerce.date().parse(run.created_at);
      const candidates =
        await platform.sql`SELECT id,capability FROM orchestration_tasks
        WHERE run_id=${runId} AND state='READY' ORDER BY position`;
      const evidenceFor = async (capability: string) => {
        const recent = async (table: string) => {
          // Table names are selected only from this closed server-side map.
          const allowed = new Set([
            "campaigns",
            "creative_documents",
            "calendar_items",
            "motion_projects",
            "site_versions",
          ]);
          if (!allowed.has(table)) return null;
          const rows = await platform.sql.unsafe(
            `SELECT id FROM ${table} WHERE site_id=$1 AND created_at >= $2 ORDER BY created_at DESC LIMIT 1`,
            [site.id, startedAt],
          );
          return rows[0]
            ? { type: table.replace(/s$/, ""), id: String(rows[0].id) }
            : null;
        };
        if (capability === "Campaign Studio") return recent("campaigns");
        if (capability === "Graphics Studio" || capability === "Launch Kit")
          return recent("creative_documents");
        if (capability === "Content Calendar") return recent("calendar_items");
        if (capability === "Motion Studio") {
          const row = (
            await platform.sql`SELECT m.id FROM motion_renders m
              JOIN usage_reservations u ON u.id=m.usage_reservation_id
              WHERE m.site_id=${site.id} AND m.status='READY'
                AND m.asset_id IS NOT NULL AND u.state='CONSUMED'
                AND m.created_at >= ${startedAt}
              ORDER BY m.updated_at DESC LIMIT 1`
          )[0];
          return row ? { type: "motion_render", id: String(row.id) } : null;
        }
        if (capability === "Website Studio") return recent("site_versions");
        if (["BrandOS", "Brand Studio", "Logo Studio"].includes(capability)) {
          const row = (
            await platform.sql`SELECT id FROM brand_os_versions
              WHERE site_id=${site.id} ORDER BY version DESC LIMIT 1`
          )[0];
          return row ? { type: "brand_os_version", id: String(row.id) } : null;
        }
        if (capability === "Business DNA") {
          const row = (
            await platform.sql`SELECT site_id FROM business_profiles
              WHERE site_id=${site.id}`
          )[0];
          return row
            ? { type: "business_profile", id: String(row.site_id) }
            : null;
        }
        return null;
      };
      const workerFailureFor = async (capability: string) => {
        if (capability === "Motion Studio") {
          const row = (
            await platform.sql`SELECT id,error FROM motion_renders
              WHERE site_id=${site.id} AND status='FAILED'
                AND created_at >= ${startedAt}
              ORDER BY updated_at DESC LIMIT 1`
          )[0];
          return row
            ? {
                type: "motion_render",
                id: String(row.id),
                error: String(row.error ?? "Motion rendering failed."),
              }
            : null;
        }
        if (capability === "Content Calendar") {
          const row = (
            await platform.sql`SELECT id,error FROM publish_jobs
              WHERE site_id=${site.id} AND state='FAILED'
                AND created_at >= ${startedAt}
              ORDER BY updated_at DESC LIMIT 1`
          )[0];
          return row
            ? {
                type: "publish_job",
                id: String(row.id),
                error: String(row.error ?? "Publishing failed."),
              }
            : null;
        }
        return null;
      };
      let accepted = 0;
      let failed = 0;
      for (const task of candidates) {
        const evidence = await evidenceFor(String(task.capability));
        if (!evidence) {
          const failure = await workerFailureFor(String(task.capability));
          if (!failure) continue;
          const changed = (
            await platform.sql`UPDATE orchestration_tasks SET state='FAILED',
              last_error=${failure.error.slice(0, 300)},updated_at=${now()}
              WHERE id=${String(task.id)} AND run_id=${runId} AND state='READY'
              RETURNING id`
          )[0];
          if (!changed) continue;
          failed++;
          await platform.sql`INSERT INTO orchestration_events
            (id,run_id,org_id,kind,detail) VALUES
            (${crypto.randomUUID()},${runId},${site.orgId},'TASK_FAILED',
              ${platform.sql.json(
                asJson({
                  taskId: String(task.id),
                  sourceType: failure.type,
                  sourceId: failure.id,
                  error: failure.error.slice(0, 300),
                }),
              )})`;
          continue;
        }
        const changed = (
          await platform.sql`UPDATE orchestration_tasks SET state='COMPLETED',
            evidence_type=${evidence.type},evidence_id=${evidence.id},
            completed_at=${now()},updated_at=${now()}
            WHERE id=${String(task.id)} AND run_id=${runId} AND state='READY'
            RETURNING id`
        )[0];
        if (!changed) continue;
        accepted++;
        await platform.sql`INSERT INTO orchestration_events
          (id,run_id,org_id,kind,detail) VALUES
          (${crypto.randomUUID()},${runId},${site.orgId},'TASK_EVIDENCE_ACCEPTED',
            ${platform.sql.json(asJson({ taskId: String(task.id), ...evidence }))})`;
      }
      const tasks = await platform.sql`SELECT id,title,capability,route,state,
        approval_required,evidence_type,evidence_id,completed_at
        FROM orchestration_tasks WHERE run_id=${runId} ORDER BY position`;
      return {
        data: {
          id: runId,
          state: String(run.state),
          accepted,
          failed,
          tasks: tasks.map((task) => ({
            id: String(task.id),
            title: String(task.title),
            capability: String(task.capability),
            route: String(task.route),
            state: String(task.state),
            approvalRequired: Boolean(task.approval_required),
            evidence:
              task.evidence_type && task.evidence_id
                ? {
                    type: String(task.evidence_type),
                    id: String(task.evidence_id),
                  }
                : null,
          })),
        },
      };
    },
  );

  app.post(
    "/api/sites/:id/orchestration-runs/:runId/tasks/:taskId/retry",
    async (req) => {
      const site = await siteFor(req, "MEMBER");
      const actor = requireUser(req);
      const { runId, taskId } = z
        .object({ runId: uuid, taskId: uuid })
        .parse(req.params);
      const body = z
        .object({ reason: z.string().trim().min(3).max(240).optional() })
        .strict()
        .parse(req.body ?? {});
      const task = (
        await platform.sql`SELECT t.id,t.state,t.attempts,t.last_error,r.state AS run_state
          FROM orchestration_tasks t JOIN orchestration_runs r
            ON r.id=t.run_id AND r.org_id=t.org_id
          WHERE t.id=${taskId} AND t.run_id=${runId} AND t.org_id=${site.orgId}
            AND r.site_id=${site.id}`
      )[0];
      if (!task) throw notFound();
      if (String(task.run_state) !== "ACTIVE")
        throw new HttpError(
          409,
          "run_not_active",
          "Only an active orchestration run can retry work.",
        );
      if (String(task.state) !== "FAILED")
        throw new HttpError(
          409,
          "task_not_retryable",
          "Only a failed task can be retried.",
        );
      const attempts = Number(task.attempts);
      if (attempts >= 3)
        throw new HttpError(
          409,
          "task_retry_limit_reached",
          "This task reached the bounded retry limit. Review the failure before creating a new run.",
        );
      const retried = (
        await platform.sql`UPDATE orchestration_tasks
          SET state='READY',attempts=attempts+1,last_error=NULL,updated_at=${now()}
          WHERE id=${taskId} AND run_id=${runId} AND org_id=${site.orgId}
            AND state='FAILED' AND attempts=${attempts}
          RETURNING id,state,attempts`
      )[0];
      if (!retried) throw new HttpError(409, "task_retry_conflict");
      await platform.sql`INSERT INTO orchestration_events(id,run_id,org_id,kind,detail)
        VALUES (${crypto.randomUUID()},${runId},${site.orgId},'TASK_RETRIED',
          ${platform.sql.json(
            asJson({
              taskId,
              attempt: Number(retried.attempts),
              priorError: task.last_error ? String(task.last_error) : null,
              reason: body.reason ?? null,
            }),
          )})`;
      await platform.audit({
        orgId: site.orgId,
        actorUserId: actor.userId,
        action: "orchestration.task_retried",
        objectType: "orchestration_task",
        objectId: taskId,
        requestId: req.id,
        metadata: { runId, attempt: Number(retried.attempts) },
      });
      return {
        data: {
          id: taskId,
          runId,
          state: String(retried.state),
          attempts: Number(retried.attempts),
          retryLimit: 3,
        },
      };
    },
  );

  app.post(
    "/api/sites/:id/orchestration-runs/:runId/tasks/:taskId/approve",
    async (req) => {
      const site = await siteFor(req, "MEMBER");
      const actor = requireUser(req);
      const { runId, taskId } = z
        .object({ runId: uuid, taskId: uuid })
        .parse(req.params);
      z.object({ approved: z.literal(true) })
        .strict()
        .parse(req.body);
      const approved = await platform.inTransaction(async (tx) => {
        const task = (
          await tx.sql`SELECT t.id,t.position,t.state,r.state AS run_state
            FROM orchestration_tasks t JOIN orchestration_runs r
              ON r.id=t.run_id AND r.org_id=t.org_id
            WHERE t.id=${taskId} AND t.run_id=${runId} AND t.org_id=${site.orgId}
              AND r.site_id=${site.id} FOR UPDATE OF t,r`
        )[0];
        if (!task) throw notFound();
        if (String(task.run_state) !== "ACTIVE")
          throw new HttpError(409, "run_not_active");
        if (String(task.state) !== "OWNER_REVIEW")
          throw new HttpError(
            409,
            "task_not_approvable",
            "Only a task awaiting owner review can be approved.",
          );
        const pending = Number(
          (
            await tx.sql`SELECT count(*)::int AS n FROM orchestration_tasks
              WHERE run_id=${runId} AND position<${Number(task.position)}
                AND state<>'COMPLETED'`
          )[0]?.n ?? 0,
        );
        if (pending > 0)
          throw new HttpError(
            409,
            "approval_prerequisites_incomplete",
            "Complete the preceding work before approving the result.",
          );
        const eventId = crypto.randomUUID();
        await tx.sql`INSERT INTO orchestration_events(id,run_id,org_id,kind,detail)
          VALUES (${eventId},${runId},${site.orgId},'TASK_OWNER_APPROVED',
            ${tx.sql.json(asJson({ taskId, actorUserId: actor.userId }))})`;
        await tx.sql`UPDATE orchestration_tasks SET state='COMPLETED',
          evidence_type='owner_approval',evidence_id=${eventId},
          completed_at=${now()},updated_at=${now()}
          WHERE id=${taskId} AND run_id=${runId} AND org_id=${site.orgId}`;
        const remaining = Number(
          (
            await tx.sql`SELECT count(*)::int AS n FROM orchestration_tasks
              WHERE run_id=${runId} AND state<>'COMPLETED'`
          )[0]?.n ?? 0,
        );
        if (remaining === 0) {
          await tx.sql`UPDATE orchestration_runs SET state='COMPLETED',updated_at=${now()}
            WHERE id=${runId} AND org_id=${site.orgId} AND state='ACTIVE'`;
          await tx.sql`INSERT INTO orchestration_events(id,run_id,org_id,kind,detail)
            VALUES (${crypto.randomUUID()},${runId},${site.orgId},'RUN_COMPLETED',
              ${tx.sql.json(asJson({ approvedTaskId: taskId }))})`;
        }
        return {
          taskState: "COMPLETED" as const,
          runState:
            remaining === 0 ? ("COMPLETED" as const) : ("ACTIVE" as const),
          evidenceId: eventId,
        };
      });
      await platform.audit({
        orgId: site.orgId,
        actorUserId: actor.userId,
        action: "orchestration.task_owner_approved",
        objectType: "orchestration_task",
        objectId: taskId,
        requestId: req.id,
        metadata: { runId, runState: approved.runState },
      });
      return {
        data: {
          id: taskId,
          runId,
          state: approved.taskState,
          runState: approved.runState,
          evidence: { type: "owner_approval", id: approved.evidenceId },
        },
      };
    },
  );

  app.post("/api/sites/:id/orchestration-runs/:runId/cancel", async (req) => {
    const site = await siteFor(req, "MEMBER");
    const actor = requireUser(req);
    const { runId } = z.object({ runId: uuid }).parse(req.params);
    const cancelled = (
      await platform.sql`UPDATE orchestration_runs SET state='CANCELLED',
        cancelled_at=${now()},updated_at=${now()}
        WHERE id=${runId} AND site_id=${site.id} AND org_id=${site.orgId}
          AND state IN ('ACTIVE','BLOCKED') RETURNING id`
    )[0];
    if (!cancelled)
      throw new HttpError(
        409,
        "run_not_cancellable",
        "This run cannot be cancelled.",
      );
    await platform.sql`UPDATE orchestration_tasks SET state='CANCELLED',updated_at=${now()}
      WHERE run_id=${runId} AND state NOT IN ('COMPLETED','CANCELLED')`;
    await platform.sql`INSERT INTO orchestration_events(id,run_id,org_id,kind,detail)
      VALUES (${crypto.randomUUID()},${runId},${site.orgId},'RUN_CANCELLED','{}'::jsonb)`;
    await platform.audit({
      orgId: site.orgId,
      actorUserId: actor.userId,
      action: "orchestration.run_cancelled",
      objectType: "orchestration_run",
      objectId: runId,
      requestId: req.id,
    });
    return { data: { id: runId, state: "CANCELLED" } };
  });

  // ---- recommendations --------------------------------------------------
  app.post("/api/sites/:id/marketing/refresh", async (req) => {
    const site = await siteFor(req, "MEMBER");
    await requireFeature(billing, site.orgId, "marketing.agent");
    const recs = recommend(await agentInputs(site));
    await marketing.reconcile(site.id, site.orgId, recs, now());
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "agent.refreshed",
      objectType: "site",
      objectId: site.id,
      requestId: req.id,
      metadata: { count: recs.length, policy: decide("refresh_report") },
    });
    return { data: await marketing.list(site.id) };
  });
  app.get("/api/sites/:id/marketing/recommendations", async (req) => {
    const site = await siteFor(req);
    return { data: await marketing.list(site.id) };
  });

  app.post(
    "/api/sites/:id/marketing/recommendations/:rid/dismiss",
    async (req) => {
      const site = await siteFor(req, "MEMBER");
      const { rid } = z.object({ rid: uuid }).parse(req.params);
      if (
        !(await marketing.decide(
          site.id,
          rid,
          "DISMISSED",
          requireUser(req).userId,
          { dismissed: true },
        ))
      )
        throw new HttpError(
          409,
          "not_open",
          "That suggestion is no longer open.",
        );
      return { data: { dismissed: true } };
    },
  );

  /**
   * Accepting runs the action only if policy allows Kora to do it alone. Today that is: create a draft (nothing public),
   * create a Brand Kit. Everything public or sensitive stays with the owner and is only pointed at.
   */
  app.post(
    "/api/sites/:id/marketing/recommendations/:rid/accept",
    async (req) => {
      const site = await siteFor(req, "MEMBER");
      await requireFeature(billing, site.orgId, "marketing.agent");
      const { rid } = z.object({ rid: uuid }).parse(req.params);
      const r = await marketing.get(site.id, rid);
      if (!r || r.status !== "OPEN")
        throw new HttpError(
          409,
          "not_open",
          "That suggestion is no longer open.",
        );
      const a = requireUser(req);
      const act = r.rec.action;
      let result: Record<string, unknown> = {
        navigate: act.type === "open" ? act.to : null,
      };
      if (act.type === "create_draft") {
        const policy = decide("create_draft");
        if (policy.authority !== "AUTO_SAFE")
          throw new HttpError(403, "policy_denied", policy.reason);
        const { g, ctx, kit } = await need(site);
        try {
          const drafts = draftContent(ctx, {
            goal: act.goal,
            channel: act.channel,
            ...(act.offerId ? { offerId: act.offerId } : {}),
          });
          const first = drafts[0]!;
          const issues = validateDraft(first, ctx, act.channel);
          if (issues.some((i) => i.severity === "block"))
            throw new HttpError(
              422,
              "draft_rejected",
              issues.find((i) => i.severity === "block")!.message,
            );
          const saved = await studio.saveDrafts({
            siteId: site.id,
            orgId: site.orgId,
            channel: act.channel,
            goal: act.goal,
            source: "deterministic",
            profileRevision: g.profile!.revision,
            brandVersion: kit.version,
            userId: a.userId,
            drafts: drafts.map((x) => ({
              draft: x,
              issues: validateDraft(x, ctx, act.channel as ContentChannel),
            })),
          });
          const item = await calendar.create({
            siteId: site.id,
            orgId: site.orgId,
            title: `Suggested: ${first.headline}`.slice(0, 120),
            caption: { ...first, headline: first.headline },
            assetId: null,
            channels: [act.channel],
            scheduledFor: null,
            state: "DRAFT",
            userId: a.userId,
          });
          result = {
            draftIds: saved.map((s) => s.id),
            calendarItemId: item.id,
            navigate: "calendar",
          };
        } catch (e) {
          if (e instanceof NotEnoughFacts)
            throw new HttpError(422, "not_enough_facts", e.message);
          throw e;
        }
      } else if (act.type === "create_brand_kit") {
        const id = site.publishedVersionId ?? site.currentVersionId;
        const row = id ? await platform.getVersionRow(site.id, id) : null;
        if (!row)
          throw new HttpError(
            409,
            "nothing_to_derive",
            "Create a website first.",
          );
        const rec = await growth.saveBrandKit({
          siteId: site.id,
          orgId: site.orgId,
          kit: deriveBrandKit(parseAnySiteSpec(row.spec)),
          origin: "DERIVED",
          userId: a.userId,
        });
        result = { brandKitVersion: rec.version, navigate: "presence" };
      }
      await marketing.decide(site.id, rid, "ACCEPTED", a.userId, result);
      await platform.audit({
        orgId: site.orgId,
        actorUserId: a.userId,
        action: "agent.action_executed",
        objectType: "marketing_recommendation",
        objectId: rid,
        requestId: req.id,
        metadata: {
          rule: r.rec.rule,
          action: act.type,
          policy: r.rec.policy,
          evidence: r.evidence.length,
        },
      });
      return { data: { status: "ACCEPTED", result } };
    },
  );

  // ---- growth brief ---------------------------------------------------------
  const weekNumbers = async (site: Site) => {
    const end = now();
    const start = new Date(end.getTime() - 7 * DAY);
    const prev = new Date(start.getTime() - 7 * DAY);
    const m = await marketing.numbers(site.id, start, end, prev);
    const c = await customers.counts(site.id, end);
    const svc = await ops.serviceForSite(site.id);
    const up = svc
      ? await ops.uptime(svc, 168)
      : { checks: 0, healthy: 0, percent: null };
    const inc = svc
      ? (await ops.incidentsForService(svc, 50)).filter(
          (i) => Date.parse(i.startedAt) >= start.getTime(),
        )
      : [];
    const open = svc
      ? (await ops.incidentsForService(svc, 20)).filter(
          (i) => i.resolvedAt === null,
        ).length
      : 0;
    return {
      period: {
        start: start.toISOString().slice(0, 10),
        end: end.toISOString().slice(0, 10),
      },
      enquiries: m.enquiries,
      waiting: c.waiting,
      followUpsDue: c.followUpsDue,
      posts: m.posts,
      website: {
        uptimePercent: up.checks >= 20 ? up.percent : null,
        checks: up.checks,
        incidents: inc.length,
        recovered: inc.filter((i) => i.resolvedAt).length,
        openIncidents: open,
      },
      presence: m.presence,
      tracked: await (async () => {
        const res = await d.intel.results(site.id, start, end);
        if (!res.length) return null;
        const a = summarizeAttribution(res);
        return {
          links: a.links,
          visits: a.visits,
          whatsapp: a.whatsappTaps,
          calls: a.callTaps,
          enquiries: a.enquiries,
        };
      })(),
    };
  };
  app.get("/api/sites/:id/marketing/brief", async (req) => {
    const site = await siteFor(req);
    await requireFeature(billing, site.orgId, "growth.brief");
    const n = await weekNumbers(site);
    return {
      data: {
        brief: buildGrowthBrief(n),
        numbers: n,
        history: await marketing.briefs(site.id),
      },
    };
  });
  app.post("/api/sites/:id/marketing/brief", async (req, reply) => {
    const site = await siteFor(req, "MEMBER");
    await requireFeature(billing, site.orgId, "growth.brief");
    // LEARN: finished campaigns are written to Business Memory before the brief is frozen.
    await recordCampaignOutcomes({
      intel: d.intel,
      now: now(),
      siteId: site.id,
      orgId: site.orgId,
    });
    const n = await weekNumbers(site);
    const brief = buildGrowthBrief(n);
    const saved = await marketing.saveBrief({
      siteId: site.id,
      orgId: site.orgId,
      numbers: n,
      brief,
      userId: requireUser(req).userId,
    });
    return reply.code(saved ? 201 : 200).send({ data: { brief, saved } });
  });

  // ---- campaigns --------------------------------------------------------------
  app.get("/api/sites/:id/campaigns", async (req) => ({
    data: await marketing.campaigns((await siteFor(req)).id),
  }));

  app.post("/api/sites/:id/campaigns", async (req, reply) => {
    const site = await siteFor(req, "MEMBER");
    await requireFeature(billing, site.orgId, "campaigns");
    const actor = requireUser(req);
    if (!campaignLimiter.take(`${site.id}:${actor.userId}`))
      throw new HttpError(
        429,
        "campaign_generation_limit",
        "This workspace has reached its hourly campaign-generation limit. Try again later.",
      );
    const [documents, motion] = await Promise.all([
      platform.sql`SELECT count(*)::int AS total FROM creative_documents
        WHERE site_id=${site.id} AND org_id=${site.orgId} AND status<>'ARCHIVED'`,
      platform.sql`SELECT count(*)::int AS total FROM motion_projects
        WHERE site_id=${site.id} AND org_id=${site.orgId} AND deleted_at IS NULL`,
    ]);
    if (Number(documents[0]?.total ?? 0) > 196)
      throw new HttpError(
        429,
        "creative_library_limit",
        "Archive old designs before generating a campaign with four new editable assets.",
      );
    if (Number(motion[0]?.total ?? 0) >= 100)
      throw new HttpError(
        429,
        "motion_library_limit",
        "Delete an unused motion project before generating another campaign video.",
      );
    const input = CampaignInputSchema.parse(req.body);
    const { graph, kit, ctx } = await need(site);
    const brand = await brandOs.latest(site.id);
    const offer = graph.offer.activeOffers.find((o) => o.id === input.offerId);
    if (!offer)
      throw new HttpError(
        422,
        "offer_not_active",
        "Choose a current offer from your profile. Ended offers cannot be promoted.",
      );
    let slots;
    try {
      slots = planBundle(input, now());
    } catch (e) {
      if (e instanceof BundleError)
        throw new HttpError(422, "bad_dates", e.message);
      throw e;
    }
    const raster = await d.raster();
    const contact = graph.contact.whatsapp ?? graph.contact.phone ?? "";
    const a = actor;
    const direction = {
      angle: input.direction ?? "moment",
      headline: offer.title,
      message: input.brief ?? `${offer.title}. ${offer.detail ?? ""}`.trim(),
      audience: input.audience,
    };
    // Build and validate everything first so a bad campaign creates nothing.
    const drafts = new Map<string, ReturnType<typeof draftContent>>();
    for (const ch of input.channels) {
      try {
        const ds = draftContent(ctx, {
          goal: "announce_offer",
          channel: ch,
          offerId: offer.id,
        });
        for (const x of ds) {
          const block = validateDraft(x, ctx, ch).find(
            (i) => i.severity === "block",
          );
          if (block) throw new HttpError(422, "draft_rejected", block.message);
        }
        drafts.set(ch, ds);
      } catch (e) {
        if (e instanceof NotEnoughFacts)
          throw new HttpError(422, "not_enough_facts", e.message);
        throw e;
      }
    }
    const assetFor: Record<string, string> = {};
    for (const slot of slots) {
      if (assetFor[slot.channel]) continue;
      const spec = AssetSpecSchema.parse({
        format: slot.format,
        category: "offer",
        layout: "bold",
        colorway: "primary",
        headline: offer.title.slice(0, 60),
        subline: (offer.detail || "").slice(0, 140),
        detail: (offer.price ?? "").slice(0, 80),
        cta: graph.contact.whatsapp ? "Order on WhatsApp" : "Contact us",
        showContact: Boolean(contact),
        contact: contact.slice(0, 60),
      });
      const r = renderAssetSvg(spec, kit.kit, graph.identity.name, kit.version);
      const asset = await studio.saveAsset({
        siteId: site.id,
        orgId: site.orgId,
        kind: "IMAGE",
        format: spec.format,
        category: "offer",
        spec,
        brandVersion: kit.version,
        mime: "image/png",
        bytes: raster.png(r.svg, r.width),
        svg: r.svg,
        width: r.width,
        height: r.height,
        userId: a.userId,
      });
      assetFor[slot.channel] = asset.id;
    }
    const campaignId = await marketing.createCampaign({
      siteId: site.id,
      orgId: site.orgId,
      name: input.name,
      objective: input.objective,
      offerId: offer.id,
      offerTitle: offer.title,
      startsOn: input.startOn,
      endsOn: input.endOn ?? input.startOn,
      brandVersion: kit.version,
      brandOsVersion: brand?.version ?? null,
      audience: input.audience,
      brief: {
        text: input.brief ?? null,
        objective: input.objective,
        offerId: offer.id,
        offerTitle: offer.title,
        startsOn: input.startOn,
        endsOn: input.endOn ?? input.startOn,
      },
      direction,
      userId: a.userId,
      channels: input.channels.map((c) => ({
        provider: c,
        assetId: assetFor[c]!,
      })),
    });
    // A campaign links to the existing editable studios. The campaign asset
    // table is an index, never a second document store.
    const approvedLogoId = brand?.brandOs.visual.logoAssetId;
    const approvedLogoRow = approvedLogoId
      ? (
          await platform.sql`SELECT id,source FROM creative_documents
            WHERE id=${approvedLogoId} AND site_id=${site.id}
              AND org_id=${site.orgId} AND kind='logo' AND status='APPROVED'`
        )[0]
      : null;
    const approvedLogo = approvedLogoRow
      ? {
          id: String(approvedLogoRow.id),
          source: creativeDocumentSchema.parse(approvedLogoRow.source),
        }
      : null;
    const documentKinds = [
      { kind: "flyer" as const, slides: 1 },
      { kind: "poster" as const, slides: 1 },
      { kind: "social" as const, slides: 1 },
      { kind: "carousel" as const, slides: 5 },
    ];
    for (const item of documentKinds) {
      const source = buildCreativeDocument(
        {
          kind: item.kind,
          title: `${input.name} ${item.kind}`,
          headline: offer.title,
          description: offer.detail ?? "",
          cta: graph.contact.whatsapp ? "Order on WhatsApp" : "Contact us",
          direction:
            ["product", "moment", "people", "place"].indexOf(direction.angle) %
            3,
          slides: item.slides,
        },
        {
          version: kit.version,
          name: brand?.brandOs.name ?? graph.identity.name,
          approvedLogo,
          ...(brand
            ? {
                colors: brand.brandOs.visual.palette,
                typeVoice: brand.brandOs.visual.typeVoice,
              }
            : {}),
        },
      );
      const documentId = crypto.randomUUID();
      await platform.inTransaction(async (tx) => {
        await tx.sql`INSERT INTO creative_documents
          (id,site_id,org_id,kind,title,revision,source,brand_version,created_by)
          VALUES (${documentId},${site.id},${site.orgId},${source.kind},
            ${source.title},1,${tx.sql.json(asJson(source))},${source.brandVersion},${a.userId})`;
        await tx.sql`INSERT INTO creative_document_revisions
          (document_id,revision,source,brand_version,created_by)
          VALUES (${documentId},1,${tx.sql.json(asJson(source))},
            ${source.brandVersion},${a.userId})`;
      });
      await marketing.addCampaignAsset({
        campaignId,
        siteId: site.id,
        orgId: site.orgId,
        kind: item.kind,
        creativeDocumentId: documentId,
        source: { revision: 1, brandVersion: source.brandVersion },
        status: "APPROVAL_NEEDED",
      });
    }
    if (site.publicUrl)
      await marketing.addCampaignAsset({
        campaignId,
        siteId: site.id,
        orgId: site.orgId,
        kind: "website",
        href: site.publicUrl,
        source: { relationship: "campaign-landing-page" },
        status: "READY",
      });
    if (brand) {
      const motion = motionDirectionsFor({
        brief: input.brief ?? offer.title,
        businessName: graph.identity.name,
        detail: offer.detail ?? offer.price ?? "",
        cta: graph.contact.whatsapp ? "Order on WhatsApp" : "Contact us",
        format: "story",
        brand: {
          kitVersion: kit.version,
          brandOsVersion: brand.version,
          brandOsHash: brand.hash,
        },
      })[
        ["product", "moment", "people", "place"].indexOf(direction.angle) % 3
      ]!;
      const project = await motionProjects.create({
        siteId: site.id,
        orgId: site.orgId,
        ownerId: a.userId,
        name: `${input.name} short video`,
        timeline: motion.timeline,
      });
      await marketing.addCampaignAsset({
        campaignId,
        siteId: site.id,
        orgId: site.orgId,
        kind: "video",
        motionProjectId: project.id,
        source: { revision: project.revision, direction: motion.id },
        status: "APPROVAL_NEEDED",
      });
    }
    // Each channel gets its own tracked link so results can be told apart; the link is part of the approved post.
    const linkFor: Record<string, string> = {};
    if (site.publicUrl)
      for (const ch of input.channels) {
        const code = await d.intel.linkFor({
          siteId: site.id,
          orgId: site.orgId,
          provider: ch,
          campaignId,
          label: input.name,
        });
        linkFor[ch] = trackedUrl(site.publicUrl, {
          code,
          provider: ch,
          campaign: input.name,
        });
      }
    const beatLabel = {
      launch: "Launch",
      reminder: "Reminder",
      last_chance: "Last chance",
    } as const;
    for (const slot of slots) {
      const ds = drafts.get(slot.channel)!;
      const draft = ds[slot.variant % ds.length]!;
      await calendar.create({
        siteId: site.id,
        orgId: site.orgId,
        campaignId,
        title:
          `${input.name} · ${beatLabel[slot.beat]} · ${slot.channel}`.slice(
            0,
            120,
          ),
        caption: linkFor[slot.channel]
          ? {
              ...draft,
              body: `${draft.body}\n\n${linkFor[slot.channel]}`.slice(0, 2200),
            }
          : draft,
        assetId: assetFor[slot.channel]!,
        channels: [slot.channel],
        scheduledFor: slot.at,
        state: "APPROVAL_NEEDED",
        userId: a.userId,
      });
    }
    await platform.recordUsage(
      site.orgId,
      site.id,
      "CAMPAIGN_BUNDLE",
      slots.length,
    );
    await Promise.all([
      platform.recordUsage(site.orgId, site.id, "CONTENT_DRAFT", slots.length, {
        campaignId,
      }),
      platform.recordUsage(
        site.orgId,
        site.id,
        "IMAGE_RENDER",
        Object.keys(assetFor).length,
        { campaignId, purpose: "channel-assets" },
      ),
    ]);
    await platform.audit({
      orgId: site.orgId,
      actorUserId: a.userId,
      action: "campaign.created",
      objectType: "campaign",
      objectId: campaignId,
      requestId: req.id,
      metadata: {
        posts: slots.length,
        channels: input.channels,
        policy: decide("create_draft"),
      },
    });
    return reply
      .code(201)
      .send({ data: { id: campaignId, posts: slots.length } });
  });

  app.get("/api/sites/:id/campaigns/:cid", async (req) => {
    const site = await siteFor(req);
    const { cid } = z.object({ cid: uuid }).parse(req.params);
    const c = (await marketing.campaigns(site.id)).find((x) => x.id === cid);
    if (!c) throw notFound();
    const items = await Promise.all(
      (await marketing.campaignItems(site.id, cid)).map((id) =>
        calendar.get(site.id, id),
      ),
    );
    return {
      data: {
        campaign: c,
        items: items.filter(Boolean),
        assets: await marketing.campaignAssets(site.id, cid),
      },
    };
  });

  /** One explicit owner decision approves every post in the bundle; each approval is still recorded per post, bound to its content. */
  app.post("/api/sites/:id/campaigns/:cid/approve-all", async (req) => {
    const site = await siteFor(req, "ADMIN");
    await requireFeature(billing, site.orgId, "publishing");
    const { cid } = z.object({ cid: uuid }).parse(req.params);
    if (!(await marketing.campaigns(site.id)).some((x) => x.id === cid))
      throw notFound();
    const a = requireUser(req);
    const g = await gather(site);
    if (!g.inputs || !g.kit)
      throw new HttpError(
        409,
        "no_profile",
        "Add your business details and Brand Kit first.",
      );
    const ctx = buildContentContext(buildPresenceGraph(g.inputs), g.kit.kit);
    const out = {
      approved: 0,
      scheduled: 0,
      needsYou: [] as Array<{ itemId: string; reason: string }>,
    };
    for (const id of await marketing.campaignItems(site.id, cid)) {
      const item = await calendar.get(site.id, id);
      if (!item || item.state !== "APPROVAL_NEEDED") continue;
      const hash = contentHash({
        caption: item.caption,
        assetId: item.assetId,
        channels: item.channels,
        scheduledFor: item.scheduledFor,
      });
      await calendar.transition(
        site.id,
        id,
        { type: "approve", hashMatches: true },
        undefined,
        { approved: { hash, by: a.userId } },
      );
      await calendar.recordApproval({
        siteId: site.id,
        orgId: site.orgId,
        itemId: id,
        hash,
        decision: "APPROVED",
        userId: a.userId,
        policy: decide("publish_post"),
      });
      out.approved++;
      const ch = item.channels[0] as ChannelProvider;
      const conn = await channels.get(site.id, ch);
      const adapter = providers.adapter(ch);
      const issues = checkPublishable({
        now: now(),
        channel: ch,
        connection: conn ? { state: conn.state, mode: conn.mode } : null,
        adapterCanPublish: typeof adapter?.publish === "function",
        caption: item.caption,
        asset: item.assetId ? { kind: "IMAGE", exists: true } : null,
        ctx,
        approval: { approved: true, hashMatches: true },
        siteHasOpenIncident: g.inputs.operations.openIncidents > 0,
      });
      const due = item.scheduledFor
        ? Date.parse(item.scheduledFor)
        : now().getTime();
      if (isBlocked(issues) || due < now().getTime() - 60_000) {
        out.needsYou.push({
          itemId: id,
          reason:
            issues.find((x) => x.severity === "block")?.message ??
            "The planned time has passed.",
        });
        continue;
      }
      await calendar.transition(
        site.id,
        id,
        { type: "schedule", hashMatches: true },
        async (it, _t, sql) => {
          await calendar.enqueue(sql, {
            itemId: it.id,
            siteId: site.id,
            orgId: site.orgId,
            providers: it.channels,
            hash,
            dueAt: item.scheduledFor ?? now().toISOString(),
          });
        },
      );
      out.scheduled++;
    }
    await marketing.setCampaignStatus(site.id, cid, "ACTIVE");
    await platform.audit({
      orgId: site.orgId,
      actorUserId: a.userId,
      action: "campaign.approved",
      objectType: "campaign",
      objectId: cid,
      requestId: req.id,
      metadata: { ...out, policy: decide("publish_post") },
    });
    return { data: out };
  });

  app.post("/api/sites/:id/campaigns/:cid/cancel", async (req) => {
    const site = await siteFor(req, "MEMBER");
    const { cid } = z.object({ cid: uuid }).parse(req.params);
    if (!(await marketing.campaigns(site.id)).some((x) => x.id === cid))
      throw notFound();
    let cancelled = 0;
    for (const id of await marketing.campaignItems(site.id, cid)) {
      const item = await calendar.get(site.id, id);
      if (
        item &&
        ![
          "PUBLISHING",
          "PUBLISHED",
          "PARTIALLY_PUBLISHED",
          "CANCELLED",
        ].includes(item.state)
      ) {
        await calendar.transition(site.id, id, { type: "cancel" });
        cancelled++;
      }
    }
    await marketing.setCampaignStatus(site.id, cid, "CANCELLED");
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "campaign.cancelled",
      objectType: "campaign",
      objectId: cid,
      requestId: req.id,
      metadata: { cancelled },
    });
    return { data: { cancelled } };
  });
}
