import { test } from "node:test";
import assert from "node:assert/strict";
import {
  auditSite,
  compareSearchPeriods,
  createSeoChangeLogEntry,
} from "./index.js";

test("auditSite: complete evidence verifies every SEO check", () => {
  const checks = auditSite({
    preferredHost: "PortHaus.example",
    canonicalHost: "porthaus.example",
    robotsTxt: {
      present: true,
      allowsIndexing: true,
      sitemapUrl: "https://porthaus.example/sitemap.xml",
    },
    sitemap: {
      present: true,
      url: "https://porthaus.example/sitemap.xml",
      urlCount: 4,
    },
    pages: [
      {
        url: "https://porthaus.example/",
        indexed: true,
        title: "Port Haus",
        description: "Portrait studio in Lisbon.",
        h1: "Portrait sessions",
        canonical: "https://porthaus.example/",
      },
      {
        url: "https://porthaus.example/pricing",
        indexed: true,
        title: "Pricing",
        description: "Session pricing.",
        h1: "Pricing",
        canonical: "https://porthaus.example/pricing",
      },
    ],
    images: [
      {
        alt: "Studio portrait",
        rights: "Licensed from client, 2025",
        bytes: 120_000,
      },
    ],
    mobileFriendly: true,
  });

  assert.equal(checks.length, 12);
  assert.deepEqual(
    checks.map((check) => check.id),
    [
      "preferred-host",
      "canonical",
      "robots",
      "sitemap",
      "indexed-url",
      "title",
      "description",
      "h1",
      "image-rights",
      "image-alt",
      "image-size",
      "mobile",
    ],
  );
  for (const check of checks) {
    assert.equal(check.status, "verified", check.id);
    assert.ok(check.evidence.length > 0, check.id);
  }
});

test("auditSite: missing and unverified evidence stays pending or optional", () => {
  const checks = auditSite({
    preferredHost: "porthaus.example",
    canonicalHost: "www.porthaus.example",
    robotsTxt: { present: true, allowsIndexing: false },
    sitemap: { present: false },
    pages: [
      {
        url: "https://porthaus.example/",
        indexed: false,
        title: "",
        description: "Description",
        canonical: "https://www.porthaus.example/",
      },
    ],
    images: [
      {
        alt: "",
        rights: "",
        bytes: 400_000,
      },
    ],
    mobileFriendly: false,
  });

  const byId = new Map(checks.map((check) => [check.id, check]));
  assert.equal(byId.get("preferred-host")?.status, "pending");
  assert.match(byId.get("preferred-host")?.evidence ?? "", /differs/);
  assert.equal(byId.get("canonical")?.status, "pending");
  assert.match(byId.get("canonical")?.evidence ?? "", /do not use/);
  assert.equal(byId.get("robots")?.status, "pending");
  assert.match(byId.get("robots")?.evidence ?? "", /blocks indexing/);
  assert.equal(byId.get("sitemap")?.status, "pending");
  assert.equal(byId.get("indexed-url")?.status, "pending");
  assert.equal(byId.get("title")?.status, "pending");
  assert.equal(byId.get("description")?.status, "verified");
  assert.equal(byId.get("h1")?.status, "pending");
  assert.equal(byId.get("image-rights")?.status, "pending");
  assert.equal(byId.get("image-alt")?.status, "pending");
  assert.equal(byId.get("image-size")?.status, "pending");
  assert.equal(byId.get("mobile")?.status, "pending");

  const emptyChecks = auditSite({});
  assert.equal(emptyChecks.find((check) => check.id === "image-rights")?.status, "optional");
  assert.equal(emptyChecks.find((check) => check.id === "image-alt")?.status, "optional");
  assert.equal(emptyChecks.find((check) => check.id === "image-size")?.status, "optional");
  assert.equal(emptyChecks.find((check) => check.id === "preferred-host")?.status, "pending");
});

test("createSeoChangeLogEntry: keeps old and new copy with unknown dates as null", () => {
  const entry = createSeoChangeLogEntry({
    page: "  /pricing  ",
    previousCopy: "Sessions from 120 EUR",
    newCopy: "Sessions from 140 EUR",
    releaseDate: " 2025-03-04 ",
    recrawlCheckedAt: null,
    comparisonBefore: "2025-02-01 to 2025-02-28",
    comparisonAfter: undefined,
  });
  assert.equal(entry.page, "/pricing");
  assert.equal(entry.previousCopy, "Sessions from 120 EUR");
  assert.equal(entry.newCopy, "Sessions from 140 EUR");
  assert.equal(entry.releaseDate, "2025-03-04");
  assert.equal(entry.recrawlCheckedAt, null);
  assert.equal(entry.comparisonBefore, "2025-02-01 to 2025-02-28");
  assert.equal(entry.comparisonAfter, null);

  const unknownRelease = createSeoChangeLogEntry({
    page: "/about",
    previousCopy: "Old copy",
    newCopy: "New copy",
    releaseDate: null,
  });
  assert.equal(unknownRelease.releaseDate, null);
  assert.equal(unknownRelease.recrawlCheckedAt, null);
  assert.equal(unknownRelease.comparisonBefore, null);
  assert.equal(unknownRelease.comparisonAfter, null);
});

test("compareSearchPeriods: computes deltas only from complete numeric periods", () => {
  const comparison = compareSearchPeriods(
    {
      clicks: 100,
      impressions: 1000,
      ctr: 0.5,
      averagePosition: null,
    },
    {
      clicks: 150,
      impressions: 500,
      ctr: 0.25,
      averagePosition: 5,
    },
  );
  assert.ok(comparison);
  assert.deepEqual(comparison.clicks, {
    before: 100,
    after: 150,
    absoluteDelta: 50,
    percentDelta: 50,
  });
  assert.deepEqual(comparison.impressions, {
    before: 1000,
    after: 500,
    absoluteDelta: -500,
    percentDelta: -50,
  });
  assert.deepEqual(comparison.ctr, {
    before: 0.5,
    after: 0.25,
    absoluteDelta: -0.25,
    percentDelta: -50,
  });
  assert.deepEqual(comparison.averagePosition, {
    before: null,
    after: 5,
    absoluteDelta: null,
    percentDelta: null,
  });

  assert.equal(compareSearchPeriods(null, { clicks: 10 }), null);
  assert.equal(compareSearchPeriods({ clicks: 10 }, undefined), null);

  const incomplete = compareSearchPeriods(
    { clicks: 0, impressions: undefined },
    { clicks: 5, impressions: 10 },
  );
  assert.ok(incomplete);
  assert.deepEqual(incomplete.clicks, {
    before: 0,
    after: 5,
    absoluteDelta: 5,
    percentDelta: null,
  });
  assert.deepEqual(incomplete.impressions, {
    before: null,
    after: 10,
    absoluteDelta: null,
    percentDelta: null,
  });
});
