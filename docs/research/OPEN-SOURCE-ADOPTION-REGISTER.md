# Open-source adoption register

The machine-readable authority is `third_party/runtime-adoption.json`; `pnpm oss:verify` fails when a declared dependency range, locked version or approved license drifts without review. The separate `third_party/manifest.json` remains authoritative for development-time design guidance and its pinned upstream commits.

## Current decisions

| Component            |  Locked version | License    | Krevstudio use                                         | Decision                                                                         |
| -------------------- | --------------: | ---------- | ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Puck                 |          0.24.0 | MIT        | Structured Website Studio editing                      | Extend the existing SiteSpec v3 integration; do not add another website renderer |
| React / React Router | 18.3.1 / 6.30.6 | MIT        | Customer UI and route boundaries                       | Retain                                                                           |
| Fastify              |          5.12.5 | MIT        | Control-plane API                                      | Retain with existing authentication, validation and rate limits                  |
| postgres             |           3.4.9 | Unlicense  | PostgreSQL access                                      | Retain; migrations and tenant authorization remain authoritative                 |
| Zod                  |           4.6.5 | MIT        | Typed untrusted-input, provider and artifact contracts | Retain                                                                           |
| Sharp                |          0.35.5 | Apache-2.0 | Bounded image transforms                               | Retain with size, pixel and resource limits                                      |
| resvg-js             |           2.6.2 | MPL-2.0    | Trusted vector rasterization                           | Retain; customer SVG markup is not accepted                                      |

GrapesJS, Fabric.js, Konva, Excalidraw, Tiptap, Lexical, GSAP, Motion Canvas, Remotion, React Flow, PostHog and OpenTelemetry are not current runtime dependencies. Each would either duplicate an existing authority or introduce privacy, operational or maintenance cost without a measured launch-critical gap. This is a reversible engineering decision, not a claim that those projects lack useful capabilities.

## Security and maintenance rules

- Exact versions are resolved by the lockfile; dependency changes require the normal CI matrix.
- Native media libraries remain server-only and operate on bounded, validated inputs.
- External telemetry is not adopted until consent, data residency, retention and cost are approved.
- No upstream editor or agent framework may bypass BrandOS, Business Facts, tenant authorization, immutable versions or owner approval.
- A library is adopted for a specific capability, never merely because a competitor uses it.
