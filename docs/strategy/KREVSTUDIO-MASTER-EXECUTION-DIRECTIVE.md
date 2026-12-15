<!-- prettier-ignore-start -->

# Krevstudio Master Execution Directive

**Version:** 1.0  
**Research and repository audit date:** 2026-12-15  
**Repository:** https://github.com/VictorCyberDev/kora  
**Purpose:** Single source of truth for product strategy, engineering integration, expansion, acceptance and release.

## 1. Mission

Evolve Kora/Krevstudio into a globally usable AI business creation, operations, commerce and growth platform. Customers should be able to start a business, establish its digital presence, sell products or services, manage customers, operate AI-assisted workflows and measure business outcomes in one connected workspace.

This is an execution mandate, not permission to claim features are complete because a route, schema, mockup or branch exists.

## 2. Product thesis and positioning

**Positioning:** The AI Business Operating Platform for people starting, running and growing businesses.

The differentiated value is not another AI chat box, website generator or creative editor. It is the combination of:

1. Shared business context and verified facts.
2. Connected business workflows across launch, commerce, creative, growth and operations.
3. Governed AI agents that can perform useful work under bounded authority.
4. Evidence of what actually happened and whether it produced a business outcome.

Initial customer groups:
- Individuals starting a business.
- Freelancers and independent professionals.
- Small and medium-sized businesses.
- Agencies and organisations managing multiple brands or clients.

Global product architecture; African and other underserved markets are important beachheads, not the limit of the market.

## 3. Product principles

- Business outcomes before feature count.
- One Business DNA/context layer shared across modules.
- Human-readable websites and workflows remain first-class; agent-readiness is progressive enhancement.
- Mobile-first, low-bandwidth and graceful-degradation support.
- Transparent pricing, metering and limits; no unlimited AI promises.
- Provider portability and data export; avoid single-provider lock-in.
- Secure multi-tenancy, least privilege, auditability and revocable delegation.
- Every claim, product fact, payment state and performance metric must have evidence.
- Human confirmation at the last reversible moment for financial, external or high-impact actions.
- Reuse existing working code; no speculative rewrite.

## 4. Unified product ecosystem

### 4.1 Launch and Brand Studio
Business onboarding, Business DNA, BrandOS, logo and identity, websites, visual editing, domains, SEO, accessible responsive publishing, versioning, rollback and hosting.

### 4.2 Commerce Studio
Storefronts, product catalogues, SKUs, variants, inventory, price lists, images, orders, checkout, payment verification, shipping, fulfilment, discounts, returns, customer accounts, abandoned-cart recovery and sales analytics.

Commerce must distinguish platform subscription billing from merchant-to-customer payments. Payment success is established only by trusted server-side provider verification/webhooks, idempotent transaction records and reconciliation.

### 4.3 Creative Studio
Graphics, editable vector documents, brand kits, motion timelines, video rendering, templates, content repurposing, creative approvals, asset history and provenance.

### 4.4 Growth Studio
Campaign planning, content calendars, SEO, social publishing, customer acquisition, referral loops, attribution, reviews, analytics, lead capture, experiments and evidence-based recommendations.

### 4.5 Business Operations
CRM, pipeline, bookings, quotes, invoices, payment tracking, projects, tasks, team roles, documents, customer support, simple finance visibility and reporting. Do not imply regulated accounting, lending or payment services without appropriate partners and compliance.

### 4.6 Agent Workforce
Agent Centre, agent builder, agent identity, role and permissions, tool registry, context/memory, durable task execution, delegation, approvals, evidence, retries, usage limits, audit history and performance measurement.

Initial specialist agents: Sales, Customer Support, Growth, Research, Email and Operations. Browser and Voice agents follow after runtime governance is proven.

### 4.7 Communications
Unified customer inbox across supported email, WhatsApp Business, SMS and voice providers; mailbox provisioning, inbound/outbound mail, templates, consent, opt-outs, delivery status, call summaries and escalation.

### 4.8 Talent and Services
Curated freelancer and agency discovery, briefs, portfolios, proposals, contracts, milestones, collaboration, approvals and payments through appropriate providers. Start with curated supply and existing customer demand; do not launch an empty generic marketplace.

### 4.9 Intelligence and automation
Business dashboards, forecasting, workflow builder, triggers, conditions, event bus, integrations, micro-apps and business-specific recommendations.

