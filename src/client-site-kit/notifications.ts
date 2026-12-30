import type { NotificationEffectKind } from "./types.js";

export type NotificationStatus = "pending" | "sent" | "failed";

export interface NotificationLedgerEntry {
  orderId: string;
  kind: NotificationEffectKind;
  recipient: string;
  status: NotificationStatus;
  attempts: number;
  lastError?: string;
}

export type NotificationLedger = Record<string, NotificationLedgerEntry>;

export interface NotificationPayloadInput {
  orderId: string;
  kind: NotificationEffectKind;
  recipient: string;
  reference?: string;
  amountCents?: number;
  customerName?: string;
  publicMessage?: string;
  internalNotes?: string;
  privateMessageText?: string;
  photos?: string[];
}

export interface NotificationPayload {
  orderId: string;
  kind: NotificationEffectKind;
  recipient: string;
  subject: string;
  body: string;
}

export type NotificationSendResult = { ok: true } | { ok: false; error: string };

export interface NotificationTransportObject {
  send(
    payload: NotificationPayload,
  ): NotificationSendResult | Promise<NotificationSendResult>;
}

export type NotificationTransport =
  | NotificationTransportObject
  | ((
      payload: NotificationPayload,
    ) => NotificationSendResult | Promise<NotificationSendResult>);

export interface NotificationRecipient {
  email: string;
  name?: string;
}

export interface NotificationDeliveryInput {
  orderId: string;
  kind: NotificationEffectKind;
  recipients: Array<string | NotificationRecipient>;
  reference?: string;
  amountCents?: number;
  customerName?: string;
  publicMessage?: string;
  internalNotes?: string;
  privateMessageText?: string;
  photos?: string[];
}

export interface DeliverNotificationOptions {
  enabled?: boolean;
}

export interface DeliverNotificationResult {
  ledger: NotificationLedger;
  delivered: string[];
  failed: Array<{ recipient: string; error: string }>;
  skipped: string[];
  disabled: boolean;
}

export function notificationLedgerKey(
  orderId: string,
  kind: NotificationEffectKind,
  recipient: string,
): string {
  return `${orderId}\u0000${kind}\u0000${recipient}`;
}

export function createNotificationLedger(): NotificationLedger {
  return {};
}

function cloneLedger(ledger: NotificationLedger): NotificationLedger {
  const copy: NotificationLedger = {};
  for (const [key, entry] of Object.entries(ledger)) {
    copy[key] = { ...entry };
  }
  return copy;
}

const SUBJECTS: Record<NotificationEffectKind, string> = {
  payment_confirmation: "Payment confirmation",
  shop_receipt: "New payment received",
  invoice_held: "Invoice on hold",
  job_approved: "Job approved",
  refund_confirmation: "Refund processed",
};

const OPENING_LINES: Record<NotificationEffectKind, string> = {
  payment_confirmation: "We received your payment.",
  shop_receipt: "A payment was received for an order.",
  invoice_held: "Your invoice is on hold until payment and staff approval are complete.",
  job_approved: "Your job has been approved.",
  refund_confirmation: "A refund has been processed for your order.",
};

function formatAmount(amountCents: number): string {
  return `$${(amountCents / 100).toFixed(2)}`;
}

export function buildNotificationPayload(
  input: NotificationPayloadInput,
): NotificationPayload {
  const recipient = input.recipient.trim();
  const lines: string[] = [];

  if (input.customerName && input.customerName.trim()) {
    lines.push(`Hello ${input.customerName.trim()},`);
    lines.push("");
  }

  lines.push(OPENING_LINES[input.kind]);

  if (input.reference && input.reference.trim()) {
    lines.push(`Reference: ${input.reference.trim()}`);
  }
  if (
    typeof input.amountCents === "number" &&
    Number.isFinite(input.amountCents)
  ) {
    lines.push(`Amount: ${formatAmount(input.amountCents)}`);
  }
  if (input.publicMessage && input.publicMessage.trim()) {
    lines.push("");
    lines.push(input.publicMessage.trim());
  }

  lines.push("");
  lines.push("Thank you.");

  return {
    orderId: input.orderId,
    kind: input.kind,
    recipient,
    subject: SUBJECTS[input.kind],
    body: lines.join("\n"),
  };
}

async function callTransport(
  transport: NotificationTransport,
  payload: NotificationPayload,
): Promise<NotificationSendResult> {
  try {
    const sender =
      typeof transport === "function" ? transport : transport.send.bind(transport);
    return await sender(payload);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function deliverNotification(
  ledger: NotificationLedger,
  input: NotificationDeliveryInput,
  transport: NotificationTransport,
  options: DeliverNotificationOptions = {},
): Promise<DeliverNotificationResult> {
  const working = cloneLedger(ledger);
  const enabled = options.enabled === true;
  const delivered: string[] = [];
  const failed: Array<{ recipient: string; error: string }> = [];
  const skipped: string[] = [];

  if (!enabled) {
    return {
      ledger: working,
      delivered,
      failed,
      skipped,
      disabled: true,
    };
  }

  const recipientAddresses = input.recipients.map((recipient) =>
    typeof recipient === "string" ? recipient.trim() : recipient.email.trim(),
  );

  for (const recipient of recipientAddresses) {
    if (!recipient) {
      failed.push({ recipient, error: "missing_recipient" });
      continue;
    }

    const key = notificationLedgerKey(input.orderId, input.kind, recipient);
    const existing = working[key];
    if (existing && existing.status === "sent") {
      skipped.push(recipient);
      continue;
    }

    const entry: NotificationLedgerEntry = existing
      ? { ...existing }
      : {
          orderId: input.orderId,
          kind: input.kind,
          recipient,
          status: "pending",
          attempts: 0,
        };
    entry.attempts += 1;
    working[key] = entry;

    const payload = buildNotificationPayload({
      orderId: input.orderId,
      kind: input.kind,
      recipient,
      reference: input.reference,
      amountCents: input.amountCents,
      customerName: input.customerName,
      publicMessage: input.publicMessage,
    });

    const result = await callTransport(transport, payload);
    if (result.ok) {
      entry.status = "sent";
      delete entry.lastError;
      delivered.push(recipient);
    } else {
      entry.status = "failed";
      entry.lastError = result.error;
      failed.push({ recipient, error: result.error });
    }
  }

  return {
    ledger: working,
    delivered,
    failed,
    skipped,
    disabled: false,
  };
}
