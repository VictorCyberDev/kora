import { z } from "zod";
import type { BrandKit } from "./brand.js";
import {
  COLORWAYS,
  layoutStack,
  paletteFor,
  resolveFont,
  textEls,
  xml,
  fit,
  type StackBlock,
} from "./assets.js";

export const MOTION_FORMATS = {
  story: { label: "9:16 Story / Reel", width: 1080, height: 1920 },
  square: { label: "1:1 Square", width: 1080, height: 1080 },
  portrait: { label: "4:5 Portrait", width: 1080, height: 1350 },
  landscape: { label: "16:9 Landscape", width: 1920, height: 1080 },
} as const;
export type MotionFormat = keyof typeof MOTION_FORMATS;
export const MOTION_TEMPLATES = [
  "offer_reveal",
  "service_stack",
  "hours_card",
  "logo_reveal",
  "product_announcement",
  "launch_announcement",
  "event_invitation",
  "appointment_reminder",
  "seasonal_promotion",
  "brand_story",
  "social_advertisement",
  "testimonial_quote",
  "cta_closing",
] as const;
export type MotionTemplate = (typeof MOTION_TEMPLATES)[number];

export const MOTION_TEMPLATE_LIBRARY: ReadonlyArray<{
  id: MotionTemplate;
  label: string;
  family:
    | "logo"
    | "product"
    | "offer"
    | "launch"
    | "service"
    | "event"
    | "appointment"
    | "seasonal"
    | "story"
    | "advertisement"
    | "testimonial"
    | "cta";
  motion: "cut" | "fade" | "wipe" | "slide" | "zoom" | "reveal";
}> = [
  { id: "logo_reveal", label: "Logo reveal", family: "logo", motion: "reveal" },
  {
    id: "product_announcement",
    label: "Product announcement",
    family: "product",
    motion: "zoom",
  },
  {
    id: "offer_reveal",
    label: "Offer reveal",
    family: "offer",
    motion: "wipe",
  },
  {
    id: "launch_announcement",
    label: "Launch announcement",
    family: "launch",
    motion: "cut",
  },
  {
    id: "service_stack",
    label: "Service promotion",
    family: "service",
    motion: "slide",
  },
  {
    id: "event_invitation",
    label: "Event invitation",
    family: "event",
    motion: "wipe",
  },
  {
    id: "appointment_reminder",
    label: "Appointment reminder",
    family: "appointment",
    motion: "slide",
  },
  {
    id: "seasonal_promotion",
    label: "Seasonal promotion",
    family: "seasonal",
    motion: "fade",
  },
  { id: "brand_story", label: "Brand story", family: "story", motion: "fade" },
  {
    id: "social_advertisement",
    label: "Social advertisement",
    family: "advertisement",
    motion: "cut",
  },
  {
    id: "testimonial_quote",
    label: "Testimonial quote",
    family: "testimonial",
    motion: "zoom",
  },
  {
    id: "hours_card",
    label: "Opening hours",
    family: "service",
    motion: "slide",
  },
  {
    id: "cta_closing",
    label: "CTA closing scene",
    family: "cta",
    motion: "zoom",
  },
] as const;
export const FPS = 24;

const line = (n: number) => z.string().trim().max(n);

/**
 * How a brand moves. Derived from the Brand OS design genome so a calm editorial brand does not bounce and a loud
 * poster brand does not drift. Pure data; every value is bounded, so a bad value can never produce a broken frame.
 */
export const MotionStyleSchema = z
  .object({
    /** 0.8 = slower and calmer, 1.25 = quicker and more energetic. */
    speed: z.number().min(0.8).max(1.25).default(1),
    /** Buttons and cards may overshoot slightly on arrival. Restrained brands never do. */
    overshoot: z.boolean().default(true),
    /** Headlines in capitals, as the brand sets them everywhere else. */
    uppercase: z.boolean().default(false),
    /** Corner radius in pixels for the button, overriding the kit's shape. */
    radius: z.number().int().min(0).max(60).optional(),
    /** Entrance distance: restrained brands rise a little, energetic ones travel further. */
    travel: z.number().min(0.5).max(1.5).default(1),
  })
  .strict();
