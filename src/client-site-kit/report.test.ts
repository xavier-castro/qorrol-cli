import { test } from "node:test";
import assert from "node:assert/strict";
import { renderReport } from "./index.js";

test("renderReport: empty report renders collecting-data wording, not zero", () => {
  const report = renderReport({});
  assert.equal(report.json.collectingData, true);
  assert.match(report.text, /Collecting data/);
  assert.match(report.html, /Collecting data/);
  assert.match(report.text, /Full inquiries: Unknown/);
  assert.match(report.text, /Quick emails: Unknown/);
  assert.match(report.text, /Paid orders: Unknown/);
  assert.match(report.text, /Confirmed reservations: Unknown/);
  assert.doesNotMatch(report.text, /: 0\b/);
  assert.equal(report.html.includes("period"), false);
  assert.equal(report.html.includes("generated"), false);
});

test("renderReport: populated report distinguishes measured zero from unknown", () => {
  const report = renderReport({
    title: "Port Haus report",
    period: { start: "2025-01-01", end: "2025-01-31" },
    generatedAt: "2025-02-01T00:00:00.000Z",
    submissions: { fullInquiries: 0, quickEmails: null },
    bookings: { paidOrders: 3, confirmedReservations: 2 },
  });
  assert.equal(report.json.collectingData, false);
  assert.equal(report.json.submissions.fullInquiries, 0);
  assert.equal(report.json.submissions.quickEmails, null);
  assert.equal(report.json.bookings.paidOrders, 3);
  assert.match(report.text, /Full inquiries: 0/);
  assert.match(report.text, /Quick emails: Unknown/);
  assert.match(report.text, /Paid orders: 3/);
  assert.match(report.text, /Confirmed reservations: 2/);
  assert.match(report.text, /Period: 2025-01-01 to 2025-01-31/);
  assert.match(report.text, /Generated: 2025-02-01T00:00:00.000Z/);
  assert.match(report.html, /Period: 2025-01-01 to 2025-01-31/);
  assert.match(report.html, /Generated: 2025-02-01T00:00:00.000Z/);
});

test("renderReport: submissions and bookings stay separate and HTML escapes text", () => {
  const report = renderReport({
    title: "<script>alert('x')</script> & Co",
    submissions: { fullInquiries: 4, quickEmails: 6 },
    bookings: { paidOrders: 5, confirmedReservations: 7 },
  });
  assert.equal(report.json.submissions.fullInquiries, 4);
  assert.equal(report.json.submissions.quickEmails, 6);
  assert.equal(report.json.bookings.paidOrders, 5);
  assert.equal(report.json.bookings.confirmedReservations, 7);
  assert.equal("total" in report.json, false);
  assert.equal("total" in report.json.submissions, false);
  assert.equal("total" in report.json.bookings, false);
  assert.equal(report.html.includes("<script>"), false);
  assert.match(report.html, /&lt;script&gt;/);
  assert.match(report.html, /&amp; Co/);
  assert.match(report.text, /Submissions/);
  assert.match(report.text, /Bookings/);
  assert.match(report.text, /Search/);
  assert.match(report.text, /Site activity/);
  assert.match(report.text, /Health/);
  assert.doesNotMatch(report.text, /Total/);
});

test("renderReport: search, site activity, and health stay separate with unknown and measured zero", () => {
  const report = renderReport({
    submissions: { fullInquiries: null, quickEmails: null },
    bookings: { paidOrders: null, confirmedReservations: null },
    search: { clicks: 0, impressions: null, ctr: 0.05, averagePosition: null },
    siteActivity: { pageViews: 12, visitorDays: null, pricingClicks: 0 },
    health: { requests: 100, cacheHitRate: null, serverErrors: 0 },
  });
  assert.equal(report.json.collectingData, false);
  assert.deepEqual(report.json.search, {
    clicks: 0,
    impressions: null,
    ctr: 0.05,
    averagePosition: null,
  });
  assert.deepEqual(report.json.siteActivity, {
    pageViews: 12,
    visitorDays: null,
    pricingClicks: 0,
  });
  assert.deepEqual(report.json.health, {
    requests: 100,
    cacheHitRate: null,
    serverErrors: 0,
  });
  assert.equal("total" in report.json, false);
  assert.equal("total" in report.json.search, false);
  assert.equal("total" in report.json.siteActivity, false);
  assert.equal("total" in report.json.health, false);
  assert.match(report.text, /Clicks: 0\b/);
  assert.match(report.text, /Impressions: Unknown/);
  assert.match(report.text, /CTR: 0.05/);
  assert.match(report.text, /Average position: Unknown/);
  assert.match(report.text, /Page views: 12/);
  assert.match(report.text, /Visitor days: Unknown/);
  assert.match(report.text, /Pricing clicks: 0\b/);
  assert.match(report.text, /Requests: 100/);
  assert.match(report.text, /Cache hit rate: Unknown/);
  assert.match(report.text, /Server errors: 0\b/);
  assert.match(report.html, /data-section="search"/);
  assert.match(report.html, /data-section="site-activity"/);
  assert.match(report.html, /data-section="health"/);
  assert.match(report.html, /<th>Clicks<\/th><td>0<\/td>/);
  assert.match(report.html, /<th>Impressions<\/th><td>Unknown<\/td>/);
  assert.match(report.text, /Submissions\n  Full inquiries: Unknown/);
  assert.match(report.text, /Bookings\n  Paid orders: Unknown/);
});

test("renderReport: all sections unknown still renders collecting-data wording", () => {
  const report = renderReport({
    search: { clicks: null },
    siteActivity: { pageViews: null },
    health: { serverErrors: null },
  });
  assert.equal(report.json.collectingData, true);
  assert.match(report.text, /Collecting data/);
  assert.match(report.html, /Collecting data/);
  assert.match(report.text, /Clicks: Unknown/);
  assert.match(report.text, /Page views: Unknown/);
  assert.match(report.text, /Server errors: Unknown/);
  assert.doesNotMatch(report.text, /: 0\b/);
});
