import { test } from "node:test";
import assert from "node:assert/strict";
import path from "path";
import os from "os";
import fs from "fs-extra";
import {
  emptyExampleConfig,
  planClientSiteKit,
  writeClientSiteKit,
} from "./index.js";
import { scaffoldFromTemplate } from "../scaffolding/scaffoldFromTemplate.js";
import { createInlineRegistry } from "../registry/inline-registry.js";
import type { Template } from "../types/index.js";

const CLIENT_SITE_TEMPLATE: Template = {
  name: "client-site-kit",
  description: "client site kit",
  repo: "https://example.com/client-site-kit.git",
  branch: "main",
  category: "Client sites",
  generator: "client-site-kit",
};

async function tmpDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "qorrol-client-site-kit-test-"));
}

test("planClientSiteKit: produces deterministic config, example, checklist, and README", () => {
  const input = {
    siteName: "Port Haus",
    selectedModules: ["square"],
    config: {
      settings: {
        square: {
          currency: "USD",
          sellerId: "SELLER-PORT",
        },
      },
    },
  };
  const first = planClientSiteKit(input);
  const second = planClientSiteKit(input);
  assert.deepEqual(first, second);
  assert.deepEqual(
    first.files.map((file) => file.path),
    [
      "client-site.config.json",
      "client-site.config.example.json",
      "setup-checklist.md",
      "README.md",
    ],
  );

  const configFile = first.files.find((f) => f.path === "client-site.config.json")!;
  const parsed = JSON.parse(configFile.content);
  assert.deepEqual(parsed, first.config);
  assert.equal(parsed.site.name, "Port Haus");
  assert.deepEqual(Object.keys(parsed.modules), ["square"]);
  assert.equal(parsed.approvals.livePayments, false);

  const exampleFile = first.files.find(
    (f) => f.path === "client-site.config.example.json",
  )!;
  const example = JSON.parse(exampleFile.content);
  assert.deepEqual(example, emptyExampleConfig());

  const checklist = first.files.find((f) => f.path === "setup-checklist.md")!;
  assert.match(checklist.content, /Setup checklist: Port Haus/);
  assert.match(checklist.content, /Disabled services/);

  const readme = first.files.find((f) => f.path === "README.md")!;
  assert.match(readme.content, /modules are off until configured and approved/i);
  assert.match(readme.content, /qorrol create client-site-kit/);
});

test("planClientSiteKit: two fictional sites stay isolated with different modules and settings", () => {
  const portHaus = planClientSiteKit({
    siteName: "Port Haus",
    selectedModules: ["square", "support"],
    config: {
      settings: {
        square: {
          currency: "USD",
          sellerId: "SELLER-PORT-001",
          locationId: "LOC-PORT-001",
          services: [{ id: "engraving", priceCents: 12500 }],
          webhook: "https://hooks.port.example/secret-port-token",
        },
        support: {
          sender: "hello@porthaus.example",
          replyTo: "reply@porthaus.example",
          recipients: ["owner@porthaus.example"],
        },
      },
    },
  });

  const cedar = planClientSiteKit({
    siteName: "Cedar Studio",
    slug: "cedar-studio-reports",
    selectedModules: ["seo", "analytics", "updates"],
    config: {
      settings: {
        seo: {
          domain: "cedar.example",
          targetPage: "/services",
          searchProperty: "cedar-search-property",
        },
        analytics: {
          slug: "cedar-monthly-report",
          worker: "cedar-report-worker",
          dataSources: ["cedar-d1"],
          approvedViewers: ["viewer@cedar.example"],
          eventNames: ["cedar_quote_requested"],
        },
        updates: {
          branding: "Cedar Studio Branding",
          verifiedReleases: ["release-cedar-42"],
        },
      },
    },
  });

  assert.deepEqual(Object.keys(portHaus.config.modules), ["square", "support"]);
  assert.deepEqual(Object.keys(cedar.config.modules), ["seo", "analytics", "updates"]);

  const portAll = portHaus.files.map((f) => f.content).join("\n");
  const cedarAll = cedar.files.map((f) => f.content).join("\n");

  for (const cedarSecret of [
    "Cedar Studio",
    "cedar-studio-reports",
    "cedar.example",
    "cedar-monthly-report",
    "cedar-report-worker",
    "cedar-d1",
    "viewer@cedar.example",
    "cedar_quote_requested",
    "release-cedar-42",
    "cedar-search-property",
  ]) {
    assert.equal(
      portAll.includes(cedarSecret),
      false,
      `Port Haus output must not contain ${cedarSecret}`,
    );
  }

  for (const portSecret of [
    "Port Haus",
    "SELLER-PORT-001",
    "LOC-PORT-001",
    "12500",
    "secret-port-token",
    "hello@porthaus.example",
    "owner@porthaus.example",
    "engraving",
  ]) {
    assert.equal(
      cedarAll.includes(portSecret),
      false,
      `Cedar output must not contain ${portSecret}`,
    );
  }
});

