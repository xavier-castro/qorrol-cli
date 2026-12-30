import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addUtcMonthClamped,
  evaluateAccess,
  evaluateConfirmationLink,
  evaluateSession,
} from "./index.js";

test("confirmation link: valid once up to 7 days", () => {
  const issuedAt = "2025-01-01T12:00:00.000Z";
  assert.equal(
    evaluateConfirmationLink({ issuedAt }, "2025-01-08T11:59:59.000Z").valid,
    true,
  );
  const expired = evaluateConfirmationLink(
    { issuedAt },
    "2025-01-08T12:00:00.000Z",
  );
  assert.equal(expired.valid, false);
  assert.equal(expired.reason, "expired");

  const reused = evaluateConfirmationLink(
    { issuedAt, usedAt: "2025-01-02T00:00:00.000Z" },
    "2025-01-03T00:00:00.000Z",
  );
  assert.equal(reused.valid, false);
  assert.equal(reused.reason, "already_used");

  const capped = evaluateConfirmationLink(
    { issuedAt, expiresAt: "2025-02-01T00:00:00.000Z" },
    "2025-01-09T00:00:00.000Z",
  );
  assert.equal(capped.valid, false);
  assert.equal(capped.expiresAt, "2025-01-08T12:00:00.000Z");
});

test("session: valid for at most 1 day", () => {
  const issuedAt = "2025-01-01T12:00:00.000Z";
  assert.equal(evaluateSession({ issuedAt }, "2025-01-02T11:59:59.000Z").valid, true);
  const expired = evaluateSession({ issuedAt }, "2025-01-02T12:00:00.000Z");
  assert.equal(expired.valid, false);
  assert.equal(expired.reason, "expired");
});

test("access: delivery without handoff does not start the access end", () => {
  const result = evaluateAccess({
    returnDeliveredAt: "2025-01-20T12:00:00.000Z",
    now: "2025-02-01T00:00:00.000Z",
  });
  assert.equal(result.endAt, null);
  assert.equal(result.open, true);
});

test("access: ends one UTC calendar month after confirmed return delivery following handoff", () => {
  const result = evaluateAccess({
    handoffAt: "2025-01-05T09:00:00.000Z",
    returnDeliveredAt: "2025-01-20T15:30:00.000Z",
    now: "2025-02-20T15:29:59.000Z",
  });
  assert.equal(result.open, true);
  assert.equal(result.endAt, "2025-02-20T15:30:00.000Z");

  const ended = evaluateAccess({
    handoffAt: "2025-01-05T09:00:00.000Z",
    returnDeliveredAt: "2025-01-20T15:30:00.000Z",
    now: "2025-02-20T15:30:00.000Z",
  });
  assert.equal(ended.open, false);
  assert.equal(ended.reason, "access_ended");
});

test("access: staff-confirmed pickup clamps month-end dates", () => {
  assert.equal(
    addUtcMonthClamped("2025-01-31T10:00:00.000Z").toISOString(),
    "2025-02-28T10:00:00.000Z",
  );
  assert.equal(
    addUtcMonthClamped("2024-01-31T10:00:00.000Z").toISOString(),
    "2024-02-29T10:00:00.000Z",
  );

  const pickup = evaluateAccess({
    pickupConfirmedAt: "2025-01-31T10:00:00.000Z",
    now: "2025-02-27T10:00:00.000Z",
  });
  assert.equal(pickup.open, true);
  assert.equal(pickup.endAt, "2025-02-28T10:00:00.000Z");

  const past = evaluateAccess({
    pickupConfirmedAt: "2025-01-31T10:00:00.000Z",
    now: "2025-03-01T00:00:00.000Z",
  });
  assert.equal(past.open, false);
});
