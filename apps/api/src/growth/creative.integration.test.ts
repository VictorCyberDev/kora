import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  startHarness,
  type Harness,
} from "../test-support/platform-harness.js";

const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;

let h: Harness;
let target: http.Server;
let targetUrl = "";
beforeAll(async () => {
  if (!enabled) return;
  h = await startHarness();
  target = http.createServer((_q, r) =>
    r
      .writeHead(200, { "content-type": "text/html" })
      .end(
        `<html lang="en"><head><title>Ada Cakes: birthday cakes in Yaba</title><meta name="viewport" content="width=device-width"></head><body><h1>Ada</h1><img src="a.jpg"></body></html>`,
      ),
  );
  await new Promise<void>((r) => target.listen(0, "127.0.0.1", r));
  targetUrl = `http://127.0.0.1:${(target.address() as { port: number }).port}/`;
});
afterAll(async () => {
  if (!enabled) return;
  await h.close();
  await new Promise<void>((r) => target.close(() => r()));
});

const brief = {
  name: "Ada Cakes",
  description:
    "Birthday cakes, cupcakes and sourdough bread baked to order in Yaba, Lagos.",
  whatsapp: "+2348012345678",
  hours: [{ days: "Mon-Sat", hours: "9am-6pm" }],
  services: ["Birthday cakes", "Cupcakes"],
};
async function ready(email: string) {
  const a = await h.signup(email, "Org");
  const site = (
    await h.call("POST", "/api/sites", {
      cookie: a.cookie,
      body: { orgId: a.orgId, name: brief.name, description: "x" },
    })
  ).json.data;
  await h.call("POST", `/api/sites/${site.id}/generate`, {
    cookie: a.cookie,
    body: brief,
  });
  await h.call("POST", `/api/sites/${site.id}/presence/import`, {
    cookie: a.cookie,
  });
  await h.call("POST", `/api/sites/${site.id}/brand-kit`, {
    cookie: a.cookie,
    body: { from: "site" },
  });
  return { a, site };
}

