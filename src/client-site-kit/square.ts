import {
  ClientSiteKitError,
  type CheckoutContext,
  type CheckoutPaymentEvent,
  type CheckoutRequestDescriptor,
  type FixedQuote,
  type InvoiceRecordedEvent,
  type NotificationEffect,
  type Order,
  type OrderBook,
  type OrderBookExpected,
  type OrderEvent,
  type OrderEventResult,
  type OrderLine,
  type QuoteLine,
  type QuoteResult,
  type RefundCompletedEvent,
  type ServiceRow,
  type ServiceSelection,
  type StaffApprovalEvent,
} from "./types.js";

function validationError(
  message: string,
  details?: Record<string, unknown>,
): ClientSiteKitError {
  return new ClientSiteKitError("validation_error", message, details);
}

function validateAmountCents(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw validationError(`${field} must be a non-negative integer number of cents.`, {
      field,
      value,
    });
  }
}

function validateQuantity(value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw validationError("Service quantity must be a positive integer.", {
      quantity: value,
    });
  }
}

export function quoteOrder(
  catalog: ServiceRow[],
  selections: ServiceSelection[],
  options: { pickup?: boolean } = {},
): QuoteResult {
  const byId = new Map<string, ServiceRow>();
  for (const service of catalog) {
    byId.set(service.id, service);
  }

  const lines: QuoteLine[] = [];
  const reasons: string[] = [];

  for (const selection of selections) {
    const service = byId.get(selection.serviceId);
    if (!service) {
      throw validationError(`Unknown service id "${selection.serviceId}".`, {
        serviceId: selection.serviceId,
      });
    }

    const quantity = selection.quantity ?? 1;
    validateQuantity(quantity);

    if (service.pricing.kind === "quote") {
      lines.push({
        serviceId: service.id,
        label: service.label,
        quantity,
        amountCents: 0,
        pricingKind: "quote",
      });
      reasons.push(`Service "${service.label}" requires a quote.`);
      continue;
    }

    validateAmountCents(service.pricing.amountCents, `pricing.amountCents for ${service.id}`);
    const amountCents = service.pricing.amountCents * quantity;
    lines.push({
      serviceId: service.id,
      label: service.label,
      quantity,
      amountCents,
      pricingKind: "fixed",
    });
  }

  if (options.pickup === false) {
    reasons.push("Return shipping requires a quote.");
  }

  if (reasons.length > 0) {
    return { kind: "quote", reasons };
  }

  const subtotalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
  return {
    kind: "fixed",
    subtotalCents,
    lines,
    tax: {
      requested: true,
      source: "square",
      note: "Tax is requested from Square at checkout; no network call is made here.",
    },
  };
}

export function buildCheckoutRequest(
  quote: QuoteResult,
  context: CheckoutContext,
): CheckoutRequestDescriptor {
  if (quote.kind !== "fixed") {
    throw validationError(
      "Cannot build a checkout request for a quote-only order. Collect a staff quote first.",
      { reasons: quote.reasons },
    );
  }

  const reference = context.reference.trim();
  if (!reference) {
    throw validationError("Checkout reference is required.");
  }

  const idempotencyKey = context.idempotencyKey?.trim() || `checkout:${reference}`;

  const descriptor: CheckoutRequestDescriptor = {
    kind: "checkout_request",
    reference,
    idempotencyKey,
    lineItems: quote.lines.map((line) => ({
      serviceId: line.serviceId,
      label: line.label,
      quantity: line.quantity,
      amountCents: line.amountCents,
    })),
    subtotalCents: quote.subtotalCents,
    taxRequested: quote.tax.requested,
    tax: { ...quote.tax },
  };

  if (context.pickup !== undefined) descriptor.pickup = context.pickup;
  if (context.locationId && context.locationId.trim()) {
    descriptor.locationId = context.locationId.trim();
  }
  if (context.buyerEmail && context.buyerEmail.trim()) {
    descriptor.buyerEmail = context.buyerEmail.trim();
  }

  return descriptor;
}

function epochOr(value: string | undefined): string {
  return value && value.trim() ? value : "1970-01-01T00:00:00.000Z";
}

function cloneLine(line: OrderLine): OrderLine {
  return { ...line };
}

