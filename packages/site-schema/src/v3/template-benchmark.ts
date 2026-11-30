import { composeDirections, type CreativeBrief } from "@kora/creative";
import { criticV3 } from "./critic.js";
import { planSiteV3 } from "./plan.js";
import {
  websiteTemplateSchema,
  type WebsiteTemplate,
} from "./template-contract.js";

type BenchmarkConfig = {
  id: string;
  industry: WebsiteTemplate["industry"];
  subIndustry: string;
  direction: string;
  grammarId: string;
  brief: CreativeBrief;
  tags: string[];
  features: WebsiteTemplate["supportedFeatures"];
  imageRoles: string[];
};

const industryBriefs = {
  bakery: {
    name: "Sample Hearth & Sugar",
    description:
      "Sample bakery offering celebration cakes, dessert boxes and event orders.",
    industry: "Bakery and cakes",
    goal: "sales",
    services: ["Celebration cakes", "Dessert boxes", "Event orders"],
    assets: {
      logo: true,
      photos: 6,
      testimonials: 0,
      prices: false,
      team: false,
    },
  },
  restaurant: {
    name: "Sample Common Table",
    description:
      "Sample neighbourhood restaurant serving seasonal plates for lunch and dinner.",
    industry: "Restaurant and cafe",
    goal: "bookings",
    services: ["Lunch", "Dinner", "Private dining"],
    assets: {
      logo: true,
      photos: 8,
      testimonials: 0,
      prices: false,
      team: false,
    },
  },
  catering: {
    name: "Sample Gathered Kitchen",
    description:
      "Sample catering studio preparing food for office lunches, celebrations and private events.",
    industry: "Catering and food delivery",
    goal: "leads",
    services: ["Office catering", "Celebration catering", "Private events"],
    assets: {
      logo: true,
      photos: 7,
      testimonials: 0,
      prices: false,
      team: false,
    },
  },
  hotel: {
    name: "Sample Stillwater House",
    description:
      "Sample independent guesthouse offering rooms and a quiet base for short stays.",
    industry: "Hotel and guesthouse",
    goal: "bookings",
    services: ["Guest rooms", "Short stays", "Group enquiries"],
    assets: {
      logo: true,
      photos: 10,
      testimonials: 0,
      prices: false,
      team: false,
    },
  },
  salon: {
    name: "Sample Form Hair Studio",
    description:
      "Sample beauty salon offering hair styling, treatments and appointment consultations.",
    industry: "Beauty salon",
    goal: "bookings",
    services: ["Hair styling", "Hair treatments", "Consultations"],
    assets: {
      logo: true,
      photos: 8,
      testimonials: 0,
      prices: false,
      team: true,
    },
  },
} satisfies Record<string, CreativeBrief>;

const rows = (
  industry: BenchmarkConfig["industry"],
  subIndustry: string,
  prefix: string,
  brief: CreativeBrief,
  directions: Array<[string, string, string[], string[]]>,
  features: BenchmarkConfig["features"],
): BenchmarkConfig[] =>
  directions.map(([suffix, grammarId, tags, imageRoles]) => ({
    id: `krev-${prefix}-${suffix}`,
    industry,
    subIndustry,
    direction: tags
      .map((tag) =>
        tag.replace(
          /(^|-)(\w)/g,
          (_, p, c: string) => `${p}${c.toUpperCase()}`,
        ),
      )
      .join(" · "),
    grammarId,
    brief: { ...brief, feel: tags.join(" ") },
    tags,
    features,
    imageRoles,
  }));

