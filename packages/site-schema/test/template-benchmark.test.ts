import { describe, expect, it } from "vitest";
import {
  PREMIUM_TEMPLATE_BENCHMARK_20,
  TEMPLATE_INDUSTRIES,
  criticV3,
  lintArtifact,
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

  it("uses distinct structures, not palette recolours", () => {
    const signatures = PREMIUM_TEMPLATE_BENCHMARK_20.map(
      templateStructuralSignature,
    );
    expect(new Set(signatures).size).toBe(20);
  });

  it("renders every template through the production v3 renderer without blocking quality issues", () => {
    for (const template of PREMIUM_TEMPLATE_BENCHMARK_20) {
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
    for (const template of PREMIUM_TEMPLATE_BENCHMARK_20) {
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
    }
  });

  it("personalizes every design from verified facts without leaking demo content", () => {
    for (const template of PREMIUM_TEMPLATE_BENCHMARK_20) {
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
});
