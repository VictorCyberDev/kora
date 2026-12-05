export const BUSINESS_OBJECTIVES = [
  "launch_business",
  "build_website",
  "create_brand",
  "improve_business",
  "create_campaign",
  "create_video",
  "start_selling",
  "grow_customers",
  "unknown",
] as const;
export type BusinessObjective = (typeof BUSINESS_OBJECTIVES)[number];

export interface BusinessPlanSignals {
  hasProfile: boolean;
  hasApprovedBrand: boolean;
  hasPublishedWebsite: boolean;
  hasContactPath: boolean;
}

export interface BusinessPlanStep {
  id: string;
  title: string;
  capability: string;
  status: "READY" | "BLOCKED" | "OWNER_REVIEW";
  approvalRequired: boolean;
}

export interface BusinessPlan {
  mode: "PLAN";
  objective: BusinessObjective;
  summary: string;
  route:
    | "today"
    | "templates"
    | "brand"
    | "presence"
    | "campaigns"
    | "create"
    | "build"
    | "customers";
  specialists: string[];
  missing: string[];
  steps: BusinessPlanStep[];
  cost: {
    status: "DETERMINISTIC_ONLY" | "REQUIRES_BUILD_ESTIMATE";
    amountMinor: number | null;
    currency: null;
    note: string;
    reservations: Array<{
      dimension: "VIDEO_RENDER" | "EXPORT";
      quantity: number;
      timing: "BEFORE_EXECUTION";
    }>;
  };
  externalActions: [];
  requiresApproval: true;
}

const normalized = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const includes = (text: string, words: string[]) =>
  words.some((word) => text.includes(word));

export function classifyBusinessObjective(raw: string): BusinessObjective {
  const text = normalized(raw);
  if (
    includes(text, [
      "launch my business",
      "start my business",
      "business launch",
    ])
  )
    return "launch_business";
  if (includes(text, ["website", "web site", "landing page"]))
    return "build_website";
  if (includes(text, ["logo", "brand", "identity"])) return "create_brand";
  if (includes(text, ["campaign", "promote", "marketing plan"]))
    return "create_campaign";
  if (includes(text, ["video", "motion", "reel", "advert"]))
    return "create_video";
  if (includes(text, ["sell", "store", "shop", "booking", "payment"]))
    return "start_selling";
  if (includes(text, ["customer", "grow", "lead", "enquir"]))
    return "grow_customers";
  if (includes(text, ["improve", "refresh", "redesign", "fix my business"]))
    return "improve_business";
  return "unknown";
}

const CONTRACT: Record<
  BusinessObjective,
  {
    route: BusinessPlan["route"];
    summary: string;
    specialists: string[];
    capabilities: string[];
  }
> = {
  launch_business: {
    route: "today",
    summary:
      "Establish the identity, website, customer path and launch assets in a controlled sequence.",
    specialists: [
      "Business Strategist",
      "Brand Strategist",
      "Website Architect",
    ],
    capabilities: ["Business DNA", "BrandOS", "Website Studio", "Launch Kit"],
  },
  build_website: {
    route: "templates",
    summary:
      "Choose a premium industry direction, personalize it with verified facts, edit and publish.",
    specialists: ["Website Architect", "Frontend Designer", "Copywriter"],
    capabilities: ["Template Gallery", "Website Studio", "Quality Engine"],
  },
  create_brand: {
    route: "brand",
    summary:
      "Develop distinct identity directions and approve one versioned BrandOS.",
    specialists: ["Brand Strategist", "Logo Designer", "Creative Director"],
    capabilities: ["Brand Studio", "Logo Studio", "BrandOS"],
  },
  improve_business: {
    route: "presence",
    summary:
      "Inspect current facts and activity, identify bounded improvements, then preserve approved work.",
    specialists: ["Business Strategist", "Conversion Optimization Agent"],
    capabilities: ["Business DNA", "Growth Advisor", "Quality Engine"],
  },
  create_campaign: {
    route: "campaigns",
    summary:
      "Turn one confirmed objective into coordinated editable campaign assets and measurement.",
    specialists: ["Campaign Strategist", "Creative Director", "Copywriter"],
    capabilities: ["Campaign Studio", "Graphics Studio", "Content Calendar"],
  },
  create_video: {
    route: "create",
    summary:
      "Plan scenes, reuse approved brand assets, render and validate a promotional MP4.",
    specialists: ["Motion Director", "Copywriter"],
    capabilities: ["Motion Studio", "Media Pipeline", "Quality Engine"],
  },
  start_selling: {
    route: "build",
    summary:
      "Set up a truthful catalogue and the appropriate enquiry, booking or verified payment path.",
    specialists: ["Commerce Agent", "Business Operations Agent"],
    capabilities: ["Catalogue", "Bookings", "Customer Hub", "Payments"],
  },
  grow_customers: {
    route: "customers",
    summary:
      "Use observed activity to prioritize follow-up, campaigns and conversion improvements.",
    specialists: ["Growth Advisor", "Marketing Agent"],
    capabilities: ["Customer Hub", "Growth Advisor", "Campaign Studio"],
  },
  unknown: {
    route: "today",
    summary:
      "Clarify the business outcome before Krevstudio selects tools or changes any project.",
    specialists: ["Business Strategist"],
    capabilities: ["Business DNA"],
  },
};

/** Plan Mode is deterministic, non-mutating and selects only the specialists needed for the objective. */
export function planBusinessObjective(
  request: string,
  signals: BusinessPlanSignals,
): BusinessPlan {
  const objective = classifyBusinessObjective(request);
  const contract = CONTRACT[objective];
  const missing: string[] = [];
  if (!signals.hasProfile) missing.push("Confirm the core business profile");
  if (
    !signals.hasApprovedBrand &&
    !["create_brand", "improve_business", "unknown"].includes(objective)
  )
    missing.push("Approve a BrandOS direction");
  if (
    !signals.hasPublishedWebsite &&
    ["grow_customers", "improve_business"].includes(objective)
  )
    missing.push("Publish or select the website to improve");
  if (objective === "grow_customers" && !signals.hasContactPath)
    missing.push("Add a measurable customer contact path");
  const steps: BusinessPlanStep[] = contract.capabilities.map(
    (capability, index) => ({
      id: `${objective}-${index + 1}`,
      title:
        index === 0
          ? "Review the authoritative business context"
          : index === contract.capabilities.length - 1
            ? "Validate the result and request owner approval"
            : `Prepare work in ${capability}`,
      capability,
      status:
        missing.length > 0 && index > 0
          ? "BLOCKED"
          : index === contract.capabilities.length - 1
            ? "OWNER_REVIEW"
            : "READY",
      approvalRequired: index === contract.capabilities.length - 1,
    }),
  );
  const reservations: BusinessPlan["cost"]["reservations"] =
    objective === "create_video"
      ? [
          {
            dimension: "VIDEO_RENDER",
            quantity: 1,
            timing: "BEFORE_EXECUTION",
          },
        ]
      : [];
  return {
    mode: "PLAN",
    objective,
    summary: contract.summary,
    route: contract.route,
    specialists: contract.specialists,
    missing,
    steps,
    cost: {
      status: "REQUIRES_BUILD_ESTIMATE",
      amountMinor: null,
      currency: null,
      note:
        reservations.length > 0
          ? "Plan Mode does not spend credits. Krevstudio reserves the listed quota atomically immediately before the relevant work executes."
          : "Plan Mode does not spend credits. Build estimates provider and media costs before execution.",
      reservations,
    },
    externalActions: [],
    requiresApproval: true,
  };
}
