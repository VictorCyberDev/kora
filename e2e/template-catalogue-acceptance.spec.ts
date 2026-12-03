import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { observeRenderedScreenshot } from "./visual-observe";

/**
 * Full Release B browser matrix. This deliberately renders the executable
 * catalogue through the same SiteSpec v3 renderer used by Site Host; it does
 * not inspect manifest metadata or gallery-card mockups.
 */
const root = resolve(__dirname, "..");
const mediaDir = join(root, "packages/site-media/files");
const fontDir = join(root, "packages/site-fonts/files");
const outputDir = join(root, "test-results/template-catalogue-acceptance");
const mime: Record<string, string> = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
};

type RenderedTemplate = {
  templateId: string;
  industry: string;
  direction: string;
  files: Record<string, string>;
};

let server: Server;
let origin = "";
let templates: RenderedTemplate[] = [];

const INDUSTRY_BRIEFS: Record<
  string,
  {
    name: string;
    description: string;
    goal: "calls" | "bookings" | "leads" | "sales" | "visits" | "show-work";
    services: string[];
  }
> = {
  "bakery-cakes": {
    name: "Meridian Bakes",
    description:
      "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
    goal: "sales",
    services: ["Celebration cakes", "Dessert boxes"],
  },
  "restaurants-cafes": {
    name: "Palm Table",
    description:
      "Palm Table serves neighbourhood meals and freshly prepared drinks for dine-in guests.",
    goal: "bookings",
    services: ["Lunch and dinner", "Table reservations"],
  },
  "catering-food-delivery": {
    name: "Gather & Serve",
    description:
      "Gather & Serve prepares event catering and delivered meal packages for local customers.",
    goal: "leads",
    services: ["Event catering", "Meal delivery"],
  },
  "hotels-guesthouses": {
    name: "Quiet Key House",
    description:
      "Quiet Key House offers guest rooms and short stays for business and leisure travellers.",
    goal: "bookings",
    services: ["Guest rooms", "Short stays"],
  },
  "beauty-salons": {
    name: "Luma Beauty Room",
    description:
      "Luma Beauty Room provides hair styling and beauty appointments for local clients.",
    goal: "bookings",
    services: ["Hair styling", "Beauty appointments"],
  },
  barbershops: {
    name: "Northline Barber",
    description:
      "Northline Barber provides haircuts and beard grooming by appointment and walk-in.",
    goal: "bookings",
    services: ["Haircuts", "Beard grooming"],
  },
  "skincare-beauty-products": {
    name: "Serein Skin",
    description:
      "Serein Skin sells everyday skincare products through direct customer orders.",
    goal: "sales",
    services: ["Face care", "Body care"],
  },
  "fashion-clothing": {
    name: "Ifeoma Label",
    description:
      "Ifeoma Label creates contemporary clothing collections and accepts customer orders.",
    goal: "sales",
    services: ["Ready-to-wear", "Made-to-order clothing"],
  },
  "jewelry-accessories": {
    name: "Aster Objects",
    description:
      "Aster Objects designs jewelry and accessories for gifting and personal collections.",
    goal: "sales",
    services: ["Jewelry", "Accessories"],
  },
  "retail-grocery": {
    name: "Good Basket Market",
    description:
      "Good Basket Market supplies groceries and household essentials to nearby customers.",
    goal: "visits",
    services: ["Groceries", "Household essentials"],
  },
  "electronics-phone-stores": {
    name: "Circuit Corner",
    description:
      "Circuit Corner sells phones and consumer electronics with customer enquiry support.",
    goal: "sales",
    services: ["Mobile phones", "Electronics"],
  },
  "real-estate": {
    name: "Harbour Property",
    description:
      "Harbour Property helps customers enquire about available homes and commercial spaces.",
    goal: "leads",
    services: ["Residential property", "Commercial property"],
  },
  "construction-architecture": {
    name: "Fieldwork Studio",
    description:
      "Fieldwork Studio provides architecture and construction planning for client projects.",
    goal: "leads",
    services: ["Architecture", "Construction planning"],
  },
  "cleaning-home-services": {
    name: "Clear Day Services",
    description:
      "Clear Day Services provides home and office cleaning for scheduled customer visits.",
    goal: "bookings",
    services: ["Home cleaning", "Office cleaning"],
  },
  "repairs-technical-services": {
    name: "Reliable Fix Works",
    description:
      "Reliable Fix Works provides repair and technical support for customer equipment.",
    goal: "calls",
    services: ["Equipment repair", "Technical support"],
  },
  "consulting-professional-services": {
    name: "Northstar Advisory",
    description:
      "Northstar Advisory provides business planning and operational consulting engagements.",
    goal: "leads",
    services: ["Business planning", "Operations consulting"],
  },
  "legal-accounting": {
    name: "Adeniyi Practice",
    description:
      "Adeniyi Practice provides legal and accounting support for businesses and individuals.",
    goal: "leads",
    services: ["Legal support", "Accounting support"],
  },
  "creative-marketing-agencies": {
    name: "Common Thread Studio",
    description:
      "Common Thread Studio creates brand and marketing work for growing businesses.",
    goal: "show-work",
    services: ["Brand design", "Marketing creative"],
  },
  "photography-videography": {
    name: "Still & Motion Co",
    description:
      "Still & Motion Co creates photography and video for people, products and events.",
    goal: "show-work",
    services: ["Photography", "Videography"],
  },
  "events-weddings": {
    name: "Gathered Moments",
    description:
      "Gathered Moments plans weddings and private events for customers and their guests.",
    goal: "leads",
    services: ["Wedding planning", "Event coordination"],
  },
  "fitness-wellness": {
    name: "Form House",
    description:
      "Form House provides guided fitness classes and personal wellness sessions.",
    goal: "bookings",
    services: ["Fitness classes", "Wellness sessions"],
  },
  "education-tutoring": {
    name: "Bright Path Learning",
    description:
      "Bright Path Learning provides tutoring and study support for students.",
    goal: "bookings",
    services: ["Subject tutoring", "Study support"],
  },
  "clinics-health-professionals": {
    name: "Kindred Health Practice",
    description:
      "Kindred Health Practice provides scheduled consultations with health professionals.",
    goal: "bookings",
    services: ["Consultations", "Follow-up appointments"],
  },
  "saas-technology": {
    name: "Relay Systems",
    description:
      "Relay Systems provides workflow software for small business teams.",
    goal: "leads",
    services: ["Workflow software", "Product support"],
  },
  "creators-personal-brands": {
    name: "Amara Creates",
    description:
      "Amara Creates publishes original work and collaborates with selected partners.",
    goal: "show-work",
    services: ["Original content", "Brand collaborations"],
  },
};

