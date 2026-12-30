import qrcode from "qrcode-generator";
import { PNG } from "pngjs";
import { ClientSiteKitError, type ReportInvitation, type ReportInvitationInput } from "./types.js";

const DEFAULT_HOST = "https://reports.qorrol.com";
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function renderQrPngDataUrl(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();

  const moduleCount = qr.getModuleCount();
  const margin = 4;
  const cellSize = 8;
  const size = (moduleCount + margin * 2) * cellSize;

  const png = new PNG({ width: size, height: size });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 255;
    png.data[i + 1] = 255;
    png.data[i + 2] = 255;
    png.data[i + 3] = 255;
  }

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qr.isDark(row, col)) continue;
      const startX = (col + margin) * cellSize;
      const startY = (row + margin) * cellSize;
      for (let y = startY; y < startY + cellSize; y += 1) {
        for (let x = startX; x < startX + cellSize; x += 1) {
          const index = (y * size + x) * 4;
          png.data[index] = 0;
          png.data[index + 1] = 0;
          png.data[index + 2] = 0;
          png.data[index + 3] = 255;
        }
      }
    }
  }

  const buffer = PNG.sync.write(png);
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

export function buildReportInvitation(
  input: ReportInvitationInput,
): ReportInvitation {
  const slug = input.slug.trim();
  if (!SLUG_PATTERN.test(slug)) {
    throw new ClientSiteKitError(
      "invalid_slug",
      `Invalid report slug "${input.slug}". Use lowercase letters, numbers, and single hyphens.`,
      { slug: input.slug },
    );
  }

  const host = (input.host?.trim() || DEFAULT_HOST).replace(/\/+$/, "");
  const url = `${host}/${slug}`;
  const buttonUrl = url;
  const textLink = url;
  const greeting = input.greeting.trim();
  const sender = input.sender.trim();
  const approvedViewers = input.approvedViewers
    .map((viewer) => viewer.trim())
    .filter((viewer) => viewer.length > 0);
  const subject = input.subject?.trim() || "Your report is ready";

  const bodyLines: string[] = [];
  bodyLines.push(greeting);
  bodyLines.push("");
  bodyLines.push(`Your report is ready: ${url}`);
  bodyLines.push("");
  bodyLines.push(`Text link: ${textLink}`);
  bodyLines.push(`Button link: ${buttonUrl}`);
  bodyLines.push("");
  bodyLines.push("Approved viewers:");
  if (approvedViewers.length === 0) {
    bodyLines.push("- None listed");
  } else {
    for (const viewer of approvedViewers) {
      bodyLines.push(`- ${viewer}`);
    }
  }
  bodyLines.push("");
  bodyLines.push(sender);

  return {
    url,
    buttonUrl,
    textLink,
    qrPngDataUrl: renderQrPngDataUrl(url),
    email: {
      subject,
      body: bodyLines.join("\n"),
    },
  };
}
