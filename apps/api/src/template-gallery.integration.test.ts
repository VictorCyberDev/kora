import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PREMIUM_TEMPLATES_100 } from "@kora/site-schema";
import { startHarness, type Harness } from "./test-support/platform-harness.js";

const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;
let h: Harness;

beforeAll(async () => {
  if (enabled) h = await startHarness({ env: { KORA_CREATIVE_ENGINE: "v3" } });
});
afterAll(async () => {
  if (enabled) await h.close();
});

d("premium website template gallery", () => {
  it("discovers, previews with BrandOS and applies an immutable executable template", async () => {
    const owner = await h.signup(
      `templates-${crypto.randomUUID()}@example.com`,
    );
    const site = (
      await h.call("POST", "/api/sites", {
        cookie: owner.cookie,
        body: {
          orgId: owner.orgId,
          name: "Meridian Bakes",
          description:
            "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
        },
      })
    ).json.data;

    const gallery = await h.call(
      "GET",
      "/api/templates?industry=bakery-cakes",
      {
        cookie: owner.cookie,
      },
    );
    expect(gallery.status).toBe(200);
    expect(gallery.json.data.total).toBe(100);
    expect(gallery.json.data.count).toBe(4);
    const template = gallery.json.data.templates[0];
    expect(template.templateId).toMatch(/^krev-bakery-/);

    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${site.id}/templates/${template.templateId}/view`,
          { cookie: owner.cookie, body: {} },
        )
      ).status,
    ).toBe(200);
    const favorite = await h.call(
      "POST",
      `/api/sites/${site.id}/templates/${template.templateId}/favorite`,
      { cookie: owner.cookie, body: { favorite: true } },
    );
    expect(favorite.status).toBe(200);
    const discovery = await h.call(
      "GET",
      `/api/sites/${site.id}/templates/state`,
      { cookie: owner.cookie },
    );
    expect(discovery.json.data[0]).toMatchObject({
      templateId: template.templateId,
      favorite: true,
      viewCount: 1,
    });

    const demo = await fetch(
      `${h.base}/api/templates/${template.templateId}/preview/`,
      { headers: { cookie: owner.cookie } },
    );
    expect(demo.status).toBe(200);
    expect(await demo.text()).toContain("<!doctype html>");

    const generated = await h.call("POST", `/api/sites/${site.id}/generate`, {
      cookie: owner.cookie,
      body: {
        description:
          "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
        industry: "Bakery and cakes",
        services: ["Celebration cakes", "Dessert boxes"],
        whatsapp: "+2348012345678",
      },
    });
    expect(generated.status).toBe(201);

    const preview = await h.call(
      "POST",
      `/api/sites/${site.id}/templates/${template.templateId}/preview`,
      {
        cookie: owner.cookie,
        body: {
          creationMode: "ai-guided",
          instruction: "Make it more premium",
          services: ["Celebration cakes", "Dessert boxes"],
          whatsapp: "+2348012345678",
        },
      },
    );
    expect(preview.status).toBe(200);
    expect(preview.json.data.deterministic).toBe(true);
    expect(preview.json.data.creationMode).toBe("ai-guided");
    expect(preview.json.data.brandOsVersion).toBeGreaterThanOrEqual(1);
    const branded = await fetch(`${h.base}${preview.json.data.previewUrl}`, {
      headers: { cookie: owner.cookie },
    });
    expect(branded.status).toBe(200);
    const brandedHtml = await branded.text();
    expect(brandedHtml).toContain("Meridian Bakes");
    expect(brandedHtml).not.toContain("Sample ");

    const launchKit = await h.call(
      "POST",
      `/api/sites/${site.id}/templates/${template.templateId}/launch-kit`,
      {
        cookie: owner.cookie,
        body: {
          description:
            "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
          services: ["Celebration cakes", "Dessert boxes"],
          whatsapp: "+2348012345678",
        },
      },
    );
    expect(launchKit.status).toBe(200);
    expect(launchKit.json.data.assets).toHaveLength(10);
    expect(launchKit.json.data.brandOsVersion).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(launchKit.json.data)).not.toContain("Sample ");

    const applied = await h.call(
      "POST",
      `/api/sites/${site.id}/templates/${template.templateId}/apply`,
      {
        cookie: owner.cookie,
        body: {
          creationMode: "expert-edit",
          services: ["Celebration cakes", "Dessert boxes"],
          whatsapp: "+2348012345678",
        },
      },
    );
    expect(applied.status).toBe(201);
    expect(applied.json.data.template.templateId).toBe(template.templateId);
    expect(applied.json.data.creationMode).toBe("expert-edit");
    const selected = await h.call(
      "GET",
      `/api/sites/${site.id}/templates/state`,
      { cookie: owner.cookie },
    );
    expect(selected.json.data[0].selectedCount).toBe(1);

    const stored = await h.call(
      "GET",
      `/api/sites/${site.id}/versions/${applied.json.data.version.id}`,
      { cookie: owner.cookie },
    );
    expect(stored.status).toBe(200);
    expect(stored.json.data.spec.business.name).toBe("Meridian Bakes");
    expect(stored.json.data.spec.meta.appliedDesignRules).toContain(
      `template:${template.templateId}@${template.templateVersion}`,
    );
    expect(JSON.stringify(stored.json.data.spec)).not.toContain("Sample ");
  });

  it("does not expose templates or personalized previews across anonymous sessions", async () => {
    expect((await h.call("GET", "/api/templates")).status).toBe(401);
    expect(
      (
        await h.call(
          "GET",
          "/api/templates/krev-bakery-oven-editorial/preview/",
        )
      ).status,
    ).toBe(401);
  });

  it("saves, reopens, publishes and preserves every one of the 100 templates", async () => {
    const owner = await h.signup(
      `template-matrix-${crypto.randomUUID()}@example.com`,
    );
    const site = (
      await h.call("POST", "/api/sites", {
        cookie: owner.cookie,
        body: { orgId: owner.orgId, name: "Meridian Bakes" },
      })
    ).json.data;
    expect(
      (
        await h.call("POST", `/api/sites/${site.id}/generate`, {
          cookie: owner.cookie,
          body: {
            name: "Meridian Bakes",
            description:
              "Meridian Bakes makes celebration cakes and dessert boxes for customer orders.",
            services: ["Celebration cakes", "Dessert boxes"],
            whatsapp: "+2348012345678",
          },
        })
      ).status,
    ).toBe(201);

    let firstVersionId = "";
    for (const [index, template] of PREMIUM_TEMPLATES_100.entries()) {
      const applied = await h.call(
        "POST",
        `/api/sites/${site.id}/templates/${template.templateId}/apply`,
        {
          cookie: owner.cookie,
          body: {
            creationMode: "quick-start",
            services: ["Celebration cakes", "Dessert boxes"],
            whatsapp: "+2348012345678",
          },
        },
      );
      expect(applied.status, template.templateId).toBe(201);
      const versionId = String(applied.json.data.version.id);
      if (index === 0) firstVersionId = versionId;
      const reopened = await h.call(
        "GET",
        `/api/sites/${site.id}/versions/${versionId}`,
        { cookie: owner.cookie },
      );
      expect(reopened.status, template.templateId).toBe(200);
      expect(
        reopened.json.data.spec.meta.appliedDesignRules,
        template.templateId,
      ).toContain(
        `template:${template.templateId}@${template.templateVersion}`,
      );
      expect(JSON.stringify(reopened.json.data.spec)).not.toContain("Sample ");

      const published = await h.call(
        "POST",
        `/api/sites/${site.id}/versions/${versionId}/publish`,
        { cookie: owner.cookie },
      );
      expect(published.status, template.templateId).toBe(200);
      expect(published.json.data.verification.status, template.templateId).toBe(
        "MATCH",
      );
      const publicResponse = await fetch(published.json.data.publicUrl);
      expect(publicResponse.status, template.templateId).toBe(200);
      expect(await publicResponse.text(), template.templateId).toContain(
        "Meridian Bakes",
      );
    }

    // A template update never rewrites an old customer version. The first
    // published design still reopens and is a valid rollback target.
    const first = await h.call(
      "GET",
      `/api/sites/${site.id}/versions/${firstVersionId}`,
      { cookie: owner.cookie },
    );
    expect(first.json.data.spec.meta.appliedDesignRules).toContain(
      `template:${PREMIUM_TEMPLATES_100[0]!.templateId}@${PREMIUM_TEMPLATES_100[0]!.templateVersion}`,
    );
    expect(
      (
        await h.call(
          "POST",
          `/api/sites/${site.id}/versions/${firstVersionId}/rollback`,
          { cookie: owner.cookie },
        )
      ).status,
    ).toBe(200);
  }, 180_000);
});
