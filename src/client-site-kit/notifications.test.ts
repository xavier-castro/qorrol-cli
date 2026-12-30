import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildNotificationPayload,
  createNotificationLedger,
  deliverNotification,
} from "./index.js";
import type { NotificationPayload } from "./index.js";

test("buildNotificationPayload excludes internal notes, private messages, and photos", () => {
  const payload = buildNotificationPayload({
    orderId: "order-1",
    kind: "payment_confirmation",
    recipient: "customer@example.com",
    reference: "PH-100",
    amountCents: 5000,
    customerName: "Sam",
    publicMessage: "See you at pickup.",
    internalNotes: "INTERNAL-ONLY-NOTE",
    privateMessageText: "PRIVATE-MESSAGE-TEXT",
    photos: ["https://private.example/photo-secret.jpg"],
  });

  assert.equal(payload.subject, "Payment confirmation");
  assert.match(payload.body, /Sam/);
  assert.match(payload.body, /PH-100/);
  assert.match(payload.body, /\$50\.00/);
  assert.match(payload.body, /See you at pickup/);
  assert.doesNotMatch(payload.body, /INTERNAL-ONLY-NOTE/);
  assert.doesNotMatch(payload.body, /PRIVATE-MESSAGE-TEXT/);
  assert.doesNotMatch(payload.body, /photo-secret/);
});

test("deliverNotification: disabled by default and never calls the transport", async () => {
  let called = 0;
  const result = await deliverNotification(
    createNotificationLedger(),
    {
      orderId: "order-1",
      kind: "payment_confirmation",
      recipients: ["customer@example.com"],
      reference: "PH-100",
    },
    () => {
      called += 1;
      return { ok: true };
    },
  );

  assert.equal(result.disabled, true);
  assert.equal(called, 0);
  assert.deepEqual(result.delivered, []);
  assert.deepEqual(result.failed, []);
});

test("deliverNotification: partial failure retry sends only the failed recipient", async () => {
  const sent: string[] = [];
  const transport = (payload: NotificationPayload) => {
    sent.push(payload.recipient);
    if (payload.recipient === "b@example.com" && sent.filter((r) => r === payload.recipient).length === 1) {
      return { ok: false as const, error: "temporary bounce" };
    }
    return { ok: true as const };
  };

  const input = {
    orderId: "order-2",
    kind: "job_approved" as const,
    recipients: ["a@example.com", "b@example.com"],
    reference: "PH-200",
  };

  const first = await deliverNotification(
    createNotificationLedger(),
    input,
    transport,
    { enabled: true },
  );
  assert.equal(first.disabled, false);
  assert.deepEqual(first.delivered, ["a@example.com"]);
  assert.deepEqual(first.failed, [{ recipient: "b@example.com", error: "temporary bounce" }]);
  assert.deepEqual(sent, ["a@example.com", "b@example.com"]);

  const failedEntryKey = Object.keys(first.ledger).find((key) =>
    key.endsWith("b@example.com"),
  )!;
  assert.equal(first.ledger[failedEntryKey].status, "failed");
  assert.equal(first.ledger[failedEntryKey].attempts, 1);
  assert.equal(first.ledger[failedEntryKey].lastError, "temporary bounce");

  const retry = await deliverNotification(first.ledger, input, transport, {
    enabled: true,
  });
  assert.deepEqual(retry.skipped, ["a@example.com"]);
  assert.deepEqual(retry.delivered, ["b@example.com"]);
  assert.deepEqual(retry.failed, []);
  assert.deepEqual(sent, ["a@example.com", "b@example.com", "b@example.com"]);
  assert.equal(retry.ledger[failedEntryKey].status, "sent");
  assert.equal(retry.ledger[failedEntryKey].attempts, 2);
  assert.equal(retry.ledger[failedEntryKey].lastError, undefined);
});
