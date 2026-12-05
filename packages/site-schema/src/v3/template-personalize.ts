import { composeDirections, type CreativeBrief } from "@kora/creative";
import { planSiteV3, type PlanV3Options } from "./plan.js";
import { parseSiteSpecV3, type SectionV3, type SiteSpecV3 } from "./spec.js";
import type { WebsiteTemplate } from "./template-contract.js";

function applyTemplateLayouts(
  generated: SiteSpecV3,
  template: WebsiteTemplate,
): SiteSpecV3["pages"] {
  return generated.pages.map((page) => {
    const templatePage =
      template.baseSpec.pages.find(
        (candidate) => candidate.purpose === page.purpose,
      ) ??
      template.baseSpec.pages.find(
        (candidate) => candidate.slug === page.slug,
      ) ??
      template.baseSpec.pages[0];
    if (!templatePage) return page;
    const remaining = [...page.sections];
    const ordered: SectionV3[] = [];
    for (const templateSection of templatePage.sections) {
      const index = remaining.findIndex(
        (section) => section.type === templateSection.type,
      );
      if (index < 0) continue;
      const content = remaining.splice(index, 1)[0]!;
      const styled = {
        ...content,
        layout: templateSection.layout,
        ...(content.type === "hero" && templateSection.type === "hero"
          ? { variant: templateSection.variant }
          : {}),
      } as SectionV3;
      ordered.push(styled);
    }
    return { ...page, sections: [...ordered, ...remaining] };
  });
}

/**
 * Deterministic first pass for template customization. It derives all public
 * content from supplied facts, then applies the selected template's structural
 * language. No sample copy survives and no model is required.
 */
export function personalizeWebsiteTemplate(
  template: WebsiteTemplate,
  input: CreativeBrief,
  options: PlanV3Options = {},
): SiteSpecV3 {
  const baseDirection = composeDirections(input, {
    grammarIds: [
      template.baseSpec.brand.grammarId,
      template.baseSpec.brand.grammarId,
      template.baseSpec.brand.grammarId,
    ],
  })[0]!;
  const direction = {
    ...baseDirection,
    genome: template.baseSpec.design.genome,
    colorwayId: template.baseSpec.design.colorwayId,
  };
  const planned = planSiteV3(input, direction, options).spec;
  return parseSiteSpecV3({
    ...planned,
    pages: applyTemplateLayouts(planned, template),
    meta: {
      ...planned.meta,
      appliedDesignRules: [
        ...new Set([
          ...planned.meta.appliedDesignRules,
          `template:${template.templateId}@${template.templateVersion}`,
        ]),
      ],
    },
  });
}