function cloneOrder(order: Order): Order {
  const copy: Order = {
    ...order,
    lines: order.lines.map(cloneLine),
    refundedCents: order.refundedCents,
  };
  if (order.invoiceStatus) copy.invoiceStatus = { ...order.invoiceStatus };
  if (order.approval) copy.approval = { ...order.approval };
  return copy;
}

function cloneBook(book: OrderBook): OrderBook {
  return {
    expected: book.expected,
    orders: book.orders.map(cloneOrder),
    processedEventIds: { ...book.processedEventIds },
    processedPaymentIds: { ...book.processedPaymentIds },
    processedInvoiceIds: { ...book.processedInvoiceIds },
    processedRefundIds: { ...book.processedRefundIds },
  };
}

function duplicateResult(
  state: OrderBook,
  orderId: string | undefined,
): OrderEventResult {
  return {
    state,
    effects: [],
    duplicate: true,
    accepted: true,
    orderId,
  };
}

function rejectedResult(
  state: OrderBook,
  reason: string,
  orderId?: string,
): OrderEventResult {
  return {
    state,
    effects: [],
    duplicate: false,
    accepted: false,
    reason,
    orderId,
  };
}

function findOrderByReference(book: OrderBook, reference: string): Order | undefined {
  return book.orders.find((order) => order.reference === reference);
}

function findOrderById(book: OrderBook, id: string): Order | undefined {
  return book.orders.find((order) => order.id === id);
}

function makeEffect(
  kind: NotificationEffect["kind"],
  order: Order,
  recipient: NotificationEffect["recipient"],
  eventId: string,
  createdAt: string,
): NotificationEffect {
  return {
    kind,
    orderId: order.id,
    reference: order.reference,
    recipient,
    createdAt,
    eventId,
  };
}

function invoiceIsFullyPaid(order: Order): boolean {
  if (order.invoiceStatus) {
    return order.invoiceStatus.paidCents >= order.invoiceStatus.totalCents;
  }
  return order.paymentStatus === "paid";
}

function maybeApprove(
  order: Order,
  effects: NotificationEffect[],
  eventId: string,
  createdAt: string,
): void {
  if (order.stage === "approved") return;
  if (!order.approval) return;
  if (!invoiceIsFullyPaid(order)) return;
  order.stage = "approved";
  effects.push(makeEffect("job_approved", order, "customer", eventId, createdAt));
}

function applyCheckoutPayment(
  book: OrderBook,
  event: CheckoutPaymentEvent,
): OrderEventResult {
  if (!event.eventId || !event.paymentId || !event.reference) {
    return rejectedResult(book, "missing_identifiers");
  }

  const seenPaymentOrderId = book.processedPaymentIds[event.paymentId];
  if (seenPaymentOrderId) {
    return duplicateResult(book, seenPaymentOrderId);
  }

  const existing = findOrderByReference(book, event.reference);
  if (
    existing &&
    existing.paymentStatus === "paid" &&
    existing.squarePaymentId &&
    existing.squarePaymentId !== event.paymentId
  ) {
    return rejectedResult(book, "order_already_paid", existing.id);
  }

  if (
    event.merchantId !== book.expected.merchantId ||
    event.locationId !== book.expected.locationId ||
    event.currency !== book.expected.currency
  ) {
    return rejectedResult(book, "merchant_location_currency_mismatch", existing?.id);
  }

  if (event.paymentStatus !== "COMPLETED") {
    return rejectedResult(book, "payment_not_completed", existing?.id);
  }

  if (!Number.isInteger(event.amountCents) || event.amountCents <= 0) {
    return rejectedResult(book, "invalid_amount", existing?.id);
  }

  const expectedAmount =
    existing && existing.subtotalCents > 0
      ? existing.subtotalCents
      : book.expected.checkouts?.[event.reference]?.amountCents ??
        event.expectedAmountCents;

  if (expectedAmount !== undefined && event.amountCents !== expectedAmount) {
    return rejectedResult(book, "amount_mismatch", existing?.id);
  }

  const work = cloneBook(book);
  const createdAt = epochOr(event.createdAt);
  const lines = (event.lines ?? existing?.lines ?? []).map(cloneLine);
  let order: Order;
  const effects: NotificationEffect[] = [];

  if (existing) {
    order = findOrderById(work, existing.id) as Order;
    order.paymentStatus = "paid";
    order.squarePaymentId = event.paymentId;
    if (lines.length > 0) order.lines = lines;
    if (order.stage !== "approved" && order.stage !== "refunded") {
      order.stage = order.invoiceStatus ? "invoice_held" : "paid";
    }
    maybeApprove(order, effects, event.eventId, createdAt);
    effects.unshift(
      makeEffect("payment_confirmation", order, "customer", event.eventId, createdAt),
      makeEffect("shop_receipt", order, "shop", event.eventId, createdAt),
    );
  } else {
    order = {
      id: `order_${event.reference}`,
      reference: event.reference,
      lines,
      subtotalCents: event.amountCents,
      paymentStatus: "paid",
      squarePaymentId: event.paymentId,
      refundedCents: 0,
      stage: "paid",
      createdAt,
    };
    work.orders.push(order);
    effects.push(
      makeEffect("payment_confirmation", order, "customer", event.eventId, createdAt),
      makeEffect("shop_receipt", order, "shop", event.eventId, createdAt),
    );
  }

  work.processedEventIds[event.eventId] = order.id;
  work.processedPaymentIds[event.paymentId] = order.id;

  return {
    state: work,
    effects,
    duplicate: false,
    accepted: true,
    orderId: order.id,
  };
}

