import { describe, expect, it } from "vitest";
import {
  classifyBusinessObjective,
  planBusinessObjective,
} from "../src/index.js";

describe("business objective planning", () => {
  it.each([
    ["Build a premium website", "build_website"],
    ["Create a campaign for my product", "create_campaign"],
    ["Make a promotional video", "create_video"],
    ["Help me start selling and accept payment", "start_selling"],
    ["I need more customer enquiries", "grow_customers"],
  ])("classifies %s", (request, objective) => {
    expect(classifyBusinessObjective(request)).toBe(objective);
  });

  it("plans without acting, exposes missing authority and defers provider cost", () => {
    const plan = planBusinessObjective("Build my website", {
      hasProfile: true,
      hasApprovedBrand: false,
      hasPublishedWebsite: false,
      hasContactPath: false,
    });
    expect(plan.mode).toBe("PLAN");
    expect(plan.missing).toContain("Approve a BrandOS direction");
    expect(plan.steps.some((step) => step.status === "BLOCKED")).toBe(true);
    expect(plan.externalActions).toEqual([]);
    expect(plan.cost.amountMinor).toBeNull();
    expect(plan.cost.reservations).toEqual([]);
    expect(plan.requiresApproval).toBe(true);
    expect(plan.specialists.length).toBeLessThanOrEqual(3);
  });

  it("declares a bounded render reservation without consuming it in Plan Mode", () => {
    const plan = planBusinessObjective("Create a promotional video", {
      hasProfile: true,
      hasApprovedBrand: true,
      hasPublishedWebsite: true,
      hasContactPath: true,
    });
    expect(plan.cost).toMatchObject({
      amountMinor: null,
      currency: null,
      reservations: [
        {
          dimension: "VIDEO_RENDER",
          quantity: 1,
          timing: "BEFORE_EXECUTION",
        },
      ],
    });
    expect(plan.externalActions).toEqual([]);
  });
});
