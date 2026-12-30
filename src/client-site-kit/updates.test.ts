import { test } from "node:test";
import assert from "node:assert/strict";
import { createUpdateDraft, recordConfirmedSend } from "./index.js";
import { ClientSiteKitError } from "./index.js";

test("createUpdateDraft: client-facing text excludes private notes", () => {
  const draft = createUpdateDraft({
    id: "update-1",
    title: "January update",
    clientText: "We shipped the new booking page.",
    privateNotes: "PRIVATE-INTERNAL-NOTE",
    coverage: ["booking-page", "pricing-page"],
  });
  assert.equal(draft.status, "draft");
  assert.match(draft.clientFacingText, /booking page/);
  assert.doesNotMatch(draft.clientFacingText, /PRIVATE-INTERNAL-NOTE/);
  assert.equal(draft.privateNotes, "PRIVATE-INTERNAL-NOTE");
  assert.deepEqual(draft.coverage, ["booking-page", "pricing-page"]);
});

test("recordConfirmedSend: requires explicit confirmation and exact coverage", () => {
  const draft = createUpdateDraft({
    id: "update-1",
    title: "January update",
    clientText: "We shipped the new booking page.",
    coverage: ["booking-page", "pricing-page"],
  });

  assert.throws(
    () => recordConfirmedSend({ draft, confirmedAt: "" }),
    (error: unknown) => {
      assert.ok(error instanceof ClientSiteKitError);
      assert.equal(error.code, "invalid_confirmation");
      return true;
    },
  );

  assert.throws(
    () =>
      recordConfirmedSend({
        draft,
        confirmedAt: "2025-02-01T10:00:00.000Z",
        coverage: ["booking-page"],
      }),
    /coverage/i,
  );

  const record = recordConfirmedSend({
    draft,
    confirmedAt: "2025-02-01T10:00:00.000Z",
    confirmedBy: "staff@porthaus.example",
  });
  assert.equal(record.status, "sent");
  assert.equal(record.updateId, "update-1");
  assert.equal(record.confirmedAt, "2025-02-01T10:00:00.000Z");
  assert.deepEqual(record.coverage, ["booking-page", "pricing-page"]);
  assert.equal(record.confirmedBy, "staff@porthaus.example");
  assert.equal(draft.status, "draft");
});

test("updates: next follow-up is optional, separate from client text, and carried on send", () => {
  const draft = createUpdateDraft({
    id: "update-2",
    title: "February update",
    clientText: "We updated the booking page.",
    privateNotes: "PRIVATE-INTERNAL-NOTE",
    nextFollowUp: "  Share March SEO summary  ",
    coverage: ["booking-page"],
  });
  assert.equal(draft.nextFollowUp, "Share March SEO summary");
  assert.equal(draft.clientFacingText, "We updated the booking page.");
  assert.doesNotMatch(draft.clientFacingText, /PRIVATE-INTERNAL-NOTE/);
  assert.doesNotMatch(draft.clientFacingText, /Share March SEO summary/);

  const record = recordConfirmedSend({
    draft,
    confirmedAt: "2025-03-01T10:00:00.000Z",
  });
  assert.equal(record.nextFollowUp, "Share March SEO summary");

  const draftWithoutFollowUp = createUpdateDraft({
    id: "update-3",
    title: "March update",
    clientText: "No follow-up needed.",
    coverage: ["booking-page"],
  });
  assert.equal("nextFollowUp" in draftWithoutFollowUp, false);
  const recordWithoutFollowUp = recordConfirmedSend({
    draft: draftWithoutFollowUp,
    confirmedAt: "2025-04-01T10:00:00.000Z",
  });
  assert.equal("nextFollowUp" in recordWithoutFollowUp, false);
});