function applyInvoiceRecorded(
  book: OrderBook,
  event: InvoiceRecordedEvent,
): OrderEventResult {
  if (!event.eventId || !event.invoiceId || !event.reference) {
    return rejectedResult(book, "missing_identifiers");
  }
  if (
    !Number.isInteger(event.totalCents) ||
    event.totalCents < 0 ||
    !Number.isInteger(event.paidCents) ||
    event.paidCents < 0
  ) {
    return rejectedResult(book, "invalid_invoice_amounts");
  }

  const work = cloneBook(book);
  const createdAt = epochOr(event.createdAt);
  const fullyPaid = event.paidCents >= event.totalCents;
  const existingByReference = findOrderByReference(work, event.reference);
  const existingByInvoice = findOrderById(
    work,
    work.processedInvoiceIds[event.invoiceId] ?? "",
  );
  const existing = existingByReference ?? existingByInvoice;
  const effects: NotificationEffect[] = [];
  let order: Order;

  if (existing) {
    order = findOrderById(work, existing.id) as Order;
    order.squareInvoiceId = event.invoiceId;
    order.invoiceStatus = {
      status: fullyPaid ? "paid" : "held",
      totalCents: event.totalCents,
      paidCents: event.paidCents,
    };
    if (fullyPaid) {
      if (order.paymentStatus !== "refunded" && order.paymentStatus !== "partially_refunded") {
        order.paymentStatus = "paid";
      }
    }
    if ((event.lines ?? []).length > 0) {
      order.lines = (event.lines ?? []).map(cloneLine);
    }
    if (order.stage !== "approved" && order.stage !== "refunded") {
      const checkoutAlreadyPaid =
        fullyPaid && order.stage === "paid" && Boolean(order.squarePaymentId);
      if (!checkoutAlreadyPaid) {
        order.stage = "invoice_held";
      }
    }
    maybeApprove(order, effects, event.eventId, createdAt);
  } else {
    order = {
      id: `order_${event.reference}`,
      reference: event.reference,
      lines: (event.lines ?? []).map(cloneLine),
      subtotalCents: event.totalCents,
      paymentStatus: fullyPaid ? "paid" : "unpaid",
      invoiceStatus: {
        status: fullyPaid ? "paid" : "held",
        totalCents: event.totalCents,
        paidCents: event.paidCents,
      },
      squareInvoiceId: event.invoiceId,
      refundedCents: 0,
      stage: "invoice_held",
      createdAt,
    };
    work.orders.push(order);
    effects.push(
      makeEffect("invoice_held", order, "customer", event.eventId, createdAt),
    );
  }

  work.processedEventIds[event.eventId] = order.id;
  work.processedInvoiceIds[event.invoiceId] = order.id;

  return {
    state: work,
    effects,
    duplicate: false,
    accepted: true,
    orderId: order.id,
  };
}

