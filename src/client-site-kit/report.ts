import type {
  BookingsMetrics,
  MetricValue,
  NormalizedReport,
  RenderedReport,
  ReportInput,
  ReportPeriod,
  SubmissionsMetrics,
} from "./types.js";

export type {
  BookingsMetrics,
  MetricValue,
  NormalizedReport,
  RenderedReport,
  ReportInput,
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

  const collectingData =
    submissions.fullInquiries === null &&
    submissions.quickEmails === null &&
    bookings.paidOrders === null &&
    bookings.confirmedReservations === null;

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

  htmlParts.push("</body>");
  htmlParts.push("</html>");

  return {
    html: htmlParts.join("\n"),
    text: textLines.join("\n"),
    json,
  };
}
