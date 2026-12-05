import { describe, expect, it } from "vitest";
import { INSTALLED_DESIGN_SKILLS, loadDesignSkills } from "./skill-registry.js";

describe("pinned creative skills across Studios", () => {
  it("makes licensed, data-only guidance available to websites, graphics, carousels and logos", () => {
    expect(INSTALLED_DESIGN_SKILLS.length).toBeGreaterThanOrEqual(24);
    for (const designType of ["site", "graphic", "carousel", "logo"] as const) {
      const selected = loadDesignSkills({ industry: "food" }, designType);
      expect(selected.entries.length).toBeGreaterThan(0);
      expect(
        selected.rules.some((rule) => rule.effect === "typography-hierarchy"),
      ).toBe(true);
      expect(selected.rejected).toEqual([]);
    }
    expect(
      INSTALLED_DESIGN_SKILLS.every((skill) =>
        skill.supportedDesignTypes.includes("graphic"),
      ),
    ).toBe(true);
  });

  it("pins reviewed sources and retrieves rules across the full workflow", () => {
    const selected = loadDesignSkills({ industry: "food" }, "site");
    expect(new Set(selected.rules.map((rule) => rule.phase))).toEqual(
      new Set([
        "brief",
        "concept",
        "composition",
        "render",
        "critique",
        "revise",
        "validate",
      ]),
    );
    expect(
      selected.entries.find((entry) => entry.id === "bounded-visual-critique")
        ?.upstreamCommit,
    ).toBe("e133001fee028d577d3640aecc107f4d6805cf34");
    expect(selected.rejected).toEqual([]);
  });
});