export type MotionStyle = z.infer<typeof MotionStyleSchema>;

export function motionStyleFromGenome(g: {
  motionIntensity: string;
  motionCharacter: string;
  headlineBehavior: string;
  radiusStyle: string;
}): MotionStyle {
  const calm =
    g.motionIntensity === "restrained" || g.motionIntensity === "none";
  const loud =
    g.motionIntensity === "expressive" || g.motionIntensity === "dramatic";
  const radius =
    g.radiusStyle === "none"
      ? 0
      : g.radiusStyle === "slight"
        ? 6
        : g.radiusStyle === "soft"
          ? 14
          : g.radiusStyle === "round"
            ? 28
            : g.radiusStyle === "pill" || g.radiusStyle === "arch"
              ? 44
              : undefined;
  return MotionStyleSchema.parse({
    speed: calm ? 0.85 : loud ? 1.2 : 1,
    overshoot:
      !calm && g.motionCharacter !== "fade" && g.motionCharacter !== "reveal",
    uppercase: g.headlineBehavior === "uppercase",
    ...(radius !== undefined ? { radius } : {}),
    travel: calm ? 0.6 : loud ? 1.3 : 1,
  });
}

export const MotionSpecSchema = z
  .object({
    template: z.enum(MOTION_TEMPLATES),
    format: z.enum(["story", "square", "portrait", "landscape"]),
    colorway: z.enum(COLORWAYS).default("primary"),
    headline: line(60).min(1),
    subline: line(120).default(""),
    items: z.array(line(48).min(1)).max(4).default([]),
    cta: line(28).default(""),
    contact: line(60).default(""),
    durationSec: z.number().min(4).max(12).default(7),
    /** Set from the Brand OS genome when the site has one; absent for brand kits made before it. */
    style: MotionStyleSchema.optional(),
  })
  .strict();
export type MotionSpec = z.infer<typeof MotionSpecSchema>;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const easeBack = (x: number) => {
  const c1 = 1.4,
    c3 = c1 + 1,
    t = clamp(x) - 1;
  return 1 + c3 * t * t * t + c1 * t * t;
};
/** progress of an animation that starts at `at` seconds and lasts `len` seconds */
const prog = (t: number, at: number, len: number) => clamp((t - at) / len);

/**
 * A template's art direction is rendered geometry, not metadata. The motifs intentionally use different primitives
 * and timing, so an exported logo reveal, event card and testimonial cannot collapse into the same animation.
 */
