import { z } from "zod";
import type { WebsiteTemplate } from "./template-contract.js";

const launchKitInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(600),
  services: z.array(z.string().trim().min(1).max(100)).max(12).default([]),
  products: z.array(z.string().trim().min(1).max(100)).max(12).default([]),
  whatsapp: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().email().optional(),
});

export const launchKitAssetBriefSchema = z.object({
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
  title: z.string().min(1).max(120),
  headline: z.string().min(1).max(120),
  body: z.string().min(1).max(600),
  cta: z.string().min(1).max(70),
  compositionRole: z.string().min(2).max(80),
  editable: z.literal(true),
  brandSource: z.literal("approved-brand-os"),
  factualSources: z.array(z.string()).min(2),
});
export type LaunchKitAssetBrief = z.infer<typeof launchKitAssetBriefSchema>;

export const templateLaunchKitSchema = z.object({
  schemaVersion: z.literal(1),
  templateId: z.string(),
  templateVersion: z.string(),
  styleContractId: z.string(),
  businessName: z.string(),
  assets: z.array(launchKitAssetBriefSchema).length(10),
});
export type TemplateLaunchKit = z.infer<typeof templateLaunchKitSchema>;

/**
 * Materializes the template's cross-channel style contract using owner facts.
 * This produces editable briefs for the existing Creative and Motion engines;
 * it never invents an offer, price, testimonial, credential or availability.
 */
export function materializeTemplateLaunchKit(
  template: WebsiteTemplate,
  input: z.input<typeof launchKitInputSchema>,
): TemplateLaunchKit {
  const facts = launchKitInputSchema.parse(input);
  const offer = facts.products[0] ?? facts.services[0] ?? facts.description;
  const cta = facts.whatsapp
    ? "Message on WhatsApp"
    : facts.phone
      ? "Call the business"
      : facts.email
        ? "Send an enquiry"
        : "Learn more";
  const body = facts.description;
  return templateLaunchKitSchema.parse({
    schemaVersion: 1,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    styleContractId: template.creativeStyleContract.contractId,
    businessName: facts.name,
    assets: template.creativeStyleContract.assetPatterns.map((pattern) => ({
      assetType: pattern.assetType,
      title: `${facts.name} · ${pattern.assetType.replace(/-/g, " ")}`,
      headline:
        pattern.assetType === "social-profile" ||
        pattern.assetType === "email-branding"
          ? facts.name
          : offer,
      body,
      cta,
      compositionRole: pattern.compositionRole,
      editable: true,
      brandSource: "approved-brand-os",
      factualSources: [
        "business.name",
        facts.products.length
          ? "business.products"
          : facts.services.length
            ? "business.services"
            : "business.description",
        "business.description",
      ],
    })),
  });
}