test("writeClientSiteKit writes planned files into target directory", async () => {
  const cwd = await tmpDir();
  try {
    const plan = planClientSiteKit({
      siteName: "Port Haus",
      selectedModules: ["square"],
    });
    const target = path.join(cwd, "port-haus");
    await writeClientSiteKit(plan.files, target);
    for (const file of plan.files) {
      const content = await fs.readFile(path.join(target, file.path), "utf8");
      assert.equal(content, file.content);
    }
  } finally {
    await fs.remove(cwd);
  }
});

test("scaffoldFromTemplate client-site-kit dry-run writes nothing and returns planned files", async () => {
  const cwd = await tmpDir();
  try {
    const registry = createInlineRegistry([CLIENT_SITE_TEMPLATE]);
    const target = path.join(cwd, "port-haus-preview");
    const result = await scaffoldFromTemplate({
      templateName: "client-site-kit",
      projectName: "port-haus-preview",
      cwd,
      registry,
      dryRun: true,
      clientSiteKit: {
        selectedModules: ["square"],
        config: {
          site: { name: "Port Haus" },
          settings: { square: { currency: "USD" } },
        },
      },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.dryRun, true);
    assert.equal(await fs.pathExists(target), false);
    assert.deepEqual(result.files, [
      "client-site.config.json",
      "client-site.config.example.json",
      "setup-checklist.md",
      "README.md",
    ]);
    assert.equal(result.config?.site.name, "Port Haus");
    assert.deepEqual(Object.keys(result.config?.modules ?? {}), ["square"]);
    assert.ok(result.checklist);
  } finally {
    await fs.remove(cwd);
  }
});

test("scaffoldFromTemplate client-site-kit real generation writes config, example, checklist, README", async () => {
  const cwd = await tmpDir();
  try {
    const registry = createInlineRegistry([CLIENT_SITE_TEMPLATE]);
    const result = await scaffoldFromTemplate({
      templateName: "client-site-kit",
      projectName: "port-haus",
      cwd,
      registry,
      clientSiteKit: {
        selectedModules: ["square", "support"],
        config: {
          site: { name: "Port Haus", slug: "port-haus" },
          settings: {
            square: { currency: "USD", sellerId: "SELLER-PORT" },
            support: { sender: "hello@porthaus.example" },
          },
        },
      },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.dryRun, false);
    const target = path.join(cwd, "port-haus");
    for (const file of result.files ?? []) {
      assert.equal(await fs.pathExists(path.join(target, file)), true, file);
    }
    const config = await fs.readJson(path.join(target, "client-site.config.json"));
    assert.equal(config.site.name, "Port Haus");
    assert.deepEqual(Object.keys(config.modules), ["square", "support"]);
    assert.equal(config.approvals.livePayments, false);
    const example = await fs.readJson(
      path.join(target, "client-site.config.example.json"),
    );
    assert.deepEqual(example, emptyExampleConfig());
  } finally {
    await fs.remove(cwd);
  }
});

test("scaffoldFromTemplate client-site-kit invalid config returns invalid_config", async () => {
  const cwd = await tmpDir();
  try {
    const registry = createInlineRegistry([CLIENT_SITE_TEMPLATE]);
    const result = await scaffoldFromTemplate({
      templateName: "client-site-kit",
      projectName: "bad-config",
      cwd,
      registry,
      dryRun: true,
      clientSiteKit: { selectedModules: ["square", "unknown"] },
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, "invalid_config");
    assert.match(result.message, /unknown/);
    assert.equal(await fs.pathExists(path.join(cwd, "bad-config")), false);
  } finally {
    await fs.remove(cwd);
  }
});
