import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  startHarness,
  type Harness,
} from "../test-support/platform-harness.js";

process.env.KORA_STUDIO_WORKER = "true";
process.env.KORA_PUBLISH_TICK_MS = "400";
const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;
vi.setConfig({ testTimeout: 40_000 });

let h: Harness;
beforeAll(async () => {
  if (enabled)
    h = await startHarness({ env: { KORA_SANDBOX_CHANNELS: "true" } });
});
afterAll(async () => {
  if (enabled) await h.close();
});

const brief = {
  name: "Mkt Kitchen",
  description: "Home-style Nigerian meals and party jollof in Lekki, Lagos.",
  whatsapp: "+2348012345678",
  hours: [{ days: "Mon-Sat", hours: "9am-8pm" }],
};
async function ready(email: string, connect: string[] = ["facebook"]) {
  const a = await h.signup(email, "Org");
  const s = (
    await h.call("POST", "/api/sites", {
      cookie: a.cookie,
      body: { orgId: a.orgId, name: brief.name },
    })
  ).json.data;
  const gen = await h.call("POST", `/api/sites/${s.id}/generate`, {
    cookie: a.cookie,
    body: brief,
  });
  await h.call(
    "POST",
    `/api/sites/${s.id}/versions/${gen.json.data.version.id}/publish`,
    { cookie: a.cookie },
  );
  const imp = await h.call("POST", `/api/sites/${s.id}/presence/import`, {
    cookie: a.cookie,
  });
  const facts = imp.json.data.facts;
  facts.offer.services = ["Party jollof"];
  facts.offer.offers = [
    {
      id: "lunch",
      title: "Weekday lunch",
      detail: "Rice and stew",
      price: "₦3,500",
    },
    { id: "eid", title: "Eid platter", detail: "", endsOn: "2020-01-01" },
  ];
  await h.call("PUT", `/api/sites/${s.id}/presence/profile`, {
    cookie: a.cookie,
    body: { facts, expectedRevision: 1 },
  });
  await h.call("POST", `/api/sites/${s.id}/brand-kit`, {
    cookie: a.cookie,
    body: { from: "site" },
  });
  for (const p of connect) {
    const st = new URL(
      (
        await h.call("POST", `/api/sites/${s.id}/channels/${p}/connect`, {
          cookie: a.cookie,
          body: {},
        })
      ).json.data.authorizeUrl,
    ).searchParams.get("state")!;
    await h.call(
      "GET",
      `/api/oauth/callback?state=${encodeURIComponent(st)}&code=sandbox`,
      { cookie: a.cookie },
    );
  }
  return { a, s };
}

