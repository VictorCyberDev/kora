import { describe, expect, it } from "vitest";
import {
  businessStage,
  businessStageActionPath,
  hasCustomerContactPath,
} from "./business-stage";

describe("progressive business dashboard", () => {
  it.each([
    [
      {
        hasApprovedBrand: false,
        hasPublishedWebsite: false,
        hasContactPath: false,
        customerTotal: 0,
      },
      "new-business",
    ],
    [
      {
        hasApprovedBrand: true,
        hasPublishedWebsite: false,
        hasContactPath: false,
        customerTotal: 0,
      },
      "brand-established",
    ],
    [
      {
        hasApprovedBrand: true,
        hasPublishedWebsite: true,
        hasContactPath: false,
        customerTotal: 0,
      },
      "website-published",
    ],
    [
      {
        hasApprovedBrand: true,
        hasPublishedWebsite: true,
        hasContactPath: true,
        customerTotal: 0,
      },
      "ready-for-customers",
    ],
    [
      {
        hasApprovedBrand: true,
        hasPublishedWebsite: true,
        hasContactPath: true,
        customerTotal: 3,
      },
      "growing-business",
    ],
  ] as const)("derives real progress from %o", (signals, expected) => {
    expect(businessStage(signals).id).toBe(expected);
  });

  it("recognizes structured forms and supported contact URLs", () => {
    expect(
      hasCustomerContactPath({ sections: [{ layout: "booking-form" }] }),
    ).toBe(true);
    expect(
      hasCustomerContactPath({ cta: { href: "https://wa.me/2348012345678" } }),
    ).toBe(true);
    expect(hasCustomerContactPath({ cta: { url: "tel:+2348012345678" } })).toBe(
      true,
    );
  });

  it("does not infer readiness from ordinary marketing copy", () => {
    expect(
      hasCustomerContactPath({
        heading: "Contactless delivery",
        body: "Call-to-action strategy and booking confidence",
      }),
    ).toBe(false);
  });

  it("keeps stage actions inside the selected tenant site", () => {
    const stage = businessStage({
      hasApprovedBrand: true,
      hasPublishedWebsite: false,
      hasContactPath: false,
      customerTotal: 0,
    });
    expect(businessStageActionPath(stage, "site-123")).toBe(
      "/app/sites/site-123/templates",
    );
  });
});
