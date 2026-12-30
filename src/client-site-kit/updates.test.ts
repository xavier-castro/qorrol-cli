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
