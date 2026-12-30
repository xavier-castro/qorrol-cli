import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { ClientSiteKitError, buildReportInvitation } from "./index.js";

test("buildReportInvitation: generates matching links, email, and decodable QR PNG", () => {
  const invitation = buildReportInvitation({
    slug: "port-haus-january",
    host: "https://reports.porthaus.example/",
    greeting: "Hi Sam,",
    sender: "Chef Rosa",
    approvedViewers: ["owner@porthaus.example", "accountant@porthaus.example"],
  });

  assert.equal(
    invitation.url,
    "https://reports.porthaus.example/port-haus-january",
  );
  assert.equal(invitation.buttonUrl, invitation.url);
  assert.equal(invitation.textLink, invitation.url);
  assert.match(invitation.email.body, /Hi Sam,/);
  assert.match(invitation.email.body, /Chef Rosa/);
  assert.match(invitation.email.body, /owner@porthaus\.example/);
  assert.match(invitation.email.body, /accountant@porthaus\.example/);
  assert.match(invitation.email.body, /port-haus-january/);

  assert.match(invitation.qrPngDataUrl, /^data:image\/png;base64,/);
  const base64 = invitation.qrPngDataUrl.split(",", 2)[1];
  const png = PNG.sync.read(Buffer.from(base64, "base64"));
  const decoded = jsQR(
    new Uint8ClampedArray(png.data),
    png.width,
    png.height,
  );
  assert.ok(decoded, "QR PNG must decode");
  assert.equal(decoded?.data, invitation.url);
});

test("buildReportInvitation: default host and slug validation", () => {
  const invitation = buildReportInvitation({
    slug: "cedar-report",
    greeting: "Hello,",
    sender: "Cedar Studio",
    approvedViewers: ["viewer@cedar.example"],
    subject: "January report",
  });
  assert.equal(invitation.url, "https://reports.qorrol.com/cedar-report");
  assert.equal(invitation.email.subject, "January report");

  assert.throws(
    () =>
      buildReportInvitation({
        slug: "Bad Slug/../x",
        greeting: "Hello,",
        sender: "Cedar Studio",
        approvedViewers: [],
      }),
    (error: unknown) => {
      assert.ok(error instanceof ClientSiteKitError);
      assert.equal(error.code, "invalid_slug");
      return true;
    },
  );
});
