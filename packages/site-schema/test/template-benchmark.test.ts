import { describe, expect, it } from "vitest";
import {
  PREMIUM_TEMPLATE_BENCHMARK_20,
  PREMIUM_TEMPLATES_100,
  PREMIUM_TEMPLATE_ACCEPTANCE_100,
  TEMPLATE_INDUSTRIES,
  criticV3,
  editPagesV3,
  lintArtifact,
  materializeTemplateLaunchKit,
  parseSiteSpecV3,
  personalizeWebsiteTemplate,
  renderSiteV3,
  templateStructuralSignature,
  websiteTemplateSchema,
} from "../src/index.js";

describe("Release B premium template benchmark", () => {
  it("contains five industries with four executable directions each", () => {
    expect(TEMPLATE_INDUSTRIES).toHaveLength(25);
    expect(PREMIUM_TEMPLATE_BENCHMARK_20).toHaveLength(20);
    const counts = new Map<string, number>();
    for (const template of PREMIUM_TEMPLATE_BENCHMARK_20) {
      websiteTemplateSchema.parse(template);
      parseSiteSpecV3(template.baseSpec);
      counts.set(template.industry, (counts.get(template.industry) ?? 0) + 1);
    }
    expect([...counts.values()]).toEqual([4, 4, 4, 4, 4]);
  });

  it("contains exactly 25 industries with four production templates each", () => {
    expect(PREMIUM_TEMPLATES_100).toHaveLength(100);
    const counts = new Map<string, number>();
    for (const template of PREMIUM_TEMPLATES_100)
      counts.set(template.industry, (counts.get(template.industry) ?? 0) + 1);
    expect(counts.size).toBe(25);
    expect([...counts.values()].every((count) => count === 4)).toBe(true);
  });

  it("keeps a truthful criterion-level acceptance record for all 100", () => {
    expect(PREMIUM_TEMPLATE_ACCEPTANCE_100).toHaveLength(100);
    expect(
      new Set(
        PREMIUM_TEMPLATE_ACCEPTANCE_100.map((record) => record.templateId),
      ).size,
    ).toBe(100);
    for (const record of PREMIUM_TEMPLATE_ACCEPTANCE_100) {
      expect(record.criteria.manifestValidation.status).toBe("verified");
      expect(record.criteria.correctRendering.status).toBe("verified");
      expect(record.criteria.factualClaims.status).toBe("verified");
      expect(record.criteria.desktopResponsiveness.status).toBe("verified");
      expect(record.criteria.tabletResponsiveness.status).toBe("verified");
      expect(record.criteria.mobileResponsiveness.status).toBe("verified");
      expect(record.criteria.typographyFitting.status).toBe("verified");
      expect(record.criteria.accessibility.status).toBe("verified");
      expect(record.criteria.publishedRenderParity.status).toBe(
        "implemented-not-verified",
      );
    }
  });

  it("uses distinct structures, not palette recolours", () => {
    const signatures = PREMIUM_TEMPLATES_100.map(templateStructuralSignature);
    expect(new Set(signatures).size).toBe(100);
  });

  it("renders every template through the production v3 renderer without blocking quality issues", () => {
    for (const template of PREMIUM_TEMPLATES_100) {
      const files = renderSiteV3(template.baseSpec, {
        formEndpoint:
          "https://kora.example/api/public/sites/template-preview/forms",
      });
      expect(files["index.html"], template.templateId).toContain(
        "<!doctype html>",
      );
      expect(files["styles.css"], template.templateId).toContain("@media");
      expect(lintArtifact(files), template.templateId).toEqual([]);
      expect(
        criticV3(template.baseSpec).filter(
          (issue) => issue.severity === "block",
        ),
        template.templateId,
      ).toEqual([]);
    }
  });

  it("keeps demo material visibly sample-only and records first-party licensing", () => {
    for (const template of PREMIUM_TEMPLATES_100) {
      expect(template.baseSpec.business.name).toMatch(/^Sample /);
      expect(template.mediaRights.demoContent).toBe(
        "sample-only-remove-before-publish",
      );
      expect(template.licenseProvenance).toMatchObject({
        source: "first-party",
        commercialUse: true,
        assetLicensesVerified: true,
      });
      expect(template.aiAdaptationRules.deterministicFactsFirst).toBe(true);
      expect(template.aiAdaptationRules.scopedSectionEdits).toBe(true);
      expect(template.creativeStyleContract.contractId).toBe(
        `launch-kit:${template.templateId}@${template.templateVersion}`,
      );
      expect(template.creativeStyleContract.assetPatterns).toHaveLength(10);
      expect(template.baseSpec.meta.appliedDesignRules).toContain(
        "single-signature-moment",
      );
      expect(template.baseSpec.meta.appliedDesignRules).toContain(
        "resilient-user-content",
      );
      expect(template.baseSpec.design.genome.motionIntensity).not.toBe(
        "expressive",
      );
      expect(
        new Set(
          template.creativeStyleContract.assetPatterns.map(
            (pattern) => pattern.assetType,
          ),
        ).size,
      ).toBe(10);
    }
  });

  it("personalizes every design from verified facts without leaking demo content", () => {
    for (const template of PREMIUM_TEMPLATES_100) {
      const spec = personalizeWebsiteTemplate(template, {
        name: "Meridian Bakes",
        description:
          "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
        industry: template.subIndustry,
        goal: "sales",
        services: ["Celebration cakes", "Dessert boxes"],
        whatsapp: "+2348012345678",
      });
      const serialized = JSON.stringify(spec);
      expect(spec.business.name).toBe("Meridian Bakes");
      expect(serialized).not.toContain("Sample ");
      expect(spec.meta.appliedDesignRules).toContain(
        `template:${template.templateId}@${template.templateVersion}`,
      );
      expect(
        criticV3(spec).filter((issue) => issue.severity === "block"),
      ).toEqual([]);
    }
  });

  it("survives contrasting names, content quantities and contact paths", () => {
    const identities = [
      {
        name: "A Very Long but Genuine Business Name for a Regional Owner-Operated Company",
        description:
          "This business supplies a detailed range of customer services across a regional service area.",
        goal: "leads" as const,
        services: [
          "Initial consultation and requirements review",
          "Custom service planning and delivery",
          "Ongoing customer support",
          "Special project enquiries",
          "Business account enquiries",
        ],
        email: "owner@example.com",
      },
      {
        name: "Nia Studio",
        description:
          "A small owner-operated business offering one focused service.",
        goal: "calls" as const,
        phone: "+2348012345678",
        services: ["Focused service"],
      },
    ];
    for (const template of PREMIUM_TEMPLATES_100)
      for (const identity of identities) {
        const spec = personalizeWebsiteTemplate(template, {
          ...identity,
          industry: template.subIndustry,
        });
        expect(spec.business.name).toBe(identity.name);
        expect(parseSiteSpecV3(spec)).toEqual(spec);
        expect(
          criticV3(spec).filter((issue) => issue.severity === "block"),
        ).toEqual([]);
        expect(lintArtifact(renderSiteV3(spec))).toEqual([]);
      }
  });

  it("keeps a structured section edit scoped for every template", () => {
    for (const template of PREMIUM_TEMPLATES_100) {
      const before = personalizeWebsiteTemplate(template, {
        name: "Meridian Bakes",
        description:
          "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
        industry: template.subIndustry,
        goal: "sales",
        services: ["Celebration cakes", "Dessert boxes"],
        whatsapp: "+2348012345678",
      });
      const home = before.pages.find((page) => page.slug === "home")!;
      expect(home.sections.length, template.templateId).toBeGreaterThan(1);
      const next = editPagesV3(before, {
        kind: "move-section",
        slug: "home",
        from: 0,
        to: 1,
      });
      expect(next.pages[0]!.sections[0]).toEqual(home.sections[1]);
      expect(next.pages[0]!.sections[1]).toEqual(home.sections[0]);
      expect(next.pages.slice(1), template.templateId).toEqual(
        before.pages.slice(1),
      );
      expect(next.business, template.templateId).toEqual(before.business);
      expect(next.design, template.templateId).toEqual(before.design);
      expect(parseSiteSpecV3(next), template.templateId).toEqual(next);
    }
  });

  it("materializes ten factual cross-channel briefs for all 100 launch kits", () => {
    for (const template of PREMIUM_TEMPLATES_100) {
      const kit = materializeTemplateLaunchKit(template, {
        name: "Meridian Bakes",
        description:
          "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
        services: ["Celebration cakes", "Dessert boxes"],
        whatsapp: "+2348012345678",
      });
      expect(kit.assets, template.templateId).toHaveLength(10);
      expect(
        new Set(kit.assets.map((asset) => asset.assetType)).size,
        template.templateId,
      ).toBe(10);
      expect(kit.styleContractId).toBe(
        template.creativeStyleContract.contractId,
      );
      expect(JSON.stringify(kit), template.templateId).not.toContain("Sample ");
      expect(
        kit.assets.every(
          (asset) =>
            asset.brandSource === "approved-brand-os" &&
            asset.factualSources.length >= 2,
        ),
      ).toBe(true);
    }
  });
});
