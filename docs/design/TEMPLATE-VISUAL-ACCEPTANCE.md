# 100-template visual acceptance

This record separates browser correctness from subjective premium-design approval. A generated screenshot is evidence only when its business brief, viewport, renderer and review state are explicit.

## Evidence inspected on 4 December 2026

- GitHub Actions run `47012670969` produced the `krevstudio-rendered-acceptance` artifact from commit `c6ae2a98334f7e4da31ed0d4e47af47ea3ac7c27`.
- The catalogue report contains 100 executable templates and 300 real Site Host v3 browser observations: desktop, tablet and mobile.
- All 300 observations reported zero horizontal overflow, headline overflow, broken images, unnamed links, missing image alternative text and serious/critical WCAG findings. All 100 mobile observations reported zero undersized touch targets.
- A human inspected contact sheets containing one desktop and one mobile first-screen capture for each of the 25 industries.

## Findings

1. **Automated acceptance was sound but the business evidence was incoherent.** The previous browser matrix intentionally applied Meridian Bakes to every industry. That proves deterministic replacement and exposes overflow, but it does not prove that a barbershop, clinic or property template is commercially coherent.
2. **Centered mastheads became vertically stacked on mobile.** Several designs placed `Menu` on a second header row. The control remained accessible, but the extra row weakened hierarchy and consumed scarce first-screen space.
3. **Structural variety is visible.** The inspected cohort includes editorial, image-led, typographic, high-colour, dark-field, catalogue and service-led directions. This is evidence of meaningful composition differences, not final approval of all 100 designs.
4. **Premium aesthetic acceptance remains open.** The reviewed captures prove coherent rendering and reveal the defects above. They do not constitute founder approval, full-page review, real owner-media review or publication review for every template.

## Remediation in the current branch

- The browser acceptance matrix now uses 25 factual representative businesses, one per industry, while the separate unit matrix continues to stress every template with long and short names, different content quantities and different contact paths.
- Centered desktop mastheads are forced back into a single brand/menu row below 860px.
- The generated `acceptance.json` now declares its evidence scope, benchmark identity, aesthetic-review state and disclaimer. Automated evidence can no longer be mistaken for human premium-design acceptance.

## Acceptance decision

| Gate                                                      | Status                                                | Evidence                                                                                    |
| --------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 100 executable templates                                  | Locally and CI verified on prior head                 | SiteSpec template benchmark and run `47012670969`                                           |
| 300 responsive browser renders                            | CI verified on prior head                             | `krevstudio-rendered-acceptance` artifact                                                   |
| Coherent industry benchmark briefs                        | Implemented; exact-head CI pending                    | `e2e/template-catalogue-acceptance.spec.ts`                                                 |
| Mobile centered-masthead repair                           | Locally verified; exact-head browser evidence pending | SiteSpec unit test and renderer CSS                                                         |
| One desktop/mobile human first-screen review per industry | Reviewed with findings                                | 50-capture contact sheets derived from the run artifact                                     |
| Full-page premium approval for all 100                    | **Not verified**                                      | Requires current-head artifact review and founder/human sign-off                            |
| Published-render parity for all 100                       | **Not verified**                                      | Current acceptance covers the production renderer but not 100 persisted public publications |

The release gate therefore remains open. The next exact-head run must regenerate the 300 observations with coherent industry briefs, after which the new artifact must be inspected before any template is promoted to human-accepted status.
