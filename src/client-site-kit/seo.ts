import type { MetricValue } from "./types.js";

export type SeoCheckStatus = "verified" | "pending" | "optional";

export interface SeoPageAudit {
  url: string;
  indexed?: boolean;
  title?: string;
  description?: string;
  h1?: string;
  canonical?: string;
}

export interface SeoImageAudit {
  alt?: string;
  rights?: string;
  bytes?: number;
}

export interface SeoAuditInput {
  preferredHost?: string;
  canonicalHost?: string;
  robotsTxt?: {
    present?: boolean;
    allowsIndexing?: boolean;
    sitemapUrl?: string;
  };
  sitemap?: {
    present?: boolean;
    url?: string;
    urlCount?: number;
  };
  pages?: SeoPageAudit[];
  images?: SeoImageAudit[];
  mobileFriendly?: boolean;
}

export interface SeoCheck {
  id: string;
  label: string;
  status: SeoCheckStatus;
  evidence: string;
}

const IMAGE_BYTE_LIMIT = 300 * 1024;

function normalizeHost(host: string | undefined): string | undefined {
  const trimmed = host?.trim();
  return trimmed ? trimmed.toLowerCase() : undefined;
}

function hostOf(url: string, base?: string): string | null {
  try {
    return new URL(url, base).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function checkPreferredHost(input: SeoAuditInput): SeoCheck {
  const preferred = normalizeHost(input.preferredHost);
  if (!preferred) {
    return {
      id: "preferred-host",
      label: "Preferred host",
      status: "pending",
      evidence: "Preferred host not recorded.",
    };
  }
  const canonical = normalizeHost(input.canonicalHost);
  if (!canonical) {
    return {
      id: "preferred-host",
      label: "Preferred host",
      status: "pending",
      evidence: `Preferred host is ${preferred}; canonical host not recorded.`,
    };
  }
  if (canonical === preferred) {
    return {
      id: "preferred-host",
      label: "Preferred host",
      status: "verified",
      evidence: `Preferred host ${preferred} matches canonical host.`,
    };
  }
  return {
    id: "preferred-host",
    label: "Preferred host",
    status: "pending",
    evidence: `Preferred host ${preferred} differs from canonical host ${canonical}.`,
  };
}

function checkCanonical(input: SeoAuditInput, pages: SeoPageAudit[]): SeoCheck {
  if (pages.length === 0) {
    return {
      id: "canonical",
      label: "Canonical URLs",
      status: "pending",
      evidence: "No pages audited.",
    };
  }
  const missing = pages.filter((page) => !page.canonical?.trim());
  if (missing.length > 0) {
    return {
      id: "canonical",
      label: "Canonical URLs",
      status: "pending",
      evidence: `${missing.length} of ${pages.length} pages lack a canonical URL.`,
    };
  }
  const preferred = normalizeHost(input.preferredHost);
  if (preferred) {
    const mismatched = pages.filter((page) => {
      const canonical = page.canonical?.trim() ?? "";
      return hostOf(canonical, page.url) !== preferred;
    });
    if (mismatched.length > 0) {
      return {
        id: "canonical",
        label: "Canonical URLs",
        status: "pending",
        evidence: `${mismatched.length} of ${pages.length} canonical URLs do not use ${preferred}.`,
      };
    }
  }
  return {
    id: "canonical",
    label: "Canonical URLs",
    status: "verified",
    evidence: preferred
      ? `${pages.length} pages declare canonical URLs on ${preferred}.`
      : `${pages.length} pages declare canonical URLs.`,
  };
}

function checkRobots(input: SeoAuditInput): SeoCheck {
  const robots = input.robotsTxt;
  if (!robots) {
    return {
      id: "robots",
      label: "robots.txt",
      status: "pending",
      evidence: "robots.txt not checked.",
    };
  }
  if (!robots.present) {
    return {
      id: "robots",
      label: "robots.txt",
      status: "pending",
      evidence: "robots.txt not found.",
    };
  }
  if (robots.allowsIndexing === false) {
    return {
      id: "robots",
      label: "robots.txt",
      status: "pending",
      evidence: "robots.txt blocks indexing.",
    };
  }
  if (robots.allowsIndexing !== true) {
    return {
      id: "robots",
      label: "robots.txt",
      status: "pending",
      evidence: "robots.txt present; indexing permission not recorded.",
    };
  }
  return {
    id: "robots",
    label: "robots.txt",
    status: "verified",
    evidence: robots.sitemapUrl?.trim()
      ? `robots.txt allows indexing and references ${robots.sitemapUrl.trim()}.`
      : "robots.txt allows indexing.",
  };
}

function checkSitemap(input: SeoAuditInput): SeoCheck {
  const sitemap = input.sitemap;
  if (!sitemap) {
    return {
      id: "sitemap",
      label: "Sitemap",
      status: "pending",
      evidence: "Sitemap not checked.",
    };
  }
  if (!sitemap.present) {
    return {
      id: "sitemap",
      label: "Sitemap",
      status: "pending",
      evidence: "Sitemap not found.",
    };
  }
  const url = sitemap.url?.trim();
  if (!url) {
    return {
      id: "sitemap",
      label: "Sitemap",
      status: "pending",
      evidence: "Sitemap present but URL not recorded.",
    };
  }
  if (sitemap.urlCount !== undefined && sitemap.urlCount <= 0) {
    return {
      id: "sitemap",
      label: "Sitemap",
      status: "pending",
      evidence: `Sitemap ${url} lists no URLs.`,
    };
  }
  return {
    id: "sitemap",
    label: "Sitemap",
    status: "verified",
    evidence:
      sitemap.urlCount !== undefined
        ? `Sitemap ${url} lists ${sitemap.urlCount} URLs.`
        : `Sitemap ${url} is present.`,
  };
}

function checkIndexed(pages: SeoPageAudit[]): SeoCheck {
  if (pages.length === 0) {
    return {
      id: "indexed-url",
      label: "Indexed URLs",
      status: "pending",
      evidence: "No pages audited.",
    };
  }
  const unverified = pages.filter((page) => page.indexed !== true);
  if (unverified.length > 0) {
    return {
      id: "indexed-url",
      label: "Indexed URLs",
      status: "pending",
      evidence: `${unverified.length} of ${pages.length} URLs are not verified as indexed.`,
    };
  }
  return {
    id: "indexed-url",
    label: "Indexed URLs",
    status: "verified",
    evidence: `${pages.length} inspected URLs are indexed.`,
  };
}

function checkPageField(
  pages: SeoPageAudit[],
  id: string,
  label: string,
  field: "title" | "description" | "h1",
): SeoCheck {
  if (pages.length === 0) {
    return {
      id,
      label,
      status: "pending",
      evidence: `No pages audited for ${label.toLowerCase()}.`,
    };
  }
  const missing = pages.filter((page) => !(page[field] ?? "").trim());
  if (missing.length > 0) {
    return {
      id,
      label,
      status: "pending",
      evidence: `${missing.length} of ${pages.length} pages lack ${label.toLowerCase()}.`,
    };
  }
  return {
    id,
    label,
    status: "verified",
    evidence: `${pages.length} pages have ${label.toLowerCase()}.`,
  };
}

function checkImageField(
  images: SeoImageAudit[],
  id: string,
  label: string,
  field: "rights" | "alt",
): SeoCheck {
  if (images.length === 0) {
    return {
      id,
      label,
      status: "optional",
      evidence: "No images audited.",
    };
  }
  const missing = images.filter((image) => !(image[field] ?? "").trim());
  if (missing.length > 0) {
    return {
      id,
      label,
      status: "pending",
      evidence: `${missing.length} of ${images.length} images lack ${label.toLowerCase()}.`,
    };
  }
  return {
    id,
    label,
    status: "verified",
    evidence: `${images.length} images have ${label.toLowerCase()}.`,
  };
}

function checkImageSize(images: SeoImageAudit[]): SeoCheck {
  if (images.length === 0) {
    return {
      id: "image-size",
      label: "Image size",
      status: "optional",
      evidence: "No images audited.",
    };
  }
  const missing = images.filter(
    (image) => typeof image.bytes !== "number" || !Number.isFinite(image.bytes),
  );
  if (missing.length > 0) {
    return {
      id: "image-size",
      label: "Image size",
      status: "pending",
      evidence: `${missing.length} of ${images.length} images lack a recorded byte size.`,
    };
  }
  const oversized = images.filter(
    (image) => (image.bytes as number) > IMAGE_BYTE_LIMIT,
  );
  if (oversized.length > 0) {
    return {
      id: "image-size",
      label: "Image size",
      status: "pending",
      evidence: `${oversized.length} of ${images.length} images exceed 300 KB.`,
    };
  }
  return {
    id: "image-size",
    label: "Image size",
    status: "verified",
    evidence: `${images.length} images are within 300 KB.`,
  };
}

function checkMobile(input: SeoAuditInput): SeoCheck {
  if (input.mobileFriendly === true) {
    return {
      id: "mobile",
      label: "Mobile",
      status: "verified",
      evidence: "Mobile viewport check passed.",
    };
  }
  if (input.mobileFriendly === false) {
    return {
      id: "mobile",
      label: "Mobile",
      status: "pending",
      evidence: "Mobile viewport check failed.",
    };
  }
  return {
    id: "mobile",
    label: "Mobile",
    status: "pending",
    evidence: "Mobile check not recorded.",
  };
}

export function auditSite(input: SeoAuditInput = {}): SeoCheck[] {
  const pages = input.pages ?? [];
  const images = input.images ?? [];
  return [
    checkPreferredHost(input),
    checkCanonical(input, pages),
    checkRobots(input),
    checkSitemap(input),
    checkIndexed(pages),
    checkPageField(pages, "title", "Title", "title"),
    checkPageField(pages, "description", "Description", "description"),
    checkPageField(pages, "h1", "H1", "h1"),
    checkImageField(images, "image-rights", "Image rights", "rights"),
    checkImageField(images, "image-alt", "Image alt text", "alt"),
    checkImageSize(images),
    checkMobile(input),
  ];
}

export interface SeoChangeLogInput {
  page: string;
  previousCopy: string;
  newCopy: string;
  releaseDate: string | null;
  recrawlCheckedAt?: string | null;
  comparisonBefore?: string | null;
  comparisonAfter?: string | null;
}

export interface SeoChangeLogEntry {
  page: string;
  previousCopy: string;
  newCopy: string;
  releaseDate: string | null;
  recrawlCheckedAt: string | null;
  comparisonBefore: string | null;
  comparisonAfter: string | null;
}

function normalizeOptionalDate(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function createSeoChangeLogEntry(
  input: SeoChangeLogInput,
): SeoChangeLogEntry {
  return {
    page: input.page.trim(),
    previousCopy: input.previousCopy,
    newCopy: input.newCopy,
    releaseDate: normalizeOptionalDate(input.releaseDate),
    recrawlCheckedAt: normalizeOptionalDate(input.recrawlCheckedAt),
    comparisonBefore: normalizeOptionalDate(input.comparisonBefore),
    comparisonAfter: normalizeOptionalDate(input.comparisonAfter),
  };
}

export interface SearchPeriodMetrics {
  clicks?: MetricValue;
  impressions?: MetricValue;
  ctr?: MetricValue;
  averagePosition?: MetricValue;
}

export interface SearchMetricDelta {
  before: MetricValue;
  after: MetricValue;
  absoluteDelta: MetricValue;
  percentDelta: MetricValue;
}

export interface SearchPeriodComparison {
  clicks: SearchMetricDelta;
  impressions: SearchMetricDelta;
  ctr: SearchMetricDelta;
  averagePosition: SearchMetricDelta;
}

function completeNumber(value: MetricValue | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function compareMetric(
  before: MetricValue | undefined,
  after: MetricValue | undefined,
): SearchMetricDelta {
  const beforeValue = completeNumber(before);
  const afterValue = completeNumber(after);
  if (beforeValue === null || afterValue === null) {
    return {
      before: beforeValue,
      after: afterValue,
      absoluteDelta: null,
      percentDelta: null,
    };
  }
  const absoluteDelta = afterValue - beforeValue;
  const percentDelta =
    beforeValue === 0 ? null : (absoluteDelta / beforeValue) * 100;
  return {
    before: beforeValue,
    after: afterValue,
    absoluteDelta,
    percentDelta,
  };
}

export function compareSearchPeriods(
  before: SearchPeriodMetrics | null | undefined,
  after: SearchPeriodMetrics | null | undefined,
): SearchPeriodComparison | null {
  if (!before || !after) return null;
  return {
    clicks: compareMetric(before.clicks, after.clicks),
    impressions: compareMetric(before.impressions, after.impressions),
    ctr: compareMetric(before.ctr, after.ctr),
    averagePosition: compareMetric(
      before.averagePosition,
      after.averagePosition,
    ),
  };
}