function applyStaffApproval(
  book: OrderBook,
  event: StaffApprovalEvent,
): OrderEventResult {
  if (!event.eventId) return rejectedResult(book, "missing_identifiers");
  if (!event.approvedBy || !event.approvedAt) {
    return rejectedResult(book, "missing_approval_details");
  }

  const orderLookup = event.orderId
    ? findOrderById(book, event.orderId)
    : event.reference
      ? findOrderByReference(book, event.reference)
      : undefined;
  if (!orderLookup) {
    return rejectedResult(book, "order_not_found");
  }

  const work = cloneBook(book);
  const order = findOrderById(work, orderLookup.id) as Order;
  const wasApproved = order.stage === "approved";

  order.approval = {
    approvedBy: event.approvedBy,
    approvedAt: event.approvedAt,
  };

  const effects: NotificationEffect[] = [];
  const createdAt = event.approvedAt;
  if (!wasApproved) {
    if (order.stage !== "refunded") {
      if (invoiceIsFullyPaid(order)) {
        order.stage = "approved";
        effects.push(
          makeEffect("job_approved", order, "customer", event.eventId, createdAt),
        );
      } else if (order.invoiceStatus) {
        order.stage = "invoice_held";
      }
    }
  }

  work.processedEventIds[event.eventId] = order.id;

  return {
    state: work,
    effects,
    duplicate: false,
    accepted: true,
    orderId: order.id,
  };
}

function applyRefundCompleted(
  book: OrderBook,
  event: RefundCompletedEvent,
): OrderEventResult {
  if (!event.eventId || !event.refundId) {
    return rejectedResult(book, "missing_identifiers");
  }

  const seenRefundOrderId = book.processedRefundIds[event.refundId];
  if (seenRefundOrderId) {
    return duplicateResult(book, seenRefundOrderId);
  }

  if (event.status !== "COMPLETED") {
    return rejectedResult(book, "refund_not_completed");
  }
  if (!Number.isInteger(event.amountCents) || event.amountCents <= 0) {
    return rejectedResult(book, "invalid_amount");
  }

  const orderLookup = event.orderId
    ? findOrderById(book, event.orderId)
    : event.paymentId
      ? book.orders.find((order) => order.squarePaymentId === event.paymentId)
      : event.reference
        ? findOrderByReference(book, event.reference)
        : undefined;
  if (!orderLookup) {
    return rejectedResult(book, "order_not_found");
  }
  if (orderLookup.paymentStatus === "unpaid") {
    return rejectedResult(book, "order_not_paid", orderLookup.id);
  }

  const work = cloneBook(book);
  const order = findOrderById(work, orderLookup.id) as Order;
  order.refundedCents += event.amountCents;
  const paidCents = order.invoiceStatus?.paidCents ?? order.subtotalCents;
  if (order.refundedCents >= paidCents && paidCents > 0) {
    order.paymentStatus = "refunded";
    order.stage = "refunded";
  } else {
    order.paymentStatus = "partially_refunded";
  }

  const createdAt = epochOr(event.createdAt);
  work.processedEventIds[event.eventId] = order.id;
  work.processedRefundIds[event.refundId] = order.id;

  return {
    state: work,
    effects: [
      makeEffect("refund_confirmation", order, "customer", event.eventId, createdAt),
    ],
    duplicate: false,
    accepted: true,
    orderId: order.id,
  };
}

export function createOrderBook(expected: OrderBookExpected): OrderBook {
  return {
    expected: {
      merchantId: expected.merchantId,
      locationId: expected.locationId,
      currency: expected.currency,
      ...(expected.checkouts
        ? {
            checkouts: Object.fromEntries(
              Object.entries(expected.checkouts).map(([reference, value]) => [
                reference,
                { amountCents: value.amountCents },
              ]),
            ),
          }
        : {}),
    },
    orders: [],
    processedEventIds: {},
    processedPaymentIds: {},
    processedInvoiceIds: {},
    processedRefundIds: {},
  };
}

export function applyOrderEvent(
  state: OrderBook,
  event: OrderEvent,
): OrderEventResult {
  const seenOrderId = state.processedEventIds[event.eventId];
  if (seenOrderId) {
    return duplicateResult(state, seenOrderId);
  }

  switch (event.type) {
    case "checkout_payment":
      return applyCheckoutPayment(state, event);
    case "invoice_recorded":
      return applyInvoiceRecorded(state, event);
    case "staff_approval":
      return applyStaffApproval(state, event);
    case "refund_completed":
      return applyRefundCompleted(state, event);
  }
}

export type { FixedQuote };