## 5. Strategic research signals and product implications

Treat these as evidence-backed directions, not as a mandate to chase every trend.

1. **AI context platforms and context graphs:** Build a governed Business DNA/context layer with entities, relationships, facts, source, confidence, freshness, authority and provenance. This is more valuable than multiplying agents without shared context.
2. **AI agent identity and delegated authority:** Give each agent a verifiable identity, owner, scope, expiry, spend/action limits, revocation and audit trail. Separate recommendation, preparation and execution permissions.
3. **Agentic commerce:** Make merchant catalogues, prices, stock, product identity, delivery terms and policies machine-readable. Design a publish-once commerce layer that can progressively support UCP, ACP, MCP, A2A, AP2 and future standards without hard-wiring one winner.
4. **Product identity and authoritative data:** Support GTIN/GS1 Digital Link where relevant, schema.org, canonical product URLs, structured variants and verified merchant-owned facts. Never confuse similar products with identical products.
5. **Agent discovery and AI-search visibility:** Add machine-readable business/product feeds, structured metadata, crawlable pages, accessible semantics, canonical facts, sitemaps, clear agent policies and measurement of AI referral traffic. Do not treat llms.txt or any single emerging convention as a guaranteed ranking lever.
6. **Speech reasoning and voice-first operations:** Support natural voice input and, later, inbound/outbound voice agents for reception, booking, support and sales. Keep consent, disclosure, recording rules and human escalation explicit.
7. **Large quantitative models and decision intelligence:** Combine deterministic calculations, forecasting, scenario simulation and AI explanations for pricing, cash flow, inventory, demand and campaign budgets. Use validated numerical tools rather than asking a language model to invent arithmetic.
8. **World-model-inspired simulation:** Offer practical scenario planning—“what if price, stock, staffing or campaign budget changes?”—with assumptions and uncertainty visible. Do not claim physical world-model capability where deterministic simulation is sufficient.
9. **Digital provenance and authenticity:** Preserve asset lineage, owner-supplied media, AI generation/edit history and signed provenance where supported (e.g. C2PA). A missing provenance signal is not proof that content is authentic or non-AI.
10. **Agent security and supply-chain governance:** Inventory agents and tools; pin tool versions; validate provider identity; scan for prompt injection; isolate credentials; enforce egress and data boundaries; rate-limit retries; log tool calls; red-team workflows.
11. **Disposable micro-apps:** Let owners generate small, task-specific internal apps/forms/portals from a workflow, with permissions, expiry, ownership, export and automatic retirement.
12. **Sovereign and portable architecture:** Support provider substitution, BYOK where appropriate, tenant export, regional data controls and a documented exit path.
13. **Low-bandwidth and voice/SMS interfaces:** Build offline-tolerant drafts, resumable uploads, lightweight pages, low-data mode, SMS/WhatsApp/IVR entry points and localization. Design for constrained connectivity without splitting the product into a separate regional codebase.
14. **Digital trust as a product feature:** Verified payments, clear dispute evidence, consent history, delivery receipts, access logs, backups and recovery must be visible to customers.

### Research sources

- Gartner, 2027 strategic technology trends (20 Oct 2026): https://www.gartner.com/en/articles/top-technology-trends-2027
- Gartner, AI context platforms (23 Nov 2026): https://www.gartner.com/en/articles/ai-context-platforms-agentic-ai-value-gap
- Gartner, agentic AI cost economics (26 Oct 2026): https://www.gartner.com/en/articles/agentic-ai-next-hurdle-is-cost
- W3C/GS1, E-commerce for Humans and AI Agents (10 Dec 2026): https://www.w3.org/news/2026/w3c-gs1-workshop-report-e-commerce-for-humans-and-ai-agents/
- W3C workshop report: https://www.w3.org/2026/ecommerce-agents/report.html
- McKinsey, agentic commerce consumer research (28 Oct 2026): https://www.mckinsey.com/capabilities/growth-marketing-and-sales/our-insights/who-wins-when-ai-does-the-shopping-new-evidence-on-agentic-commerce
- Upwork, State of AI Within SMBs 2026: https://www.upwork.com/resources/state-of-ai-in-smbs
- G2, 2026 AI Agents Report (14 Oct 2026): https://company.g2.com/news/2026-ai-agents-report
- SMEDAN/GIZ, Nigeria MSME Digital Transformation Blueprint (Oct 2026): https://conference.smedan.gov.ng/blueprint
- Mastercard/Ipsos, Africa SME Growth Report 2026: https://www.mastercard.com/mea/en/business/insights-intelligence/mastercard-africa-sme-growth-report-2026.html
- IMF, Unlocking the Potential: AI in Sub-Saharan Africa (21 Jul 2026): https://www.elibrary.imf.org/view/journals/087/2026/013/article-A001-en.xml
- C2PA, Content Credentials implementation guide (2026): https://c2pa.org/a-new-implementation-guide-for-content-credentials/

