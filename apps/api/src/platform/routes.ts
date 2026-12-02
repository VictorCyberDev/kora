import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  artifactHash,
  briefSchema,
  creativeFindings,
  gradeFindings,
  designBriefSchema,
  designIntelligenceSchema,
  intelligencePrompt,
  hashSpec,
  lintArtifact,
  missingBlockingDetails,
  PAIRINGS,
  PALETTE_STRATEGIES,
  renderAnySite,
  upgradeV1ToV2,
  VARIANTS,
  parseSiteSpec,
  parseAnySiteSpec,
  criticV3,
  gradeByDimension,
  inferBrandOs,
  paletteFromColorway,
  parseSiteSpecV3,
  personalizeWebsiteTemplate,
  materializeTemplateLaunchKit,
  PREMIUM_TEMPLATES_100,
  PREMIUM_TEMPLATE_ACCEPTANCE_100,
  premiumTemplateById,
  type AnySiteSpec,
  type StructuredEdit,
} from "@kora/site-schema";
import { budgetBreaches } from "@kora/growth";
import { BrandOsStore, learnedTaste } from "./brand-os-store.js";
import { previewDirections } from "./directions.js";
import { brandOsHash, fatigueAvoid, tasteSignals } from "@kora/creative";
import { designContext } from "./design-context.js";
import type { DirectionTrace } from "./author.js";
import { loadOwnerMedia, mediaBase } from "./owner-media-loader.js";
import { mediaUrls, unapprovedMediaUrls } from "./studio-media-guard.js";
import { findUnsplashStock, trackUnsplashSelection } from "./unsplash-stock.js";
import { EditNotUnderstood, type SiteAuthor } from "./author.js";
import type { PlatformConfig } from "./config.js";
import { sendArtifact } from "./hosting.js";
import {
  HttpError,
  ROLE_RANK,
  notFound,
  requireOrgRole,
  requireUser,
  type Role,
} from "./http.js";
import type { Operations, Principal } from "./operations.js";
import type { OpsStore } from "./ops-store.js";
import type { PublishService } from "./services.js";
import type { BillingService } from "./billing.js";
import type { PlatformStore } from "./store.js";
import {
  RateLimiter,
  SESSION_TTL_SECONDS,
  hashPassword,
  newSessionToken,
  serializeSessionCookie,
  sha256Hex,
  verifyPassword,
} from "./security.js";
import type { SitePublisher } from "./publisher.js";
import { describeChannels, noEmailProvider } from "./notifications.js";

export interface RouteDeps {
  platform: PlatformStore;
  ops: OpsStore;
  operations: Operations;
  publishing: PublishService;
  publisher: SitePublisher;
  author: SiteAuthor;
  billing: BillingService;
  config: PlatformConfig;
}
/** Publishers whose sites are served by a Kora-run host that honours controlled-test faults. */
const CHAOS_PUBLISHERS = new Set(["kora-hosted", "kora-site-host"]);
const uuid = z.string().uuid();
const idParam = z.object({ id: uuid });
const email = z
  .string()
  .email()
  .max(200)
  .transform((v) => v.trim());
const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "site";
const DUMMY_HASH = await hashPassword("kora-dummy-password-for-timing");

export function formEndpointFor(
  config: PlatformConfig,
  siteId: string,
): string | undefined {
  return config.KORA_PUBLIC_URL
    ? `${config.KORA_PUBLIC_URL.replace(/\/+$/, "")}/api/public/sites/${siteId}/forms`
    : undefined;
}