d("marketing agent", () => {
  it("makes evidenced suggestions, executes only safe ones, and records the policy", async () => {
    const { a, s } = await ready("mk1@example.com");
    // a customer writes in, so replying must outrank posting
    await fetch(`${h.base}/api/public/sites/${s.id}/forms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Ada",
        phone: "+2348055500001",
        message: "Price for 20 trays?",
      }),
    });
    const r = await h.call("POST", `/api/sites/${s.id}/marketing/refresh`, {
      cookie: a.cookie,
    });
    expect(r.status).toBe(200);
    const recs = r.json.data as Array<{
      id: string;
      rec: {
        rule: string;
        policy: { authority: string };
        action: { type: string };
        hypothesis: string;
        proposedAction: string;
        dependencies: string[];
        capabilities: string[];
        measurementCriteria: string[];
      };
      evidence: unknown[];
    }>;
    expect(recs[0]!.rec.rule).toBe("customers_waiting");
    expect(recs[0]!.rec.policy.authority).toBe("DENY");
    for (const x of recs) {
      expect(x.evidence.length).toBeGreaterThan(0);
      expect(x.rec.hypothesis).toBeTruthy();
      expect(x.rec.proposedAction).toBeTruthy();
      expect(x.rec.dependencies.length).toBeGreaterThan(0);
      expect(x.rec.capabilities.length).toBeGreaterThan(0);
      expect(x.rec.measurementCriteria.length).toBeGreaterThan(0);
    }
    expect(recs.some((x) => x.rec.rule === "expired_offer")).toBe(true);
    const promo = recs.find((x) => x.rec.rule === "offer_not_promoted")!;
    expect(promo).toBeTruthy();
    // refreshing again does not duplicate
    const again = (
      await h.call("POST", `/api/sites/${s.id}/marketing/refresh`, {
        cookie: a.cookie,
      })
    ).json.data as unknown[];
    expect(again.length).toBe(recs.length);

    // Accepting "reply" executes nothing: it only points at Customers
    const reply = await h.call(
      "POST",
      `/api/sites/${s.id}/marketing/recommendations/${recs[0]!.id}/accept`,
      { cookie: a.cookie },
    );
    expect(reply.json.data.result).toEqual({ navigate: "customers" });
    // Accepting the promotion creates a DRAFT only; nothing is published or scheduled
    const acc = await h.call(
      "POST",
      `/api/sites/${s.id}/marketing/recommendations/${promo.id}/accept`,
      { cookie: a.cookie },
    );
    expect(acc.status).toBe(200);
    const itemId = acc.json.data.result.calendarItemId as string;
    const item = (
      await h.call("GET", `/api/sites/${s.id}/calendar/items/${itemId}`, {
        cookie: a.cookie,
      })
    ).json.data.item;
    expect(item.state).toBe("DRAFT");
    expect(
      Number(
        (
          await h.sql`SELECT COUNT(*)::int AS n FROM publish_jobs WHERE site_id=${s.id}`
        )[0]!.n,
      ),
    ).toBe(0);
    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${s.id}/marketing/recommendations/${promo.id}/accept`,
          { cookie: a.cookie },
        )
      ).status,
    ).toBe(409);
    const audit = (
      await h.call("GET", `/api/orgs/${a.orgId}/audit`, { cookie: a.cookie })
    ).json.data as Array<{
      action: string;
      metadata: { policy?: { authority: string } };
    }>;
    const exec = audit.find(
      (x) =>
        x.action === "agent.action_executed" &&
        x.metadata.policy?.authority === "AUTO_SAFE",
    );
    expect(exec).toBeTruthy();

    // dismissing snoozes: it does not come back on the next refresh
    const quiet = recs.find((x) => x.rec.rule === "expired_offer")!;
    await h.call(
      "POST",
      `/api/sites/${s.id}/marketing/recommendations/${quiet.id}/dismiss`,
      { cookie: a.cookie },
    );
    const after = (
      await h.call("POST", `/api/sites/${s.id}/marketing/refresh`, {
        cookie: a.cookie,
      })
    ).json.data as Array<{ id: string }>;
    expect(after.some((x) => x.id === quiet.id)).toBe(false);

    const b = await h.signup("mk1b@example.com", "B");
    for (const [m, p] of [
      ["POST", `/api/sites/${s.id}/marketing/refresh`],
      ["GET", `/api/sites/${s.id}/marketing/recommendations`],
      [
        "POST",
        `/api/sites/${s.id}/marketing/recommendations/${promo.id}/accept`,
      ],
      ["GET", `/api/sites/${s.id}/marketing/brief`],
      ["POST", `/api/sites/${s.id}/plan`],
    ] as Array<[string, string]>)
      expect(
        (await h.call(m, p, { cookie: b.cookie })).status,
        `${m} ${p}`,
      ).toBe(404);
  });
});