## 6. Research interpretation and market wedge

The SMEDAN/GIZ study of more than 1,600 MSMEs reports that cost is a leading adoption barrier, many businesses lack reliable internet at work, customer-facing social tools are much more common than operational software, and trust in digital systems is fragile. The Mastercard/Ipsos report highlights the role of payments, cybersecurity, access to finance and market access. This suggests a practical wedge:

**Turn businesses already selling through social channels into businesses with a professional storefront, reliable order/payment records, customer follow-up and simple operations—without requiring a costly or complex digital transformation.**

Prioritize:
- Social sellers and retailers.
- Food, beauty, fashion and local services.
- Freelancers and agencies.
- Small professional service businesses.

Validate each vertical through interviews and pilot usage. Do not assume one workflow fits every industry.

## 7. Repository integration baseline

Canonical repository: https://github.com/VictorCyberDev/kora

At the 2026-12-15 audit:
- Default branch `main`: `25c3adc80c2affe01cdccca7953c8188e31168d4`.
- Main had not incorporated the large Krevstudio integration stack.
- PR #43 is the M1–M4 consolidated baseline candidate.
- PR #44 is stacked on #43 and adds M5–M10.
- PR #45 is stacked on #44 and adds P0 reliability, commerce/operations, business email/domain foundations and durable orchestration.
- PR #43 exact-head CI run 44591696070 passed quality, E2E and Docker.
- PR #44 exact-head run 45398697306 passed Docker but failed quality and E2E.
- PR #45 exact-head run 47575884893 passed Docker and E2E but failed quality in owner-media/creative-document acceptance.
- PR #40's tested work is contained in the consolidated #43 line; do not merge it separately.
- PR #41 diverged by three commits, but its three observed changes (blob image CSP allowance, Krevstudio builder labels and updated landing assertion) are already present in the #45 tree. Verify tree-level equivalence; do not merge the branch wholesale.
- PR #47 is a stacked fix for the #45 owner-media failure. It passes `KORA_MEDIA_PUBLIC_URL ?? KORA_PUBLIC_URL` to creative-document route registration. CI must pass on the exact head before merge.
- PR #46 is a duplicate attempt on a branch name that did not match the configured CI push pattern. PR #47 is the canonical CI-enabled fix; close or mark #46 superseded after confirming #47.
- `feature/krevstudio-next-acceptance` contains three focal-crop commits; the #45 tree already contains focalX/focalY schema, renderer and editor support. Confirm test parity; do not blindly cherry-pick.
- `feature/krevstudio-creative-professionalization` has no unique tree changes relative to the consolidated baseline; superseded.
- Growth G1/G2/G3/G4a/G4b/G5/G6 branches are historical, diverged by squash-merge ancestry. Their core capabilities and migrations are present in the current integration line; compare file content, not commit counts, before extracting anything.
- PR #26 is closed without merge; later studio work supersedes it. Do not revive without a missing-feature proof.
- PR #35 is an older V6 flow repair. Extract only demonstrably missing regression fixes; do not merge its old app shell wholesale.
- PR #38 is a documentation-only production recovery gate from 4 Nov 2026. It recorded an API 503/DB connection refusal and no confirmed backup. Treat as a historical warning, not current runtime proof. Re-run current production preflight and verify a backup before migrations/deployments.
- PR #33 is older production verification evidence. It is not current evidence for the Krevstudio integration.
- Old design, Claude and V6 branches must be inventoried and classified as superseded, evidence-only or source of a narrowly extracted fix. Never merge an old branch simply because it is ahead of main.

## 8. Release dependency graph

The intended integration chain is:

`main → PR #43 → PR #44 → PR #45 → PR #47 reliability fix → release candidate`

