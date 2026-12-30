import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ClientSiteKitError,
  applyOrderEvent,
  buildCheckoutRequest,
  createOrderBook,
  quoteOrder,
} from "./index.js";
import type {
  CheckoutPaymentEvent,
  InvoiceRecordedEvent,
  OrderBook,
  ServiceRow,
  StaffApprovalEvent,
} from "./index.js";

const CATALOG: ServiceRow[] = [
  { id: "cut", label: "Haircut", pricing: { kind: "fixed", amountCents: 2500 } },
  { id: "wash", label: "Wash", pricing: { kind: "fixed", amountCents: 1000 } },
  { id: "engrave", label: "Engraving", pricing: { kind: "quote" } },
];

function newBook(): OrderBook {
  return createOrderBook({
    merchantId: "MERCHANT-1",
    locationId: "LOCATION-1",
    currency: "USD",
    checkouts: {
      "PH-100": { amountCents: 5000 },
      "PH-200": { amountCents: 10000 },
    },
  });
}

function paymentEvent(overrides: Partial<CheckoutPaymentEvent> = {}): CheckoutPaymentEvent {
  return {
    type: "checkout_payment",
    eventId: "evt-pay-1",
    paymentId: "pay-1",
    reference: "PH-100",
    merchantId: "MERCHANT-1",
    locationId: "LOCATION-1",
    currency: "USD",
    amountCents: 5000,
    paymentStatus: "COMPLETED",
    createdAt: "2025-01-10T10:00:00.000Z",
    ...overrides,
  };
}

test("quoteOrder: fixed services sum in cents with quantity", () => {
  const quote = quoteOrder(CATALOG, [
    { serviceId: "cut", quantity: 2 },
    { serviceId: "wash" },
  ]);
  assert.equal(quote.kind, "fixed");
  if (quote.kind !== "fixed") return;
  assert.equal(quote.subtotalCents, 6000);
  assert.equal(quote.lines.length, 2);
  assert.equal(quote.tax.requested, true);
  assert.equal(quote.tax.source, "square");
});

test("quoteOrder: any quote-priced service sends the whole order to quote", () => {
  const quote = quoteOrder(CATALOG, [
    { serviceId: "cut" },
    { serviceId: "engrave" },
  ]);
  assert.equal(quote.kind, "quote");
  if (quote.kind !== "quote") return;
  assert.equal(quote.reasons.length, 1);
  assert.match(quote.reasons[0], /Engraving/);

  const shipping = quoteOrder(CATALOG, [{ serviceId: "cut" }], { pickup: false });
  assert.equal(shipping.kind, "quote");
  if (shipping.kind !== "quote") return;
  assert.match(shipping.reasons.join(" "), /Return shipping/);
});

test("quoteOrder: rejects unknown services and invalid quantities", () => {
  assert.throws(
    () => quoteOrder(CATALOG, [{ serviceId: "missing" }]),
    (error: unknown) => {
      assert.ok(error instanceof ClientSiteKitError);
      assert.equal(error.code, "validation_error");
      return true;
    },
  );
  assert.throws(
    () => quoteOrder(CATALOG, [{ serviceId: "cut", quantity: 0 }]),
    /quantity/i,
  );
  assert.throws(
    () => quoteOrder(CATALOG, [{ serviceId: "cut", quantity: 1.5 }]),
    /quantity/i,
  );
});

test("buildCheckoutRequest: returns a payload descriptor only", () => {
  const quote = quoteOrder(CATALOG, [{ serviceId: "cut", quantity: 2 }]);
  const descriptor = buildCheckoutRequest(quote, {
    reference: "PH-100",
    pickup: true,
    locationId: "LOCATION-1",
  });
  assert.equal(descriptor.kind, "checkout_request");
  assert.equal(descriptor.reference, "PH-100");
  assert.equal(descriptor.idempotencyKey, "checkout:PH-100");
  assert.equal(descriptor.subtotalCents, 5000);
  assert.equal(descriptor.taxRequested, true);
  assert.equal(descriptor.lineItems[0].quantity, 2);

  const quoteOnly = quoteOrder(CATALOG, [{ serviceId: "engrave" }]);
  assert.throws(
    () => buildCheckoutRequest(quoteOnly, { reference: "PH-200" }),
    /quote-only/i,
  );
});

test("order book: duplicate payment eventId or paymentId reuses the order with no new effects", () => {
  const first = applyOrderEvent(newBook(), paymentEvent());
  assert.equal(first.accepted, true);
  assert.equal(first.duplicate, false);
  assert.equal(first.state.orders.length, 1);
  const orderId = first.state.orders[0].id;
  assert.equal(first.state.orders[0].paymentStatus, "paid");
  assert.deepEqual(
    first.effects.map((e) => e.kind).sort(),
    ["payment_confirmation", "shop_receipt"],
  );

  const sameEvent = applyOrderEvent(first.state, paymentEvent());
  assert.equal(sameEvent.duplicate, true);
  assert.equal(sameEvent.orderId, orderId);
  assert.equal(sameEvent.effects.length, 0);
  assert.equal(sameEvent.state.orders.length, 1);

  const samePayment = applyOrderEvent(
    first.state,
    paymentEvent({ eventId: "evt-pay-2" }),
  );
  assert.equal(samePayment.duplicate, true);
  assert.equal(samePayment.orderId, orderId);
  assert.equal(samePayment.effects.length, 0);
  assert.equal(samePayment.state.orders.length, 1);
});

