import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ClientSiteKitError,
  buildChecklist,
  buildSiteConfig,
  emptyExampleConfig,
  renderChecklistMarkdown,
} from "./index.js";
import { CAPABILITIES, MODULE_IDS } from "./index.js";

test("buildSiteConfig: defaults to all modules with all approvals false", () => {
  const config = buildSiteConfig({ siteName: "Port Haus" });
  assert.equal(config.site.name, "Port Haus");
  assert.equal(config.site.slug, "port-haus");
  assert.deepEqual(Object.keys(config.modules), [...MODULE_IDS]);
  assert.deepEqual(config.approvals, {
    livePayments: false,
    outboundEmail: false,
    tracking: false,
    accessChanges: false,
    deployment: false,
  });

  const checklist = buildChecklist(config);
  assert.equal(checklist.disabledServices.length, CAPABILITIES.length);
  assert.deepEqual(
    [...checklist.disabledServices].sort(),
    CAPABILITIES.map((c) => c.id).sort(),
  );
});

test("buildSiteConfig: selected modules win and only their non-blank settings are included", () => {
  const config = buildSiteConfig({
    siteName: "Port Haus",
    selectedModules: ["square", "support"],
    config: {
      modules: ["seo", "analytics", "updates"],
      settings: {
        square: {
          currency: "USD",
          sellerId: "SELLER-PORT",
          locationId: "",
          webhook: null,
          services: [],
          approvalRules: { policy: "staff" },
        },
        support: { sender: "hello@porthaus.example" },
        seo: { domain: "leak.example" },
      },
      approvals: { livePayments: true, outboundEmail: true },
    },
  });

  assert.deepEqual(Object.keys(config.modules), ["square", "support"]);
  assert.deepEqual(config.modules.square, {
    currency: "USD",
    sellerId: "SELLER-PORT",
    approvalRules: { policy: "staff" },
  });
  assert.deepEqual(config.modules.support, {
    sender: "hello@porthaus.example",
  });
  assert.equal(config.modules.seo, undefined);
  assert.equal(config.approvals.livePayments, false);
  assert.equal(config.approvals.outboundEmail, false);
});

test("buildSiteConfig: config.modules is used when selectedModules is absent", () => {
  const config = buildSiteConfig({
    siteName: "Port Haus",
    config: { modules: ["analytics"] },
  });
  assert.deepEqual(Object.keys(config.modules), ["analytics"]);
});

test("buildSiteConfig: unknown module ids throw a typed invalid_config error", () => {
  assert.throws(
    () => buildSiteConfig({ siteName: "Port Haus", selectedModules: ["square", "bogus"] }),
    (error: unknown) => {
      assert.ok(error instanceof ClientSiteKitError);
      assert.equal(error.code, "invalid_config");
      assert.match(error.message, /bogus/);
      return true;
    },
  );
});

test("emptyExampleConfig: all five modules with null settings and all approvals false", () => {
  const example = emptyExampleConfig();
  assert.deepEqual(Object.keys(example.modules), [...MODULE_IDS]);
  assert.deepEqual(example.approvals, {
    livePayments: false,
    outboundEmail: false,
    tracking: false,
    accessChanges: false,
    deployment: false,
  });
  for (const moduleId of MODULE_IDS) {
    const settings = example.modules[moduleId] ?? {};
    assert.ok(Object.keys(settings).length > 0);
    for (const value of Object.values(settings)) {
      assert.equal(value, null);
    }
  }
});

test("buildChecklist: capabilities require selection, complete settings, and approval", () => {
  const base = buildSiteConfig({
    siteName: "Port Haus",
    selectedModules: ["square"],
    config: {
      settings: {
        square: {
          currency: "USD",
          services: [{ id: "a" }],
          taxSettings: { mode: "auto" },
          sellerId: "S",
          locationId: "L",
          links: { checkout: "/checkout" },
          webhook: "https://example.com/webhook",
          approvalRules: { requireStaff: true },
        },
      },
    },
  });

  let item = buildChecklist(base).modules.find((m) => m.module === "square")!;
  assert.equal(item.missingSettings.length, 0);
  assert.equal(item.capabilities.find((c) => c.id === "payments")?.enabled, false);
  assert.match(
    item.capabilities.find((c) => c.id === "payments")?.reason ?? "",
    /approval required/,
  );

  const approved = {
    ...base,
    approvals: { ...base.approvals, livePayments: true },
  };
  item = buildChecklist(approved).modules.find((m) => m.module === "square")!;
  assert.equal(item.capabilities.find((c) => c.id === "payments")?.enabled, true);
});

test("renderChecklistMarkdown lists missing settings and disabled services", () => {
  const config = buildSiteConfig({ siteName: "Port Haus", selectedModules: ["square"] });
  const markdown = renderChecklistMarkdown(config);
  assert.match(markdown, /Setup checklist: Port Haus/);
  assert.match(markdown, /square\.currency/);
  assert.match(markdown, /Disabled services/);
  assert.match(markdown, /payments/);
});