Before merging:
1. Confirm PR #43 exact head and migration sequence.
2. Repair PR #44 quality and browser E2E failures.
3. Apply PR #45 root-cause fix via PR #47 and obtain exact-head green CI.
4. Rebase or reconcile the full stack against current main.
5. Run all checks on the final release-candidate SHA.
6. Stage migrations on a verified backup and staging database.
7. Verify deployment runtime SHA and customer journeys.
8. Merge/deploy only under a documented release and rollback plan.

PR #40/#41, Growth G1–G6, PR #35/#38/#33 and old branches are not additional merge steps. They are audit inputs whose unique value must be proven.

## 9. P0 engineering work

### P0.1 Branch and history control
- Produce a branch inventory with head SHA, base SHA, ahead/behind, open PR, last update, unique commits, changed files and disposition.
- Identify duplicated, superseded, orphaned and active work.
- Ensure one canonical release branch; prohibit parallel competing "master" branches.
- Preserve commit ancestry and record every cherry-pick/rebase.

### P0.2 CI failures
- PR #44: fix `packages/growth/src/m13-26.test.ts` M20 assertion mismatch; then fix E2E campaign locator ambiguity (two "Offer" labels) and motion editor missing Scenes group/acceptance mismatch.
- PR #45: fix owner-media test failure. Root cause identified: creative-document route registration used `KORA_PUBLIC_URL` while owner-media upload uses dedicated `KORA_MEDIA_PUBLIC_URL`; test configures the latter, causing mediaBase to return null and approvedPhoto to return 422. PR #47 contains the one-line configuration correction; verify exact-head quality, E2E and Docker.
- Run format, lint, typecheck, build, unit/integration tests, database migration tests, Playwright, Docker build and image/runtime smoke tests on final candidate.
- CI must test the exact commit that will be merged, not a prior head.

### P0.3 Production recovery and deployment safety
- Re-check API and Site Host health independently.
- Obtain authenticated deployment/runtime SHA evidence.
- Verify environment variables and provider readiness without exposing secrets.
- Confirm PostgreSQL reachability, pool settings and migration state.
- Verify a restorable database backup before schema changes.
- Apply migrations in staging first; test upgrade from populated prior schema and rollback/recovery.
- Verify FFmpeg path, H.264 encoding, worker, queue, output storage, playback and usage reconciliation.
- Verify provider integrations with sandbox credentials and real webhooks.
- No production deployment until a rollback plan and runtime acceptance are recorded.

### P0.4 Security and reliability
- Tenant isolation across all new routes, queries, media, jobs and agent actions.
- Idempotency for payment, order, booking, publish and agent operations.
- Rate limits, retry caps, circuit breakers and dead-letter visibility.
- SSRF protections, upload validation, content security policy and secret isolation.
- Append-only audit records for external effects.
- Consent and opt-out enforcement for email, WhatsApp, SMS and calls.
- Backup, restore and data export acceptance.
- No unrestricted browser, shell, payment or mailbox access for agents.

## 10. Feature completion requirements

### Commerce acceptance
A merchant can create a store, publish products, configure variants and stock, accept a real sandbox payment, verify it server-side, create one order idempotently, update inventory, notify the customer, process cancellation/refund states and view accurate sales reporting. Test payment failures, duplicate webhooks, currency rounding, stock races, delivery zones and tenant boundaries.

### Business email acceptance
Provision a domain/mailbox only when provider configuration exists; verify DNS and mailbox state; receive and send actual messages; authenticate sender domains; handle bounces, inbound routing, opt-outs and mailbox suspension. UI status must distinguish configured, connected, degraded and not configured.

### Agent acceptance
Each agent has owner, identity, version, tools, permissions, context sources, budgets, expiry, approval policy and audit log. Simulate malicious tool output, prompt injection, revoked credentials, cross-tenant access, retry storms and tool-provider substitution. High-impact actions require deterministic owner confirmation and evidence.

### Browser acceptance
Isolated cloud sessions, allowlisted domains, scoped credentials, download/upload restrictions, prompt-injection defenses, network egress policy, action recording, screenshots/evidence, session expiry and human approval for irreversible actions.

### Voice acceptance
Provider-configured numbers, consent and disclosures, transcription/call data retention controls, escalation, call summaries, webhook authentication, country-specific availability and per-minute cost caps.

### Business operations acceptance
Customer records, bookings, invoices, tasks and orders must share the same business/customer identity and be auditable. Never report estimated or unverified revenue as paid revenue.