test("order book: invalid payment events never mark an order paid", () => {
  const cases: Array<[Partial<CheckoutPaymentEvent>, string]> = [
    [{ merchantId: "OTHER" }, "merchant_location_currency_mismatch"],
    [{ locationId: "OTHER" }, "merchant_location_currency_mismatch"],
    [{ currency: "EUR" }, "merchant_location_currency_mismatch"],
    [{ amountCents: 4999 }, "amount_mismatch"],
    [{ paymentStatus: "FAILED" }, "payment_not_completed"],
  ];

  for (const [overrides, reason] of cases) {
    const result = applyOrderEvent(newBook(), paymentEvent(overrides));
    assert.equal(result.accepted, false);
    assert.equal(result.reason, reason);
    assert.equal(result.duplicate, false);
    assert.equal(result.effects.length, 0);
    assert.equal(result.state.orders.length, 0);
  }
});

test("order book: held invoice does not approve on approval alone, and completes after full payment", () => {
  let book = newBook();
  const invoiceEvent: InvoiceRecordedEvent = {
    type: "invoice_recorded",
    eventId: "evt-inv-1",
    invoiceId: "inv-1",
    reference: "PH-200",
    totalCents: 10000,
    paidCents: 0,
    createdAt: "2025-01-11T10:00:00.000Z",
    lines: [{ serviceId: "engrave", label: "Engraving", quantity: 1, amountCents: 10000 }],
  };

  const recorded = applyOrderEvent(book, invoiceEvent);
  assert.equal(recorded.accepted, true);
  assert.equal(recorded.state.orders.length, 1);
  assert.equal(recorded.state.orders[0].stage, "invoice_held");
  assert.deepEqual(recorded.effects.map((e) => e.kind), ["invoice_held"]);
  book = recorded.state;
  const orderId = book.orders[0].id;

  const approval: StaffApprovalEvent = {
    type: "staff_approval",
    eventId: "evt-app-1",
    orderId,
    approvedBy: "staff@porthaus.example",
    approvedAt: "2025-01-12T09:00:00.000Z",
  };
  const approvedUnpaid = applyOrderEvent(book, approval);
  assert.equal(approvedUnpaid.accepted, true);
  assert.equal(approvedUnpaid.effects.length, 0);
  assert.equal(approvedUnpaid.state.orders.length, 1);
  assert.equal(approvedUnpaid.state.orders[0].stage, "invoice_held");
  assert.equal(approvedUnpaid.state.orders[0].approval?.approvedBy, "staff@porthaus.example");
  book = approvedUnpaid.state;

  const paidInvoice: InvoiceRecordedEvent = {
    ...invoiceEvent,
    eventId: "evt-inv-2",
    paidCents: 10000,
  };
  const paid = applyOrderEvent(book, paidInvoice);
  assert.equal(paid.accepted, true);
  assert.equal(paid.state.orders.length, 1);
  assert.equal(paid.state.orders[0].stage, "approved");
  assert.equal(paid.state.orders[0].invoiceStatus?.status, "paid");
  assert.equal(paid.effects.filter((e) => e.kind === "job_approved").length, 1);

  // A repeated approval event must not emit another job approval.
  const repeatApproval = applyOrderEvent(paid.state, {
    ...approval,
    eventId: "evt-app-2",
  });
  assert.equal(repeatApproval.effects.length, 0);
  assert.equal(repeatApproval.state.orders.length, 1);
});

test("order book: matching checkout links to existing order instead of creating a duplicate job", () => {
  const payment = applyOrderEvent(newBook(), paymentEvent());
  const order = payment.state.orders[0];
  const linked = applyOrderEvent(payment.state, {
    type: "invoice_recorded",
    eventId: "evt-inv-link",
    invoiceId: "inv-link",
    reference: "PH-100",
    totalCents: 5000,
    paidCents: 5000,
    createdAt: "2025-01-11T10:00:00.000Z",
  });
  assert.equal(linked.accepted, true);
  assert.equal(linked.state.orders.length, 1);
  assert.equal(linked.state.orders[0].id, order.id);
  assert.equal(linked.state.orders[0].squareInvoiceId, "inv-link");
  assert.equal(linked.effects.filter((e) => e.kind === "invoice_held").length, 0);
});

test("order book: refunds count only completed refunds and are idempotent by refund id", () => {
  const paid = applyOrderEvent(newBook(), paymentEvent());
  const baseRefund = {
    type: "refund_completed" as const,
    eventId: "evt-ref-1",
    refundId: "ref-1",
    reference: "PH-100",
    amountCents: 2000,
    status: "COMPLETED",
    createdAt: "2025-01-13T10:00:00.000Z",
  };

  const notCompleted = applyOrderEvent(paid.state, {
    ...baseRefund,
    eventId: "evt-ref-fail",
    refundId: "ref-fail",
    status: "PENDING",
  });
  assert.equal(notCompleted.accepted, false);
  assert.equal(notCompleted.state.orders[0].refundedCents, 0);

  const partial = applyOrderEvent(paid.state, baseRefund);
  assert.equal(partial.accepted, true);
  assert.equal(partial.state.orders[0].refundedCents, 2000);
  assert.equal(partial.state.orders[0].paymentStatus, "partially_refunded");

  const duplicateRefund = applyOrderEvent(partial.state, {
    ...baseRefund,
    eventId: "evt-ref-2",
  });
  assert.equal(duplicateRefund.duplicate, true);
  assert.equal(duplicateRefund.effects.length, 0);
  assert.equal(duplicateRefund.state.orders[0].refundedCents, 2000);
});