d("creative loop over the API", () => {
  it("campaign briefs offer feasible directions, block the rest, and refuse a blocked choice", async () => {
    const { a, site } = await ready("cb1@example.com");
    const body = {
      hasProductPhoto: true,
      brief: {
        name: "October box",
        objective: "announce",
        audience: "Parents planning birthdays",
        subjectKey: "offer:oct",
        subject: "the October cake box",
        startOn: "2026-10-20",
        endOn: "2026-10-31",
        channels: ["instagram", "whatsapp"],
      },
    };
    const r = await h.call("POST", `/api/sites/${site.id}/campaign-briefs`, {
      cookie: a.cookie,
      body,
    });
    expect(r.status).toBe(201);
    expect(
      r.json.data.directions.map((x: { angle: string }) => x.angle),
    ).toEqual(["product", "moment"]);
    expect(r.json.data.blocked.map((x: { angle: string }) => x.angle)).toEqual([
      "people",
      "place",
    ]);
    const bad = await h.call(
      "POST",
      `/api/sites/${site.id}/campaign-briefs/${r.json.data.id}/choose`,
      { cookie: a.cookie, body: { angle: "people" } },
    );
    expect(bad.status).toBe(422);
    const ok = await h.call(
      "POST",
      `/api/sites/${site.id}/campaign-briefs/${r.json.data.id}/choose`,
      { cookie: a.cookie, body: { angle: "moment" } },
    );
    expect(ok.json.data.chosenAngle).toBe("moment");
    const other = await h.signup("cb1-other@example.com", "Other");
    const denied = await h.call(
      "GET",
      `/api/sites/${site.id}/campaign-briefs`,
      { cookie: other.cookie },
    );
    expect(denied.status).toBeGreaterThanOrEqual(403);
  });

  it("serves discovery data, today actions, and learns taste only after enough judgements", async () => {
    const { a, site } = await ready("cb2@example.com");
    const disc = await h.call("GET", `/api/sites/${site.id}/discovery`, {
      cookie: a.cookie,
    });
    expect(disc.json.data.jsonld["@type"]).toBe("LocalBusiness");
    expect(disc.json.data.jsonld.name).toBe("Ada Cakes");
    expect(Array.isArray(disc.json.data.checklist)).toBe(true);
    const today = await h.call("GET", `/api/sites/${site.id}/today-actions`, {
      cookie: a.cookie,
    });
    expect(today.status).toBe(200);
    expect(
      today.json.data.actions.every(
        (x: { why: string; title: string }) => x.why && x.title,
      ),
    ).toBe(true);
    for (let i = 0; i < 3; i++)
      await h.call("POST", `/api/sites/${site.id}/feedback`, {
        cookie: a.cookie,
        body: { subject: `post-${i}`, label: "LOVE", traits: ["close-crop"] },
      });
    const taste = await h.call("GET", `/api/sites/${site.id}/taste`, {
      cookie: a.cookie,
    });
    expect(taste.json.data.prefers).toEqual(["close-crop"]);
    const bad = await h.call("POST", `/api/sites/${site.id}/feedback`, {
      cookie: a.cookie,
      body: { subject: "x", label: "ADORE" },
    });
    expect(bad.status).toBe(400);
  });

  it("audits a public page without a login and shares it by signed link only", async () => {
    const r = await h.call("POST", "/api/public/audit", {
      body: { url: targetUrl },
    });
    expect(r.status).toBe(201);
    expect(r.json.data.total).toBeGreaterThan(5);
    const alt = r.json.data.findings.find(
      (f: { id: string }) => f.id === "alt",
    );
    expect(alt.ok).toBe(false);
    const shared = await h.call(
      "GET",
      `/api/public/audit/shared?t=${r.json.data.shareToken}`,
    );
    expect(shared.status).toBe(200);
    expect(shared.json.data.passed).toBe(r.json.data.passed);
    const tampered = await h.call(
      "GET",
      `/api/public/audit/shared?t=${r.json.data.shareToken}x`,
    );
    expect(tampered.status).toBe(404);
    const guessed = await h.call(
      "GET",
      `/api/public/audit/shared?t=${r.json.data.id}0000`,
    );
    expect(guessed.status).toBe(404);
    const bad = await h.call("POST", "/api/public/audit", {
      body: { url: "file:///etc/passwd" },
    });
    expect(bad.status).toBe(422);
  });

  it("runs a managed request through its allowed states and keeps an event trail", async () => {
    const { a, site } = await ready("cb3@example.com");
    const c = await h.call("POST", `/api/sites/${site.id}/requests`, {
      cookie: a.cookie,
      body: { title: "Make me a Valentine flyer" },
    });
    expect(c.status).toBe(201);
    const rid = c.json.data.id;
    const ev = (event: string) =>
      h.call("POST", `/api/sites/${site.id}/requests/${rid}/events`, {
        cookie: a.cookie,
        body: { event },
      });
    expect((await ev("deliver")).status).toBe(409);
    expect((await ev("start")).json.data.state).toBe("IN_PROGRESS");
    expect((await ev("deliver")).json.data.state).toBe("DELIVERED");
    expect((await ev("accept")).json.data.state).toBe("ACCEPTED");
    expect((await ev("start")).status).toBe(409);
    const list = await h.call("GET", `/api/sites/${site.id}/requests`, {
      cookie: a.cookie,
    });
    expect(list.json.data[0].state).toBe("ACCEPTED");
    const trail =
      await h.sql`SELECT event FROM managed_request_events WHERE request_id=${rid} ORDER BY created_at`;
    expect(trail.map((t) => String(t.event))).toEqual([
      "start",
      "deliver",
      "accept",
    ]);
  });

  it("runs the customer loop: suggestions need consent, performance is honest, hand-off is hash-bound, storyboards need a chosen direction", async () => {
    const { a, site } = await ready("loop1@example.com");
    const vs = await h.call("GET", `/api/sites/${site.id}/versions`, {
      cookie: a.cookie,
    });
    const pub = await h.call(
      "POST",
      `/api/sites/${site.id}/versions/${vs.json.data[0].id}/publish`,
      { cookie: a.cookie },
    );
    expect(pub.status).toBe(200);
    const post = await fetch(`${h.base}/api/public/sites/${site.id}/forms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Bola",
        phone: "+234 805 550 0002",
        message: "Need a cake",
      }),
    });
    expect(post.status).toBeLessThan(300);
    const sug = await h.call(
      "GET",
      `/api/sites/${site.id}/customers/suggestions`,
      { cookie: a.cookie },
    );
    expect(sug.json.data[0]).toMatchObject({
      kind: "reply_now",
      requiresApproval: true,
      blockedBecause: null,
    });

    await h.sql`UPDATE leads SET status='FOLLOW_UP', last_outbound_at=now() - interval '3 days', last_inbound_at=now() - interval '4 days' WHERE site_id=${site.id}`;
    const quiet = await h.call(
      "GET",
      `/api/sites/${site.id}/customers/suggestions`,
      { cookie: a.cookie },
    );
    expect(quiet.json.data[0]).toMatchObject({ kind: "nudge" });
    expect(quiet.json.data[0].blockedBecause).toMatch(/agreed/);
    const cid = (
      await h.sql`SELECT customer_id FROM leads WHERE site_id=${site.id}`
    )[0]!.customer_id as string;
    expect(
      (
        await h.call("POST", `/api/sites/${site.id}/customers/${cid}/consent`, {
          cookie: a.cookie,
          body: { consented: true },
        })
      ).status,
    ).toBe(200);
    const agreed = await h.call(
      "GET",
      `/api/sites/${site.id}/customers/suggestions`,
      { cookie: a.cookie },
    );
    expect(agreed.json.data[0].blockedBecause).toBeNull();
    const other = await h.signup("loop1-other@example.com", "Other");
    expect(
      (
        await h.call("POST", `/api/sites/${site.id}/customers/${cid}/consent`, {
          cookie: other.cookie,
          body: { consented: false },
        })
      ).status,
    ).toBeGreaterThanOrEqual(403);

    const perf = await h.call("GET", `/api/sites/${site.id}/performance`, {
      cookie: a.cookie,
    });
    expect(perf.status).toBe(200);
    expect(perf.json.data.headline).toMatch(/not counted|counted/i);
    expect(
      perf.json.data.lines.every((l: { evidence: string }) =>
        ["OBSERVED", "INFERRED", "ESTIMATED"].includes(l.evidence),
      ),
    ).toBe(true);

    const cap = {
      headline: "Hello",
      body: "Open Mon-Sat 9am-6pm",
      cta: "",
      hashtags: [],
    };
    const it = (
      await h.call("POST", `/api/sites/${site.id}/calendar/items`, {
        cookie: a.cookie,
        body: {
          title: "Post",
          caption: cap,
          channels: ["facebook", "instagram"],
        },
      })
    ).json.data.id;
    const ib = `/api/sites/${site.id}/calendar/items/${it}`;
    expect(
      (await h.call("GET", `${ib}/handoff`, { cookie: a.cookie })).status,
    ).toBe(409);
    await h.call("POST", `${ib}/submit`, { cookie: a.cookie });
    await h.call("POST", `${ib}/approve`, { cookie: a.cookie });
    const ho = await h.call("GET", `${ib}/handoff`, { cookie: a.cookie });
    expect(ho.status).toBe(200);
    expect(ho.json.data.map((p: { channel: string }) => p.channel)).toEqual([
      "facebook",
      "instagram",
    ]);
    expect(
      ho.json.data.every((p: { manual: boolean }) => p.manual === true),
    ).toBe(true);
    await h.sql`UPDATE calendar_items SET caption = jsonb_set(caption, '{body}', '"Changed behind your back"') WHERE id=${it}`;
    const tampered = await h.call("GET", `${ib}/handoff`, { cookie: a.cookie });
    expect(tampered.status).toBe(409);
    expect(tampered.json.error).toBe("changed_after_approval");

    const cb = await h.call("POST", `/api/sites/${site.id}/campaign-briefs`, {
      cookie: a.cookie,
      body: {
        hasProductPhoto: true,
        brief: {
          name: "Box",
          objective: "announce",
          audience: "Parents",
          subjectKey: "offer:box",
          subject: "the cake box",
          startOn: "2026-10-20",
          endOn: "2026-10-31",
          channels: ["instagram"],
        },
      },
    });
    const sbUrl = `/api/sites/${site.id}/campaign-briefs/${cb.json.data.id}`;
    expect(
      (
        await h.call("POST", `${sbUrl}/storyboard`, {
          cookie: a.cookie,
          body: { cta: "Order now" },
        })
      ).status,
    ).toBe(409);
    await h.call("POST", `${sbUrl}/choose`, {
      cookie: a.cookie,
      body: { angle: "moment" },
    });
    const sb = await h.call("POST", `${sbUrl}/storyboard`, {
      cookie: a.cookie,
      body: { cta: "Order on WhatsApp", detail: "Six cupcakes and a cake" },
    });
    expect(sb.status).toBe(200);
    expect(
      sb.json.data.storyboard.scenes.map((x: { id: string }) => x.id),
    ).toEqual(["open", "detail", "close"]);
    expect(sb.json.data.storyboard.reducedMotion).toBe("still-frames");
  });
  it("records an audit referral only with consent, valid signature and same-org authorization", async () => {
    const audit = await h.call("POST", "/api/public/audit", {
      body: { url: targetUrl },
    });
    expect(audit.status).toBe(201);
    const token = audit.json.data.shareToken as string;
    const owner = await h.signup("referral-owner@example.com", "Referral Org");
    const outsider = await h.signup(
      "referral-outsider@example.com",
      "Other Org",
    );
    const url = "/api/acquisition/claim";
    const validBody = { orgId: owner.orgId, token, consent: true };
    expect(
      (
        await h.call("POST", url, {
          cookie: owner.cookie,
          body: { ...validBody, consent: false },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await h.call("POST", url, {
          cookie: outsider.cookie,
          body: validBody,
        })
      ).status,
    ).toBeGreaterThanOrEqual(403);
    expect(
      (
        await h.call("POST", url, {
          cookie: owner.cookie,
          body: { ...validBody, token: token + "x" },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await h.call("POST", url, {
          cookie: owner.cookie,
          body: validBody,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await h.call("POST", url, {
          cookie: owner.cookie,
          body: validBody,
        })
      ).status,
    ).toBe(201);
    const rows = await h.sql`SELECT id, revoked_at FROM acquisition_referrals
      WHERE org_id=${owner.orgId}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.revoked_at).toBeNull();
    expect(
      (
        await h.sql`SELECT stage FROM acquisition_events
          WHERE org_id=${owner.orgId} ORDER BY stage`
      ).map((row) => String(row.stage)),
    ).toEqual(["audit_created", "referral_visit", "share_created", "signup"]);

    const site = (
      await h.call("POST", "/api/sites", {
        cookie: owner.cookie,
        body: { orgId: owner.orgId, name: "Referral Journey" },
      })
    ).json.data;
    expect(
      (
        await h.call("POST", `/api/sites/${site.id}/generate`, {
          cookie: owner.cookie,
          body: brief,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await h.call("POST", `/api/sites/${site.id}/presence/import`, {
          cookie: owner.cookie,
        })
      ).status,
    ).toBe(201);
    await h.sql`INSERT INTO usage_events
      (id, org_id, site_id, dimension, quantity)
      VALUES (gen_random_uuid(), ${owner.orgId}, ${site.id}, 'EXPORT', 1)`;
    const durable = await h.sql`SELECT stage FROM acquisition_events
      WHERE org_id=${owner.orgId} ORDER BY stage`;
    expect(durable.map((row) => String(row.stage))).toEqual([
      "activation",
      "audit_created",
      "first_export",
      "first_project",
      "referral_visit",
      "share_created",
      "signup",
    ]);
    const progress = await h.call(
      "GET",
      `/api/acquisition/progress?orgId=${owner.orgId}`,
      { cookie: owner.cookie },
    );
    expect(progress.status).toBe(200);
    expect(progress.json.data.durableStages).toMatchObject({
      signup: 1,
      activation: 1,
      first_project: 1,
      first_export: 1,
    });
    const design = await h.call(
      "POST",
      `/api/sites/${site.id}/creative-documents`,
      {
        cookie: owner.cookie,
        body: {
          kind: "flyer",
          title: "Referral share proof",
          headline: "Celebration cakes",
          description: "Baked to order.",
          cta: "Contact us",
        },
      },
    );
    expect(design.status).toBe(201);
    const review = await h.call("POST", `/api/sites/${site.id}/asset-reviews`, {
      cookie: owner.cookie,
      body: {
        objectType: "creative_document",
        objectId: design.json.data.id,
        version: 1,
        title: "Review the referral flyer",
      },
    });
    expect(review.status).toBe(201);
    const shared = await h.call(
      "POST",
      `/api/sites/${site.id}/asset-reviews/${review.json.data.id}/share`,
      { cookie: owner.cookie, body: { days: 7 } },
    );
    expect(shared.status).toBe(201);
    const onward = await h.sql`SELECT stage, source_type FROM acquisition_events
      WHERE org_id=${owner.orgId} AND stage='new_share'`;
    expect(onward).toHaveLength(1);
    expect(onward[0]?.source_type).toBe("review_preview_share");
    await expect(
      h.sql`UPDATE acquisition_events SET source_id='tampered'
        WHERE org_id=${owner.orgId}`,
    ).rejects.toThrow(/append-only/);
    const revoked = await h.call("POST", "/api/acquisition/revoke", {
      cookie: owner.cookie,
      body: { orgId: owner.orgId },
    });
    expect(revoked.status).toBe(200);
    expect(revoked.json.data.revoked).toBe(1);
    const after = await h.sql`SELECT revoked_at FROM acquisition_referrals
      WHERE org_id=${owner.orgId}`;
    expect(after[0]?.revoked_at).not.toBeNull();
    const afterProgress = await h.call(
      "GET",
      `/api/acquisition/progress?orgId=${owner.orgId}`,
      { cookie: owner.cookie },
    );
    expect(afterProgress.json.data.durableStages).toEqual({});
  });
  it("does not relabel an existing account as a referral signup", async () => {
    const existing = await h.signup(
      "existing-referral-owner@example.com",
      "Existing Referral Org",
    );
    const audit = await h.call("POST", "/api/public/audit", {
      body: { url: targetUrl },
    });
    expect(audit.status).toBe(201);
    const claimed = await h.call("POST", "/api/acquisition/claim", {
      cookie: existing.cookie,
      body: {
        orgId: existing.orgId,
        token: audit.json.data.shareToken,
        consent: true,
      },
    });
    expect(claimed.status).toBe(201);
    const stages = await h.sql`SELECT stage FROM acquisition_events
      WHERE org_id=${existing.orgId} ORDER BY stage`;
    expect(stages.map((row) => String(row.stage))).toEqual([
      "audit_created",
      "referral_visit",
      "share_created",
    ]);
    const progress = await h.call(
      "GET",
      `/api/acquisition/progress?orgId=${existing.orgId}`,
      { cookie: existing.cookie },
    );
    expect(progress.status).toBe(200);
    expect(progress.json.data.verifiedSignup).toBe(false);
  });
  it("enrolls pilot participants only after explicit owner consent and supports withdrawal", async () => {
    const owner = await h.signup("pilot-owner@example.com", "Pilot Org");
    const other = await h.signup("pilot-outside@example.com", "Outside");
    const enrollment = {
      orgId: owner.orgId,
      segment: "small_business",
      industry: "bakery",
      consent: true,
    };
    const absent = await h.call(
      "GET",
      `/api/pilot/status?orgId=${owner.orgId}`,
      {
        cookie: owner.cookie,
      },
    );
    expect(absent.status).toBe(200);
    expect(absent.json.data.enrolled).toBe(false);
    expect(
      (
        await h.call("POST", "/api/pilot/enroll", {
          cookie: owner.cookie,
          body: { ...enrollment, consent: false },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await h.call("POST", "/api/pilot/enroll", {
          cookie: other.cookie,
          body: enrollment,
        })
      ).status,
    ).toBeGreaterThanOrEqual(403);
    const enrolled = await h.call("POST", "/api/pilot/enroll", {
      cookie: owner.cookie,
      body: enrollment,
    });
    expect(enrolled.status).toBe(201);
    const status = await h.call(
      "GET",
      `/api/pilot/status?orgId=${owner.orgId}`,
      { cookie: owner.cookie },
    );
    expect(status.json.data.enrolled).toBe(true);
    expect(status.json.data.paymentsVerified).toBe(false);
    expect(status.json.data.verifiedPaymentCount).toBe(0);
    expect(status.json.data.verifiedPaymentAmountMinorByCurrency).toEqual({});
    const pilotSite = (
      await h.call("POST", "/api/sites", {
        cookie: owner.cookie,
        body: { orgId: owner.orgId, name: "Pilot Bakery" },
      })
    ).json.data;
    const generated = await h.call(
      "POST",
      `/api/sites/${pilotSite.id}/generate`,
      { cookie: owner.cookie, body: brief },
    );
    expect(generated.status).toBe(201);
    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${pilotSite.id}/versions/${generated.json.data.version.id}/publish`,
          { cookie: owner.cookie },
        )
      ).status,
    ).toBe(200);
    const journeyStatus = await h.call(
      "GET",
      `/api/pilot/status?orgId=${owner.orgId}`,
      { cookie: owner.cookie },
    );
    expect(journeyStatus.json.data.observedMilestones.firstProjectAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T/,
    );
    expect(
      journeyStatus.json.data.observedMilestones.firstPublicationAt,
    ).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(journeyStatus.json.data.observedActivity.activeDays).toBe(1);
    expect(journeyStatus.json.data.observedActivity.repeatUseObserved).toBe(
      false,
    );
    expect(
      journeyStatus.json.data.observedMilestones.firstEnquiryAt,
    ).toBeNull();
    const plan = (await h.sql`SELECT id FROM plans ORDER BY code LIMIT 1`)[0]!;
    await h.sql`INSERT INTO billing_transactions
      (id, org_id, plan_id, provider, reference, status, amount_minor,
        currency, verified_at)
      VALUES (gen_random_uuid(), ${owner.orgId}, ${plan.id}, 'paystack',
        ${"pilot-verified-" + owner.orgId}, 'VERIFIED', 750000, 'NGN', now())`;
    const paidStatus = await h.call(
      "GET",
      `/api/pilot/status?orgId=${owner.orgId}`,
      { cookie: owner.cookie },
    );
    expect(paidStatus.json.data.paymentsVerified).toBe(true);
    expect(paidStatus.json.data.verifiedPaymentCount).toBe(1);
    expect(paidStatus.json.data.verifiedPaymentAmountMinorByCurrency).toEqual({
      NGN: 750000,
    });
    expect(paidStatus.json.data.firstVerifiedPaymentAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T/,
    );
    const rows =
      await h.sql`SELECT id FROM pilot_participants WHERE org_id=${owner.orgId}`;
    expect(rows).toHaveLength(1);
    expect(
      (
        await h.call("POST", "/api/pilot/enroll", {
          cookie: owner.cookie,
          body: enrollment,
        })
      ).status,
    ).toBe(409);
    const feedback = await h.call("POST", "/api/pilot/feedback", {
      cookie: owner.cookie,
      body: {
        orgId: owner.orgId,
        rating: 4,
        comments: "The flyer editor helped me prepare a campaign.",
        pricing: { statedMonthlyAmount: 1500, currency: "NGN" },
      },
    });
    expect(feedback.status).toBe(201);
    expect(feedback.json.data.paymentVerified).toBe(false);
    const reported = await h.sql`SELECT metadata FROM pilot_observations
      WHERE participant_id=${rows[0]!.id} AND kind='feedback'`;
    expect(reported).toHaveLength(1);
    expect(reported[0]?.metadata).toMatchObject({
      provenance: "OWNER_REPORTED",
      paymentVerified: false,
      rating: 4,
    });
    const withdrawn = await h.call("POST", "/api/pilot/withdraw", {
      cookie: owner.cookie,
      body: { orgId: owner.orgId },
    });
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.json.data.withdrawn).toBe(true);
    const after = await h.call(
      "GET",
      `/api/pilot/status?orgId=${owner.orgId}`,
      { cookie: owner.cookie },
    );
    expect(after.json.data.enrolled).toBe(false);
    expect(
      (
        await h.call("POST", "/api/pilot/feedback", {
          cookie: owner.cookie,
          body: {
            orgId: owner.orgId,
            rating: 5,
            comments: "Should no longer accept reports after withdrawal.",
          },
        })
      ).status,
    ).toBe(409);
  });
});
