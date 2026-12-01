export type BusinessStageId =
  | "new-business"
  | "brand-established"
  | "website-published"
  | "ready-for-customers"
  | "growing-business";

export interface BusinessStageSignals {
  hasApprovedBrand: boolean;
  hasPublishedWebsite: boolean;
  hasContactPath: boolean;
  customerTotal: number;
}

export interface BusinessStage {
  id: BusinessStageId;
  step: 1 | 2 | 3 | 4 | 5;
  label: string;
  headline: string;
  detail: string;
  action: "brand" | "templates" | "website" | "customers" | "growth";
  actionLabel: string;
}

const STAGES: Record<BusinessStageId, BusinessStage> = {
  "new-business": {
    id: "new-business",
    step: 1,
    label: "New business",
    headline: "Establish the identity customers will remember.",
    detail:
      "Approve your logo, colours, type and voice once. Krevstudio will carry them into every website and campaign.",
    action: "brand",
    actionLabel: "Build my BrandOS",
  },
  "brand-established": {
    id: "brand-established",
    step: 2,
    label: "Brand established",
    headline: "Your identity is ready for a premium website.",
    detail:
      "Preview the template library with your approved brand, then choose Quick Start, AI Guided or Expert Edit.",
    action: "templates",
    actionLabel: "Preview templates with my brand",
  },
  "website-published": {
    id: "website-published",
    step: 3,
    label: "Website published",
    headline: "Give every visitor one clear way to become a customer.",
    detail:
      "Add an enquiry form, WhatsApp, phone, ordering or booking path and verify it on the live website.",
    action: "website",
    actionLabel: "Add a customer path",
  },
  "ready-for-customers": {
    id: "ready-for-customers",
    step: 4,
    label: "Ready for customers",
    headline: "Your business can now receive real demand.",
    detail:
      "Launch a coordinated campaign and keep every new enquiry and follow-up visible in Customer Hub.",
    action: "growth",
    actionLabel: "Start a growth campaign",
  },
  "growing-business": {
    id: "growing-business",
    step: 5,
    label: "Growing business",
    headline: "Turn observed customer activity into the next decision.",
    detail:
      "Respond to waiting enquiries, complete follow-ups and use measured performance—not invented attribution—to choose what to do next.",
    action: "customers",
    actionLabel: "Open Customer Hub",
  },
};

export function businessStage(signals: BusinessStageSignals): BusinessStage {
  if (
    signals.hasPublishedWebsite &&
    signals.hasContactPath &&
    signals.customerTotal > 0
  )
    return STAGES["growing-business"];
  if (signals.hasPublishedWebsite && signals.hasContactPath)
    return STAGES["ready-for-customers"];
  if (signals.hasPublishedWebsite) return STAGES["website-published"];
  if (signals.hasApprovedBrand) return STAGES["brand-established"];
  return STAGES["new-business"];
}

/**
 * SiteSpec versions differ, so contact readiness is detected from the saved
 * structured document rather than assumed from a template or publish event.
 * Values are bounded to known customer-action semantics; arbitrary copy such
 * as "contactless delivery" cannot promote the dashboard stage.
 */
export function hasCustomerContactPath(spec: unknown): boolean {
  const visit = (value: unknown, key = ""): boolean => {
    if (Array.isArray(value)) return value.some((item) => visit(item, key));
    if (value && typeof value === "object")
      return Object.entries(value).some(([childKey, child]) =>
        visit(child, childKey),
      );
    if (typeof value !== "string") return false;

    const normalizedKey = key.toLowerCase();
    const normalizedValue = value.toLowerCase().trim();
    if (
      /^(layout|kind|type|intent|conversiongoal|contactmethod)$/.test(
        normalizedKey,
      ) &&
      /^(enquiry-form|booking-form|contact|booking|order|enquire|quote|whatsapp|call)$/i.test(
        normalizedValue,
      )
    )
      return true;
    if (
      /^(href|url|action|actionurl|primaryurl|secondaryurl)$/.test(
        normalizedKey,
      )
    )
      return /^(https?:\/\/wa\.me\/|whatsapp:|tel:|mailto:)/.test(
        normalizedValue,
      );
    return false;
  };
  return visit(spec);
}

export function businessStageActionPath(
  stage: BusinessStage,
  siteId: string,
): string {
  const base = `/app/sites/${siteId}`;
  switch (stage.action) {
    case "brand":
      return `${base}/brand`;
    case "templates":
      return `${base}/templates`;
    case "website":
      return `${base}/website-studio`;
    case "customers":
      return `${base}/customers`;
    case "growth":
      return `${base}/today`;
  }
}
