import type {
  BookingsMetrics,
  HealthMetrics,
  MetricValue,
  NormalizedReport,
  RenderedReport,
  ReportInput,
  ReportPeriod,
  SearchMetrics,
  SiteActivityMetrics,
  SubmissionsMetrics,
} from "./types.js";

export type {
  BookingsMetrics,
  HealthMetrics,
  MetricValue,
  NormalizedReport,
  RenderedReport,
  ReportInput,
  SearchMetrics,
  SiteActivityMetrics,
  SubmissionsMetrics,
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeMetric(value: MetricValue | undefined): MetricValue {
  if (value === undefined || value === null) return null;
  return value;
}

function metricText(value: MetricValue): string {
  return value === null ? "Unknown" : String(value);
}

function normalizePeriod(period: ReportPeriod | undefined): string | undefined {
  if (period === undefined) return undefined;
  if (typeof period === "string") {
    const trimmed = period.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  const start = period.start?.trim();
  const end = period.end?.trim();
  if (start && end) return `${start} to ${end}`;
  if (start) return start;
  if (end) return end;
  return undefined;
}

export function renderReport(input: ReportInput = {}): RenderedReport {
  const submissions: SubmissionsMetrics = {
    fullInquiries: normalizeMetric(input.submissions?.fullInquiries),
    quickEmails: normalizeMetric(input.submissions?.quickEmails),
  };
  const bookings: BookingsMetrics = {
    paidOrders: normalizeMetric(input.bookings?.paidOrders),
    confirmedReservations: normalizeMetric(input.bookings?.confirmedReservations),
  };
  const search: SearchMetrics = {
    clicks: normalizeMetric(input.search?.clicks),
    impressions: normalizeMetric(input.search?.impressions),
    ctr: normalizeMetric(input.search?.ctr),
    averagePosition: normalizeMetric(input.search?.averagePosition),
  };
  const siteActivity: SiteActivityMetrics = {
    pageViews: normalizeMetric(input.siteActivity?.pageViews),
    visitorDays: normalizeMetric(input.siteActivity?.visitorDays),
    pricingClicks: normalizeMetric(input.siteActivity?.pricingClicks),
  };
  const health: HealthMetrics = {
    requests: normalizeMetric(input.health?.requests),
    cacheHitRate: normalizeMetric(input.health?.cacheHitRate),
    serverErrors: normalizeMetric(input.health?.serverErrors),
  };

  const collectingData = [
    ...Object.values(submissions),
    ...Object.values(bookings),
    ...Object.values(search),
    ...Object.values(siteActivity),
    ...Object.values(health),
  ].every((value) => value === null);

  const period = normalizePeriod(input.period);
  const generatedAt =
    input.generatedAt && input.generatedAt.trim()
      ? input.generatedAt.trim()
      : undefined;
  const title = input.title?.trim() ? input.title.trim() : undefined;

  const json: NormalizedReport = {
    ...(title ? { title } : {}),
    ...(period ? { period } : {}),
    ...(generatedAt ? { generatedAt } : {}),
    submissions,
    bookings,
    search,
    siteActivity,
    health,
    collectingData,
  };

  const textLines: string[] = [];
  if (title) textLines.push(title);
  if (period) textLines.push(`Period: ${period}`);
  if (generatedAt) textLines.push(`Generated: ${generatedAt}`);
  if (textLines.length > 0) textLines.push("");

  if (collectingData) {
    textLines.push("Collecting data. Metrics will appear once data is available.");
    textLines.push("");
  }

  textLines.push("Submissions");
  textLines.push(`  Full inquiries: ${metricText(submissions.fullInquiries)}`);
  textLines.push(`  Quick emails: ${metricText(submissions.quickEmails)}`);
  textLines.push("");
  textLines.push("Bookings");
  textLines.push(`  Paid orders: ${metricText(bookings.paidOrders)}`);
  textLines.push(
    `  Confirmed reservations: ${metricText(bookings.confirmedReservations)}`,
  );
  textLines.push("");
  textLines.push("Search");
  textLines.push(`  Clicks: ${metricText(search.clicks)}`);
  textLines.push(`  Impressions: ${metricText(search.impressions)}`);
  textLines.push(`  CTR: ${metricText(search.ctr)}`);
  textLines.push(`  Average position: ${metricText(search.averagePosition)}`);
  textLines.push("");
  textLines.push("Site activity");
  textLines.push(`  Page views: ${metricText(siteActivity.pageViews)}`);
  textLines.push(`  Visitor days: ${metricText(siteActivity.visitorDays)}`);
  textLines.push(`  Pricing clicks: ${metricText(siteActivity.pricingClicks)}`);
  textLines.push("");
  textLines.push("Health");
  textLines.push(`  Requests: ${metricText(health.requests)}`);
  textLines.push(`  Cache hit rate: ${metricText(health.cacheHitRate)}`);
  textLines.push(`  Server errors: ${metricText(health.serverErrors)}`);

  const htmlParts: string[] = [];
  htmlParts.push("<!doctype html>");
  htmlParts.push('<html lang="en">');
  htmlParts.push("<head>");
  htmlParts.push('<meta charset="utf-8">');
  htmlParts.push(
    `<title>${escapeHtml(title ?? "Client site report")}</title>`,
  );
  htmlParts.push("</head>");
  htmlParts.push("<body>");
  htmlParts.push(`<h1>${escapeHtml(title ?? "Client site report")}</h1>`);
  if (period) {
    htmlParts.push(`<p class="period">Period: ${escapeHtml(period)}</p>`);
  }
  if (generatedAt) {
    htmlParts.push(
      `<p class="generated">Generated: ${escapeHtml(generatedAt)}</p>`,
    );
  }
  if (collectingData) {
    htmlParts.push(
      '<p class="collecting-data">Collecting data. Metrics will appear once data is available.</p>',
    );
  }

  htmlParts.push('<section data-section="submissions">');
  htmlParts.push("<h2>Submissions</h2>");
  htmlParts.push("<table>");
  htmlParts.push(
    `<tr><th>Full inquiries</th><td>${escapeHtml(metricText(submissions.fullInquiries))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>Quick emails</th><td>${escapeHtml(metricText(submissions.quickEmails))}</td></tr>`,
  );
  htmlParts.push("</table>");
  htmlParts.push("</section>");

  htmlParts.push('<section data-section="bookings">');
  htmlParts.push("<h2>Bookings</h2>");
  htmlParts.push("<table>");
  htmlParts.push(
    `<tr><th>Paid orders</th><td>${escapeHtml(metricText(bookings.paidOrders))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>Confirmed reservations</th><td>${escapeHtml(metricText(bookings.confirmedReservations))}</td></tr>`,
  );
  htmlParts.push("</table>");
  htmlParts.push("</section>");

  htmlParts.push('<section data-section="search">');
  htmlParts.push("<h2>Search</h2>");
  htmlParts.push("<table>");
  htmlParts.push(
    `<tr><th>Clicks</th><td>${escapeHtml(metricText(search.clicks))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>Impressions</th><td>${escapeHtml(metricText(search.impressions))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>CTR</th><td>${escapeHtml(metricText(search.ctr))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>Average position</th><td>${escapeHtml(metricText(search.averagePosition))}</td></tr>`,
  );
  htmlParts.push("</table>");
  htmlParts.push("</section>");

  htmlParts.push('<section data-section="site-activity">');
  htmlParts.push("<h2>Site activity</h2>");
  htmlParts.push("<table>");
  htmlParts.push(
    `<tr><th>Page views</th><td>${escapeHtml(metricText(siteActivity.pageViews))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>Visitor days</th><td>${escapeHtml(metricText(siteActivity.visitorDays))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>Pricing clicks</th><td>${escapeHtml(metricText(siteActivity.pricingClicks))}</td></tr>`,
  );
  htmlParts.push("</table>");
  htmlParts.push("</section>");

  htmlParts.push('<section data-section="health">');
  htmlParts.push("<h2>Health</h2>");
  htmlParts.push("<table>");
  htmlParts.push(
    `<tr><th>Requests</th><td>${escapeHtml(metricText(health.requests))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>Cache hit rate</th><td>${escapeHtml(metricText(health.cacheHitRate))}</td></tr>`,
  );
  htmlParts.push(
    `<tr><th>Server errors</th><td>${escapeHtml(metricText(health.serverErrors))}</td></tr>`,
  );
  htmlParts.push("</table>");
  htmlParts.push("</section>");

  htmlParts.push("</body>");
  htmlParts.push("</html>");

  return {
    html: htmlParts.join("\n"),
    text: textLines.join("\n"),
    json,
  };
}
