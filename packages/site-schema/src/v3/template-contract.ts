import { z } from "zod";
import { siteSpecV3Schema } from "./spec.js";

export const TEMPLATE_INDUSTRIES = [
  "bakery-cakes",
  "restaurants-cafes",
  "catering-food-delivery",
  "hotels-guesthouses",
  "beauty-salons",
  "barbershops",
  "skincare-beauty-products",
  "fashion-clothing",
  "jewelry-accessories",
  "retail-grocery",
  "electronics-phone-stores",
  "real-estate",
  "construction-architecture",
  "cleaning-home-services",
  "repairs-technical-services",
  "consulting-professional-services",
  "legal-accounting",
  "creative-marketing-agencies",
  "photography-videography",
  "events-weddings",
  "fitness-wellness",
  "education-tutoring",
  "clinics-health-professionals",
  "saas-technology",
  "creators-personal-brands",
] as const;

const factKey = z.enum([
  "business.name",
  "business.description",
  "business.industry",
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
]);

const slotSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,80}$/),
  path: z.string().min(1).max(180),
  kind: z.enum([
    "text",
    "rich-text",
    "logo",
    "image",
    "link",
    "list",
    "section",
  ]),
  factKey: factKey.optional(),
  required: z.boolean(),
  aiEditable: z.boolean(),
});

const pageStructureSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/),
  purpose: z.string().min(1).max(40),
  sectionTypes: z.array(z.string().min(1).max(40)).min(1).max(16),
});

const previewAssetSchema = z.object({
  viewport: z.enum(["desktop", "tablet", "mobile"]),
  width: z.number().int().min(320).max(2560),
  height: z.number().int().min(568).max(4000),
  route: z.string().regex(/^\/templates\/[a-z0-9-]+\/preview$/),
  generatedFromVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
});

