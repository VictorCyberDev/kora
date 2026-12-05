import { z } from "zod";
import { loadDesignSkills, resolveVertical } from "@kora/creative";

/** Shared source-of-truth for editable graphics AND vector logos. Never accepts SVG markup from customers. */
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const coord = z.number().finite().min(-4000).max(8000);
const common = z.object({
  id: z.string().uuid(),
  x: coord,
  y: coord,
  width: z.number().finite().min(1).max(8000),
  height: z.number().finite().min(1).max(8000),
  rotation: z.number().finite().min(-360).max(360).default(0),
  opacity: z.number().finite().min(0).max(1).default(1),
  locked: z.boolean().default(false),
  fill: color,
});
export const graphicLayerSchema = z.discriminatedUnion("type", [
  common.extend({
    type: z.literal("text"),
    text: z.string().max(700),
    fontSize: z.number().int().min(6).max(380),
    fontFamily: z
      .enum(["sans-serif", "serif", "monospace"])
      .default("sans-serif"),
    weight: z.enum(["400", "600", "700", "900"]).default("600"),
    align: z.enum(["left", "center", "right"]).default("left"),
  }),
  common.extend({
    type: z.literal("rect"),
    radius: z.number().min(0).max(400).default(0),
  }),
  common.extend({ type: z.literal("ellipse") }),
  common.extend({
    type: z.literal("path"),
    d: z
      .string()
      .min(1)
      .max(5000)
      .regex(/^[MLHVCSQTAZmlhvcsqtaz0-9+.,\s-]+$/),
    stroke: color.default("#242424"),
    strokeWidth: z.number().finite().min(0).max(100).default(2),
    // SVG path coordinates are not automatically resized with layer bounds.
    // Optional for backwards compatibility with existing editable sources.
    viewBoxWidth: z.number().finite().min(1).max(8000).optional(),
    viewBoxHeight: z.number().finite().min(1).max(8000).optional(),
  }),
  common.extend({
    type: z.literal("line"),
    strokeWidth: z.number().min(0.5).max(100).default(4),
  }),
  common.extend({
    type: z.literal("image"),
    src: z
      .string()
      .url()
      .max(2000)
      .refine((value) => value.startsWith("https://")),
    alt: z.string().min(1).max(200),
    fit: z.enum(["cover", "contain"]).default("cover"),
    focalX: z.number().finite().min(0).max(1).default(0.5),
    focalY: z.number().finite().min(0).max(1).default(0.5),
  }),
]);
export type GraphicLayer = z.infer<typeof graphicLayerSchema>;
export const slideSchema = z.object({
  id: z.string().uuid(),
  width: z.number().int().min(128).max(4096),
  height: z.number().int().min(128).max(4096),
  background: color,
  layers: z.array(graphicLayerSchema).max(80),
});
export const creativeDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.enum([
    "flyer",
    "poster",
    "social",
    "story",
    "carousel",
    "banner",
    "logo",
    "ad",
    "thumbnail",
    "announcement",
    "event",
    "product",
  ]),
  title: z.string().trim().min(1).max(120),
  brandVersion: z.number().int().min(1).max(100000),
  approvedLogoId: z.string().uuid().nullable().default(null),
  approvedPhotoIds: z.array(z.string().uuid()).max(10).default([]),
  logoForm: z
    .enum([
      "wordmark",
      "lettermark",
      "monogram",
      "geometric",
      "abstract",
      "combination",
      "emblem",
      "icon",
    ])
    .nullable()
    .default(null),
  designSkillIds: z
    .array(z.string().regex(/^[a-z][a-z0-9-]{2,79}$/))
    .max(32)
    .default([]),
  slides: z.array(slideSchema).min(1).max(10),
  sourcePrompt: z.string().max(1000),
});
export type CreativeDocument = z.infer<typeof creativeDocumentSchema>;
export type CreativeKind = CreativeDocument["kind"];

export const createDocumentSchema = z.object({
  kind: creativeDocumentSchema.shape.kind,
  title: z.string().trim().min(1).max(120),
  headline: z.string().trim().min(1).max(120),
  description: z.string().trim().max(600).default(""),
  cta: z.string().trim().max(70).default(""),
  direction: z.number().int().min(0).max(2).default(0),
  slides: z.number().int().min(1).max(10).default(1),
  logoForm: z
    .enum([
      "wordmark",
      "lettermark",
      "monogram",
      "geometric",
      "abstract",
      "combination",
      "emblem",
      "icon",
    ])
    .default("combination"),
  customSize: z
    .object({
      width: z.number().int().min(128).max(4096),
      height: z.number().int().min(128).max(4096),
    })
    .optional(),
  photoId: z.string().uuid().optional(),
});
export const editDocumentSchema = z.object({
  revision: z.number().int().min(1),
  source: creativeDocumentSchema,
});
const uid = () => crypto.randomUUID();
function textLayer(
  text: string,
  x: number,
  y: number,
  width: number,
  fontSize: number,
  fill: string,
  weight: "400" | "600" | "700" | "900" = "600",
): Extract<GraphicLayer, { type: "text" }> {
  return {
    id: uid(),
    type: "text",
    x,
    y,
    width,
    height: Math.ceil(fontSize * 2.5),
    rotation: 0,
    opacity: 1,
    locked: false,
    fill,
    text,
    fontSize: Math.max(6, Math.min(380, Math.round(fontSize))),
    fontFamily: "sans-serif",
    weight,
    align: "left",
  };
}
/** Fit owner-supplied copy into a bounded multiline SVG text box without
 * dropping words, inventing claims or relying on browser-specific line wrapping. */
