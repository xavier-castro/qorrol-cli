import { test } from "node:test";
import assert from "node:assert/strict";
import path from "path";
import os from "os";
import fs from "fs-extra";
import { inlineRegistry } from "../registry/inline-registry.js";
import { listTemplates } from "../commands/list.js";
import { resolveTemplate } from "../commands/resolve.js";
import { createProject } from "../commands/create.js";

async function captureStdout<T>(fn: () => T | Promise<T>): Promise<string> {
  const chunks: string[] = [];
  const original = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    chunks.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    await fn();
  } finally {
    process.stdout.write = original;
  }
  return chunks.join("");
}

test("list and resolve --json include client-site-kit", async () => {
  const listOut = await captureStdout(() => listTemplates(inlineRegistry, true));
  const listPayload = JSON.parse(listOut) as {
    ok: boolean;
    command: string;
    data: { templates: Array<{ name: string; category?: string; repo: string }>; count: number };
  };
  assert.equal(listPayload.ok, true);
  assert.equal(listPayload.command, "list");
  const entry = listPayload.data.templates.find((t) => t.name === "client-site-kit");
  assert.ok(entry, "client-site-kit appears in list");
  assert.equal(entry?.category, "Client sites");
  assert.equal(
    entry?.repo,
    "https://github.com/xavier-castro/qorrol-client-site-kit.git",
  );

  const resolveOut = await captureStdout(() => resolveTemplate("client-site-kit", inlineRegistry, true));
  const resolvePayload = JSON.parse(resolveOut) as {
    ok: boolean;
    command: string;
    data: { name: string; generator?: string; category?: string; branch?: string };
  };
  assert.equal(resolvePayload.ok, true);
  assert.equal(resolvePayload.command, "resolve");
  assert.equal(resolvePayload.data.name, "client-site-kit");
  assert.equal(resolvePayload.data.generator, "client-site-kit");
  assert.equal(resolvePayload.data.category, "Client sites");
  assert.equal(resolvePayload.data.branch, "main");
});

test("create client-site-kit --dry-run --json writes nothing and returns planned files, config, checklist", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "qorrol-cli-test-"));
  const originalCwd = process.cwd();
  try {
    await fs.writeJson(path.join(cwd, "site.json"), {
      site: { name: "Port Haus" },
      settings: { square: { currency: "USD", sellerId: "SELLER-PORT" } },
    });
    process.chdir(cwd);

    const out = await captureStdout(() =>
      createProject(
        "client-site-kit",
        {
          name: "port-haus-preview",
          dryRun: true,
          json: true,
          modules: "square,support",
          config: "site.json",
        },
        inlineRegistry,
      ),
    );
    const payload = JSON.parse(out) as {
      ok: boolean;
      command: string;
      data: {
        dryRun: boolean;
        targetDir: string;
        files: string[];
        config: { site: { name: string }; modules: Record<string, unknown>; approvals: Record<string, boolean> };
        checklist: { disabledServices: string[] };
      };
    };
    assert.equal(payload.ok, true);
    assert.equal(payload.command, "create");
    assert.equal(payload.data.dryRun, true);
    assert.deepEqual(payload.data.files, [
      "client-site.config.json",
      "client-site.config.example.json",
      "setup-checklist.md",
      "README.md",
    ]);
    assert.equal(payload.data.config.site.name, "Port Haus");
    assert.deepEqual(Object.keys(payload.data.config.modules), ["square", "support"]);
    assert.equal(payload.data.config.approvals.livePayments, false);
    assert.equal(payload.data.checklist.disabledServices.length, 5);
    assert.equal(await fs.pathExists(path.join(cwd, "port-haus-preview")), false);
  } finally {
    process.chdir(originalCwd);
    await fs.remove(cwd);
  }
});

test("create client-site-kit real generation writes checklist, example config, config, and README", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "qorrol-cli-real-test-"));
  const originalCwd = process.cwd();
  try {
    process.chdir(cwd);
    const out = await captureStdout(() =>
      createProject(
        "client-site-kit",
        {
          name: "cedar-studio",
          json: true,
          modules: "analytics,updates",
        },
        inlineRegistry,
      ),
    );
    const payload = JSON.parse(out) as {
      ok: boolean;
      data: { dryRun: boolean; targetDir: string; files: string[] };
    };
    assert.equal(payload.ok, true);
    assert.equal(payload.data.dryRun, false);
    const target = path.join(cwd, "cedar-studio");
    for (const file of payload.data.files) {
      assert.equal(await fs.pathExists(path.join(target, file)), true, file);
    }
    const config = await fs.readJson(path.join(target, "client-site.config.json"));
    assert.deepEqual(Object.keys(config.modules), ["analytics", "updates"]);
    assert.equal(config.approvals.tracking, false);
    const checklist = await fs.readFile(path.join(target, "setup-checklist.md"), "utf8");
    assert.match(checklist, /Cedar Studio|cedar-studio/);
  } finally {
    process.chdir(originalCwd);
    await fs.remove(cwd);
  }
});
