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

const BENCHMARK_CONFIGS: BenchmarkConfig[] = [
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

type IndustryGroup = {
  industry: BenchmarkConfig["industry"];
  subIndustry: string;
  prefix: string;
  brief: CreativeBrief;
  directions: Array<[string, string, string[], string[]]>;
  features: BenchmarkConfig["features"];
};

const FULL_CATALOGUE_GROUPS: IndustryGroup[] = [
  {
    industry: "barbershops",
    subIndustry: "Modern barbershop",
    prefix: "barber",
    brief: {
      name: "Sample Northline Barber",
      description:
        "Sample barbershop offering haircuts, beard grooming and appointment bookings.",
      industry: "Barbershop",
      goal: "bookings",
      services: ["Haircuts", "Beard grooming", "Consultations"],
      assets: {
        logo: true,
        photos: 8,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "precision-grid",
        "precision-practice",
        ["precise", "booking"],
        ["cut", "barber", "detail"],
      ],
      [
        "street-poster",
        "neighbourhood-energy",
        ["bold", "street"],
        ["portrait", "shop", "result"],
      ],
      [
        "heritage-chair",
        "trade-solid",
        ["heritage", "craft"],
        ["chair", "tools", "service"],
      ],
      [
        "after-hours",
        "after-dark",
        ["dark", "premium"],
        ["night-interior", "portrait", "detail"],
      ],
    ],
    features: [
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
  },
  {
    industry: "skincare-beauty-products",
    subIndustry: "Skincare product brand",
    prefix: "skincare",
    brief: {
      name: "Sample Kindred Skin",
      description:
        "Sample skincare brand presenting cleansers, serums and daily care products.",
      industry: "Skincare and beauty products",
      goal: "sales",
      services: ["Cleansers", "Serums", "Daily care"],
      assets: {
        logo: true,
        photos: 10,
        testimonials: 0,
        prices: false,
        team: false,
      },
    },
    directions: [
      [
        "clinical-calm",
        "precision-practice",
        ["clinical", "calm"],
        ["product", "texture", "routine"],
      ],
      [
        "botanical-journal",
        "lush-retreat",
        ["botanical", "editorial"],
        ["ingredient", "product", "ritual"],
      ],
      [
        "shelf-signal",
        "signal-product",
        ["product", "digital"],
        ["packaging", "product-line", "detail"],
      ],
      [
        "beauty-monograph",
        "fashion-edit",
        ["luxury", "fashion"],
        ["campaign", "product", "texture"],
      ],
    ],
    features: [
      "multi-page",
      "catalogue",
      "gallery",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "fashion-clothing",
    subIndustry: "Independent fashion label",
    prefix: "fashion",
    brief: {
      name: "Sample Line & Loom",
      description:
        "Sample fashion label presenting seasonal collections and made-to-order clothing.",
      industry: "Fashion and clothing",
      goal: "sales",
      services: [
        "Seasonal collections",
        "Made-to-order clothing",
        "Style enquiries",
      ],
      assets: {
        logo: true,
        photos: 12,
        testimonials: 0,
        prices: false,
        team: false,
      },
    },
    directions: [
      [
        "runway-edit",
        "fashion-edit",
        ["editorial", "runway"],
        ["lookbook", "garment", "campaign"],
      ],
      [
        "atelier-notes",
        "handmade-modern",
        ["atelier", "craft"],
        ["process", "fabric", "finished-look"],
      ],
      [
        "collection-grid",
        "quiet-authority",
        ["catalogue", "modern"],
        ["collection", "product", "detail"],
      ],
      [
        "quiet-label",
        "gallery-monograph",
        ["minimal", "gallery"],
        ["portrait", "silhouette", "detail"],
      ],
    ],
    features: [
      "multi-page",
      "catalogue",
      "gallery",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "jewelry-accessories",
    subIndustry: "Jewelry and accessories studio",
    prefix: "jewelry",
    brief: {
      name: "Sample Arc & Stone",
      description:
        "Sample jewelry studio presenting rings, necklaces and custom accessory enquiries.",
      industry: "Jewelry and accessories",
      goal: "sales",
      services: ["Rings", "Necklaces", "Custom enquiries"],
      assets: {
        logo: true,
        photos: 10,
        testimonials: 0,
        prices: false,
        team: false,
      },
    },
    directions: [
      [
        "gem-monograph",
        "gallery-monograph",
        ["luxury", "minimal"],
        ["macro", "piece", "material"],
      ],
      [
        "atelier-ledger",
        "quiet-authority",
        ["refined", "heritage"],
        ["craft", "piece", "workbench"],
      ],
      [
        "object-gallery",
        "fashion-edit",
        ["editorial", "object"],
        ["campaign", "detail", "collection"],
      ],
      [
        "modern-case",
        "grand-stay",
        ["geometric", "catalogue"],
        ["product", "case", "detail"],
      ],
    ],
    features: [
      "multi-page",
      "catalogue",
      "gallery",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "retail-grocery",
    subIndustry: "Local retail and grocery",
    prefix: "retail",
    brief: {
      name: "Sample Market Common",
      description:
        "Sample local retailer presenting groceries, household goods and ordering enquiries.",
      industry: "Retail and grocery",
      goal: "sales",
      services: ["Groceries", "Household goods", "Order enquiries"],
      assets: {
        logo: true,
        photos: 9,
        testimonials: 0,
        prices: false,
        team: false,
      },
    },
    directions: [
      [
        "market-aisle",
        "fresh-market",
        ["local", "catalogue"],
        ["aisle", "produce", "basket"],
      ],
      [
        "weekly-board",
        "neighbourhood-energy",
        ["offer-led", "bold"],
        ["weekly-selection", "product", "store"],
      ],
      [
        "utility-shelf",
        "precision-practice",
        ["utility", "structured"],
        ["category", "product", "pickup"],
      ],
      [
        "community-store",
        "civic-warmth",
        ["community", "warm"],
        ["storefront", "people", "goods"],
      ],
    ],
    features: [
      "multi-page",
      "catalogue",
      "contact-form",
      "whatsapp",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "electronics-phone-stores",
    subIndustry: "Electronics and phone store",
    prefix: "electronics",
    brief: {
      name: "Sample Circuit House",
      description:
        "Sample electronics retailer presenting phones, accessories and product enquiries.",
      industry: "Electronics and phone store",
      goal: "sales",
      services: ["Phones", "Accessories", "Product enquiries"],
      assets: {
        logo: true,
        photos: 10,
        testimonials: 0,
        prices: false,
        team: false,
      },
    },
    directions: [
      [
        "device-signal",
        "signal-product",
        ["technology", "product"],
        ["device", "feature", "accessory"],
      ],
      [
        "spec-ledger",
        "precision-practice",
        ["technical", "comparison"],
        ["specification", "device", "detail"],
      ],
      [
        "launch-poster",
        "neighbourhood-energy",
        ["launch", "bold"],
        ["hero-device", "offer", "store"],
      ],
      [
        "dark-console",
        "after-dark",
        ["dark", "futurist"],
        ["device", "interface", "accessory"],
      ],
    ],
    features: [
      "multi-page",
      "catalogue",
      "contact-form",
      "whatsapp",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "real-estate",
    subIndustry: "Property agency",
    prefix: "realestate",
    brief: {
      name: "Sample Field & Key",
      description:
        "Sample property agency presenting homes, neighbourhoods and viewing enquiries.",
      industry: "Real estate",
      goal: "leads",
      services: ["Property listings", "Viewing enquiries", "Area guidance"],
      assets: {
        logo: true,
        photos: 12,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "property-editorial",
        "quiet-authority",
        ["editorial", "trusted"],
        ["property", "interior", "agent"],
      ],
      [
        "listing-grid",
        "precision-practice",
        ["listing", "structured"],
        ["exterior", "interior", "location"],
      ],
      [
        "architectural-film",
        "gallery-monograph",
        ["cinematic", "architecture"],
        ["facade", "space", "detail"],
      ],
      [
        "neighbourhood-guide",
        "civic-warmth",
        ["neighbourhood", "human"],
        ["street", "home", "community"],
      ],
    ],
    features: [
      "multi-page",
      "catalogue",
      "gallery",
      "contact-form",
      "booking-request",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "construction-architecture",
    subIndustry: "Architecture and construction practice",
    prefix: "architecture",
    brief: {
      name: "Sample Datum Works",
      description:
        "Sample architecture and construction practice presenting projects and consultation services.",
      industry: "Construction and architecture",
      goal: "leads",
      services: [
        "Architecture",
        "Construction planning",
        "Project consultations",
      ],
      assets: {
        logo: true,
        photos: 12,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "project-monograph",
        "gallery-monograph",
        ["monograph", "architectural"],
        ["project", "plan", "detail"],
      ],
      [
        "datum-grid",
        "precision-practice",
        ["technical", "grid"],
        ["drawing", "structure", "project"],
      ],
      [
        "material-journal",
        "handmade-modern",
        ["material", "craft"],
        ["material", "process", "site"],
      ],
      [
        "civic-studio",
        "civic-warmth",
        ["civic", "contextual"],
        ["building", "community", "team"],
      ],
    ],
    features: [
      "multi-page",
      "gallery",
      "contact-form",
      "booking-request",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "cleaning-home-services",
    subIndustry: "Cleaning and home services",
    prefix: "cleaning",
    brief: {
      name: "Sample Clear Home Co",
      description:
        "Sample home-services business offering household cleaning and service enquiries.",
      industry: "Cleaning and home services",
      goal: "leads",
      services: ["Home cleaning", "Deep cleaning", "Service enquiries"],
      assets: {
        logo: true,
        photos: 6,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "service-first",
        "trade-solid",
        ["reliable", "service"],
        ["team", "clean-space", "equipment"],
      ],
      [
        "fresh-home",
        "civic-warmth",
        ["fresh", "friendly"],
        ["home", "team", "result"],
      ],
      [
        "checklist-grid",
        "precision-practice",
        ["checklist", "structured"],
        ["process", "room", "equipment"],
      ],
      [
        "bright-poster",
        "neighbourhood-energy",
        ["bright", "local"],
        ["result", "home", "service"],
      ],
    ],
    features: [
      "multi-page",
      "contact-form",
      "booking-request",
      "whatsapp",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "repairs-technical-services",
    subIndustry: "Repairs and technical services",
    prefix: "repairs",
    brief: {
      name: "Sample Fixpoint Technical",
      description:
        "Sample technical service offering diagnostics, repairs and quote requests.",
      industry: "Repairs and technical services",
      goal: "calls",
      services: ["Diagnostics", "Repairs", "Quote requests"],
      assets: {
        logo: true,
        photos: 7,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "diagnostic-console",
        "precision-practice",
        ["technical", "diagnostic"],
        ["equipment", "repair", "technician"],
      ],
      [
        "trade-callout",
        "trade-solid",
        ["solid", "call-first"],
        ["technician", "tool", "result"],
      ],
      [
        "repair-poster",
        "neighbourhood-energy",
        ["local", "bold"],
        ["device", "service", "shop"],
      ],
      [
        "workbench-journal",
        "handmade-modern",
        ["craft", "workbench"],
        ["detail", "process", "tool"],
      ],
    ],
    features: [
      "multi-page",
      "contact-form",
      "whatsapp",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "consulting-professional-services",
    subIndustry: "Consulting practice",
    prefix: "consulting",
    brief: {
      name: "Sample Northfield Advisory",
      description:
        "Sample consulting practice presenting advisory services and consultation enquiries.",
      industry: "Consulting and professional services",
      goal: "leads",
      services: ["Strategy advisory", "Operations consulting", "Consultations"],
      assets: {
        logo: true,
        photos: 5,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "advisory-editorial",
        "quiet-authority",
        ["editorial", "authoritative"],
        ["team", "workshop", "document"],
      ],
      [
        "framework-grid",
        "precision-practice",
        ["framework", "structured"],
        ["diagram", "session", "team"],
      ],
      [
        "point-of-view",
        "gallery-monograph",
        ["thought-leadership", "minimal"],
        ["portrait", "writing", "meeting"],
      ],
      [
        "human-practice",
        "civic-warmth",
        ["human", "approachable"],
        ["conversation", "team", "work"],
      ],
    ],
    features: [
      "multi-page",
      "contact-form",
      "booking-request",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "legal-accounting",
    subIndustry: "Legal and accounting firm",
    prefix: "legal",
    brief: {
      name: "Sample Hartwell Partners",
      description:
        "Sample professional firm presenting legal and accounting services and consultation enquiries.",
      industry: "Legal and accounting firm",
      goal: "leads",
      services: ["Business advisory", "Compliance support", "Consultations"],
      assets: {
        logo: true,
        photos: 4,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "chambers-editorial",
        "quiet-authority",
        ["restrained", "editorial"],
        ["office", "team", "document"],
      ],
      [
        "practice-index",
        "precision-practice",
        ["precise", "practice-led"],
        ["consultation", "document", "team"],
      ],
      [
        "heritage-rule",
        "grand-stay",
        ["heritage", "formal"],
        ["architecture", "library", "meeting"],
      ],
      [
        "clear-counsel",
        "trade-solid",
        ["clear", "approachable"],
        ["conversation", "team", "workspace"],
      ],
    ],
    features: [
      "multi-page",
      "contact-form",
      "booking-request",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "creative-marketing-agencies",
    subIndustry: "Creative and marketing agency",
    prefix: "agency",
    brief: {
      name: "Sample Offset Studio",
      description:
        "Sample creative agency presenting brand, campaign and digital project services.",
      industry: "Creative and marketing agency",
      goal: "show-work",
      services: ["Brand strategy", "Campaign design", "Digital experiences"],
      assets: {
        logo: true,
        photos: 12,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "case-study-reel",
        "gallery-monograph",
        ["portfolio", "monograph"],
        ["case-study", "campaign", "team"],
      ],
      [
        "idea-poster",
        "neighbourhood-energy",
        ["poster", "expressive"],
        ["campaign", "type", "process"],
      ],
      [
        "system-studio",
        "signal-product",
        ["system", "digital"],
        ["interface", "identity", "work"],
      ],
      [
        "craft-office",
        "handmade-modern",
        ["craft", "studio"],
        ["process", "workspace", "detail"],
      ],
    ],
    features: [
      "multi-page",
      "gallery",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "photography-videography",
    subIndustry: "Photography and video studio",
    prefix: "photo",
    brief: {
      name: "Sample Frame District",
      description:
        "Sample photography and video studio presenting portfolios and booking enquiries.",
      industry: "Photography and videography",
      goal: "show-work",
      services: ["Photography", "Video production", "Booking enquiries"],
      assets: {
        logo: true,
        photos: 16,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "full-frame",
        "gallery-monograph",
        ["cinematic", "portfolio"],
        ["hero-image", "series", "portrait"],
      ],
      [
        "contact-sheet",
        "precision-practice",
        ["contact-sheet", "grid"],
        ["project", "frame", "detail"],
      ],
      [
        "director-cut",
        "after-dark",
        ["film", "dark"],
        ["scene", "behind-scenes", "frame"],
      ],
      [
        "story-journal",
        "handmade-modern",
        ["story", "editorial"],
        ["story", "people", "process"],
      ],
    ],
    features: [
      "multi-page",
      "gallery",
      "contact-form",
      "booking-request",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "events-weddings",
    subIndustry: "Events and wedding studio",
    prefix: "events",
    brief: {
      name: "Sample Vow & Venue",
      description:
        "Sample event studio presenting wedding planning and celebration services.",
      industry: "Events and wedding services",
      goal: "leads",
      services: ["Wedding planning", "Event styling", "Consultations"],
      assets: {
        logo: true,
        photos: 14,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "ceremony-editorial",
        "fashion-edit",
        ["romantic", "editorial"],
        ["ceremony", "detail", "couple"],
      ],
      [
        "celebration-collage",
        "sunday-table",
        ["celebration", "collage"],
        ["event", "detail", "people"],
      ],
      [
        "planning-ledger",
        "precision-practice",
        ["planning", "structured"],
        ["timeline", "venue", "team"],
      ],
      [
        "evening-reveal",
        "after-dark",
        ["evening", "cinematic"],
        ["reception", "lighting", "detail"],
      ],
    ],
    features: [
      "multi-page",
      "gallery",
      "contact-form",
      "booking-request",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "fitness-wellness",
    subIndustry: "Fitness and wellness studio",
    prefix: "fitness",
    brief: {
      name: "Sample Grounded Motion",
      description:
        "Sample fitness and wellness studio presenting classes and membership enquiries.",
      industry: "Fitness and wellness",
      goal: "bookings",
      services: ["Group classes", "Personal sessions", "Membership enquiries"],
      assets: {
        logo: true,
        photos: 10,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "movement-poster",
        "neighbourhood-energy",
        ["movement", "bold"],
        ["class", "movement", "coach"],
      ],
      [
        "wellness-retreat",
        "lush-retreat",
        ["calm", "wellness"],
        ["practice", "space", "detail"],
      ],
      [
        "training-plan",
        "precision-practice",
        ["performance", "structured"],
        ["exercise", "coach", "equipment"],
      ],
      [
        "community-club",
        "civic-warmth",
        ["community", "friendly"],
        ["group", "class", "studio"],
      ],
    ],
    features: [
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
  },
  {
    industry: "education-tutoring",
    subIndustry: "Education and tutoring service",
    prefix: "education",
    brief: {
      name: "Sample Open Desk Learning",
      description:
        "Sample tutoring service presenting programmes, subjects and learner enquiries.",
      industry: "Education and tutoring",
      goal: "leads",
      services: ["Subject tutoring", "Study programmes", "Learner enquiries"],
      assets: {
        logo: true,
        photos: 7,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "lesson-board",
        "play-school",
        ["friendly", "learning"],
        ["lesson", "learner", "material"],
      ],
      [
        "programme-index",
        "precision-practice",
        ["programme", "structured"],
        ["class", "material", "tutor"],
      ],
      [
        "curious-journal",
        "handmade-modern",
        ["curious", "editorial"],
        ["learning", "project", "book"],
      ],
      [
        "campus-community",
        "civic-warmth",
        ["community", "trust"],
        ["students", "tutor", "space"],
      ],
    ],
    features: [
      "multi-page",
      "contact-form",
      "booking-request",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "clinics-health-professionals",
    subIndustry: "Health professional practice",
    prefix: "clinic",
    brief: {
      name: "Sample Clearpath Practice",
      description:
        "Sample health practice presenting professional services and appointment requests without unsupported claims.",
      industry: "Clinic and health professional",
      goal: "bookings",
      services: [
        "Consultations",
        "Professional services",
        "Appointment requests",
      ],
      assets: {
        logo: true,
        photos: 5,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "care-first",
        "civic-warmth",
        ["care", "clear"],
        ["consultation", "space", "team"],
      ],
      [
        "clinical-index",
        "precision-practice",
        ["clinical", "structured"],
        ["service", "professional", "space"],
      ],
      [
        "quiet-practice",
        "quiet-authority",
        ["quiet", "trusted"],
        ["consultation", "detail", "office"],
      ],
      [
        "wellbeing-journal",
        "lush-retreat",
        ["wellbeing", "calm"],
        ["environment", "conversation", "detail"],
      ],
    ],
    features: [
      "multi-page",
      "contact-form",
      "booking-request",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "saas-technology",
    subIndustry: "SaaS and technology product",
    prefix: "saas",
    brief: {
      name: "Sample Relay Cloud",
      description:
        "Sample software product presenting workflow features and product-demo enquiries.",
      industry: "SaaS and technology startup",
      goal: "leads",
      services: ["Workflow tools", "Team collaboration", "Product demos"],
      assets: {
        logo: true,
        photos: 8,
        testimonials: 0,
        prices: false,
        team: true,
      },
    },
    directions: [
      [
        "product-signal",
        "signal-product",
        ["product", "conversion"],
        ["interface", "workflow", "feature"],
      ],
      [
        "technical-system",
        "precision-practice",
        ["technical", "system"],
        ["diagram", "interface", "team"],
      ],
      [
        "launch-field",
        "neighbourhood-energy",
        ["launch", "bold"],
        ["product", "team", "interface"],
      ],
      [
        "future-console",
        "after-dark",
        ["dark", "futurist"],
        ["interface", "data", "workflow"],
      ],
    ],
    features: [
      "multi-page",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
  {
    industry: "creators-personal-brands",
    subIndustry: "Creator and personal brand",
    prefix: "creator",
    brief: {
      name: "Sample Avery North",
      description:
        "Sample creator portfolio presenting work, collaborations and audience contact paths.",
      industry: "Creator and personal brand",
      goal: "show-work",
      services: ["Creative work", "Collaborations", "Speaking enquiries"],
      assets: {
        logo: true,
        photos: 12,
        testimonials: 0,
        prices: false,
        team: false,
      },
    },
    directions: [
      [
        "creator-monograph",
        "sunday-table",
        ["personal", "monograph"],
        ["portrait", "project", "story"],
      ],
      [
        "feed-poster",
        "neighbourhood-energy",
        ["social", "bold"],
        ["portrait", "content", "collaboration"],
      ],
      [
        "editorial-profile",
        "fashion-edit",
        ["editorial", "profile"],
        ["portrait", "feature", "work"],
      ],
      [
        "maker-notebook",
        "play-school",
        ["maker", "journal"],
        ["process", "project", "workspace"],
      ],
    ],
    features: [
      "multi-page",
      "gallery",
      "contact-form",
      "seo",
      "brand-preview",
      "ai-personalization",
      "scoped-ai-edit",
      "publish",
    ],
  },
];

const CONFIGS: BenchmarkConfig[] = [
  ...BENCHMARK_CONFIGS,
  ...FULL_CATALOGUE_GROUPS.flatMap((group) =>
    rows(
      group.industry,
      group.subIndustry,
      group.prefix,
      group.brief,
      group.directions,
      group.features,
    ),
  ),
];
const BENCHMARK_IDS = new Set(BENCHMARK_CONFIGS.map((config) => config.id));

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
    status: BENCHMARK_IDS.has(config.id) ? "benchmark" : "active",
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
    creativeStyleContract: {
      contractId: `launch-kit:${config.id}@1.0.0`,
      brandSource: "approved-brand-os",
      paletteSource: "approved-brand-os",
      composition: spec.design.genome.compositionMode,
      typeVoice: spec.design.genome.typeVoice,
      signatureMotif: spec.design.genome.signatureMotif,
      imageTreatment: spec.design.genome.imageCrop,
      motion: {
        intensity: spec.design.genome.motionIntensity,
        character: spec.design.genome.motionCharacter,
        transitionFamily:
          spec.design.genome.motionCharacter === "fade"
            ? "fade"
            : spec.design.genome.motionCharacter === "snap"
              ? "cut"
              : spec.design.genome.motionCharacter === "float"
                ? "zoom"
                : spec.design.genome.motionCharacter === "draw"
                  ? "wipe"
                  : "slide",
        safeArea: "platform-aware",
      },
      assetPatterns: [
        {
          assetType: "social-profile",
          compositionRole: "recognition-first brand crop",
          editable: true,
        },
        {
          assetType: "flyer",
          compositionRole: "offer hierarchy with one primary action",
          editable: true,
        },
        {
          assetType: "poster",
          compositionRole: "headline-led vertical statement",
          editable: true,
        },
        {
          assetType: "instagram-post",
          compositionRole: "square campaign key visual",
          editable: true,
        },
        {
          assetType: "carousel",
          compositionRole: "sequenced story and action cards",
          editable: true,
        },
        {
          assetType: "motion-scenes",
          compositionRole: "opening, proof, offer and closing scenes",
          editable: true,
        },
        {
          assetType: "campaign-graphics",
          compositionRole: "coordinated channel adaptations",
          editable: true,
        },
        {
          assetType: "cta-layout",
          compositionRole: "conversion-focused closing composition",
          editable: true,
        },
        {
          assetType: "email-branding",
          compositionRole: "header, content and action system",
          editable: true,
        },
        {
          assetType: "product-service-card",
          compositionRole: "repeatable catalogue module",
          editable: true,
        },
      ],
    },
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

/** Release B catalogue: 25 industries × four executable first-party template directions. */
export const PREMIUM_TEMPLATES_100 = Object.freeze(CONFIGS.map(buildTemplate));

/** The first five industries remain the locked visual/engineering benchmark cohort. */
export const PREMIUM_TEMPLATE_BENCHMARK_20 = Object.freeze(
  PREMIUM_TEMPLATES_100.filter((template) => template.status === "benchmark"),
);

export type TemplateAcceptanceStatus =
  | "verified"
  | "implemented-not-verified"
  | "not-started"
  | "externally-blocked";
export type TemplateAcceptanceCriterion = {
  status: TemplateAcceptanceStatus;
  evidence: string;
};

/**
 * Criterion-level Release B ledger. A status is never promoted merely because
 * the manifest declares a capability: verified entries correspond to an
 * executable schema/renderer test. Browser criteria cite the full catalogue
 * matrix; human aesthetic review and publication evidence remain separate.
 */
export const PREMIUM_TEMPLATE_ACCEPTANCE_100 = Object.freeze(
  PREMIUM_TEMPLATES_100.map((template) => ({
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    industry: template.industry,
    direction: template.designDirection,
    criteria: {
      manifestValidation: {
        status: "verified",
        evidence: "template-benchmark:websiteTemplateSchema",
      },
      componentAvailability: {
        status: "verified",
        evidence: "template-benchmark:renderSiteV3",
      },
      correctRendering: {
        status: "verified",
        evidence: "template-benchmark:lintArtifact",
      },
      desktopResponsiveness: {
        status: "verified",
        evidence:
          "template-catalogue-acceptance:100 desktop renders and screenshots",
      },
      tabletResponsiveness: {
        status: "verified",
        evidence:
          "template-catalogue-acceptance:100 tablet renders with zero horizontal/headline overflow",
      },
      mobileResponsiveness: {
        status: "verified",
        evidence:
          "template-catalogue-acceptance:100 mobile renders and screenshots with touch-target checks",
      },
      typographyFitting: {
        status: "verified",
        evidence:
          "template-catalogue-acceptance:300 rendered headline-fit and overflow checks",
      },
      imageFitting: {
        status: "implemented-not-verified",
        evidence:
          "focal-point and crop contracts; per-template visual review pending",
      },
      ctaValidity: {
        status: "verified",
        evidence: "SiteSpec v3 safeHref and section-link refinement",
      },
      accessibility: {
        status: "verified",
        evidence:
          "template-catalogue-acceptance:300 WCAG A/AA scans with no serious or critical violations; human audit remains a release gate",
      },
      brandOsApplication: {
        status: "verified",
        evidence: "template-benchmark:personalizes every design",
      },
      aiTextReplacement: {
        status: "verified",
        evidence: "template-benchmark:contrasting identity replacement",
      },
      aiImageReplacement: {
        status: "implemented-not-verified",
        evidence:
          "owner-media-first planner integrated; 100-template visual pass pending",
      },
      scopedAiEditing: {
        status: "verified",
        evidence:
          "template-benchmark:structured section edit is isolated across all 100 designs",
      },
      saveAndReopen: {
        status: "implemented-not-verified",
        evidence:
          "immutable version store integrated; exact-head browser gate pending",
      },
      undoRestore: {
        status: "implemented-not-verified",
        evidence: "version restoration integrated; per-template matrix pending",
      },
      publishedRenderParity: {
        status: "implemented-not-verified",
        evidence:
          "preview and Site Host share renderer; 100-template publication pass pending",
      },
      seoMetadata: {
        status: "verified",
        evidence: "SiteSpec v3 SEO schema and renderer",
      },
      factualClaims: {
        status: "verified",
        evidence:
          "template-benchmark:criticV3 zero blockers and no sample leakage",
      },
      assetLicensing: {
        status: "verified",
        evidence: "first-party template provenance and media-rights contract",
      },
    } satisfies Record<string, TemplateAcceptanceCriterion>,
  })),
);

export function premiumTemplateById(
  templateId: string,
): WebsiteTemplate | undefined {
  return PREMIUM_TEMPLATES_100.find(
    (template) => template.templateId === templateId,
  );
}