function fittedHeadline(
  copy: string,
  x: number,
  y: number,
  width: number,
  preferredSize: number,
  fill: string,
  weight: "400" | "600" | "700" | "900" = "900",
  maxHeight = Infinity,
): Extract<GraphicLayer, { type: "text" }> {
  const words = copy.trim().split(/\s+/).filter(Boolean);
  const wrap = (size: number) => {
    const maxChars = Math.max(8, Math.floor(width / (size * 0.63)));
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      if (line && line.length + 1 + word.length > maxChars) {
        lines.push(line);
        line = "";
      }
      if (word.length > maxChars) {
        if (line) lines.push(line);
        line = "";
        for (let i = 0; i < word.length; i += maxChars) {
          const part = word.slice(i, i + maxChars);
          if (part.length === maxChars) lines.push(part);
          else line = part;
        }
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    if (line) lines.push(line);
    return lines;
  };
  let fontSize = Math.min(100, Math.max(22, preferredSize));
  let lines = wrap(fontSize);
  while (
    (lines.length > 3 || lines.length * fontSize * 1.28 > maxHeight) &&
    fontSize > 14
  ) {
    fontSize = Math.max(14, fontSize - 2);
    lines = wrap(fontSize);
  }
  const layer = textLayer(
    lines.join("\n"),
    x,
    y,
    width,
    fontSize,
    fill,
    weight,
  );
  layer.height = Math.ceil(fontSize * 1.28 * Math.max(1, lines.length));
  return layer;
}

function rectangle(
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
  radius = 0,
): GraphicLayer {
  return {
    id: uid(),
    type: "rect",
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    locked: false,
    fill,
    radius,
  };
}
function ellipse(
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
): GraphicLayer {
  return {
    id: uid(),
    type: "ellipse",
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    locked: false,
    fill,
  };
}
function approvedImage(
  photo: NonNullable<
    Parameters<typeof buildCreativeDocument>[1]["approvedPhoto"]
  >,
  x: number,
  y: number,
  width: number,
  height: number,
): GraphicLayer {
  return {
    id: uid(),
    type: "image",
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    locked: false,
    fill: "#ffffff",
    src: photo.url,
    alt: photo.alt,
    fit: "cover",
    focalX: photo.focal.x,
    focalY: photo.focal.y,
  };
}
export function buildCreativeDocument(
  rawRequest: z.input<typeof createDocumentSchema>,
  brand: {
    version: number;
    name: string;
    typeVoice?: string;
    approvedLogo?: { id: string; source: CreativeDocument } | null;
    approvedPhoto?: {
      id: string;
      url: string;
      alt: string;
      focal: { x: number; y: number };
    } | null;
    colors?: {
      background: string;
      foreground: string;
      primary: string;
      accent: string;
    };
  },
): CreativeDocument {
  const request = createDocumentSchema.parse(rawRequest);
  const brandName = brand.name.slice(0, 80);
  const colors = brand.colors ?? {
    background: "#faf7f2",
    foreground: "#18181b",
    primary: "#7c3329",
    accent: "#cb8d64",
  };
  // Use the same pinned first-party adaptation of design guidance as Website
  // Studio. Industry comes only from owner-supplied text; the approved BrandOS
  // type voice wins over an inferred category.
  const vertical = resolveVertical(
    [brandName, request.headline, request.description].join(" "),
  );
  const designType =
    request.kind === "logo"
      ? "logo"
      : request.kind === "carousel"
        ? "carousel"
        : "graphic";
  const skills = loadDesignSkills({ industry: vertical.cluster }, designType);
  const typographicDirection = skills.rules.some(
    (rule) => rule.effect === "typography-hierarchy",
  );
  const typeVoice = brand.typeVoice ?? "";
  const displayFamily: "sans-serif" | "serif" | "monospace" =
    typographicDirection &&
    (/serif|fashion|luxury|heritage|roman|craft/.test(typeVoice) ||
      (typeVoice.length === 0 &&
        ["food", "beauty", "hospitality", "creative"].includes(
          vertical.cluster,
        )))
      ? "serif"
      : typographicDirection && /technical|futurist|utility/.test(typeVoice)
        ? "monospace"
        : "sans-serif";
  // The user, not an inference model, supplies all factual marketing claims.
  const dimension = {
    flyer: [1080, 1350],
    poster: [1200, 1800],
    social: [1080, 1080],
    story: [1080, 1920],
    carousel: [1080, 1080],
    banner: [1600, 900],
    logo: [1000, 1000],
    ad: [1200, 628],
    thumbnail: [1280, 720],
    announcement: [1080, 1350],
    event: [1080, 1350],
    product: [1080, 1080],
  } as const;
  const [width, height] = request.customSize
    ? [request.customSize.width, request.customSize.height]
    : dimension[request.kind];
  const slideCount = request.kind === "carousel" ? request.slides : 1;
  const slides = Array.from({ length: slideCount }, (_, index) => {
    const variant = (request.direction + index) % 3;
    const usesAlternateGrammar: Record<CreativeKind, boolean> = {
      flyer: false,
      poster: true,
      social: false,
      story: true,
      carousel: true,
      banner: false,
      logo: false,
      ad: true,
      thumbnail: true,
      announcement: false,
      event: true,
      product: false,
    };
    const composition =
      request.kind === "logo"
        ? variant
        : variant + (usesAlternateGrammar[request.kind] ? 3 : 0);
    const darkComposition = composition === 1 || composition === 4;
    const background = darkComposition ? colors.foreground : colors.background;
    const ink = darkComposition ? colors.background : colors.foreground;
    const highlight = darkComposition ? colors.accent : colors.primary;
    const header =
      index === 0 ? request.headline : request.description || request.headline;
    const layers: GraphicLayer[] = [];
    // Only the explicitly owner-approved logo may propagate. Its existing
    // vector geometry is reused, never hallucinated from the brand name.
    if (request.kind !== "logo" && brand.approvedLogo?.source.slides[0]) {
      for (const part of brand.approvedLogo.source.slides[0].layers
        .filter((l) => l.type !== "text")
        .slice(0, 8)) {
        const factor = 0.085;
        layers.push({
          ...part,
          ...(part.type === "path"
            ? {
                viewBoxWidth: part.viewBoxWidth ?? part.width,
                viewBoxHeight: part.viewBoxHeight ?? part.height,
              }
            : {}),
          id: uid(),
          x: Math.round(55 + part.x * factor),
          y: Math.round(25 + part.y * factor),
          width: Math.max(1, Math.round(part.width * factor)),
          height: Math.max(1, Math.round(part.height * factor)),
        });
      }
    }
    if (request.kind === "logo") {
      const form = request.logoForm;
      // Direction remains owner-selected, while a stable name signature keeps
      // two businesses choosing the same form from receiving the same mark.
      // This is deterministic layout variation, never trademark clearance.
      const brandSignature = Array.from(brandName).reduce(
        (total, character, position) =>
          (total + character.codePointAt(0)! * (position + 1)) % 997,
        0,
      );
      const logoVariant = (variant + brandSignature) % 3;
      const signatureOffset = (brandSignature % 37) - 18;
      const signatureSpan = 70 + (brandSignature % 91);
      const words = brandName.match(/[A-Za-z0-9]+/g) ?? [];
      const initials = (
        words.length > 1
          ? words
              .slice(0, 2)
              .map((w) => w[0])
              .join("")
          : brandName.slice(0, 2)
      ).toUpperCase();
      // True editable cubic and linear vector silhouettes, not letter tiles.
      const vectorMark = (d: string, fill: string): GraphicLayer => ({
        id: uid(),
        type: "path",
        x: signatureOffset,
        y: -Math.round(signatureOffset / 2),
        width: 1000,
        height: 1000,
        rotation: 0,
        opacity: 1,
        locked: false,
        fill,
        d,
        stroke: fill,
        strokeWidth: 0,
      });
      const symbol = () => {
        if (logoVariant === 0) {
          // Twin directional ribbons with a purposeful negative-space channel.
          layers.push(
            vectorMark(
              "M 155 675 L 360 205 L 545 675 L 408 675 L 360 505 L 292 675 Z",
              highlight,
            ),
          );
          layers.push(
            vectorMark(
              "M 490 675 L 680 205 L 870 675 L 735 675 L 680 505 L 625 675 Z",
              highlight,
            ),
          );
          layers.push(rectangle(320, 723, 415, 12, ink, 6));
        } else if (logoVariant === 1) {
          // Open arch with a cut-through opening; reads at monochrome size.
          layers.push(
            vectorMark(
              "M 185 705 C 185 350 315 170 500 170 C 685 170 815 350 815 705 L 685 705 C 685 445 615 315 500 315 C 385 315 315 445 315 705 Z",
              highlight,
            ),
          );
          layers.push(rectangle(365, 760, 270, 18, ink, 8));
        } else {
          // Interlocking flowing surfaces; distinct from arches and ribbons.
          layers.push(
            vectorMark(
              "M 180 570 C 285 275 520 180 805 295 C 655 360 515 505 435 770 C 355 665 285 605 180 570 Z",
              highlight,
            ),
          );
          layers.push(
            vectorMark(
              "M 820 575 C 715 775 485 825 230 715 C 380 640 500 525 590 305 C 685 410 755 515 820 575 Z",
              ink,
            ),
          );
        }
      };
      const wordmark = (y: number, size = 84, x = 90, boxWidth = 820) => {
        const fit = Math.max(
          30,
          Math.min(size, boxWidth / (brandName.length * 0.58)),
        );
        const mark = textLayer(brandName, x, y, boxWidth, fit, ink, "700");
        mark.fontFamily = displayFamily;
        layers.push(mark);
      };
      if (form === "wordmark") {
        if (logoVariant === 0) {
          wordmark(360, 115);
          layers.push(
            rectangle(
              92,
              545,
              Math.min(800, brandName.length * 18 + signatureSpan),
              8,
              highlight,
              4,
            ),
          );
        } else if (logoVariant === 1) {
          layers.push(rectangle(90, 315, 14, 205, highlight, 7));
          wordmark(355, 108, 135, 745);
          layers.push(
            rectangle(125 + signatureOffset, 545, signatureSpan, 10, ink, 5),
          );
        } else {
          layers.push({
            id: uid(),
            type: "ellipse",
            x: 88,
            y: 350,
            width: 28,
            height: 28,
            rotation: 0,
            opacity: 1,
            locked: false,
            fill: highlight,
          });
          wordmark(390, 108);
          layers.push(
            rectangle(90, 548, 720 + (brandSignature % 71), 3, ink, 2),
          );
        }
      } else if (form === "lettermark") {
        layers.push(textLayer(initials, 220, 190, 570, 290, highlight, "900"));
        if (logoVariant === 0)
          layers.push(
            rectangle(
              210 + signatureOffset,
              640,
              520 + signatureSpan,
              12,
              ink,
              5,
            ),
          );
        else if (logoVariant === 1)
          layers.push(
            rectangle(
              178,
              178 + signatureOffset,
              16,
              500 + signatureSpan,
              ink,
              8,
            ),
          );
        else {
          layers.push({
            id: uid(),
            type: "ellipse",
            x: 710 + signatureOffset,
            y: 590,
            width: 54,
            height: 54,
            rotation: 0,
            opacity: 1,
            locked: false,
            fill: ink,
          });
          layers.push(
            rectangle(220, 670, 230 + signatureSpan, 7, highlight, 4),
          );
        }
      } else if (form === "monogram") {
        if (logoVariant === 1) {
          layers.push({
            id: uid(),
            type: "ellipse",
            x: 170,
            y: 140,
            width: 660,
            height: 660,
            rotation: 0,
            opacity: 1,
            locked: false,
            fill: highlight,
          });
        } else {
          layers.push(
            rectangle(
              170,
              140,
              660,
              660,
              highlight,
              logoVariant === 0 ? 95 : 0,
            ),
          );
        }
        layers.push(textLayer(initials, 260, 260, 520, 250, background, "900"));
      } else if (form === "emblem") {
        layers.push({
          id: uid(),
          type: "ellipse",
          x: 155,
          y: 115,
          width: 690,
          height: 690,
          rotation: 0,
          opacity: 1,
          locked: false,
          fill: highlight,
        });
        layers.push({
          id: uid(),
          type: "ellipse",
          x: 205,
          y: 165,
          width: 590,
          height: 590,
          rotation: 0,
          opacity: 1,
          locked: false,
          fill: background,
        });
        layers.push(textLayer(initials, 380, 300, 400, 165, ink, "900"));
        wordmark(820, 52);
      } else {
        symbol();
        if (form === "combination" || form === "geometric") wordmark(825, 70);
        if (form === "abstract") {
          // A deliberately offset counterform prevents the abstract option
          // from collapsing into the same silhouette as the clean icon form.
          layers.push({
            id: uid(),
            type: "ellipse",
            x: 555 + signatureOffset,
            y: 410 - Math.round(signatureOffset / 2),
            width: 135,
            height: 135,
            rotation: 0,
            opacity: 1,
            locked: false,
            fill: ink,
          });
          layers.push(rectangle(300 + signatureOffset, 735, 230, 12, ink, 6));
        }
      }
    } else if (brand.approvedPhoto) {
      // Approved owner media receives a dedicated layout instead of being
      // dropped over typography after generation. Each direction reserves a
      // real image region and keeps copy/CTA in non-overlapping zones.
      const photo = brand.approvedPhoto;
      const margin = Math.round(width * 0.075);
      const headlineSize = Math.min(94, Math.round(width * 0.076));
      const hasDescription =
        index === 0 &&
        !!request.description &&
        request.description.trim() !== header.trim();
      if (variant === 0) {
        const imageHeight = Math.round(height * 0.36);
        layers.push(approvedImage(photo, 0, 0, width, imageHeight));
        layers.push(rectangle(0, imageHeight, width, 10, highlight));
        layers.push(
          textLayer(
            brandName.toUpperCase(),
            margin,
            Math.round(height * 0.415),
            width - margin * 2,
            25,
            ink,
            "700",
          ),
        );
        const headlineTop = Math.round(height * 0.49);
        const headlineBottom = Math.round(
          height * (hasDescription ? 0.65 : request.cta ? 0.8 : 0.94),
        );
        const headline = fittedHeadline(
          header,
          margin,
          headlineTop,
          width - margin * 2,
          headlineSize,
          ink,
          "900",
          headlineBottom - headlineTop,
        );
        headline.fontFamily = displayFamily;
        layers.push(headline);
        if (hasDescription) {
          const top = Math.max(
            Math.round(height * 0.68),
            headlineTop + headline.height + 10,
          );
          const bottom = Math.round(height * (request.cta ? 0.8 : 0.94));
          if (bottom > top + 16)
            layers.push(
              fittedHeadline(
                request.description,
                margin,
                top,
                width - margin * 2,
                27,
                ink,
                "400",
                bottom - top,
              ),
            );
        }
        if (request.cta) {
          const top = Math.round(height * 0.84);
          layers.push(
            rectangle(margin, top, width - margin * 2, 78, highlight, 6),
          );
          layers.push(
            textLayer(
              request.cta,
              margin + 20,
              top + 13,
              width - margin * 2 - 40,
              27,
              background,
              "700",
            ),
          );
        }
      } else if (variant === 1) {
        const imageX = Math.round(width * 0.57);
        layers.push(approvedImage(photo, imageX, 0, width - imageX, height));
        layers.push(rectangle(imageX - 9, 0, 9, height, highlight));
        const textWidth = imageX - margin * 1.45;
        layers.push(
          textLayer(
            brandName.toUpperCase(),
            margin,
            Math.round(height * 0.09),
            textWidth,
            24,
            ink,
            "700",
          ),
        );
        const headlineTop = Math.round(height * 0.24);
        const headlineBottom = Math.round(
          height * (hasDescription ? 0.55 : request.cta ? 0.73 : 0.92),
        );
        const headline = fittedHeadline(
          header,
          margin,
          headlineTop,
          textWidth,
          Math.round(headlineSize * 0.76),
          ink,
          "900",
          headlineBottom - headlineTop,
        );
        headline.fontFamily = displayFamily;
        layers.push(headline);
        if (hasDescription) {
          const top = Math.max(
            Math.round(height * 0.59),
            headlineTop + headline.height + 10,
          );
          const bottom = Math.round(height * (request.cta ? 0.73 : 0.92));
          if (bottom > top + 16)
            layers.push(
              fittedHeadline(
                request.description,
                margin,
                top,
                textWidth,
                25,
                ink,
                "400",
                bottom - top,
              ),
            );
        }
        if (request.cta) {
          const top = Math.round(height * 0.78);
          layers.push(rectangle(margin, top, textWidth, 76, highlight, 6));
          layers.push(
            textLayer(
              request.cta,
              margin + 18,
              top + 13,
              textWidth - 36,
              25,
              background,
              "700",
            ),
          );
        }
      } else {
        layers.push(
          textLayer(
            brandName.toUpperCase(),
            margin,
            Math.round(height * 0.07),
            width - margin * 2,
            25,
            ink,
            "700",
          ),
        );
        const headlineTop = Math.round(height * 0.15);
        const headlineBottom = Math.round(height * 0.3);
        const headline = fittedHeadline(
          header,
          margin,
          headlineTop,
          width - margin * 2,
          Math.round(headlineSize * 0.78),
          ink,
          "900",
          headlineBottom - headlineTop,
        );
        headline.fontFamily = displayFamily;
        layers.push(headline);
        const imageTop = Math.round(height * 0.35);
        const imageHeight = Math.round(height * 0.36);
        layers.push(
          approvedImage(
            photo,
            margin,
            imageTop,
            width - margin * 2,
            imageHeight,
          ),
        );
        layers.push(
          rectangle(
            margin,
            imageTop + imageHeight,
            width - margin * 2,
            8,
            highlight,
          ),
        );
        if (hasDescription) {
          const top = Math.round(height * 0.75);
          const bottom = Math.round(height * (request.cta ? 0.83 : 0.94));
          if (bottom > top + 16)
            layers.push(
              fittedHeadline(
                request.description,
                margin,
                top,
                Math.round((width - margin * 2) * 0.58),
                25,
                ink,
                "400",
                bottom - top,
              ),
            );
        }
        if (request.cta) {
          const top = Math.round(height * 0.86);
          const actionWidth = Math.round((width - margin * 2) * 0.52);
          layers.push(
            rectangle(
              width - margin - actionWidth,
              top,
              actionWidth,
              72,
              ink,
              6,
            ),
          );
          const action = textLayer(
            request.cta,
            width - margin - actionWidth + 16,
            top + 12,
            actionWidth - 32,
            25,
            background,
            "700",
          );
          action.align = "right";
          layers.push(action);
        }
      }
    } else {
      // Different editorial systems rather than the same poster recolored.
      // Every visible word still comes exclusively from the owner brief.
      const margin = Math.round(width * 0.075);
      const headlineSize = Math.min(100, Math.round(width * 0.082));
      if (composition === 0) {
        // Editorial: generous paper, a large serif declaration and a fine rule.
        layers.push(rectangle(0, 0, width, 22, highlight));
        const identity = textLayer(
          brandName.toUpperCase(),
          margin,
          Math.round(height * 0.09),
          width - margin * 2,
          28,
          ink,
          "700",
        );
        layers.push(identity);
        layers.push(
          rectangle(
            margin,
            Math.round(height * 0.2),
            width * 0.18,
            6,
            highlight,
          ),
        );
        const headlineTop = Math.round(height * 0.29);
        const hasSupportingCopy =
          index === 0 &&
          !!request.description &&
          request.description.trim() !== header.trim();
        const ctaTextTop = Math.round(height * 0.805);
        const headlineBottom = Math.round(
          height * (hasSupportingCopy ? 0.56 : request.cta ? 0.805 : 0.93),
        );
        const headline = fittedHeadline(
          header,
          margin,
          headlineTop,
          width - margin * 2,
          headlineSize,
          ink,
          "700",
          (request.cta && !hasSupportingCopy
            ? ctaTextTop - 12
            : headlineBottom) - headlineTop,
        );
        headline.fontFamily = displayFamily;
        layers.push(headline);
        if (hasSupportingCopy) {
          const descriptionTop = Math.max(
            Math.round(height * 0.57),
            headlineTop + headline.height + 12,
          );
          const descriptionBottom = Math.round(
            height * (request.cta ? 0.76 : 0.94),
          );
          if (descriptionBottom > descriptionTop + 16) {
            layers.push(
              fittedHeadline(
                request.description,
                margin,
                descriptionTop,
                width - margin * 2,
                30,
                ink,
                "400",
                descriptionBottom - descriptionTop,
              ),
            );
          }
        }
        if (request.cta) {
          layers.push(
            rectangle(
              margin,
              Math.round(height * 0.79),
              width * 0.55,
              90,
              highlight,
              8,
            ),
          );
          layers.push(
            textLayer(
              request.cta,
              margin + 24,
              ctaTextTop,
              width * 0.5,
              30,
              background,
              "700",
            ),
          );
        }
      } else if (composition === 1) {
        // Cinematic: dark surround and a centered typographic composition.
        layers.push(
          rectangle(0, 0, Math.round(width * 0.018), height, highlight),
        );
        layers.push(
          rectangle(width * 0.33, height * 0.19, width * 0.34, 5, highlight),
        );
        const identity = textLayer(
          brandName.toUpperCase(),
          margin,
          Math.round(height * 0.08),
          width - margin * 2,
          26,
          ink,
          "600",
        );
        identity.align = "center";
        layers.push(identity);
        const hasDescription =
          index === 0 &&
          !!request.description &&
          request.description.trim() !== header.trim();
        const headlineStart = Math.round(height * 0.32);
        const headlineEnd = Math.round(
          height * (hasDescription ? 0.57 : request.cta ? 0.8 : 0.95),
        );
        const headline = fittedHeadline(
          header,
          margin,
          headlineStart,
          width - margin * 2,
          Math.round(headlineSize * 0.92),
          ink,
          "900",
          headlineEnd - headlineStart,
        );
        headline.align = "center";
        headline.fontFamily = displayFamily;
        layers.push(headline);
        if (hasDescription) {
          const descriptionTop = Math.max(
            Math.round(height * 0.59),
            headlineStart + headline.height + 12,
          );
          const descriptionBottom = Math.round(
            height * (request.cta ? 0.79 : 0.95),
          );
          if (descriptionBottom > descriptionTop + 16) {
            const description = fittedHeadline(
              request.description,
              margin * 1.5,
              descriptionTop,
              width - margin * 3,
              30,
              ink,
              "400",
              descriptionBottom - descriptionTop,
            );
            description.align = "center";
            layers.push(description);
          }
        }
        if (request.cta) {
          const action = textLayer(
            request.cta,
            margin,
            Math.round(height * 0.82),
            width - margin * 2,
            31,
            highlight,
            "700",
          );
          action.align = "center";
          layers.push(action);
        }
      } else if (composition === 2) {
        // Asymmetric: a strong color field and a narrow right-hand editorial column.
        const rail = Math.round(width * 0.26);
        const gap = Math.round(width * 0.06);
        const left = rail + gap;
        const available = width - left - margin;
        layers.push(rectangle(0, 0, rail, height, highlight));
        layers.push(
          rectangle(
            left,
            Math.round(height * 0.23),
            available * 0.24,
            6,
            highlight,
          ),
        );
        const identity = textLayer(
          brandName.toUpperCase(),
          left,
          Math.round(height * 0.09),
          available,
          27,
          ink,
          "700",
        );
        layers.push(identity);
        const hasDescription =
          index === 0 &&
          !!request.description &&
          request.description.trim() !== header.trim();
        const headlineStart = Math.round(height * 0.32);
        const headlineEnd = Math.round(
          height * (hasDescription ? 0.58 : request.cta ? 0.79 : 0.94),
        );
        const headline = fittedHeadline(
          header,
          left,
          headlineStart,
          available,
          Math.round(headlineSize * 0.72),
          ink,
          "900",
          headlineEnd - headlineStart,
        );
        headline.fontFamily = displayFamily;
        layers.push(headline);
        if (hasDescription) {
          const descriptionTop = Math.max(
            Math.round(height * 0.6),
            headlineStart + headline.height + 12,
          );
          const descriptionBottom = Math.round(
            height * (request.cta ? 0.78 : 0.94),
          );
          if (descriptionBottom > descriptionTop + 16) {
            layers.push(
              fittedHeadline(
                request.description,
                left,
                descriptionTop,
                available,
                28,
                ink,
                "400",
                descriptionBottom - descriptionTop,
              ),
            );
          }
        }
        if (request.cta) {
          layers.push(
            rectangle(left, Math.round(height * 0.81), available, 88, ink, 8),
          );
          layers.push(
            textLayer(
              request.cta,
              left + 18,
              Math.round(height * 0.825),
              available - 36,
              27,
              background,
              "700",
            ),
          );
        }
      } else if (composition === 3) {
        // Modular campaign grid: numbered issue marker, split columns and a
        // deliberately compact action cell. It remains useful without imagery.
        const gutter = Math.round(width * 0.045);
        const contentWidth = width - margin * 2;
        const markerSize = Math.max(58, Math.round(width * 0.095));
        layers.push(
          rectangle(margin, margin, markerSize, markerSize, highlight),
        );
        const issue = textLayer(
          String(index + 1).padStart(2, "0"),
          margin,
          margin + Math.round(markerSize * 0.18),
          markerSize,
          Math.round(markerSize * 0.36),
          background,
          "900",
        );
        issue.align = "center";
        layers.push(issue);
        layers.push(
          textLayer(
            brandName.toUpperCase(),
            margin + markerSize + gutter,
            margin + Math.round(markerSize * 0.2),
            contentWidth - markerSize - gutter,
            27,
            ink,
            "700",
          ),
        );
        layers.push(
          rectangle(margin, Math.round(height * 0.205), contentWidth, 4, ink),
        );
        const hasDescription =
          index === 0 &&
          !!request.description &&
          request.description.trim() !== header.trim();
        const headlineTop = Math.round(height * 0.27);
        const headlineBottom = Math.round(
          height * (hasDescription ? 0.54 : request.cta ? 0.76 : 0.93),
        );
        const headline = fittedHeadline(
          header,
          margin,
          headlineTop,
          contentWidth,
          Math.round(headlineSize * 0.83),
          ink,
          "900",
          headlineBottom - headlineTop,
        );
        headline.fontFamily = displayFamily;
        layers.push(headline);
        if (hasDescription) {
          const descriptionTop = Math.max(
            Math.round(height * 0.575),
            headlineTop + headline.height + 12,
          );
          const descriptionBottom = Math.round(
            height * (request.cta ? 0.76 : 0.94),
          );
          if (descriptionBottom > descriptionTop + 16) {
            layers.push(
              fittedHeadline(
                request.description,
                margin + Math.round(contentWidth * 0.34),
                descriptionTop,
                Math.round(contentWidth * 0.66),
                28,
                ink,
                "400",
                descriptionBottom - descriptionTop,
              ),
            );
          }
        }
        if (request.cta) {
          const ctaTop = Math.round(height * 0.81);
          layers.push(rectangle(margin, ctaTop, contentWidth, 3, highlight));
          layers.push(
            textLayer(
              request.cta,
              margin,
              ctaTop + 20,
              contentWidth,
              28,
              ink,
              "700",
            ),
          );
        }
      } else if (composition === 4) {
        // Bold poster: an oversized typographic field counterbalanced by an
        // offset accent slab. It is intentionally dense, not a recolored card.
        layers.push(
          rectangle(
            Math.round(width * 0.73),
            0,
            Math.round(width * 0.27),
            Math.round(height * 0.43),
            highlight,
          ),
        );
        layers.push(
          ellipse(
            Math.round(width * 0.77),
            Math.round(height * 0.08),
            Math.round(width * 0.12),
            Math.round(width * 0.12),
            background,
          ),
        );
        layers.push(
          textLayer(
            brandName.toUpperCase(),
            margin,
            Math.round(height * 0.075),
            Math.round(width * 0.58),
            26,
            ink,
            "700",
          ),
        );
        const hasDescription =
          index === 0 &&
          !!request.description &&
          request.description.trim() !== header.trim();
        const headlineTop = Math.round(height * 0.23);
        const headlineBottom = Math.round(
          height * (hasDescription ? 0.54 : request.cta ? 0.75 : 0.93),
        );
        const headline = fittedHeadline(
          header,
          margin,
          headlineTop,
          width - margin * 1.55,
          Math.round(headlineSize * 1.04),
          ink,
          "900",
          headlineBottom - headlineTop,
        );
        headline.fontFamily = displayFamily;
        layers.push(headline);
        if (hasDescription) {
          const descriptionTop = Math.max(
            Math.round(height * 0.58),
            headlineTop + headline.height + 12,
          );
          const descriptionBottom = Math.round(
            height * (request.cta ? 0.76 : 0.94),
          );
          if (descriptionBottom > descriptionTop + 16) {
            layers.push(
              fittedHeadline(
                request.description,
                margin,
                descriptionTop,
                Math.round(width * 0.62),
                29,
                ink,
                "400",
                descriptionBottom - descriptionTop,
              ),
            );
          }
        }
        if (request.cta) {
          const ctaTop = Math.round(height * 0.81);
          layers.push(
            rectangle(margin, ctaTop, width - margin * 2, 86, highlight),
          );
          layers.push(
            textLayer(
              request.cta,
              margin + 22,
              ctaTop + 15,
              width - margin * 2 - 44,
              29,
              background,
              "900",
            ),
          );
        }
      } else {
        // Framed catalogue: a precise inset frame, large editorial title and
        // lower-right information block suited to services and product ranges.
        const inset = Math.round(width * 0.045);
        const frameWidth = width - inset * 2;
        layers.push(rectangle(inset, inset, frameWidth, 5, ink));
        layers.push(rectangle(inset, height - inset - 5, frameWidth, 5, ink));
        layers.push(rectangle(inset, inset, 5, height - inset * 2, ink));
        layers.push(
          rectangle(width - inset - 5, inset, 5, height - inset * 2, ink),
        );
        layers.push(
          textLayer(
            brandName.toUpperCase(),
            margin,
            Math.round(height * 0.085),
            width - margin * 2,
            25,
            ink,
            "700",
          ),
        );
        layers.push(
          rectangle(
            Math.round(width * 0.67),
            Math.round(height * 0.1),
            Math.round(width * 0.18),
            12,
            highlight,
          ),
        );
        const hasDescription =
          index === 0 &&
          !!request.description &&
          request.description.trim() !== header.trim();
        const headlineTop = Math.round(height * 0.27);
        const headlineBottom = Math.round(
          height * (hasDescription ? 0.54 : request.cta ? 0.76 : 0.91),
        );
        const headline = fittedHeadline(
          header,
          margin,
          headlineTop,
          Math.round(width * 0.7),
          Math.round(headlineSize * 0.86),
          ink,
          "700",
          headlineBottom - headlineTop,
        );
        headline.fontFamily = displayFamily;
        layers.push(headline);
        if (hasDescription) {
          const descriptionTop = Math.max(
            Math.round(height * 0.585),
            headlineTop + headline.height + 12,
          );
          const descriptionBottom = Math.round(
            height * (request.cta ? 0.76 : 0.92),
          );
          if (descriptionBottom > descriptionTop + 16) {
            const description = fittedHeadline(
              request.description,
              Math.round(width * 0.37),
              descriptionTop,
              width - Math.round(width * 0.37) - margin,
              27,
              ink,
              "400",
              descriptionBottom - descriptionTop,
            );
            description.align = "right";
            layers.push(description);
          }
        }
        if (request.cta) {
          const ctaTop = Math.round(height * 0.81);
          const ctaWidth = Math.round(width * 0.49);
          layers.push(
            rectangle(width - margin - ctaWidth, ctaTop, ctaWidth, 84, ink),
          );
          const action = textLayer(
            request.cta,
            width - margin - ctaWidth + 18,
            ctaTop + 15,
            ctaWidth - 36,
            27,
            background,
            "700",
          );
          action.align = "right";
          layers.push(action);
        }
      }
    }
    return { id: uid(), width, height, background, layers };
  });
  return creativeDocumentSchema.parse({
    schemaVersion: 1,
    kind: request.kind,
    title: request.title,
    brandVersion: brand.version,
    approvedLogoId: brand.approvedLogo?.id ?? null,
    approvedPhotoIds: brand.approvedPhoto ? [brand.approvedPhoto.id] : [],
    logoForm: request.kind === "logo" ? request.logoForm : null,
    designSkillIds: skills.entries.map((entry) => entry.id),
    slides,
    sourcePrompt: request.headline,
  });
}
const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
export function renderSlideSvg(
  slide: z.infer<typeof slideSchema>,
  options: { transparentBackground?: boolean } = {},
): string {
  const safe = slideSchema.parse(slide);
  const contents = safe.layers
    .map((layer) => {
      const transform = `translate(${layer.x} ${layer.y}) rotate(${layer.rotation} ${layer.width / 2} ${layer.height / 2})`;
      const attributes = `opacity="${layer.opacity}" transform="${transform}"`;
      if (layer.type === "rect")
        return `<rect ${attributes} width="${layer.width}" height="${layer.height}" rx="${layer.radius}" fill="${layer.fill}"/>`;
      if (layer.type === "ellipse")
        return `<ellipse ${attributes} cx="${layer.width / 2}" cy="${layer.height / 2}" rx="${layer.width / 2}" ry="${layer.height / 2}" fill="${layer.fill}"/>`;
      if (layer.type === "path") {
        const scaleX = layer.width / (layer.viewBoxWidth ?? layer.width);
        const scaleY = layer.height / (layer.viewBoxHeight ?? layer.height);
        return `<path opacity="${layer.opacity}" transform="${transform} scale(${scaleX} ${scaleY})" d="${esc(layer.d)}" fill="${layer.fill}" stroke="${layer.stroke}" stroke-width="${layer.strokeWidth}"/>`;
      }
      if (layer.type === "image") {
        const x =
          layer.focalX < 1 / 3
            ? "xMin"
            : layer.focalX > 2 / 3
              ? "xMax"
              : "xMid";
        const y =
          layer.focalY < 1 / 3
            ? "YMin"
            : layer.focalY > 2 / 3
              ? "YMax"
              : "YMid";
        return `<image ${attributes} width="${layer.width}" height="${layer.height}" href="${esc(layer.src)}" preserveAspectRatio="${x}${y} ${layer.fit === "cover" ? "slice" : "meet"}"/>`;
      }
      if (layer.type === "line")
        return `<line ${attributes} x1="0" y1="0" x2="${layer.width}" y2="${layer.height}" stroke-width="${layer.strokeWidth}" stroke="${layer.fill}"/>`;
      const anchor =
        layer.align === "center"
          ? "middle"
          : layer.align === "right"
            ? "end"
            : "start";
      const anchorX =
        layer.align === "center"
          ? layer.width / 2
          : layer.align === "right"
            ? layer.width
            : 0;
      const lines = layer.text
        .split("\n")
        .slice(0, 12)
        .map(
          (line, i) =>
            `<tspan x="${anchorX}" dy="${i === 0 ? layer.fontSize : layer.fontSize * 1.2}">${esc(line)}</tspan>`,
        )
        .join("");
      return `<text ${attributes} font-family="${layer.fontFamily}" font-size="${layer.fontSize}" font-weight="${layer.weight}" text-anchor="${anchor}" fill="${layer.fill}">${lines}</text>`;
    })
    .join("");
  const background = options.transparentBackground
    ? ""
    : `<rect width="100%" height="100%" fill="${safe.background}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${safe.width} ${safe.height}" width="${safe.width}" height="${safe.height}" role="img">${background}${contents}</svg>`;
}

/**
 * Portable vector proof sheet for an editable logo source. It includes the
 * approved colour artwork, one-colour applications, reverse use and real
 * 32/64/128px size checks. It is evidence for owner review, not trademark
 * clearance or a claim that a human designer approved the mark.
 */
export function renderLogoProofSheetSvg(input: CreativeDocument): string {
  const source = creativeDocumentSchema.parse(input);
  if (source.kind !== "logo")
    throw new Error("A logo proof sheet requires a logo document.");
  const base = source.slides[0]!;
  const recolor = (fill: string) => ({
    ...structuredClone(base),
    background: "#FFFFFF",
    layers: base.layers.map((layer) => ({
      ...structuredClone(layer),
      fill,
      ...(layer.type === "path" ? { stroke: fill } : {}),
    })),
  });
  const data = (slide: z.infer<typeof slideSchema>) =>
    `data:image/svg+xml;base64,${Buffer.from(
      renderSlideSvg(slide, { transparentBackground: true }),
    ).toString("base64")}`;
  const colour = data(base);
  const mono = data(recolor("#111111"));
  const reverse = data(recolor("#FFFFFF"));
  const title = esc(source.title);
  const image = (
    href: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ) =>
    `<image href="${href}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1120" width="1600" height="1120" role="img" aria-labelledby="title description">
  <title id="title">${title} logo proof sheet</title>
  <desc id="description">Colour, monochrome, reverse and small-size logo applications for owner review.</desc>
  <rect width="1600" height="1120" fill="#F4F0E8"/>
  <text x="80" y="92" font-family="sans-serif" font-size="24" font-weight="700" fill="#111111">KREVSTUDIO · LOGO PROOF SHEET</text>
  <text x="80" y="154" font-family="serif" font-size="54" font-weight="700" fill="#111111">${title}</text>
  <text x="80" y="198" font-family="sans-serif" font-size="18" fill="#514D55">Vector applications · BrandOS version ${source.brandVersion} · owner review required</text>
  <rect x="80" y="246" width="680" height="360" rx="24" fill="#FFFFFF"/>
  <text x="112" y="292" font-family="sans-serif" font-size="18" font-weight="700" fill="#111111">PRIMARY COLOUR</text>
  ${image(colour, 160, 316, 520, 240)}
  <rect x="840" y="246" width="680" height="360" rx="24" fill="#111111"/>
  <text x="872" y="292" font-family="sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">REVERSE</text>
  ${image(reverse, 920, 316, 520, 240)}
  <rect x="80" y="646" width="680" height="300" rx="24" fill="#FFFFFF"/>
  <text x="112" y="692" font-family="sans-serif" font-size="18" font-weight="700" fill="#111111">ONE COLOUR</text>
  ${image(mono, 190, 710, 460, 190)}
  <rect x="840" y="646" width="680" height="300" rx="24" fill="#FFFFFF"/>
  <text x="872" y="692" font-family="sans-serif" font-size="18" font-weight="700" fill="#111111">SMALL-SIZE CHECK</text>
  ${image(colour, 910, 778, 32, 32)}
  ${image(colour, 1045, 746, 64, 64)}
  ${image(colour, 1215, 714, 128, 128)}
  <text x="910" y="860" font-family="sans-serif" font-size="15" fill="#514D55">32 px</text>
  <text x="1045" y="860" font-family="sans-serif" font-size="15" fill="#514D55">64 px</text>
  <text x="1215" y="860" font-family="sans-serif" font-size="15" fill="#514D55">128 px</text>
  <line x1="80" y1="1010" x2="1520" y2="1010" stroke="#C8C0B7"/>
  <text x="80" y="1054" font-family="sans-serif" font-size="16" fill="#514D55">Check legibility, spacing and reproduction before approval. This proof does not provide trademark clearance.</text>
  </svg>`;
}