export function registerRoutes(app: FastifyInstance, d: RouteDeps) {
  const {
    platform,
    ops,
    operations,
    publishing,
    publisher,
    author,
    billing,
    config,
  } = d;
  const entitled = async (
    orgId: string,
    key: "canCreateSite" | "canGenerate" | "canPublish",
  ) => {
    const { entitlements } = await billing.entitlements(orgId);
    if (!entitlements[key])
      throw new HttpError(
        402,
        "plan_restriction",
        entitlements.restrictedReason ??
          "Your plan does not include this. Choose a plan to continue.",
      );
  };
  const authLimiter = new RateLimiter(20, 60_000);
  const formLimiter = new RateLimiter(5, 60_000);
  const principal = (req: FastifyRequest, role: Role): Principal => ({
    userId: requireUser(req).userId,
    role,
    requestId: req.id,
  });
  const siteFor = async (
    req: FastifyRequest,
    id: string,
    min: Role = "VIEWER",
  ) => {
    const site = await platform.getSite(id);
    if (!site) throw notFound();
    const role = requireOrgRole(req, site.orgId, min);
    return { site, role };
  };
  const incidentCtx = async (
    req: FastifyRequest,
    incidentId: string,
    min: Role = "VIEWER",
  ) => {
    const incident = await ops.incidentRow(incidentId);
    const ref = incident ? await ops.siteForService(incident.serviceId) : null;
    if (!incident || !ref) throw notFound();
    const role = requireOrgRole(req, ref.orgId, min);
    return { incident, ref, role };
  };
  const actionCtx = async (
    req: FastifyRequest,
    actionId: string,
    min: Role = "VIEWER",
  ) => {
    const action = await ops.getAction(actionId);
    if (!action?.orgId) throw notFound();
    const role = requireOrgRole(req, action.orgId, min);
    return { action, role };
  };
  const setCookie = (
    reply: import("fastify").FastifyReply,
    token: string,
    maxAge = SESSION_TTL_SECONDS,
  ) =>
    reply.header(
      "set-cookie",
      serializeSessionCookie(token, config.KORA_COOKIE_SECURE, maxAge),
    );
  const me = async (req: FastifyRequest) => {
    const a = requireUser(req);
    return {
      user: { id: a.userId, email: a.email, displayName: a.displayName },
      orgs: await platform.listOrgs(a.userId),
    };
  };

  // ---- auth -----------------------------------------------------------------
  app.post("/api/auth/signup", async (req, reply) => {
    if (!config.KORA_SIGNUP_ENABLED)
      throw new HttpError(403, "signup_disabled");
    if (!authLimiter.take(`signup:${req.ip}`))
      throw new HttpError(429, "rate_limited");
    const body = z
      .object({
        email,
        password: z.string().min(10).max(200),
        displayName: z.string().trim().min(1).max(80),
        orgName: z.string().trim().min(1).max(120),
      })
      .parse(req.body);
    if (await platform.findUserByEmail(body.email))
      throw new HttpError(409, "email_in_use");
    const { userId, orgId } = await platform.signUp(
      body.email,
      await hashPassword(body.password),
      body.displayName,
      body.orgName,
    );
    await billing.startTrial(orgId);
    const token = newSessionToken();
    await platform.createSession(userId, sha256Hex(token), SESSION_TTL_SECONDS);
    await platform.audit({
      orgId,
      actorUserId: userId,
      action: "auth.signup",
      objectType: "user",
      objectId: userId,
      requestId: req.id,
    });
    setCookie(reply, token);
    return reply.code(201).send({
      data: {
        user: {
          id: userId,
          email: body.email,
          displayName: body.displayName,
        },
        orgs: [{ id: orgId, name: body.orgName, role: "OWNER" }],
      },
    });
  });
  app.post("/api/auth/login", async (req, reply) => {
    const body = z
      .object({ email, password: z.string().min(1).max(200) })
      .parse(req.body);
    if (
      !authLimiter.take(`login:${req.ip}`) ||
      !authLimiter.take(`login:${body.email.toLowerCase()}`)
    )
      throw new HttpError(429, "rate_limited");
    const user = await platform.findUserByEmail(body.email);
    const ok = await verifyPassword(
      body.password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !ok)
      throw new HttpError(
        401,
        "invalid_credentials",
        "Email or password is incorrect.",
      );
    const token = newSessionToken();
    await platform.createSession(
      user.id,
      sha256Hex(token),
      SESSION_TTL_SECONDS,
    );
    await platform.audit({
      actorUserId: user.id,
      action: "auth.login",
      objectType: "user",
      objectId: user.id,
      requestId: req.id,
    });
    setCookie(reply, token);
    return {
      data: {
        user: { id: user.id, email: user.email, displayName: user.displayName },
        orgs: await platform.listOrgs(user.id),
      },
    };
  });
  app.post("/api/auth/logout", async (req, reply) => {
    if (req.auth) {
      await platform.revokeSession(req.auth.sessionId);
      await platform.audit({
        actorUserId: req.auth.userId,
        action: "auth.logout",
        objectType: "session",
        objectId: req.auth.sessionId,
        requestId: req.id,
      });
    }
    setCookie(reply, "", 0);
    return { data: { ok: true } };
  });
  app.get("/api/auth/me", async (req) => ({ data: await me(req) }));

  // ---- organizations --------------------------------------------------------
  app.get("/api/orgs", async (req) => ({
    data: await platform.listOrgs(requireUser(req).userId),
  }));
  app.post("/api/orgs", async (req, reply) => {
    const a = requireUser(req);
    const body = z
      .object({ name: z.string().trim().min(1).max(120) })
      .parse(req.body);
    const id = await platform.createOrg(a.userId, body.name);
    await billing.startTrial(id);
    await platform.audit({
      orgId: id,
      actorUserId: a.userId,
      action: "org.created",
      objectType: "organization",
      objectId: id,
      requestId: req.id,
    });
    return reply
      .code(201)
      .send({ data: { id, name: body.name, role: "OWNER" } });
  });
  app.get("/api/orgs/:id", async (req) => {
    const { id } = idParam.parse(req.params);
    requireOrgRole(req, id, "VIEWER");
    const org = (await platform.listOrgs(requireUser(req).userId)).find(
      (o) => o.id === id,
    )!;
    return { data: { ...org, members: await platform.listMembers(id) } };
  });
  app.post("/api/orgs/:id/members", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const actorRole = requireOrgRole(req, id, "ADMIN");
    const body = z
      .object({ email, role: z.enum(["ADMIN", "MEMBER", "VIEWER"]) })
      .parse(req.body);
    if (body.role === "ADMIN" && actorRole !== "OWNER")
      throw new HttpError(403, "forbidden", "Only an owner can add admins.");
    const userId = await platform.addMemberByEmail(id, body.email, body.role);
    if (!userId)
      throw new HttpError(
        404,
        "user_not_found",
        "That person needs a Krevstudio account first.",
      );
    await platform.audit({
      orgId: id,
      actorUserId: requireUser(req).userId,
      action: "org.member_role_set",
      objectType: "user",
      objectId: userId,
      requestId: req.id,
      metadata: { role: body.role },
    });
    return reply.code(201).send({ data: { userId, role: body.role } });
  });
  app.get("/api/orgs/:id/audit", async (req) => {
    const { id } = idParam.parse(req.params);
    requireOrgRole(req, id, "ADMIN");
    return { data: await platform.listAudit(id) };
  });
  app.get("/api/orgs/:id/usage", async (req) => {
    const { id } = idParam.parse(req.params);
    requireOrgRole(req, id, "VIEWER");
    return { data: await platform.usageSummary(id) };
  });
  app.get("/api/orgs/:id/product-analytics", async (req) => {
    const { id } = idParam.parse(req.params);
    requireOrgRole(req, id, "VIEWER");
    const actions = [
      "auth.signup",
      "site.created",
      "site.generated",
      "creative_document.created",
      "creative_document.exported",
      "motion.project_created",
      "motion.timeline_queued",
      "site.publish",
      "campaign.created",
      "post.published",
    ];
    const rows = await platform.sql`SELECT action,COUNT(*)::int AS count,
      MIN(occurred_at) AS first_at,MAX(occurred_at) AS last_at
      FROM audit_log WHERE org_id=${id} AND action=ANY(${actions}) GROUP BY action`;
    const byAction = new Map(rows.map((row) => [String(row.action), row]));
    const metric = (action: string) => {
      const row = byAction.get(action);
      return {
        count: Number(row?.count ?? 0),
        firstAt: row?.first_at
          ? new Date(row.first_at as string).toISOString()
          : null,
        lastAt: row?.last_at
          ? new Date(row.last_at as string).toISOString()
          : null,
        evidence: "OBSERVED" as const,
      };
    };
    const activity = (
      await platform.sql`SELECT COUNT(DISTINCT occurred_at::date)::int AS active_days,
        MAX(occurred_at) AS last_at FROM audit_log
        WHERE org_id=${id} AND occurred_at>=now()-interval '30 days'`
    )[0];
    const leads = Number(
      (
        await platform.sql`SELECT COUNT(*)::int AS count FROM leads WHERE org_id=${id}`
      )[0]?.count ?? 0,
    );
    const subscription = await billing.current(id);
    return {
      data: {
        signup: metric("auth.signup"),
        firstProject: metric("site.created"),
        generations: metric("site.generated"),
        creativeDocuments: metric("creative_document.created"),
        exports: metric("creative_document.exported"),
        motionProjects: metric("motion.project_created"),
        videoExportsQueued: metric("motion.timeline_queued"),
        websitePublications: metric("site.publish"),
        campaigns: metric("campaign.created"),
        publishedPosts: metric("post.published"),
        customerLeads: { count: leads, evidence: "OBSERVED" },
        retention: {
          activeDaysLast30: Number(activity?.active_days ?? 0),
          lastActivityAt: activity?.last_at
            ? new Date(activity.last_at as string).toISOString()
            : null,
          evidence: "OBSERVED",
        },
        subscription: {
          state: subscription?.state ?? null,
          planCode: subscription?.planCode ?? null,
          paidConversionObserved: subscription?.state === "ACTIVE",
          revenue: null,
          evidence: "OBSERVED",
        },
      },
    };
  });

  // ---- sites ------------------------------------------------------------------
  app.get("/api/sites", async (req) => {
    const a = requireUser(req);
    return { data: await platform.listSites([...a.memberships.keys()]) };
  });
  app.post("/api/sites", async (req, reply) => {
    const a = requireUser(req);
    const body = z
      .object({
        orgId: uuid,
        name: z.string().trim().min(1).max(120),
        description: z.string().max(2000).default(""),
      })
      .parse(req.body);
    requireOrgRole(req, body.orgId, "MEMBER");
    await entitled(body.orgId, "canCreateSite");
    const site = await platform.createSite({
      orgId: body.orgId,
      name: body.name,
      slug: `${slugify(body.name)}-${crypto.randomUUID().slice(0, 6)}`,
      description: body.description,
      createdBy: a.userId,
    });
    await platform.audit({
      orgId: site.orgId,
      actorUserId: a.userId,
      action: "site.created",
      objectType: "site",
      objectId: site.id,
      requestId: req.id,
    });
    return reply.code(201).send({ data: site });
  });
  app.get("/api/sites/:id", async (req) => ({
    data: (await siteFor(req, idParam.parse(req.params).id)).site,
  }));
  app.patch("/api/sites/:id", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id, "ADMIN");
    const body = z
      .object({
        name: z.string().trim().min(1).max(120).optional(),
        description: z.string().max(2000).optional(),
      })
      .parse(req.body);
    const updated = await platform.updateSite(site.id, body);
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "site.updated",
      objectType: "site",
      objectId: site.id,
      requestId: req.id,
      metadata: { fields: Object.keys(body) },
    });
    return { data: updated };
  });
  app.get("/api/sites/:id/status", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id);
    const status = await operations.siteStatus(site);
    const fault = await ops.getFault(site.id);
    return {
      data: {
        ...status,
        site,
        controlledTest:
          fault && fault.versionId === site.publishedVersionId
            ? {
                mode: fault.mode,
                label: "Controlled test",
                expiresAt: fault.expiresAt,
              }
            : null,
        chaosAvailable:
          config.KORA_CHAOS_ENABLED && CHAOS_PUBLISHERS.has(publisher.name),
        publisher: publisher.name,
      },
    };
  });

  // ---- builder ----------------------------------------------------------------
  const brandOs = new BrandOsStore(platform.sql);
  const mediaBaseUrl = mediaBase(
    config.KORA_MEDIA_PUBLIC_URL ?? config.KORA_PUBLIC_URL,
  );
  /** The owner's good pictures and logo, in the planner's terms. Empty when no https media origin is configured. */
  const ownerPlan = async (
    siteId: string,
    orgId: string,
    industry?: string,
  ) => {
    const m = await loadOwnerMedia(platform.sql, siteId, mediaBaseUrl);
    const ctx = await designContext(brandOs, orgId);
    const stock =
      m.photos.length || !industry
        ? []
        : await findUnsplashStock(
            industry,
            process.env.KORA_UNSPLASH_ACCESS_KEY,
          );
    return {
      stockPhotos: stock.map((photo) => photo.media),
      trackStock: (urls: string[]) =>
        trackUnsplashSelection(
          stock.filter((photo) => urls.includes(photo.media.url)),
          process.env.KORA_UNSPLASH_ACCESS_KEY,
        ),
      ownerPhotos: m.photos,
      ...(m.logo ? { ownerLogo: m.logo } : {}),
      ...ctx,
    };
  };
  /** Gives an older (v1/v2) site a Brand OS record, marked inferred. No republish; the old version is untouched. */
  const backfillBrandOs = async (
    site: NonNullable<Awaited<ReturnType<PlatformStore["getSite"]>>>,
    versionRow: Record<string, unknown>,
    userId: string,
  ) => {
    const existing = await brandOs.latest(site.id);
    if (existing) return { row: existing, created: false };
    const old = parseAnySiteSpec(versionRow["spec"]);
    if (old.version === 3) return { row: null, created: false };
    const inferred = inferBrandOs(old, { versionId: String(versionRow["id"]) });
    const row = await brandOs.backfill(
      site,
      inferred.brandOs,
      inferred.direction.name,
      userId,
    );
    return { row, created: row !== null };
  };
  const buildVersion = async (
    site: NonNullable<Awaited<ReturnType<PlatformStore["getSite"]>>>,
    spec: AnySiteSpec,
    source: "MODEL" | "DETERMINISTIC" | "EDIT_MODEL" | "EDIT_STRUCTURED",
    createdBy: string,
    parentId: string | null,
  ) => {
    // A v3 version records which Brand OS version made it; a content edit keeps the brand version, a brand change
    // writes the next one. Earlier versions and their artifacts are never rewritten.
    if (spec.version === 3) spec = await brandOs.stamp(site, spec, createdBy);
    const files = renderAnySite(spec, {
      siteId: site.id,
      ...(formEndpointFor(config, site.id)
        ? { formEndpoint: formEndpointFor(config, site.id)! }
        : {}),
    });
    const problems = lintArtifact(files);
    if (problems.length)
      throw new HttpError(422, "artifact_rejected", problems[0]);
    return platform.createVersion({
      siteId: site.id,
      orgId: site.orgId,
      spec,
      specHash: hashSpec(spec),
      files,
      artifactHash: artifactHash(files),
      source,
      createdBy,
      parentId,
    });
  };

  const templateIdParam = z.object({
    templateId: z.string().regex(/^krev-[a-z0-9-]{4,80}$/),
  });
  const templateSummary = (
    template: (typeof PREMIUM_TEMPLATES_100)[number],
  ) => ({
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    status: template.status,
    industry: template.industry,
    subIndustry: template.subIndustry,
    designDirection: template.designDirection,
    layoutFamily: template.layoutFamily,
    summary: template.summary,
    tags: template.tags,
    pageStructure: template.pageStructure,
    designTokens: template.designTokens,
    swatches: [
      template.baseSpec.design.palette.background,
      template.baseSpec.design.palette.foreground,
      template.baseSpec.design.palette.primary,
      template.baseSpec.design.palette.accent,
    ],
    supportedFeatures: template.supportedFeatures,
    creativeStyleContract: template.creativeStyleContract,
    previewAssets: template.previewAssets,
    licenseProvenance: template.licenseProvenance,
  });
  const applyApprovedBrand = async (
    siteId: string,
    spec: ReturnType<typeof personalizeWebsiteTemplate>,
  ) => {
    const latest = await brandOs.latest(siteId);
    if (!latest) return spec;
    const approved = latest.brandOs;
    return parseSiteSpecV3({
      ...spec,
      brand: {
        osVersion: latest.version,
        osHash: brandOsHash(approved),
        directionId: approved.directionId,
        grammarId: approved.grammarId,
        directionName: latest.directionName,
        strategy: approved.strategy,
      },
      design: {
        ...spec.design,
        genome: approved.genome,
        palette: paletteFromColorway({
          id: approved.visual.colorwayId,
          label: "Approved BrandOS",
          bg: approved.visual.palette.background,
          fg: approved.visual.palette.foreground,
          primary: approved.visual.palette.primary,
          secondary: approved.visual.palette.secondary,
          accent: approved.visual.palette.accent,
          mode: approved.visual.mode,
        }),
        colorwayId: approved.visual.colorwayId,
        mode: approved.visual.mode,
      },
      artDirection: approved.media.briefs,
      meta: {
        ...spec.meta,
        appliedDesignRules: [
          ...new Set([
            ...spec.meta.appliedDesignRules,
            `brand-os:${latest.version}@${latest.hash}`,
          ]),
        ],
      },
    });
  };
  const templatePreviews = new Map<
    string,
    { userId: string; expires: number; files: Record<string, string> }
  >();
  const templateRequestSchema = designBriefSchema.partial().extend({
    creationMode: z
      .enum(["quick-start", "ai-guided", "custom-creative", "expert-edit"])
      .default("quick-start"),
    instruction: z.string().trim().max(1000).optional(),
  });
  const prepareTemplate = async (
    template: NonNullable<ReturnType<typeof premiumTemplateById>>,
    site: NonNullable<Awaited<ReturnType<PlatformStore["getSite"]>>>,
    body: z.infer<typeof templateRequestSchema>,
  ) => {
    const currentRow = site.currentVersionId
      ? await platform.getVersionRow(site.id, site.currentVersionId)
      : null;
    const currentBusiness = currentRow
      ? parseAnySiteSpec(currentRow.spec).business
      : null;
    const brief = designBriefSchema.parse({
      ...(currentBusiness
        ? {
            description: currentBusiness.description,
            industry: currentBusiness.industry,
            ...(currentBusiness.location
              ? { location: currentBusiness.location }
              : {}),
            ...(currentBusiness.phone ? { phone: currentBusiness.phone } : {}),
            ...(currentBusiness.whatsapp
              ? { whatsapp: currentBusiness.whatsapp }
              : {}),
            ...(currentBusiness.email ? { email: currentBusiness.email } : {}),
          }
        : {}),
      ...body,
      name: body.name ?? site.name,
      description:
        body.description ??
        (site.description.trim().length >= 12
          ? site.description
          : currentBusiness?.description),
      industry: body.industry ?? template.subIndustry,
    });
    let spec = personalizeWebsiteTemplate(
      template,
      brief,
      await ownerPlan(site.id, site.orgId, brief.industry),
    );
    spec = await applyApprovedBrand(site.id, spec);
    const instruction =
      body.instruction ??
      (body.creationMode === "custom-creative" ? body.feel : undefined);
    if (
      instruction &&
      (body.creationMode === "ai-guided" ||
        body.creationMode === "custom-creative")
    ) {
      const edited = await author.edit(spec, { instruction });
      if (edited.spec.version !== 3)
        throw new HttpError(
          422,
          "template_edit_rejected",
          "The requested template edit did not produce an editable SiteSpec v3 project.",
        );
      spec = edited.spec;
    }
    return { spec, creationMode: body.creationMode };
  };

  app.get("/api/templates", (req) => {
    requireUser(req);
    const query = z
      .object({
        industry: z.string().max(80).optional(),
        style: z.string().max(80).optional(),
        q: z.string().max(100).optional(),
      })
      .parse(req.query ?? {});
    const needle = query.q?.trim().toLowerCase();
    const style = query.style?.trim().toLowerCase();
    const templates = PREMIUM_TEMPLATES_100.filter(
      (template) =>
        (!query.industry || template.industry === query.industry) &&
        (!style ||
          template.tags.some((tag) => tag.toLowerCase().includes(style)) ||
          template.designDirection.toLowerCase().includes(style)) &&
        (!needle ||
          [
            template.templateId,
            template.industry,
            template.subIndustry,
            template.designDirection,
            template.summary,
            ...template.tags,
          ].some((value) => value.toLowerCase().includes(needle))),
    );
    return {
      data: {
        total: PREMIUM_TEMPLATES_100.length,
        count: templates.length,
        industries: [
          ...new Set(
            PREMIUM_TEMPLATES_100.map((template) => template.industry),
          ),
        ],
        templates: templates.map(templateSummary),
      },
    };
  });

  app.get("/api/templates/acceptance", (req) => {
    requireUser(req);
    const verified = PREMIUM_TEMPLATE_ACCEPTANCE_100.reduce(
      (count, record) =>
        count +
        Object.values(record.criteria).filter(
          (criterion) => criterion.status === "verified",
        ).length,
      0,
    );
    const total = PREMIUM_TEMPLATE_ACCEPTANCE_100.reduce(
      (count, record) => count + Object.keys(record.criteria).length,
      0,
    );
    return {
      data: {
        templates: PREMIUM_TEMPLATE_ACCEPTANCE_100,
        summary: {
          templateCount: PREMIUM_TEMPLATE_ACCEPTANCE_100.length,
          verifiedCriteria: verified,
          totalCriteria: total,
          fullyAcceptedTemplates: PREMIUM_TEMPLATE_ACCEPTANCE_100.filter(
            (record) =>
              Object.values(record.criteria).every(
                (criterion) => criterion.status === "verified",
              ),
          ).length,
        },
      },
    };
  });

  app.get("/api/templates/:templateId", (req) => {
    requireUser(req);
    const template = premiumTemplateById(
      templateIdParam.parse(req.params).templateId,
    );
    if (!template) throw notFound();
    return { data: templateSummary(template) };
  });

  app.post("/api/sites/:id/templates/:templateId/launch-kit", async (req) => {
    const { id, templateId } = z
      .object({ id: uuid, templateId: templateIdParam.shape.templateId })
      .parse(req.params);
    const { site } = await siteFor(req, id, "MEMBER");
    const template = premiumTemplateById(templateId);
    if (!template) throw notFound();
    const approvedBrand = await brandOs.latest(site.id);
    if (!approvedBrand)
      throw new HttpError(
        409,
        "brand_missing",
        "Approve a BrandOS before creating coordinated launch assets.",
      );
    const facts = designBriefSchema.partial().parse(req.body ?? {});
    const description = facts.description?.trim() || site.description.trim();
    if (!description)
      throw new HttpError(
        422,
        "business_description_missing",
        "Add a verified business description before creating launch assets.",
      );
    const kit = materializeTemplateLaunchKit(template, {
      name: facts.name ?? site.name,
      description,
      services: facts.services ?? [],
      ...(facts.whatsapp ? { whatsapp: facts.whatsapp } : {}),
      ...(facts.phone ? { phone: facts.phone } : {}),
      ...(facts.email ? { email: facts.email } : {}),
    });
    return {
      data: {
        ...kit,
        brandOsVersion: approvedBrand.version,
        brandOsHash: approvedBrand.hash,
      },
    };
  });

  app.get("/api/sites/:id/templates/state", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id);
    const userId = requireUser(req).userId;
    const rows = await platform.sql`
      SELECT template_id, template_version, favorite, view_count,
        selected_count, last_viewed_at, last_selected_at
      FROM template_discovery_state
      WHERE org_id=${site.orgId} AND user_id=${userId}
      ORDER BY favorite DESC, last_viewed_at DESC NULLS LAST
      LIMIT 100`;
    return {
      data: rows.map((row) => ({
        templateId: String(row.template_id),
        templateVersion: String(row.template_version),
        favorite: Boolean(row.favorite),
        viewCount: Number(row.view_count),
        selectedCount: Number(row.selected_count),
        lastViewedAt: row.last_viewed_at
          ? new Date(row.last_viewed_at as string).toISOString()
          : null,
        lastSelectedAt: row.last_selected_at
          ? new Date(row.last_selected_at as string).toISOString()
          : null,
      })),
    };
  });

  app.post("/api/sites/:id/templates/:templateId/view", async (req) => {
    const { id, templateId } = z
      .object({ id: uuid, templateId: templateIdParam.shape.templateId })
      .parse(req.params);
    const { site } = await siteFor(req, id);
    const template = premiumTemplateById(templateId);
    if (!template) throw notFound();
    const userId = requireUser(req).userId;
    await platform.sql`
      INSERT INTO template_discovery_state
        (org_id, user_id, template_id, template_version, view_count, last_viewed_at)
      VALUES (${site.orgId}, ${userId}, ${template.templateId},
        ${template.templateVersion}, 1, now())
      ON CONFLICT (org_id, user_id, template_id) DO UPDATE SET
        template_version=EXCLUDED.template_version,
        view_count=template_discovery_state.view_count + 1,
        last_viewed_at=now(), updated_at=now()`;
    return { data: { templateId, viewed: true } };
  });

  app.post("/api/sites/:id/templates/:templateId/favorite", async (req) => {
    const { id, templateId } = z
      .object({ id: uuid, templateId: templateIdParam.shape.templateId })
      .parse(req.params);
    const { site } = await siteFor(req, id);
    const template = premiumTemplateById(templateId);
    if (!template) throw notFound();
    const { favorite } = z
      .object({ favorite: z.boolean() })
      .parse(req.body ?? {});
    const userId = requireUser(req).userId;
    await platform.sql`
      INSERT INTO template_discovery_state
        (org_id, user_id, template_id, template_version, favorite)
      VALUES (${site.orgId}, ${userId}, ${template.templateId},
        ${template.templateVersion}, ${favorite})
      ON CONFLICT (org_id, user_id, template_id) DO UPDATE SET
        template_version=EXCLUDED.template_version,
        favorite=EXCLUDED.favorite, updated_at=now()`;
    return { data: { templateId, favorite } };
  });

  app.get("/api/templates/:templateId/preview/*", (req, reply) => {
    requireUser(req);
    const { templateId } = templateIdParam.parse(req.params);
    const template = premiumTemplateById(templateId);
    if (!template) throw notFound();
    const files = renderAnySite(template.baseSpec);
    return sendArtifact(
      reply,
      files,
      (req.params as Record<string, string>)["*"] ?? "",
      `/api/templates/${templateId}/preview/`,
      { "x-frame-options": "SAMEORIGIN" },
    );
  });

  app.post("/api/sites/:id/templates/:templateId/preview", async (req) => {
    const { id, templateId } = z
      .object({ id: uuid, templateId: templateIdParam.shape.templateId })
      .parse(req.params);
    const { site } = await siteFor(req, id, "MEMBER");
    await entitled(site.orgId, "canGenerate");
    const template = premiumTemplateById(templateId);
    if (!template) throw notFound();
    const prepared = await prepareTemplate(
      template,
      site,
      templateRequestSchema.parse(req.body ?? {}),
    );
    const spec = prepared.spec;
    const token = randomBytes(16).toString("hex");
    for (const [key, held] of templatePreviews)
      if (held.expires < Date.now()) templatePreviews.delete(key);
    if (templatePreviews.size >= 200)
      templatePreviews.delete(templatePreviews.keys().next().value!);
    templatePreviews.set(token, {
      userId: requireUser(req).userId,
      expires: Date.now() + 30 * 60_000,
      files: renderAnySite(spec),
    });
    return {
      data: {
        template: templateSummary(template),
        previewUrl: `/api/template-previews/${token}/`,
        brandOsVersion: spec.brand.osVersion,
        deterministic: true,
        creationMode: prepared.creationMode,
      },
    };
  });

  app.get("/api/template-previews/:token/*", (req, reply) => {
    const { token } = z
      .object({ token: z.string().regex(/^[a-f0-9]{32}$/) })
      .parse(req.params);
    const held = templatePreviews.get(token);
    if (
      !held ||
      held.userId !== requireUser(req).userId ||
      held.expires < Date.now()
    )
      throw notFound();
    return sendArtifact(
      reply,
      held.files,
      (req.params as Record<string, string>)["*"] ?? "",
      `/api/template-previews/${token}/`,
      { "x-frame-options": "SAMEORIGIN" },
    );
  });

  app.post("/api/sites/:id/templates/:templateId/apply", async (req, reply) => {
    const { id, templateId } = z
      .object({ id: uuid, templateId: templateIdParam.shape.templateId })
      .parse(req.params);
    const { site } = await siteFor(req, id, "MEMBER");
    await entitled(site.orgId, "canGenerate");
    const template = premiumTemplateById(templateId);
    if (!template) throw notFound();
    const prepared = await prepareTemplate(
      template,
      site,
      templateRequestSchema.parse(req.body ?? {}),
    );
    const spec = prepared.spec;
    const previous = (await platform.listVersions(site.id))[0];
    const version = await buildVersion(
      site,
      spec,
      "DETERMINISTIC",
      requireUser(req).userId,
      previous?.id ? String(previous.id) : null,
    );
    await platform.sql`
      INSERT INTO template_discovery_state
        (org_id, user_id, template_id, template_version, selected_count, last_selected_at)
      VALUES (${site.orgId}, ${requireUser(req).userId}, ${template.templateId},
        ${template.templateVersion}, 1, now())
      ON CONFLICT (org_id, user_id, template_id) DO UPDATE SET
        template_version=EXCLUDED.template_version,
        selected_count=template_discovery_state.selected_count + 1,
        last_selected_at=now(), updated_at=now()`;
    await platform.recordGeneration({
      siteId: site.id,
      orgId: site.orgId,
      kind: "GENERATE",
      prompt: `Template ${template.templateId}@${template.templateVersion}`,
      status: "SUCCEEDED",
      source: "DETERMINISTIC",
      versionId: version.id,
      inputTokens: 0,
      outputTokens: 0,
      createdBy: requireUser(req).userId,
    });
    await platform.recordUsage(site.orgId, site.id, "GENERATION", 1, {
      source: "DETERMINISTIC",
      templateId: template.templateId,
      templateVersion: template.templateVersion,
      creationMode: prepared.creationMode,
    });
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "site.template_applied",
      objectType: "site_version",
      objectId: version.id,
      requestId: req.id,
      metadata: {
        templateId: template.templateId,
        templateVersion: template.templateVersion,
        creationMode: prepared.creationMode,
      },
    });
    return reply.code(201).send({
      data: {
        version,
        template: templateSummary(template),
        creationMode: prepared.creationMode,
      },
    });
  });

  app.post("/api/sites/:id/generate", async (req, reply) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id, "MEMBER");
    await entitled(site.orgId, "canGenerate");
    const a = requireUser(req);
    const body = briefSchema.partial({ name: true }).parse(req.body);
    const brief = {
      ...body,
      name: body.name ?? site.name,
      description: body.description ?? "",
    };
    const missing = missingBlockingDetails(brief);
    if (missing.length)
      return reply.code(422).send({
        error: "more_details_needed",
        missing,
        questions: missing.map((m) =>
          m === "name"
            ? "What is your business called?"
            : "In a sentence or two, what does your business do?",
        ),
        requestId: req.id,
      });
    const extra = z
      .object({
        direction: z
          .union([z.literal(0), z.literal(1), z.literal(2)])
          .optional(),
        format: z.union([z.literal(1), z.literal(2)]).optional(),
        // Output of an on-device model (Chrome built-in AI). Validated like any model output.
        intelligence: z.string().max(20_000).optional(),
        intelligenceProvider: z.string().max(40).optional(),
      })
      .parse(req.body ?? {});
    // New sites are v2 designs unless the v3 creative engine is switched on. `format: 1` keeps the legacy generator.
    const useV3 =
      config.KORA_CREATIVE_ENGINE === "v3" &&
      extra.format === undefined &&
      !extra.intelligence;
    const decided: {
      v3?: {
        name: string;
        traits: DirectionTrace;
        passedOver: DirectionTrace[];
      };
    } = {};
    const authored = useV3
      ? await author
          .generateV3(
            { ...brief, ...designBriefSchema.partial().parse(req.body ?? {}) },
            extra.direction ?? 0,
            await ownerPlan(site.id, site.orgId, brief.industry),
            config.KORA_COPY_ASSIST,
          )
          .then((r) => {
            decided.v3 = {
              name: r.directionName,
              traits: r.traits,
              passedOver: r.passedOver,
            };
            return r;
          })
      : extra.format === 1
        ? await author.generate(brief)
        : await author.generateV2(
            { ...brief, ...designBriefSchema.partial().parse(req.body ?? {}) },
            extra.direction ?? 0,
            extra.intelligence
              ? {
                  text: extra.intelligence,
                  provider: extra.intelligenceProvider ?? "on-device",
                }
              : undefined,
          );
    const version = await buildVersion(
      site,
      authored.spec,
      authored.source,
      a.userId,
      null,
    );
    await platform.recordGeneration({
      siteId: site.id,
      orgId: site.orgId,
      kind: "GENERATE",
      prompt: brief.description,
      status: "SUCCEEDED",
      source: authored.source,
      versionId: version.id,
      inputTokens: authored.inputTokens,
      outputTokens: authored.outputTokens,
      createdBy: a.userId,
    });
    await platform.recordUsage(site.orgId, site.id, "GENERATION", 1, {
      source: authored.source,
    });
    if (authored.inputTokens)
      await platform.recordUsage(
        site.orgId,
        site.id,
        "AI_INPUT_TOKENS",
        authored.inputTokens,
      );
    if (authored.outputTokens)
      await platform.recordUsage(
        site.orgId,
        site.id,
        "AI_OUTPUT_TOKENS",
        authored.outputTokens,
      );
    await platform.audit({
      orgId: site.orgId,
      actorUserId: a.userId,
      action: "site.generated",
      objectType: "site_version",
      objectId: version.id,
      requestId: req.id,
      metadata: { source: authored.source },
    });
    if (decided.v3) {
      const d = decided.v3;
      // The decision is remembered in design terms. Directions are counted as passed over only when the owner
      // actually picked one of three on screen (an explicit direction), never when Kora chose the default.
      await brandOs.feedback(
        site,
        "DIRECTION_CHOSEN",
        d.name,
        { via: "generate", traits: d.traits },
        a.userId,
      );
      if (extra.direction !== undefined)
        for (const o of d.passedOver)
          await brandOs.feedback(
            site,
            "DIRECTION_REJECTED",
            o.name,
            { via: "generate", traits: o },
            a.userId,
          );
    }
    return reply.code(201).send({
      data: {
        version,
        source: authored.source,
        note: authored.note,
        provider: authored.provider ?? null,
        rationale: authored.rationale ?? null,
      },
    });
  });
  // What an on-device model needs: the art-director prompt and the JSON Schema of the only answer Kora accepts.
  app.get("/api/design/intelligence", (req) => {
    requireUser(req);
    return {
      data: {
        prompt: intelligencePrompt(),
        schema: z.toJSONSchema(designIntelligenceSchema, { io: "input" }),
      },
    };
  });
  const directionPreviews = new Map<
    string,
    { userId: string; expires: number; files: Record<string, string>[] }
  >();
  // Three genuinely different directions, rendered for comparison. Nothing is saved or published.
  app.post("/api/sites/:id/design/directions", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id, "MEMBER");
    await entitled(site.orgId, "canGenerate");
    const body = designBriefSchema
      .partial({ name: true })
      .parse(req.body ?? {});
    const brief = designBriefSchema.parse({
      ...body,
      name: body.name ?? site.name,
    });
    const { directions: planned, recommended } = previewDirections(
      config.KORA_CREATIVE_ENGINE,
      brief,
      await ownerPlan(site.id, site.orgId, brief.industry),
    );
    const token = randomBytes(16).toString("hex");
    for (const [k, v] of directionPreviews)
      if (v.expires < Date.now()) directionPreviews.delete(k);
    if (directionPreviews.size >= 200)
      directionPreviews.delete(directionPreviews.keys().next().value!);
    directionPreviews.set(token, {
      userId: requireUser(req).userId,
      expires: Date.now() + 30 * 60_000,
      files: planned.map((d) => d.files),
    });
    return {
      recommended,
      data: planned.map((d) => ({
        index: d.index,
        name: d.name,
        summary: d.summary,
        look: d.look,
        palette: d.palette,
        swatches: d.swatches,
        fontPairing: d.fontPairing,
        previewUrl: `/api/design/previews/${token}/${d.index}/`,
        ...d.extras,
      })),
    };
  });
  // The direction previews are real rendered files (same renderer as publish), held briefly in memory.
  app.get("/api/design/previews/:token/:index/*", async (req, reply) => {
    const { token, index } = z
      .object({
        token: z.string().regex(/^[a-f0-9]{32}$/),
        index: z.coerce.number().int().min(0).max(2),
      })
      .parse(req.params);
    const held = directionPreviews.get(token);
    if (
      !held ||
      held.userId !== requireUser(req).userId ||
      held.expires < Date.now()
    )
      throw notFound();
    return sendArtifact(
      reply,
      held.files[index]!,
      (req.params as Record<string, string>)["*"] ?? "",
      `/api/design/previews/${token}/${index}/`,
      { "x-frame-options": "SAMEORIGIN" },
    );
  });
  // What the visual controls offer (friendly names are the UI's job; ids are the contract).
  app.get("/api/design/catalog", (req) => {
    requireUser(req);
    return {
      data: {
        palettes: Object.entries(PALETTE_STRATEGIES).map(([id, p]) => ({
          id,
          mode: p.mode,
          swatches: [p.bg, p.primary, p.secondary, p.accent],
        })),
        fonts: Object.values(PAIRINGS).map((f) => ({
          id: f.id,
          display: f.display.family,
          body: f.body.family,
        })),
        variants: VARIANTS,
      },
    };
  });
  // "Try a new Kora design": a NEW v3 draft built from the facts an existing version already states. Never published
  // automatically, never replaces the live site, and rollback to the old version stays one click away.
  app.post(
    "/api/sites/:id/versions/:versionId/upgrade-v3",
    async (req, reply) => {
      const { id, versionId } = z
        .object({ id: uuid, versionId: uuid })
        .parse(req.params);
      const { site } = await siteFor(req, id, "MEMBER");
      await entitled(site.orgId, "canGenerate");
      if (config.KORA_CREATIVE_ENGINE !== "v3")
        throw new HttpError(
          409,
          "creative_engine_disabled",
          "The new Krevstudio design engine is not enabled for this deployment yet.",
        );
      const a = requireUser(req);
      const row = await platform.getVersionRow(site.id, versionId);
      if (!row) throw notFound();
      const parsed = z
        .object({
          direction: z
            .union([z.literal(0), z.literal(1), z.literal(2)])
            .optional(),
          feel: z.string().max(120).optional(),
          goal: designBriefSchema.shape.goal,
        })
        .parse(req.body ?? {});
      const old = parseAnySiteSpec(row.spec);
      if (old.version === 3)
        throw new HttpError(
          409,
          "already_v3",
          "This version already uses the new design engine.",
        );
      const b = old.business;
      const services: string[] = [];
      for (const p of old.pages)
        for (const sec of p.sections)
          if (sec.type === "services" && "items" in sec)
            for (const it of sec.items) {
              const t = "title" in it ? it.title : "";
              if (t && !services.includes(t)) services.push(t);
            }
      const brief = designBriefSchema.parse({
        name: b.name,
        description:
          b.description && b.description.length >= 12
            ? b.description
            : `${b.name} — ${old.seo.description || b.name}`.slice(0, 600),
        ...(parsed.goal ? { goal: parsed.goal } : {}),
        ...(parsed.feel ? { feel: parsed.feel } : {}),
        ...(b.industry ? { industry: b.industry } : {}),
        ...(b.location ? { location: b.location } : {}),
        ...(b.phone ? { phone: b.phone } : {}),
        ...(b.whatsapp ? { whatsapp: b.whatsapp } : {}),
        ...(b.email ? { email: b.email } : {}),
        ...(services.length ? { services: services.slice(0, 12) } : {}),
        ...("hours" in b && b.hours.length ? { hours: b.hours } : {}),
      });
      // The old look becomes a recorded, inferred Brand OS first, so the comparison below is against something real.
      const before = (await backfillBrandOs(site, row, a.userId)).row;
      const authored = await author.generateV3(
        brief,
        parsed.direction ?? 0,
        await ownerPlan(site.id, site.orgId, brief.industry),
      );
      const version = await buildVersion(
        site,
        authored.spec,
        "DETERMINISTIC",
        a.userId,
        String(row.id),
      );
      await platform.audit({
        orgId: site.orgId,
        actorUserId: a.userId,
        action: "site.design_upgraded_v3",
        objectType: "site_version",
        objectId: version.id,
        requestId: req.id,
        metadata: { from: old.version, direction: authored.directionName },
      });
      await brandOs.feedback(
        site,
        "DIRECTION_CHOSEN",
        authored.directionName,
        { via: "upgrade-v3", traits: authored.traits },
        a.userId,
      );
      return reply.code(201).send({
        data: {
          version,
          from: { id: String(row.id), specVersion: old.version },
          direction: authored.directionName,
          comparison: {
            before: before
              ? {
                  brandVersion: before.version,
                  inferred:
                    before.brandOs.provenance.createdBy ===
                    "inferred-from-site",
                  palette: before.brandOs.visual.palette,
                  typeVoice: before.brandOs.visual.typeVoice,
                  tone: before.brandOs.voice.tone,
                }
              : null,
            after: {
              palette: authored.brandOs.visual.palette,
              typeVoice: authored.brandOs.visual.typeVoice,
              tone: authored.brandOs.voice.tone,
              essence: authored.brandOs.strategy.brandEssence,
              signature: authored.brandOs.visual.signatureMotif,
            },
            keptFromYourSite: [
              "business name",
              "contact details",
              "services and hours you listed",
            ],
          },
          note: "A new draft was created. Your live website is unchanged until you publish it.",
        },
      });
    },
  );
  // Owner-facing Brand OS: the current brand system and its history for one site.
  app.get("/api/sites/:id/brand-os", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id);
    const [latest, history, fb, designHist] = await Promise.all([
      brandOs.latest(site.id),
      brandOs.list(site.id),
      brandOs.feedbackSummary(site.id),
      brandOs.designHistory(site.orgId),
    ]);
    return {
      data: {
        current: latest
          ? {
              version: latest.version,
              hash: latest.hash,
              createdAt: latest.createdAt,
              brandOs: latest.brandOs,
            }
          : null,
        history,
        taste: learnedTaste(fb),
        // transparency: what Kora remembers about this account's design decisions and how it uses them
        designMemory: {
          decisions: designHist.length,
          rotatingAwayFrom: fatigueAvoid(designHist),
          taste: tasteSignals(designHist),
        },
      },
    };
  });
  // Gives an older website a Brand OS record so the owner can see what Kora knows about it. Marked inferred; it
  // never republishes, never edits the old version, and never overwrites a Brand OS that already exists.
  app.post("/api/sites/:id/brand-os/backfill", async (req, reply) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id, "MEMBER");
    const a = requireUser(req);
    const versions = await platform.listVersions(site.id);
    const newest = versions[0];
    if (!newest) throw notFound();
    const row = await platform.getVersionRow(site.id, newest.id);
    if (!row) throw notFound();
    const r = await backfillBrandOs(site, row, a.userId);
    if (r.created)
      await platform.audit({
        orgId: site.orgId,
        actorUserId: a.userId,
        action: "site.brand_os_backfilled",
        objectType: "site",
        objectId: site.id,
        requestId: req.id,
        metadata: { fromVersion: newest.id },
      });
    return reply.code(r.created ? 201 : 200).send({
      data: {
        created: r.created,
        inferred: r.row?.brandOs.provenance.createdBy === "inferred-from-site",
        current: r.row
          ? {
              version: r.row.version,
              hash: r.row.hash,
              brandOs: r.row.brandOs,
            }
          : null,
      },
    });
  });
  app.get("/api/sites/:id/brand-os/:version", async (req) => {
    const { id, version } = z
      .object({ id: uuid, version: z.coerce.number().int().min(1) })
      .parse(req.params);
    const { site } = await siteFor(req, id);
    const row = await brandOs.get(site.id, version);
    if (!row) throw notFound();
    return { data: row };
  });
  // Evidence for taste learning. One event is a data point; Kora only reports a preference once choices repeat.
  app.post("/api/sites/:id/creative-feedback", async (req, reply) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id, "MEMBER");
    const body = z
      .object({
        kind: z.enum([
          "DIRECTION_CHOSEN",
          "DIRECTION_REJECTED",
          "REGENERATED",
          "IMAGE_REJECTED",
          "PALETTE_CHANGED",
          "FONT_CHANGED",
          "ARTIFACT_APPROVED",
          "NUDGE_APPLIED",
        ]),
        subject: z.string().trim().min(1).max(80),
      })
      .strict()
      .parse(req.body);
    await brandOs.feedback(
      site,
      body.kind,
      body.subject,
      {},
      requireUser(req).userId,
    );
    return reply.code(201).send({ data: { recorded: true } });
  });
  // "Upgrade design": a NEW v2 draft from a v1 version's own content. Never published automatically.
  app.post("/api/sites/:id/versions/:versionId/upgrade", async (req, reply) => {
    const { id, versionId } = z
      .object({ id: uuid, versionId: uuid })
      .parse(req.params);
    const { site } = await siteFor(req, id, "MEMBER");
    await entitled(site.orgId, "canGenerate");
    const a = requireUser(req);
    const row = await platform.getVersionRow(site.id, versionId);
    if (!row) throw notFound();
    const parsed = z
      .object({
        direction: z
          .union([z.literal(0), z.literal(1), z.literal(2)])
          .optional(),
        goal: designBriefSchema.shape.goal,
        feel: designBriefSchema.shape.feel,
      })
      .parse(req.body ?? {});
    if ((row.spec as { version?: number }).version === 2)
      throw new HttpError(
        409,
        "already_v2",
        "This version already uses the new design system.",
      );
    const result = upgradeV1ToV2(parseSiteSpec(row.spec), {
      ...(parsed.direction !== undefined
        ? { direction: parsed.direction }
        : {}),
      ...(parsed.goal ? { goal: parsed.goal } : {}),
      ...(parsed.feel ? { feel: parsed.feel } : {}),
    });
    const version = await buildVersion(
      site,
      result.spec,
      "EDIT_STRUCTURED",
      a.userId,
      String(row.id),
    );
    await platform.audit({
      orgId: site.orgId,
      actorUserId: a.userId,
      action: "site.design_upgraded",
      objectType: "site_version",
      objectId: version.id,
      requestId: req.id,
      metadata: { from: String(row.id) },
    });
    return reply.code(201).send({
      data: { version, carried: result.carried, notCarried: result.notCarried },
    });
  });
  // Approved studio assets come from the site's own upload library.
  // The editor never needs cloud credentials or an arbitrary image URL proxy.
  app.get("/api/sites/:id/studio-assets", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id);
    const media = await loadOwnerMedia(platform.sql, site.id, mediaBaseUrl);
    return {
      data: {
        photos: media.photos,
        logo: media.logo ?? null,
        enabled: Boolean(mediaBaseUrl),
      },
    };
  });
  app.post("/api/sites/:id/edit", async (req, reply) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id, "MEMBER");
    await entitled(site.orgId, "canGenerate");
    const a = requireUser(req);
    const body = z
      .object({
        baseVersionId: uuid.optional(),
        instruction: z.string().max(1000).optional(),
        edit: z
          .custom<StructuredEdit>((v) => typeof v === "object" && v !== null)
          .optional(),
        designEdit: z.unknown().optional(),
        patch: z.unknown().optional(),
      })
      .parse(req.body);
    const baseId = body.baseVersionId ?? site.currentVersionId;
    const base = baseId ? await platform.getVersionRow(site.id, baseId) : null;
    if (!base)
      throw new HttpError(
        409,
        "nothing_to_edit",
        "Create a first version before editing.",
      );
    try {
      const authored = await author.edit(base.spec as AnySiteSpec, body);
      // Validate the resulting canonical spec, not just one Puck mutation type:
      // this protects insert-section, replace-section, create-page, natural
      // language changes and future edit contracts from foreign asset URLs.
      const prior = mediaUrls(base.spec);
      const proposed = mediaUrls(authored.spec);
      if ([...proposed].some((url) => !prior.has(url))) {
        const uploads = await loadOwnerMedia(
          platform.sql,
          site.id,
          mediaBaseUrl,
        );
        const invalid = unapprovedMediaUrls(
          base.spec,
          authored.spec,
          uploads.photos,
          uploads.logo,
        );
        if (invalid.length)
          throw new HttpError(
            422,
            "unapproved_studio_asset",
            "Choose an image from this site's approved media library.",
          );
      }
      const version = await buildVersion(
        site,
        authored.spec,
        authored.source,
        a.userId,
        String(base.id),
      );
      await platform.recordGeneration({
        siteId: site.id,
        orgId: site.orgId,
        kind: "EDIT",
        prompt: body.instruction ?? "structured edit",
        status: "SUCCEEDED",
        source: authored.source,
        versionId: version.id,
        inputTokens: authored.inputTokens,
        outputTokens: authored.outputTokens,
        createdBy: a.userId,
      });
      if (authored.inputTokens)
        await platform.recordUsage(
          site.orgId,
          site.id,
          "AI_INPUT_TOKENS",
          authored.inputTokens,
        );
      if (authored.outputTokens)
        await platform.recordUsage(
          site.orgId,
          site.id,
          "AI_OUTPUT_TOKENS",
          authored.outputTokens,
        );
      await platform.audit({
        orgId: site.orgId,
        actorUserId: a.userId,
        action: "site.edited",
        objectType: "site_version",
        objectId: version.id,
        requestId: req.id,
        metadata: { source: authored.source, parent: String(base.id) },
      });
      return reply.code(201).send({
        data: { version, source: authored.source, note: authored.note },
      });
    } catch (e) {
      if (e instanceof EditNotUnderstood) {
        await platform.recordGeneration({
          siteId: site.id,
          orgId: site.orgId,
          kind: "EDIT",
          prompt: body.instruction ?? "structured edit",
          status: "FAILED",
          source: "REJECTED",
          error: e.message,
          createdBy: a.userId,
        });
        return reply.code(422).send({
          error: "edit_not_applied",
          message: e.message,
          requestId: req.id,
        });
      }
      throw e;
    }
  });
  app.get("/api/sites/:id/versions", async (req) => ({
    data: await platform.listVersions(
      (await siteFor(req, idParam.parse(req.params).id)).site.id,
    ),
  }));
  app.get("/api/sites/:id/versions/:versionId", async (req) => {
    const { id, versionId } = z
      .object({ id: uuid, versionId: uuid })
      .parse(req.params);
    const { site } = await siteFor(req, id);
    const v = await platform.getVersion(site.id, versionId);
    if (!v) throw notFound();
    return { data: v };
  });
  // Creative quality review (M11): deterministic gates + K0–K5 grade for a stored v2 version.
  app.get("/api/sites/:id/versions/:versionId/quality", async (req) => {
    const { id, versionId } = z
      .object({ id: uuid, versionId: uuid })
      .parse(req.params);
    const { site } = await siteFor(req, id);
    const v = await platform.getVersion(site.id, versionId);
    if (!v) throw notFound();
    const spec = (v as { spec?: AnySiteSpec }).spec;
    if (spec && spec.version === 3) {
      const issues = criticV3(spec);
      const files3 = renderAnySite(spec, { siteId: site.id });
      const b3 = (n: string) => Buffer.byteLength(files3[n] ?? "");
      return {
        data: {
          supported: true as const,
          engine: "v3" as const,
          issues,
          dimensions: gradeByDimension(issues),
          budgets: budgetBreaches({
            site_html_kb: Math.round(b3("index.html") / 1024),
            site_total_kb: Math.round(
              Object.keys(files3).reduce((n, k) => n + b3(k), 0) / 1024,
            ),
            site_requests: Object.keys(files3).length,
          }),
        },
      };
    }
    if (!spec || spec.version !== 2)
      return { data: { supported: false as const } };
    const findings = creativeFindings(spec);
    const files = renderAnySite(spec, { siteId: site.id });
    const bytes = (n: string) => Buffer.byteLength(files[n] ?? "");
    const budgets = budgetBreaches({
      site_html_kb: Math.round(bytes("index.html") / 1024),
      site_total_kb: Math.round(
        Object.keys(files).reduce((n, k) => n + bytes(k), 0) / 1024,
      ),
      site_requests: Object.keys(files).length,
    });
    return {
      data: {
        supported: true as const,
        findings,
        budgets,
        ...gradeFindings(findings),
      },
    };
  });
  // Preview serves the stored artifact: the same bytes publish deploys, never a separate renderer.
  app.get(
    "/api/sites/:id/versions/:versionId/preview/*",
    async (req, reply) => {
      const { id, versionId } = z
        .object({ id: uuid, versionId: uuid })
        .parse(req.params);
      const { site } = await siteFor(req, id);
      const row = await platform.getVersionRow(site.id, versionId);
      if (!row) throw notFound();
      const files = { ...(row.artifact as Record<string, string>) };
      // Previews are internal: forms would post to production, so show direct contact only.
      for (const [path, content] of Object.entries(files))
        if (path.endsWith(".html"))
          files[path] = content.replace(
            /<form[\s\S]*?<\/form>/g,
            "<p><em>The contact form works once the site is published.</em></p>",
          );
      return sendArtifact(
        reply,
        files,
        (req.params as Record<string, string>)["*"] ?? "",
        `/api/sites/${id}/versions/${versionId}/preview/`,
        { "x-frame-options": "SAMEORIGIN" },
      );
    },
  );
  app.post("/api/sites/:id/versions/:versionId/publish", async (req) => {
    const { id, versionId } = z
      .object({ id: uuid, versionId: uuid })
      .parse(req.params);
    const { site } = await siteFor(req, id, "MEMBER");
    await entitled(site.orgId, "canPublish");
    return {
      data: await publishing.publish(site, versionId, {
        userId: requireUser(req).userId,
        requestId: req.id,
      }),
    };
  });
  app.post("/api/sites/:id/versions/:versionId/rollback", async (req) => {
    const { id, versionId } = z
      .object({ id: uuid, versionId: uuid })
      .parse(req.params);
    const { site } = await siteFor(req, id, "ADMIN");
    await entitled(site.orgId, "canPublish");
    const target = await platform.getVersionRow(site.id, versionId);
    const live = await platform.getPublishedVersionRow(site.id);
    if (!target) throw notFound();
    if (
      !live ||
      Number(target.number) >= Number(live.number) ||
      target.publish_status !== "PUBLISHED"
    )
      throw new HttpError(
        409,
        "not_a_rollback_target",
        "Only an earlier version that was previously published can be restored.",
      );
    return {
      data: await publishing.publish(site, versionId, {
        userId: requireUser(req).userId,
        requestId: req.id,
      }),
    };
  });
  app.get("/api/sites/:id/deployments", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id);
    return {
      data: {
        jobs: await platform.listPublishJobs(site.id),
        revisions: await ops.listDeployments(site.id),
        changes: await ops.listChanges(site.id),
      },
    };
  });

  // ---- forms -------------------------------------------------------------------
  app.get("/api/sites/:id/forms", async (req) => ({
    data: await platform.listSubmissions(
      (await siteFor(req, idParam.parse(req.params).id)).site.id,
    ),
  }));
  app.patch("/api/sites/:id/forms/:submissionId", async (req) => {
    const { id, submissionId } = z
      .object({ id: uuid, submissionId: uuid })
      .parse(req.params);
    const { site } = await siteFor(req, id, "MEMBER");
    const body = z
      .object({ status: z.enum(["NEW", "READ", "ARCHIVED"]) })
      .parse(req.body);
    if (
      !(await platform.setSubmissionStatus(site.id, submissionId, body.status))
    )
      throw notFound();
    return { data: { id: submissionId, status: body.status } };
  });
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "600",
  };
  app.options("/api/public/sites/:id/forms", (_req, reply) =>
    reply.code(204).headers(cors).send(),
  );
  app.post(
    "/api/public/sites/:id/forms",
    { bodyLimit: 8 * 1024 },
    async (req, reply) => {
      reply.headers(cors);
      const { id } = idParam.parse(req.params);
      if (!formLimiter.take(`form:${req.ip}:${id}`))
        throw new HttpError(
          429,
          "rate_limited",
          "Too many messages. Please try again in a minute.",
        );
      const site = await platform.getSite(id);
      if (!site || site.status !== "PUBLISHED") throw notFound();
      const raw = z.record(z.string(), z.unknown()).parse(req.body ?? {});
      if (typeof raw.website === "string" && raw.website.length > 0)
        return reply.code(200).send({ data: { received: true } });
      const fields: Record<string, string> = {};
      for (const key of ["name", "email", "phone", "message", "service", "k"]) {
        const v = raw[key];
        if (typeof v === "string" && v.trim())
          fields[key] = v.trim().slice(0, 2000);
      }
      // A tracking code is only kept if it has the exact shape Kora issues.
      if (fields.k && !/^[a-z]{8}$/.test(fields.k)) delete fields.k;
      if (!Object.keys(fields).filter((f) => f !== "k").length)
        throw new HttpError(422, "empty_submission");
      if (fields.email && !z.string().email().safeParse(fields.email).success)
        throw new HttpError(422, "invalid_email");
      await platform.addSubmission(site.id, site.orgId, fields);
      await platform.recordUsage(site.orgId, site.id, "FORM_SUBMISSION", 1);
      await platform.notify({
        orgId: site.orgId,
        siteId: site.id,
        kind: "FORM_SUBMITTED",
        title: "New enquiry",
        body: `Someone sent a message through ${site.name}.`,
      });
      return reply.code(201).send({ data: { received: true } });
    },
  );

  // ---- operations ----------------------------------------------------------------
  app.get("/api/sites/:id/incidents", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id);
    const serviceId = await ops.serviceForSite(site.id);
    return {
      data: serviceId ? await ops.incidentsForService(serviceId, 50) : [],
    };
  });
  app.get("/api/incidents/:id", async (req) => ({
    data: await operations.ownerIncident(
      (await incidentCtx(req, idParam.parse(req.params).id)).incident.id,
    ),
  }));
  app.get("/api/incidents/:id/reasoning", async (req) => {
    const { incident } = await incidentCtx(req, idParam.parse(req.params).id);
    return { data: await ops.latestReasoning(incident.id) };
  });
  app.post("/api/incidents/:id/reason", async (req) => {
    const { incident } = await incidentCtx(
      req,
      idParam.parse(req.params).id,
      "MEMBER",
    );
    return { data: await operations.reasonAbout(incident.id) };
  });
  app.get("/api/incidents/:id/actions", async (req) => {
    const { incident } = await incidentCtx(req, idParam.parse(req.params).id);
    await operations.verifyPending();
    return { data: await ops.listActions(incident.id) };
  });
  app.post("/api/incidents/:id/actions", async (req, reply) => {
    const { incident, role } = await incidentCtx(
      req,
      idParam.parse(req.params).id,
      "MEMBER",
    );
    const body = z
      .object({
        type: z.string().min(1).max(60),
        parameters: z.record(z.string(), z.unknown()).default({}),
        reason: z
          .string()
          .min(1)
          .max(500)
          .default("Requested by a team member"),
      })
      .parse(req.body);
    const action = await operations.propose(
      {
        incidentId: incident.id,
        type: body.type,
        parameters: body.parameters,
        reason: body.reason,
        proposedBy: `user:${requireUser(req).userId}`,
      },
      principal(req, role),
    );
    return reply.code(201).send({ data: action });
  });
  const actionDetail = async (id: string) => {
    await operations.verifyPending();
    const action = (await ops.getAction(id))!;
    return {
      ...action,
      policyDecision: await ops.latestPolicyDecision(id),
      approval: await ops.getApproval(id),
      executions: await ops.listExecutions(id),
      recoveryVerification: await ops.getVerification(id),
    };
  };
  app.get("/api/actions/:id", async (req) => ({
    data: await actionDetail(
      (await actionCtx(req, idParam.parse(req.params).id)).action.id,
    ),
  }));
  const noteBody = z
    .object({ note: z.string().max(500).optional() })
    .default({});
  const approverRole = async (actionId: string) =>
    ((await ops.latestPolicyDecision(actionId)) ? "ADMIN" : "ADMIN") as Role;
  app.post("/api/actions/:id/approve", async (req) => {
    const { action } = await actionCtx(req, idParam.parse(req.params).id);
    const role = requireOrgRole(
      req,
      action.orgId!,
      await approverRole(action.id),
    );
    await operations.approve(
      action.id,
      principal(req, role),
      noteBody.parse(req.body ?? {}).note ?? null,
    );
    return { data: await actionDetail(action.id) };
  });
  app.post("/api/actions/:id/reject", async (req) => {
    const { action } = await actionCtx(req, idParam.parse(req.params).id);
    const role = requireOrgRole(
      req,
      action.orgId!,
      await approverRole(action.id),
    );
    await operations.reject(
      action.id,
      principal(req, role),
      noteBody.parse(req.body ?? {}).note ?? null,
    );
    return { data: await actionDetail(action.id) };
  });
  app.post("/api/actions/:id/execute", async (req) => {
    const { action, role } = await actionCtx(
      req,
      idParam.parse(req.params).id,
      "MEMBER",
    );
    if (ROLE_RANK[role] < ROLE_RANK.MEMBER)
      throw new HttpError(403, "forbidden");
    await operations.execute(action.id, principal(req, role));
    return { data: await actionDetail(action.id) };
  });

  // ---- notifications ---------------------------------------------------------------
  app.get("/api/notifications", async (req) => ({
    data: await platform.listNotifications([
      ...requireUser(req).memberships.keys(),
    ]),
  }));
  app.post("/api/notifications/:id/read", async (req) => {
    const { id } = idParam.parse(req.params);
    if (
      !(await platform.markNotificationRead(
        [...requireUser(req).memberships.keys()],
        id,
      ))
    )
      throw notFound();
    return { data: { id, read: true } };
  });

  app.get("/api/notifications/channels", (req) => {
    requireUser(req);
    const aiBase = config.AI_BASE_URL ?? config.INFERENCE_BASE_URL;
    const aiModel = config.AI_MODEL ?? config.INFERENCE_MODEL;
    const aiOn = Boolean(
      aiBase && (config.AI_API_KEY ?? config.INFERENCE_API_KEY) && aiModel,
    );
    return {
      data: {
        ...describeChannels(noEmailProvider),
        ai: aiOn
          ? {
              available: true,
              model: aiModel,
              provider: config.AI_PROVIDER ?? null,
              host: new URL(aiBase!).hostname,
            }
          : {
              available: false,
              reason:
                "No inference endpoint is configured; explanations are generated from the evidence by rules.",
            },
      },
    };
  });

  // ---- controlled tests (Chaos Lab) ----------------------------------------------------
  app.post("/api/sites/:id/chaos", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id, "ADMIN");
    if (!config.KORA_CHAOS_ENABLED)
      throw new HttpError(
        403,
        "chaos_disabled",
        "Controlled tests are disabled on this Kora.",
      );
    if (!CHAOS_PUBLISHERS.has(publisher.name))
      throw new HttpError(
        409,
        "chaos_unsupported",
        "Controlled tests only apply to sites served by a Kora host (the API or the Site Host).",
      );
    if (!site.publishedVersionId)
      throw new HttpError(409, "not_published", "Publish the site first.");
    const body = z
      .object({
        mode: z.enum(["http_500", "timeout"]),
        // Faults expire on their own; the host stops applying them after this.
        ttlSeconds: z.number().int().min(30).max(1800).default(600),
      })
      .parse(req.body);
    await ops.setFault(
      site.id,
      site.publishedVersionId,
      body.mode,
      requireUser(req).userId,
      body.ttlSeconds,
    );
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "chaos.started",
      objectType: "site",
      objectId: site.id,
      requestId: req.id,
      metadata: {
        mode: body.mode,
        versionId: site.publishedVersionId,
        ttlSeconds: body.ttlSeconds,
      },
    });
    return {
      data: {
        mode: body.mode,
        label: "Controlled test",
        versionId: site.publishedVersionId,
        expiresInSeconds: body.ttlSeconds,
      },
    };
  });
  app.delete("/api/sites/:id/chaos", async (req) => {
    const { site } = await siteFor(req, idParam.parse(req.params).id, "ADMIN");
    await ops.clearFault(site.id);
    await platform.audit({
      orgId: site.orgId,
      actorUserId: requireUser(req).userId,
      action: "chaos.cleared",
      objectType: "site",
      objectId: site.id,
      requestId: req.id,
    });
    return { data: { cleared: true } };
  });
}