export const websiteTemplateSchema = z
  .object({
    templateId: z.string().regex(/^krev-[a-z0-9-]{4,80}$/),
    templateVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    status: z.enum(["benchmark", "active", "deprecated"]),
    industry: z.enum(TEMPLATE_INDUSTRIES),
    subIndustry: z.string().min(2).max(80),
    designDirection: z.string().min(2).max(80),
    layoutFamily: z.string().min(2).max(80),
    summary: z.string().min(20).max(260),
    tags: z.array(z.string().min(2).max(40)).min(2).max(12),
    pageStructure: z.array(pageStructureSchema).min(1).max(8),
    sectionDefinitions: z.array(z.string().min(1).max(40)).min(3).max(24),
    editableSlots: z.array(slotSchema).min(5).max(80),
    designTokens: z.object({
      genomeVersion: z.literal(1),
      paletteId: z.string().min(2).max(40),
      typeVoice: z.string().min(2).max(40),
      spacingRhythm: z.string().min(2).max(40),
      signatureMotif: z.string().min(2).max(40),
    }),
    requiredBusinessFacts: z.array(factKey).min(2).max(16),
    optionalBusinessFacts: z.array(factKey).max(16),
    assetRequirements: z.object({
      logo: z.enum(["required", "recommended", "optional"]),
      minimumImages: z.number().int().min(0).max(20),
      preferredImageRoles: z.array(z.string().min(2).max(40)).max(12),
      supportedLogoRatios: z
        .array(z.enum(["square", "landscape", "portrait"]))
        .min(1),
    }),
    mediaRights: z.object({
      ownerAssetsFirst: z.literal(true),
      allowedSources: z
        .array(z.enum(["owner", "licensed-stock", "authorized-ai"]))
        .min(1),
      demoContent: z.literal("sample-only-remove-before-publish"),
      attributionRequired: z.boolean(),
    }),
    responsiveRules: z.object({
      breakpoints: z.array(z.number().int().min(320).max(2560)).min(3).max(6),
      mobileStrategy: z.string().min(2).max(40),
      navigationCollapses: z.literal(true),
      imageFocalPointsRequired: z.boolean(),
    }),
    componentDependencies: z.array(z.string().min(2).max(80)).min(3).max(24),
    supportedFeatures: z
      .array(
        z.enum([
          "multi-page",
          "contact-form",
          "whatsapp",
          "booking-request",
          "catalogue",
          "gallery",
          "menu",
          "seo",
          "brand-preview",
          "ai-personalization",
          "scoped-ai-edit",
          "publish",
        ]),
      )
      .min(4),
    creativeStyleContract: z.object({
      contractId: z
        .string()
        .regex(/^launch-kit:krev-[a-z0-9-]+@\d+\.\d+\.\d+$/),
      brandSource: z.literal("approved-brand-os"),
      paletteSource: z.literal("approved-brand-os"),
      composition: z.string().min(2).max(40),
      typeVoice: z.string().min(2).max(40),
      signatureMotif: z.string().min(2).max(40),
      imageTreatment: z.string().min(2).max(40),
      motion: z.object({
        intensity: z.string().min(2).max(40),
        character: z.string().min(2).max(40),
        transitionFamily: z.enum(["cut", "fade", "wipe", "slide", "zoom"]),
        safeArea: z.literal("platform-aware"),
      }),
      assetPatterns: z
        .array(
          z.object({
            assetType: z.enum([
              "social-profile",
              "flyer",
              "poster",
              "instagram-post",
              "carousel",
              "motion-scenes",
              "campaign-graphics",
              "cta-layout",
              "email-branding",
              "product-service-card",
            ]),
            compositionRole: z.string().min(2).max(80),
            editable: z.literal(true),
          }),
        )
        .length(10),
    }),
    aiAdaptationRules: z.object({
      deterministicFactsFirst: z.literal(true),
      preserveLayoutFamily: z.literal(true),
      scopedSectionEdits: z.literal(true),
      prohibitedClaims: z.array(z.string().min(3).max(120)).min(3).max(20),
      copyTone: z.string().min(3).max(120),
      imageStrategy: z.string().min(3).max(160),
    }),
    qualityCriteria: z.object({
      minimumContrast: z.literal("WCAG-AA"),
      requiredViewports: z
        .array(z.enum(["desktop", "tablet", "mobile"]))
        .length(3),
      maximumBlockingCriticIssues: z.literal(0),
      publishedParityRequired: z.literal(true),
      factualValidationRequired: z.literal(true),
    }),
    previewAssets: z.array(previewAssetSchema).length(2),
    publishCompatibility: z.object({
      siteSpec: z.literal(3),
      renderer: z.literal("site-host-v3"),
      editableInPuck: z.literal(true),
      immutablePublishedVersion: z.literal(true),
    }),
    migrationRules: z.object({
      strategy: z.literal("copy-on-upgrade"),
      preservePublishedVersions: z.literal(true),
      minimumCompatibleVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    }),
    licenseProvenance: z.object({
      author: z.literal("Krevstudio"),
      source: z.literal("first-party"),
      commercialUse: z.literal(true),
      assetLicensesVerified: z.literal(true),
    }),
    baseSpec: siteSpecV3Schema,
  })
  .superRefine((template, ctx) => {
    const actual = template.baseSpec.pages.map((page) => ({
      slug: page.slug,
      purpose: page.purpose,
      sectionTypes: page.sections.map((section) => section.type),
    }));
    if (JSON.stringify(actual) !== JSON.stringify(template.pageStructure)) {
      ctx.addIssue({
        code: "custom",
        path: ["pageStructure"],
        message: "pageStructure must describe baseSpec exactly",
      });
    }
    const route = `/templates/${template.templateId}/preview`;
    if (template.previewAssets.some((asset) => asset.route !== route)) {
      ctx.addIssue({
        code: "custom",
        path: ["previewAssets"],
        message: "preview routes must identify this template",
      });
    }
  });

export type WebsiteTemplate = z.infer<typeof websiteTemplateSchema>;

export function templateStructuralSignature(template: WebsiteTemplate): string {
  const genome = template.baseSpec.design.genome;
  return JSON.stringify({
    composition: genome.compositionMode,
    grid: genome.grid,
    hero: genome.heroPhilosophy,
    navigation: genome.navigationPattern,
    rhythm: genome.sectionRhythm,
    sequence: template.pageStructure.map((page) => page.sectionTypes),
    layouts: template.baseSpec.pages.flatMap((page) =>
      page.sections.map((section) => section.layout),
    ),
    heroVariants: template.baseSpec.pages.flatMap((page) =>
      page.sections.map((section) =>
        section.type === "hero" ? section.variant : null,
      ),
    ),
  });
}