d("growth brief", () => {
  it("reports measured numbers, lists what is unavailable, and freezes a snapshot", async () => {
    const { a, s } = await ready("mk2@example.com");
    await fetch(`${h.base}/api/public/sites/${s.id}/forms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Bola",
        phone: "+2348055500002",
        message: "Hello",
      }),
    });
    await h.call("GET", `/api/sites/${s.id}/leads`, { cookie: a.cookie });
    const r = await h.call("GET", `/api/sites/${s.id}/marketing/brief`, {
      cookie: a.cookie,
    });
    expect(r.status).toBe(200);
    const b = r.json.data.brief;
    expect(b.sections[0].items[0].value).toBe("1");
    expect(
      b.unavailable.map((x: { topic: string }) => x.topic).join("|"),
    ).toMatch(/revenue/);
    expect(JSON.stringify(b)).not.toMatch(
      /reach of|impressions|visitors this week/i,
    );
    const saved = await h.call("POST", `/api/sites/${s.id}/marketing/brief`, {
      cookie: a.cookie,
    });
    expect(saved.status).toBe(201);
    await expect(
      h.sql`UPDATE growth_briefs SET brief='{}'::jsonb WHERE site_id=${s.id}`,
    ).rejects.toThrow(/append-only/);
  });
});

d("campaign bundles", () => {
  it("builds a branded multi-channel bundle that needs approval, then schedules only what can be posted", async () => {
    const { a, s } = await ready("mk3@example.com");
    const day = (n: number) =>
      new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const body = {
      name: "Lunch launch",
      offerId: "lunch",
      channels: ["facebook", "whatsapp"],
      startOn: day(1),
      endOn: day(8),
    };
    const bad = await h.call("POST", `/api/sites/${s.id}/campaigns`, {
      cookie: a.cookie,
      body: { ...body, offerId: "eid" },
    });
    expect(bad.status).toBe(422);
    expect(bad.json.error).toBe("offer_not_active");
    const made = await h.call("POST", `/api/sites/${s.id}/campaigns`, {
      cookie: a.cookie,
      body,
    });
    expect(made.status).toBe(201);
    expect(made.json.data.posts).toBe(6);
    const cid = made.json.data.id as string;
    const detail = (
      await h.call("GET", `/api/sites/${s.id}/campaigns/${cid}`, {
        cookie: a.cookie,
      })
    ).json.data;
    expect(detail.items).toHaveLength(6);
    expect(
      detail.items.every(
        (i: { state: string; assetId: string }) =>
          i.state === "APPROVAL_NEEDED" && i.assetId,
      ),
    ).toBe(true);
    expect(detail.campaign.needsApproval).toBe(6);
    // nothing is queued before approval
    expect(
      Number(
        (
          await h.sql`SELECT COUNT(*)::int AS n FROM publish_jobs WHERE site_id=${s.id}`
        )[0]!.n,
      ),
    ).toBe(0);
    const assets = (
      await h.call("GET", `/api/sites/${s.id}/assets`, { cookie: a.cookie })
    ).json.data;
    expect(assets.length).toBe(2);
    expect(
      assets.every((x: { brandVersion: number }) => x.brandVersion === 1),
    ).toBe(true);

    const ap = await h.call(
      "POST",
      `/api/sites/${s.id}/campaigns/${cid}/approve-all`,
      { cookie: a.cookie },
    );
    expect(ap.status).toBe(200);
    expect(ap.json.data.approved).toBe(6);
    expect(ap.json.data.scheduled).toBe(3); // facebook only; WhatsApp has no posting, so those stay with the owner
    expect(ap.json.data.needsYou).toHaveLength(3);
    expect(ap.json.data.needsYou[0].reason).toMatch(/does not support posting/);
    expect(
      Number(
        (
          await h.sql`SELECT COUNT(*)::int AS n FROM approvals WHERE site_id=${s.id} AND decision='APPROVED'`
        )[0]!.n,
      ),
    ).toBe(6);

    const can = await h.call(
      "POST",
      `/api/sites/${s.id}/campaigns/${cid}/cancel`,
      { cookie: a.cookie },
    );
    expect(can.json.data.cancelled).toBe(6);
    expect(
      Number(
        (
          await h.sql`SELECT COUNT(*)::int AS n FROM publish_jobs WHERE site_id=${s.id} AND state='QUEUED'`
        )[0]!.n,
      ),
    ).toBe(0);

    const b = await h.signup("mk3b@example.com", "B");
    for (const [m, p, bd] of [
      ["GET", `/api/sites/${s.id}/campaigns`],
      ["POST", `/api/sites/${s.id}/campaigns`, body],
      ["GET", `/api/sites/${s.id}/campaigns/${cid}`],
      ["POST", `/api/sites/${s.id}/campaigns/${cid}/approve-all`],
      ["POST", `/api/sites/${s.id}/campaigns/${cid}/cancel`],
    ] as Array<[string, string, unknown?]>)
      expect(
        (await h.call(m, p, { cookie: b.cookie, ...(bd ? { body: bd } : {}) }))
          .status,
        `${m} ${p}`,
      ).toBe(404);
  });
});

d("Meridian seven-day campaign acceptance", () => {
  it("persists editable creative sources, separates channel handoff and never publishes drafts", async () => {
    const { a, s } = await ready("meridian-campaign-week@example.com", []);
    const day = (n: number) =>
      new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const made = await h.call("POST", `/api/sites/${s.id}/campaigns`, {
      cookie: a.cookie,
      body: {
        name: "Meridian Bakes seven-day campaign",
        objective: "announce",
        audience: "Local bakery customers",
        brief:
          "Introduce the bakery's existing weekday lunch special without inventing discounts.",
        direction: "moment",
        offerId: "lunch",
        channels: ["facebook", "whatsapp"],
        startOn: day(1),
        endOn: day(7),
      },
    });
    expect(made.status).toBe(201);
    const id = made.json.data.id as string;
    const detail = (
      await h.call("GET", `/api/sites/${s.id}/campaigns/${id}`, {
        cookie: a.cookie,
      })
    ).json.data;
    expect(detail.items).toHaveLength(6);
    expect(
      detail.items.every(
        (x: { state: string }) => x.state === "APPROVAL_NEEDED",
      ),
    ).toBe(true);
    const creative = detail.assets.filter(
      (x: { creativeDocumentId?: string }) => !!x.creativeDocumentId,
    ) as Array<{ creativeDocumentId: string }>;
    expect(creative.length).toBeGreaterThanOrEqual(3);
    for (const x of creative) {
      const opened = await h.call(
        "GET",
        `/api/sites/${s.id}/creative-documents/${x.creativeDocumentId}`,
        { cookie: a.cookie },
      );
      expect(opened.status).toBe(200);
      expect(opened.json.data.source.slides.length).toBeGreaterThan(0);
    }
    const jobs =
      await h.sql`SELECT count(*)::int AS n FROM publish_jobs WHERE site_id=${s.id}`;
    expect(Number(jobs[0]?.n ?? 0)).toBe(0);
    const approval = await h.call(
      "POST",
      `/api/sites/${s.id}/campaigns/${id}/approve-all`,
      { cookie: a.cookie },
    );
    expect(approval.status).toBe(200);
    expect(approval.json.data.approved).toBe(6);
    // Neither channel is configured: never claim a published post.
    expect(approval.json.data.scheduled).toBe(0);
    expect(approval.json.data.needsYou).toHaveLength(6);
  });
});

d("voice-first intent and one-truth checks", () => {
  it("starts an idempotent approved orchestration session without performing external actions", async () => {
    const { a, s } = await ready("orchestration@example.com");
    const idempotencyKey = "campaign-build-session-001";
    const body = {
      objective: "Create a campaign for our lunch offer",
      mode: "BUILD",
      approved: true,
      idempotencyKey,
    };
    const started = await h.call(
      "POST",
      `/api/sites/${s.id}/orchestration-runs`,
      { cookie: a.cookie, body },
    );
    expect(started.status).toBe(201);
    expect(started.json.data).toMatchObject({
      mode: "BUILD",
      state: "ACTIVE",
      replayed: false,
      plan: { objective: "create_campaign", externalActions: [] },
    });
    expect(started.json.data.tasks.length).toBeGreaterThan(2);
    expect(
      Number(
        (
          await h.sql`SELECT count(*)::int AS n FROM publish_jobs WHERE site_id=${s.id}`
        )[0]!.n,
      ),
    ).toBe(0);
    const unchanged = await h.call(
      "GET",
      `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/version-comparison`,
      { cookie: a.cookie },
    );
    expect(unchanged.status).toBe(200);
    expect(unchanged.json.data).toMatchObject({ changed: false, changes: [] });
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const campaign = await h.call("POST", `/api/sites/${s.id}/campaigns`, {
      cookie: a.cookie,
      body: {
        name: "Orchestrated lunch campaign",
        offerId: "lunch",
        channels: ["facebook"],
        startOn: day(1),
        endOn: day(7),
      },
    });
    expect(campaign.status).toBe(201);
    const compared = await h.call(
      "GET",
      `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/version-comparison`,
      { cookie: a.cookie },
    );
    expect(compared.status).toBe(200);
    expect(compared.json.data.changes).toContainEqual({
      capability: "campaigns",
      before: 0,
      after: 1,
    });
    const reconciled = await h.call(
      "POST",
      `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/reconcile`,
      { cookie: a.cookie },
    );
    expect(reconciled.status).toBe(200);
    expect(reconciled.json.data.accepted).toBe(2);
    expect(
      reconciled.json.data.tasks
        .filter((task: { state: string }) => task.state === "COMPLETED")
        .map((task: { evidence: { type: string } }) => task.evidence.type)
        .sort(),
    ).toEqual(["campaign", "creative_document"]);
    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/reconcile`,
          { cookie: a.cookie },
        )
      ).json.data.accepted,
    ).toBe(0);

    const replayed = await h.call(
      "POST",
      `/api/sites/${s.id}/orchestration-runs`,
      { cookie: a.cookie, body },
    );
    expect(replayed.status).toBe(200);
    expect(replayed.json.data.id).toBe(started.json.data.id);
    expect(replayed.json.data.replayed).toBe(true);
    expect(
      (
        await h.call("POST", `/api/sites/${s.id}/orchestration-runs`, {
          cookie: a.cookie,
          body: { ...body, objective: "Create a video for lunch" },
        })
      ).status,
    ).toBe(409);
    expect(
      Number(
        (
          await h.sql`SELECT count(*)::int AS n FROM orchestration_runs
            WHERE site_id=${s.id}`
        )[0]!.n,
      ),
    ).toBe(1);

    const listed = await h.call(
      "GET",
      `/api/sites/${s.id}/orchestration-runs`,
      { cookie: a.cookie },
    );
    expect(listed.status).toBe(200);
    expect(listed.json.data[0].tasks).toHaveLength(
      started.json.data.tasks.length,
    );
    const retryTask = reconciled.json.data.tasks.find(
      (task: { state: string }) => task.state === "COMPLETED",
    );
    if (!retryTask) throw new Error("expected a completed orchestration task");
    await h.sql`UPDATE orchestration_tasks
      SET state='FAILED',attempts=2,last_error='temporary renderer failure'
      WHERE id=${retryTask.id}`;
    const retried = await h.call(
      "POST",
      `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/tasks/${retryTask.id}/retry`,
      {
        cookie: a.cookie,
        body: { reason: "Retry after the renderer recovered" },
      },
    );
    expect(retried.status).toBe(200);
    expect(retried.json.data).toMatchObject({
      id: retryTask.id,
      state: "READY",
      attempts: 3,
      retryLimit: 3,
    });
    expect(
      Number(
        (
          await h.sql`SELECT count(*)::int AS n FROM orchestration_events
            WHERE run_id=${started.json.data.id} AND kind='TASK_RETRIED'`
        )[0]!.n,
      ),
    ).toBe(1);
    await h.sql`UPDATE orchestration_tasks SET state='FAILED',last_error='persistent failure'
      WHERE id=${retryTask.id}`;
    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/tasks/${retryTask.id}/retry`,
          { cookie: a.cookie, body: {} },
        )
      ).status,
    ).toBe(409);
    await h.sql`UPDATE orchestration_tasks SET state='READY' WHERE id=${retryTask.id}`;
    const reviewTask = started.json.data.tasks.find(
      (task: { state: string }) => task.state === "OWNER_REVIEW",
    );
    if (!reviewTask) throw new Error("expected an owner review task");
    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/tasks/${reviewTask.id}/approve`,
          { cookie: a.cookie, body: { approved: true } },
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/reconcile`,
          { cookie: a.cookie },
        )
      ).json.data.accepted,
    ).toBe(1);
    const approved = await h.call(
      "POST",
      `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/tasks/${reviewTask.id}/approve`,
      { cookie: a.cookie, body: { approved: true } },
    );
    expect(approved.status).toBe(200);
    expect(approved.json.data).toMatchObject({
      id: reviewTask.id,
      state: "COMPLETED",
      runState: "COMPLETED",
      evidence: { type: "owner_approval" },
    });
    expect(
      (
        await h.sql`SELECT state FROM orchestration_runs WHERE id=${started.json.data.id}`
      )[0]!.state,
    ).toBe("COMPLETED");
    const outsider = await h.signup(
      "orchestration-outsider@example.com",
      "Outside",
    );
    expect(
      (
        await h.call("GET", `/api/sites/${s.id}/orchestration-runs`, {
          cookie: outsider.cookie,
        })
      ).status,
    ).toBe(404);

    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${s.id}/orchestration-runs/${started.json.data.id}/cancel`,
          { cookie: a.cookie },
        )
      ).status,
    ).toBe(409);
    const cancellable = await h.call(
      "POST",
      `/api/sites/${s.id}/orchestration-runs`,
      {
        cookie: a.cookie,
        body: {
          objective: "Create a promotional video for lunch",
          mode: "BUILD",
          approved: true,
          idempotencyKey: "video-build-session-002",
        },
      },
    );
    expect(cancellable.status).toBe(201);
    const failedRenderId = crypto.randomUUID();
    await h.sql`INSERT INTO motion_renders
      (id,site_id,org_id,spec,brand_version,business_name,status,error)
      VALUES (${failedRenderId},${s.id},${a.orgId},'{}'::jsonb,1,
        'Mkt Kitchen','FAILED','FFmpeg exited before producing an MP4')`;
    const workerFailure = await h.call(
      "POST",
      `/api/sites/${s.id}/orchestration-runs/${cancellable.json.data.id}/reconcile`,
      { cookie: a.cookie },
    );
    expect(workerFailure.status).toBe(200);
    expect(workerFailure.json.data.failed).toBe(1);
    expect(workerFailure.json.data.tasks).toContainEqual(
      expect.objectContaining({ capability: "Motion Studio", state: "FAILED" }),
    );
    expect(
      Number(
        (
          await h.sql`SELECT count(*)::int AS n FROM orchestration_events
            WHERE run_id=${cancellable.json.data.id} AND kind='TASK_FAILED'
              AND detail->>'sourceId'=${failedRenderId}`
        )[0]!.n,
      ),
    ).toBe(1);
    const cancelled = await h.call(
      "POST",
      `/api/sites/${s.id}/orchestration-runs/${cancellable.json.data.id}/cancel`,
      { cookie: a.cookie },
    );
    expect(cancelled.json.data.state).toBe("CANCELLED");
    expect(
      (
        await h.sql`SELECT state,count(*)::int AS n FROM orchestration_tasks
          WHERE run_id=${cancellable.json.data.id} GROUP BY state ORDER BY state`
      ).map((row) => [String(row.state), Number(row.n)]),
    ).toEqual([["CANCELLED", 3]]);
    await expect(
      h.sql`UPDATE orchestration_events SET kind='RUN_STARTED'
        WHERE run_id=${started.json.data.id}`,
    ).rejects.toThrow(/append-only/);
  });

  it("interprets text into a confirmable route and flags queued posts about an ended offer", async () => {
    const { a, s } = await ready("mk4@example.com");
    const r = await h.call("POST", `/api/sites/${s.id}/intent`, {
      cookie: a.cookie,
      body: { text: "who is waiting for a reply?" },
    });
    expect(r.json.data).toMatchObject({
      intent: "customers_waiting",
      route: "customers",
      requiresConfirmation: true,
    });
    expect(
      (
        await h.call("POST", `/api/sites/${s.id}/intent`, {
          cookie: a.cookie,
          body: { text: "spend 50000 on ads" },
        })
      ).json.data.intent,
    ).toBe("unknown");
    expect(
      (
        await h.call("POST", `/api/sites/${s.id}/intent`, {
          cookie: a.cookie,
          body: { text: "x".repeat(400) },
        })
      ).status,
    ).toBe(400);
    const plan = await h.call("POST", `/api/sites/${s.id}/plan`, {
      cookie: a.cookie,
      body: { objective: "Create a campaign for our lunch offer" },
    });
    expect(plan.status).toBe(200);
    expect(plan.json.data).toMatchObject({
      mode: "PLAN",
      objective: "create_campaign",
      route: "campaigns",
      requiresApproval: true,
      externalActions: [],
      cost: { amountMinor: null },
    });
    expect(plan.json.data.specialists.length).toBeLessThanOrEqual(3);
    expect(plan.json.data.steps.length).toBeGreaterThan(2);

    const before = (
      await h.call("GET", `/api/sites/${s.id}/presence`, { cookie: a.cookie })
    ).json.data.health.checks.find(
      (c: { id: string }) => c.id === "offer.scheduled_stale",
    );
    expect(before.status).toBe("OK");
    await h.call("POST", `/api/sites/${s.id}/calendar/items`, {
      cookie: a.cookie,
      body: {
        title: "Old",
        caption: {
          headline: "Eid platter",
          body: "Order our Eid platter now",
          cta: "",
          hashtags: [],
        },
        channels: ["facebook"],
      },
    });
    // a draft is not queued; submitting it for approval puts it in the queue
    const list = (
      await h.call("GET", `/api/sites/${s.id}/calendar`, { cookie: a.cookie })
    ).json.data.items as Array<{ id: string }>;
    await h.call(
      "POST",
      `/api/sites/${s.id}/calendar/items/${list[0]!.id}/submit`,
      { cookie: a.cookie },
    );
    const after = (
      await h.call("GET", `/api/sites/${s.id}/presence`, { cookie: a.cookie })
    ).json.data.health.checks.find(
      (c: { id: string }) => c.id === "offer.scheduled_stale",
    );
    expect(after.status).toBe("FAIL");
    expect(after.observed).toMatch(/1 post is waiting/);

    const b = await h.signup("mk4b@example.com", "B");
    expect(
      (
        await h.call("POST", `/api/sites/${s.id}/intent`, {
          cookie: b.cookie,
          body: { text: "hi" },
        })
      ).status,
    ).toBe(404);
  });
});
