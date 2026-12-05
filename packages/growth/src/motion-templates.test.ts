import { describe, expect, it } from "vitest";
import { BrandKitSchema } from "./brand.js";
import {
  MOTION_TEMPLATE_LIBRARY,
  MOTION_TEMPLATES,
  MotionSpecSchema,
  motionFrameSvg,
} from "./motion.js";

const kit = BrandKitSchema.parse({
  colors: {
    ink: "#19130f",
    canvas: "#fff8ef",
    primary: "#5c2415",
    primaryText: "#ffffff",
    accent: "#d96f32",
    accentText: "#ffffff",
    muted: "#73665e",
  },
  typography: {
    pairing: "editorial",
    displayFamily: "Fraunces",
    bodyFamily: "Work Sans",
  },
  shape: "soft",
  voice: { tone: "warm", avoid: [] },
  imagery: { style: "photo-led", seed: 7 },
});

const spec = (template: (typeof MOTION_TEMPLATES)[number]) =>
  MotionSpecSchema.parse({
    template,
    format: "story",
    headline: "A better business launch",
    subline: "Built around your approved brand",
    items: ["Professional", "Responsive", "Ready to publish"],
    cta: "Start today",
    contact: "krevstudio.example",
    durationSec: 7,
  });

describe("premium motion template collection", () => {
  it("covers every required campaign family with a named art direction", () => {
    expect(new Set(MOTION_TEMPLATE_LIBRARY.map((entry) => entry.id))).toEqual(
      new Set(MOTION_TEMPLATES),
    );
    expect(
      new Set(MOTION_TEMPLATE_LIBRARY.map((entry) => entry.family)),
    ).toEqual(
      new Set([
        "logo",
        "product",
        "offer",
        "launch",
        "service",
        "event",
        "appointment",
        "seasonal",
        "story",
        "advertisement",
        "testimonial",
        "cta",
      ]),
    );
  });

  it("renders a structurally distinct, deterministic composition for every template", () => {
    const frames = MOTION_TEMPLATES.map((template) => {
      const first = motionFrameSvg(spec(template), kit, "Meridian Bakes", 1.25);
      const again = motionFrameSvg(spec(template), kit, "Meridian Bakes", 1.25);
      expect(first).toEqual(again);
      expect(first.width).toBe(1080);
      expect(first.height).toBe(1920);
      expect(first.svg).toContain(`data-motion-template="${template}"`);
      return first.svg;
    });
    expect(new Set(frames).size).toBe(MOTION_TEMPLATES.length);
  });

  it("uses multiple real transition behaviours instead of aliases", () => {
    const behaviours = new Set(
      MOTION_TEMPLATE_LIBRARY.map((template) => template.motion),
    );
    expect(behaviours).toEqual(
      new Set(["cut", "fade", "wipe", "slide", "zoom", "reveal"]),
    );
    for (const template of MOTION_TEMPLATES) {
      expect(
        motionFrameSvg(spec(template), kit, "Meridian Bakes", 0.2).svg,
      ).not.toBe(
        motionFrameSvg(spec(template), kit, "Meridian Bakes", 1.4).svg,
      );
    }
  });
});