const CONFIGS: BenchmarkConfig[] = [
  ...rows(
    "bakery-cakes",
    "Celebration bakery",
    "bakery",
    industryBriefs.bakery,
    [
      [
        "oven-editorial",
        "sunday-table",
        ["warm", "editorial"],
        ["hero-cake", "product-grid", "detail"],
      ],
      [
        "confetti-poster",
        "neighbourhood-energy",
        ["bold", "playful"],
        ["hero-product", "occasion", "gallery"],
      ],
      [
        "patisserie-monograph",
        "gallery-monograph",
        ["luxury", "minimal"],
        ["hero-detail", "craft", "collection"],
      ],
      [
        "market-counter",
        "fresh-market",
        ["catalogue", "local"],
        ["assortment", "product", "packaging"],
      ],
    ],
    [
      "multi-page",
      "catalogue",
      "gallery",
      "whatsapp",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  ),
  ...rows(
    "restaurants-cafes",
    "Neighbourhood restaurant",
    "restaurant",
    industryBriefs.restaurant,
    [
      [
        "supper-club",
        "after-dark",
        ["cinematic", "evening"],
        ["hero-dish", "interior", "menu"],
      ],
      [
        "daily-board",
        "fresh-market",
        ["menu", "utility"],
        ["daily-special", "plate", "space"],
      ],
      [
        "quiet-table",
        "quiet-authority",
        ["refined", "editorial"],
        ["signature-dish", "dining-room", "detail"],
      ],
      [
        "street-energy",
        "neighbourhood-energy",
        ["energetic", "social"],
        ["hero-food", "people", "service"],
      ],
    ],
    [
      "multi-page",
      "menu",
      "gallery",
      "booking-request",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  ),
  ...rows(
    "catering-food-delivery",
    "Event catering",
    "catering",
    industryBriefs.catering,
    [
      [
        "occasion-led",
        "sunday-table",
        ["warm", "event-led"],
        ["event-table", "food", "service"],
      ],
      [
        "service-ledger",
        "precision-practice",
        ["structured", "professional"],
        ["service", "process", "delivery"],
      ],
      [
        "feast-collage",
        "handmade-modern",
        ["expressive", "collage"],
        ["food-collage", "preparation", "event"],
      ],
      [
        "delivery-signal",
        "signal-product",
        ["digital", "conversion"],
        ["package", "meal", "delivery"],
      ],
    ],
    [
      "multi-page",
      "catalogue",
      "gallery",
      "contact-form",
      "whatsapp",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  ),
  ...rows(
    "hotels-guesthouses",
    "Independent guesthouse",
    "hotel",
    industryBriefs.hotel,
    [
      [
        "grand-arrival",
        "grand-stay",
        ["heritage", "premium"],
        ["exterior", "room", "shared-space"],
      ],
      [
        "retreat-journal",
        "lush-retreat",
        ["retreat", "editorial"],
        ["landscape", "room", "detail"],
      ],
      [
        "city-guide",
        "neighbourhood-energy",
        ["urban", "guide-led"],
        ["neighbourhood", "room", "lobby"],
      ],
      [
        "quiet-key",
        "quiet-authority",
        ["minimal", "calm"],
        ["room", "architecture", "amenity"],
      ],
    ],
    [
      "multi-page",
      "gallery",
      "booking-request",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  ),
  ...rows(
    "beauty-salons",
    "Hair and beauty salon",
    "salon",
    industryBriefs.salon,
    [
      [
        "editorial-chair",
        "fashion-edit",
        ["fashion", "editorial"],
        ["finished-look", "stylist", "studio"],
      ],
      [
        "soft-ritual",
        "lush-retreat",
        ["soft", "wellness"],
        ["treatment", "texture", "space"],
      ],
      [
        "booking-first",
        "precision-practice",
        ["booking", "structured"],
        ["service", "consultation", "result"],
      ],
      [
        "studio-poster",
        "gallery-monograph",
        ["creative", "portfolio"],
        ["portfolio", "detail", "studio"],
      ],
    ],
    [
      "multi-page",
      "gallery",
      "booking-request",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  ),
];

const buildTemplate = (config: BenchmarkConfig): WebsiteTemplate => {
  const direction = composeDirections(config.brief, {
    grammarIds: [config.grammarId, config.grammarId, config.grammarId],
  })[0]!;
  const { spec } = planSiteV3(config.brief, direction);
  const pageStructure = spec.pages.map((page) => ({
    slug: page.slug,
    purpose: page.purpose,
    sectionTypes: page.sections.map((section) => section.type),
  }));
  const sectionDefinitions = [
    ...new Set(pageStructure.flatMap((page) => page.sectionTypes)),
  ];
  const blocking = criticV3(spec).filter((issue) => issue.severity === "block");
  if (blocking.length)
    throw new Error(
      `${config.id} has blocking design issues: ${blocking.map((issue) => issue.code).join(", ")}`,
    );
  return websiteTemplateSchema.parse({
    templateId: config.id,
    templateVersion: "1.0.0",
    status: "benchmark",
    industry: config.industry,
    subIndustry: config.subIndustry,
    designDirection: config.direction,
    layoutFamily: `${spec.design.genome.compositionMode}/${spec.design.genome.heroPhilosophy}`,
    summary: `${config.direction} website system for ${config.subIndustry.toLowerCase()}, built as an editable SiteSpec v3 project.`,
    tags: config.tags,
    pageStructure,
    sectionDefinitions,
    editableSlots: [
      {
        id: "business-name",
        path: "business.name",
        kind: "text",
        factKey: "business.name",
        required: true,
        aiEditable: false,
      },
      {
        id: "business-description",
        path: "business.description",
        kind: "rich-text",
        factKey: "business.description",
        required: true,
        aiEditable: true,
      },
      {
        id: "brand-logo",
        path: "business.logo",
        kind: "logo",
        factKey: "business.logo",
        required: false,
        aiEditable: false,
      },
      {
        id: "hero-copy",
        path: "pages.home.sections.hero",
        kind: "section",
        required: true,
        aiEditable: true,
      },
      {
        id: "offer-list",
        path: "pages.*.sections.offer.items",
        kind: "list",
        factKey: "business.services",
        required: true,
        aiEditable: true,
      },
      {
        id: "contact-path",
        path: "pages.*.sections.contact",
        kind: "section",
        factKey: "business.email",
        required: false,
        aiEditable: true,
      },
      {
        id: "media-slots",
        path: "pages.*.sections.*.media",
        kind: "image",
        factKey: "business.images",
        required: false,
        aiEditable: true,
      },
      {
        id: "primary-cta",
        path: "pages.*.sections.*.primaryCta",
        kind: "link",
        required: true,
        aiEditable: true,
      },
    ],
    designTokens: {
      genomeVersion: 1,
      paletteId: spec.design.colorwayId,
      typeVoice: spec.design.genome.typeVoice,
      spacingRhythm: spec.design.genome.spacingRhythm,
      signatureMotif: spec.design.genome.signatureMotif,
    },
    requiredBusinessFacts: ["business.name", "business.description"],
    optionalBusinessFacts: [
      "business.location",
      "business.phone",
      "business.whatsapp",
      "business.email",
      "business.hours",
      "business.logo",
      "business.services",
      "business.products",
      "business.prices",
      "business.images",
      "business.social",
    ],
    assetRequirements: {
      logo: "recommended",
      minimumImages: 3,
      preferredImageRoles: config.imageRoles,
      supportedLogoRatios: ["square", "landscape", "portrait"],
    },
    mediaRights: {
      ownerAssetsFirst: true,
      allowedSources: ["owner", "licensed-stock", "authorized-ai"],
      demoContent: "sample-only-remove-before-publish",
      attributionRequired: true,
    },
    responsiveRules: {
      breakpoints: [360, 768, 1280],
      mobileStrategy: spec.design.genome.mobileStrategy,
      navigationCollapses: true,
      imageFocalPointsRequired: true,
    },
    componentDependencies: sectionDefinitions.map(
      (section) => `site-v3/${section}`,
    ),
    supportedFeatures: config.features,
    aiAdaptationRules: {
      deterministicFactsFirst: true,
      preserveLayoutFamily: true,
      scopedSectionEdits: true,
      prohibitedClaims: [
        "invented testimonials",
        "invented prices",
        "invented credentials",
        "invented availability",
      ],
      copyTone: spec.brand.strategy.voice,
      imageStrategy:
        "Use approved owner media first, then licensed or explicitly authorized generated media with provenance.",
    },
    qualityCriteria: {
      minimumContrast: "WCAG-AA",
      requiredViewports: ["desktop", "tablet", "mobile"],
      maximumBlockingCriticIssues: 0,
      publishedParityRequired: true,
      factualValidationRequired: true,
    },
    previewAssets: [
      {
        viewport: "desktop",
        width: 1440,
        height: 1200,
        route: `/templates/${config.id}/preview`,
        generatedFromVersion: "1.0.0",
      },
      {
        viewport: "mobile",
        width: 390,
        height: 844,
        route: `/templates/${config.id}/preview`,
        generatedFromVersion: "1.0.0",
      },
    ],
    publishCompatibility: {
      siteSpec: 3,
      renderer: "site-host-v3",
      editableInPuck: true,
      immutablePublishedVersion: true,
    },
    migrationRules: {
      strategy: "copy-on-upgrade",
      preservePublishedVersions: true,
      minimumCompatibleVersion: "1.0.0",
    },
    licenseProvenance: {
      author: "Krevstudio",
      source: "first-party",
      commercialUse: true,
      assetLicensesVerified: true,
    },
    baseSpec: spec,
  });
};

/** Release B checkpoint: five industries × four executable first-party template directions. */
export const PREMIUM_TEMPLATE_BENCHMARK_20 = Object.freeze(
  CONFIGS.map(buildTemplate),
);

export function premiumTemplateById(
  templateId: string,
): WebsiteTemplate | undefined {
  return PREMIUM_TEMPLATE_BENCHMARK_20.find(
    (template) => template.templateId === templateId,
  );
}