## 11. Delivery roadmap and sequencing

### Release A — Stabilise and launch the core
- Canonical integration and P0 repairs.
- Onboarding, Business DNA and business profile.
- Premium website creation/editor/publish/rollback.
- Graphics and Brand Studio acceptance.
- Responsive, accessible dashboard and navigation.
- Meridian Bakes end-to-end reference journey.
- Production preflight, staging and release runbooks.

### Release B — Commercial business launch
- Complete Commerce Studio and storefront.
- Checkout, payment verification, inventory, orders and shipping.
- Bookings, quotes and invoices.
- Domain provider commissioning.
- Business email provisioning and mailbox operations.
- Business customer hub and basic reporting.

### Release C — Creative and growth
- Motion export and professional creative acceptance.
- Campaign planner, calendar, approvals and publishing.
- SEO and AI-search readiness.
- Templates and creative asset marketplace.
- Attribution, acquisition and measurable performance.
- Agency and multi-client workflows.

### Release D — Governed agent platform
- Agent Centre and agent identity.
- Context platform/Business DNA graph.
- Tool registry and workflow builder.
- Email and support agents.
- Browser agent.
- Voice receptionist.
- Agent-to-agent delegation and marketplace only after runtime controls are proven.

### Release E — Ecosystem and frontier features
- Talent marketplace and service providers.
- Micro-app generation.
- Agentic commerce interfaces and product identity.
- Forecasting and scenario simulation.
- C2PA/provenance workflows.
- Sovereign/provider-portable deployment options.
- Vertical packs and partner integrations.

## 12. Pricing and unit economics

- Free onboarding and basic presence with strict usage limits.
- Starter for professional presence and basic operations.
- Growth for CRM, campaigns, SEO and automation.
- Commerce for storefront and sales operations.
- Pro/Agency for teams, clients, approvals and advanced usage.
- Meter AI generation, browser tasks, voice minutes, email volume and storage.
- Show preflight estimates, per-task cost, budgets, hard caps and alerts.
- Price to customer value while ensuring gross margin after model, provider, hosting, payment and support costs.
- Avoid charging for failed or duplicate external actions; reconcile usage and refunds.
- Use outcome-linked pricing only where attribution and contract terms are clear.

## 13. Product metrics and pilot evidence

Track by cohort and vertical:
- Time to first published website/store.
- Time to first real lead/order/booking.
- Activation and onboarding completion.
- First successful AI-assisted task.
- Weekly/monthly active businesses.
- 7/30/90-day retention.
- Store conversion, paid orders and repeat purchase.
- Lead response time and follow-up completion.
- Agent task success, correction rate and human review time.
- Cost per completed workflow and gross margin.
- Support burden, failure rate and refund/dispute rate.
- Willingness to pay and expansion revenue.

Run a pilot with at least ten real businesses across distinct workflows. Do not claim product-market fit from signups, generated assets or unverified intent. Require repeated usage, real customer outcomes and payment evidence.

## 14. Required project artifacts

Maintain in-repository:
- This directive.
- Product requirements catalogue with unique IDs and status.
- Branch/PR reconciliation register.
- Architecture decision records.
- Dependency graph and migration map.
- Integration/provider readiness matrix.
- Threat model and permissions matrix.
- Test and acceptance evidence index.
- Staging and production release checklist.
- Rollback and backup runbook.
- Pilot metrics and customer evidence.

Every task record must include: requirement ID, customer problem, acceptance criteria, dependencies, owner, code locations, test evidence, migration impact, rollout/rollback, status and release target.

## 15. Definition of done

Krevstudio is not release-ready until:
- Canonical release SHA is known and all intended work is merged.
- Exact-head CI is green: format, lint, typecheck, build, unit/integration, E2E and Docker.
- Staging migrations and backup/restore are verified.
- Website, creative, commerce, email, booking, billing and publishing journeys work with real configured providers.
- Tenant isolation, authorization, audit and payment correctness tests pass.
- Runtime reports the deployed SHA and health checks pass.
- Production smoke tests and rollback rehearsal pass.
- Provider costs and limits are visible.
- At least ten pilot businesses complete meaningful workflows, with evidence and support feedback.
- Documentation, known limitations and customer-facing claims match actual deployed behavior.

**No milestone is complete by assertion. Completion requires reproducible evidence on the exact release candidate.**

<!-- prettier-ignore-end -->