function templateMotif(
  template: MotionTemplate,
  W: number,
  H: number,
  pad: number,
  accent: string,
  fg: string,
  t: number,
) {
  const p = easeOut(prog(t, 0, 1));
  const q = easeOut(prog(t, 0.45, 0.9));
  const right = W - pad;
  switch (template) {
    case "logo_reveal":
      return `<g data-motion-template="logo_reveal"><circle cx="${W / 2}" cy="${H * 0.34}" r="${W * 0.18 * p}" fill="none" stroke="${accent}" stroke-width="${Math.max(8, W * 0.012)}"/><path d="M ${W * (0.3 + 0.2 * p)} ${H * 0.34} H ${W * (0.7 - 0.2 * p)}" stroke="${fg}" stroke-width="${Math.max(6, W * 0.008)}"/></g>`;
    case "product_announcement":
      return `<g data-motion-template="product_announcement" transform="translate(${right - W * 0.25} ${H * 0.22}) scale(${(0.7 + 0.3 * p).toFixed(3)})"><rect x="${-W * 0.16}" y="${-W * 0.16}" width="${W * 0.32}" height="${W * 0.32}" rx="${W * 0.04}" fill="${accent}" opacity="0.2"/><circle r="${W * 0.1}" fill="${accent}"/><path d="M ${-W * 0.055} 0 H ${W * 0.055} M 0 ${-W * 0.055} V ${W * 0.055}" stroke="${fg}" stroke-width="${W * 0.012}"/></g>`;
    case "offer_reveal":
      return `<g data-motion-template="offer_reveal"><path d="M 0 ${H * 0.18} H ${W * p} V ${H * 0.25} H 0 Z" fill="${accent}" opacity="0.32"/><circle cx="${right - W * 0.07}" cy="${H * 0.16}" r="${W * 0.055 * q}" fill="${accent}"/></g>`;
    case "launch_announcement": {
      const rays = [0, 45, 90, 135]
        .map(
          (a) =>
            `<line x1="0" y1="${-W * 0.09}" x2="0" y2="${-W * (0.15 + 0.08 * p)}" transform="rotate(${a})" stroke="${accent}" stroke-width="${W * 0.014}"/>`,
        )
        .join("");
      return `<g data-motion-template="launch_announcement" transform="translate(${right - W * 0.12} ${H * 0.18}) rotate(${(1 - p) * -20})">${rays}<circle r="${W * 0.07 * p}" fill="${accent}"/></g>`;
    }
    case "service_stack":
      return `<g data-motion-template="service_stack" opacity="${p}">${[0, 1, 2].map((n) => `<rect x="${right - W * (0.27 + n * 0.025)}" y="${H * (0.13 + n * 0.035)}" width="${W * 0.22}" height="${W * 0.08}" rx="${W * 0.018}" fill="${accent}" opacity="${0.18 + n * 0.12}"/>`).join("")}</g>`;
    case "event_invitation":
      return `<g data-motion-template="event_invitation" transform="translate(${right - W * 0.22} ${H * 0.12 - (1 - p) * W * 0.08})"><rect width="${W * 0.22}" height="${W * 0.18}" rx="${W * 0.02}" fill="none" stroke="${accent}" stroke-width="${W * 0.01}"/><path d="M 0 ${W * 0.055} H ${W * 0.22}" stroke="${accent}" stroke-width="${W * 0.01}"/><circle cx="${W * 0.055}" cy="${W * 0.105}" r="${W * 0.018}" fill="${accent}"/></g>`;
    case "appointment_reminder":
      return `<g data-motion-template="appointment_reminder" transform="translate(${right - W * 0.13} ${H * 0.17})"><circle r="${W * 0.09}" fill="none" stroke="${accent}" stroke-width="${W * 0.012}"/><path d="M 0 0 V ${-W * 0.05 * p} M 0 0 L ${W * 0.045 * p} ${W * 0.025 * p}" stroke="${fg}" stroke-width="${W * 0.012}" stroke-linecap="round"/></g>`;
    case "seasonal_promotion":
      return `<g data-motion-template="seasonal_promotion" opacity="${p}">${[0, 1, 2, 3, 4, 5].map((n) => `<circle cx="${pad + ((n * 0.173) % 0.82) * W}" cy="${H * (0.1 + ((n * 0.117) % 0.22))}" r="${W * (0.012 + (n % 3) * 0.007)}" fill="${accent}" opacity="${0.25 + (n % 2) * 0.35}"/>`).join("")}</g>`;
    case "brand_story":
      return `<g data-motion-template="brand_story" opacity="${p}"><path d="M ${pad} ${H * 0.17} C ${W * 0.3} ${H * (0.08 + 0.08 * q)}, ${W * 0.62} ${H * 0.27}, ${right} ${H * 0.13}" fill="none" stroke="${accent}" stroke-width="${W * 0.012}"/><circle cx="${pad + (right - pad) * q}" cy="${H * 0.17}" r="${W * 0.026}" fill="${accent}"/></g>`;
    case "social_advertisement":
      return `<g data-motion-template="social_advertisement" transform="translate(${right - W * 0.22} ${H * 0.12})"><rect width="${W * 0.22}" height="${W * 0.22}" fill="${accent}" opacity="0.16"/><path d="M ${W * 0.06} ${W * 0.155} L ${W * 0.11} ${W * (0.07 + 0.03 * (1 - p))} L ${W * 0.16} ${W * 0.155} Z" fill="${accent}"/></g>`;
    case "testimonial_quote":
      return `<g data-motion-template="testimonial_quote" transform="translate(${right - W * 0.2} ${H * 0.13}) scale(${(0.8 + 0.2 * p).toFixed(3)})"><text x="0" y="${W * 0.14}" font-family="serif" font-size="${W * 0.24}" font-weight="700" fill="${accent}" opacity="0.35">“</text></g>`;
    case "hours_card":
      return `<g data-motion-template="hours_card" transform="translate(${right - W * 0.19 + (1 - p) * W * 0.12} ${H * 0.12})"><rect width="${W * 0.19}" height="${W * 0.19}" rx="${W * 0.025}" fill="${accent}" opacity="0.2"/><circle cx="${W * 0.095}" cy="${W * 0.095}" r="${W * 0.057}" fill="none" stroke="${accent}" stroke-width="${W * 0.01}"/><path d="M ${W * 0.095} ${W * 0.095} V ${W * 0.055} M ${W * 0.095} ${W * 0.095} L ${W * 0.13} ${W * 0.115}" stroke="${fg}" stroke-width="${W * 0.009}"/></g>`;
    case "cta_closing":
      return `<g data-motion-template="cta_closing" transform="translate(${W / 2} ${H * 0.16}) scale(${(0.5 + 0.5 * p).toFixed(3)})"><circle r="${W * 0.105}" fill="${accent}" opacity="0.2"/><path d="M ${-W * 0.04} 0 H ${W * 0.045} M ${W * 0.012} ${-W * 0.032} L ${W * 0.047} 0 L ${W * 0.012} ${W * 0.032}" fill="none" stroke="${accent}" stroke-width="${W * 0.012}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  }
}

/**
 * Pure: the same spec, kit and time always give the same frame. A video is just these frames in order,
 * which is what makes renders reproducible and retries safe.
 */
export function motionFrameSvg(
  spec: MotionSpec,
  kit: BrandKit,
  business: string,
  t0: number,
): { svg: string; width: number; height: number } {
  const st = spec.style ?? MotionStyleSchema.parse({});
  // slower brands still finish their entrance before the video ends
  const t = t0 >= spec.durationSec - 0.5 ? Math.max(t0, 4.2) : t0 * st.speed;
  const { width: W, height: H } = MOTION_FORMATS[spec.format];
  const tall = spec.format === "story";
  const pad = Math.round(W * 0.09);
  const inner = W - pad * 2;
  const p = paletteFor(kit, spec.colorway, "bold");
  const display = resolveFont(kit.typography.displayFamily);
  const body = resolveFont(kit.typography.bodyFamily);
  const radius =
    st.radius ??
    (kit.shape === "sharp" ? 0 : kit.shape === "rounded" ? 40 : 14);
  const head = (x: string) => (st.uppercase ? x.toUpperCase() : x);
  const els: string[] = [];
  const grp = (opacity: number, dy: number, inside: string) =>
    opacity <= 0.001
      ? ""
      : `<g opacity="${opacity.toFixed(3)}" transform="translate(0 ${dy.toFixed(1)})">${inside}</g>`;
  const txt = (
    x: number,
    y: number,
    size: number,
    fam: string,
    weight: number,
    fill: string,
    lines: string[],
    lh = 1.12,
  ) =>
    lines
      .map(
        (l, i) =>
          `<text x="${x}" y="${Math.round(y + i * size * lh)}" font-family="${xml(fam)}" font-size="${size}" font-weight="${weight}" fill="${fill}">${xml(l)}</text>`,
      )
      .join("");

  els.push(`<rect width="${W}" height="${H}" fill="${p.bg}"/>`);
  els.push(templateMotif(spec.template, W, H, pad, p.accent, p.fg, t));
  const sweep = easeOut(prog(t, 0, 0.9));
  els.push(
    `<circle cx="${(W * (1.1 - 0.25 * sweep)).toFixed(1)}" cy="${(H * 0.12).toFixed(1)}" r="${(W * 0.38 * sweep).toFixed(1)}" fill="${p.accent}" opacity="0.22"/>`,
  );
  els.push(
    `<rect x="${pad}" y="${pad + 60}" width="${(W * 0.14 * easeOut(prog(t, 0.2, 0.7))).toFixed(1)}" height="10" rx="5" fill="${p.accent}"/>`,
  );
  const wm = fit(
    business,
    inner,
    1,
    Math.round(W * 0.036),
    Math.round(W * 0.026),
  );
  els.push(
    grp(
      easeOut(prog(t, 0.1, 0.5)),
      0,
      txt(pad, pad + 30, wm.size, body, 700, p.fg, wm.lines),
    ),
  );

  // The same stack engine as stills: nothing overlaps or leaves the frame at any format.
  const unit = W;
  const k = Math.round(W * 0.032);
  const cs = Math.round(W * 0.038);
  const base = H - pad;
  const footerH =
    (spec.cta ? Math.round(cs * 2.2) : 0) +
    (spec.contact ? Math.round(k * 1.7) : 0);
  const footerTop = base - footerH;
  const itemBlocks: StackBlock[] = spec.items.map((it, n) => ({
    text: it,
    start: Math.round(unit * 0.044),
    min: Math.round(unit * 0.03),
    maxLines: 1,
    weight: 700,
    family: body,
    lh: 1.2,
    gap: n === spec.items.length - 1 ? 0 : 0.7,
  }));
  const blocks: StackBlock[] = [
    {
      text: head(spec.headline),
      start: Math.round(unit * (tall ? 0.115 : 0.095)),
      min: Math.round(unit * 0.045),
      maxLines: tall ? 5 : 3,
      weight: 700,
      family: display,
      lh: 1.08,
      gap: 0.5,
    },
    ...(spec.subline
      ? [
          {
            text: spec.subline,
            start: Math.round(unit * 0.04),
            min: Math.round(unit * 0.028),
            maxLines: tall ? 4 : 2,
            weight: 400,
            family: body,
            lh: 1.3,
            gap: 0.7,
          },
        ]
      : []),
    ...itemBlocks,
  ];
  const bodyTop = pad + 60 + Math.round(W * 0.05);
  const placed = layoutStack(
    blocks,
    inner - Math.round(W * 0.05),
    bodyTop,
    footerTop - Math.round(W * 0.03),
  );
  const firstItem = spec.subline ? 2 : 1;
  placed.forEach((pb, n) => {
    const isItem = n >= firstItem;
    const at = n === 0 ? 0.4 : !isItem ? 1.3 : 1.9 + (n - firstItem) * 0.5;
    const pr = easeOut(prog(t, at, n === 0 ? 0.8 : 0.6));
    const bullet = isItem
      ? `<circle cx="${pad + Math.round(pb.size * 0.25)}" cy="${pb.y - Math.round(pb.size * 0.3)}" r="${Math.round(pb.size * 0.2)}" fill="${p.accent}"/>`
      : "";
    const x = isItem ? pad + Math.round(pb.size * 0.9) : pad;
    els.push(
      grp(
        pr,
        (1 - pr) * (n === 0 ? 60 : 30) * st.travel,
        bullet + textEls(x, pb, p.fg),
      ),
    );
  });
  let fy = footerTop;
  if (spec.cta) {
    const bw = Math.min(inner, Math.round(spec.cta.length * cs * 0.6 + cs * 2));
    const cp = st.overshoot
      ? easeBack(prog(t, 3.0, 0.6))
      : easeOut(prog(t, 3.0, 0.6));
    const scale = 0.85 + 0.15 * clamp(cp, 0, 1.15);
    els.push(
      grp(
        clamp(cp * 1.5),
        0,
        `<g transform="translate(${pad} ${fy}) scale(${scale.toFixed(3)})"><rect width="${bw}" height="${Math.round(cs * 2.2)}" rx="${Math.min(radius, cs)}" fill="${p.accent}"/>${txt(Math.round(cs), Math.round(cs * 1.5), cs, body, 700, p.accentFg, [spec.cta.slice(0, 28)])}</g>`,
      ),
    );
    fy += Math.round(cs * 2.2);
  }
  if (spec.contact)
    els.push(
      grp(
        easeOut(prog(t, 3.4, 0.6)),
        0,
        txt(pad, fy + Math.round(k * 1.3), k, body, 400, p.fg, [
          spec.contact.slice(0, 60),
        ]),
      ),
    );
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${els.join("")}</svg>`,
    width: W,
    height: H,
  };
}

/** Times (seconds) of three poster frames used for the instant preview before any video is rendered. */
export const previewTimes = (spec: MotionSpec) => [
  1.2,
  spec.durationSec * 0.55,
  spec.durationSec - 0.1,
];
export const frameCount = (spec: MotionSpec) =>
  Math.round(spec.durationSec * FPS);