test.beforeAll(async () => {
  const requireCompiled = createRequire(__filename);
  const schema = requireCompiled(
    join(root, "packages/site-schema/dist/src/index.js"),
  ) as typeof import("../packages/site-schema/src/index.js");

  templates = schema.PREMIUM_TEMPLATES_100.map((template) => {
    const brief = INDUSTRY_BRIEFS[template.industry];
    if (!brief)
      throw new Error(`Missing acceptance brief for ${template.industry}`);
    const spec = schema.personalizeWebsiteTemplate(template, {
      ...brief,
      industry: template.subIndustry,
      whatsapp: "+2348012345678",
    });
    return {
      templateId: template.templateId,
      industry: template.industry,
      direction: template.designDirection,
      files: schema.renderSiteV3(spec, {
        formEndpoint: "https://forms.example.test/submit",
      }),
    };
  });

  server = createServer((req, res) => {
    const pathname = decodeURIComponent((req.url ?? "/").split("?")[0]!);
    for (const [prefix, dir, contentType] of [
      ["/_kora/media/", mediaDir, "image/webp"],
      ["/_kora/fonts/", fontDir, "font/woff2"],
    ] as const) {
      if (!pathname.startsWith(prefix)) continue;
      const filename = pathname.slice(prefix.length);
      if (!/^[a-z0-9._-]+$/.test(filename)) {
        res.writeHead(400).end();
        return;
      }
      const file = join(dir, filename);
      if (existsSync(file)) {
        res
          .writeHead(200, { "content-type": contentType })
          .end(readFileSync(file));
        return;
      }
    }

    const match = /^\/([a-z0-9-]+)\/(.*)$/.exec(pathname);
    const template = templates.find((item) => item.templateId === match?.[1]);
    const requested = !match?.[2]
      ? "index.html"
      : match[2].endsWith("/")
        ? `${match[2]}index.html`
        : match[2];
    const body = template?.files[requested ?? ""];
    if (body === undefined) {
      res.writeHead(404).end("missing");
      return;
    }
    res
      .writeHead(200, {
        "content-type": mime[extname(requested)] ?? "text/plain",
      })
      .end(body);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

test.afterAll(async () => {
  if (server) await new Promise<void>((done) => server.close(() => done()));
});

test("all 100 templates pass desktop, tablet, mobile and automated accessibility acceptance", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  mkdirSync(outputDir, { recursive: true });
  expect(templates).toHaveLength(100);

  const report: Array<{
    templateId: string;
    industry: string;
    direction: string;
    viewport: string;
    observation: Awaited<ReturnType<typeof observeRenderedScreenshot>>;
    accessibilityViolations: number;
    screenshot?: string;
  }> = [];

  for (const [viewport, width, height] of [
    ["desktop", 1440, 900],
    ["tablet", 768, 1024],
    ["mobile", 390, 844],
  ] as const) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();

    for (const template of templates) {
      const response = await page.goto(`${origin}/${template.templateId}/`, {
        waitUntil: "domcontentloaded",
      });
      expect(response?.status(), template.templateId).toBe(200);
      await expect(page.locator("main"), template.templateId).toBeVisible();
      await expect(page.locator("h1"), template.templateId).toHaveCount(1);

      const observation = await observeRenderedScreenshot(
        page,
        "home",
        viewport,
      );
      expect(observation.horizontalOverflowPx, template.templateId).toBe(0);
      expect(observation.headlineOverflowPx, template.templateId).toBe(0);
      expect(observation.brokenImageCount, template.templateId).toBe(0);
      expect(observation.missingImageAlt, template.templateId).toBe(0);
      expect(observation.linksWithoutNames, template.templateId).toBe(0);
      expect(observation.contactActionVisible, template.templateId).toBe(true);
      if (viewport === "mobile")
        expect(observation.undersizedTouchTargets, template.templateId).toBe(0);

      const accessibility = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const blocking = accessibility.violations.filter(
        (violation) =>
          violation.impact === "critical" || violation.impact === "serious",
      );
      expect(blocking, template.templateId).toEqual([]);

      let screenshot: string | undefined;
      if (viewport !== "tablet") {
        screenshot = `${template.templateId}-${viewport}.png`;
        await page.screenshot({
          path: join(outputDir, screenshot),
          animations: "disabled",
          fullPage: false,
        });
      }
      report.push({
        templateId: template.templateId,
        industry: template.industry,
        direction: template.direction,
        viewport,
        observation,
        accessibilityViolations: blocking.length,
        ...(screenshot ? { screenshot } : {}),
      });
    }
    await context.close();
  }

  expect(report).toHaveLength(300);
  expect(new Set(report.map((entry) => entry.templateId)).size).toBe(100);
  writeFileSync(
    join(outputDir, "acceptance.json"),
    JSON.stringify(
      {
        renderer: "site-host-v3",
        templateCount: 100,
        evidenceScope: "industry-coherent-browser-acceptance",
        benchmarkIdentity: "25 factual representative business briefs",
        aestheticReview: false,
        disclaimer:
          "Automated rendering evidence is not human premium-design acceptance. Contrasting-name and content-quantity stress remains covered by the template-benchmark unit matrix.",
        viewports: ["desktop", "tablet", "mobile"],
        checks: [
          "render",
          "overflow",
          "headline-fit",
          "image-load",
          "image-alt",
          "link-name",
          "contact-action",
          "mobile-touch-target",
          "wcag-critical-serious",
        ],
        records: report,
      },
      null,
      2,
    ),
  );
});
