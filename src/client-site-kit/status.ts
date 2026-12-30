import { ClientSiteKitError } from "./types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const CONFIRMATION_LIFETIME_MS = 7 * DAY_MS;
const SESSION_LIFETIME_MS = DAY_MS;

function parseDate(value: string | Date, field: string): Date {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ClientSiteKitError(
      "validation_error",
      `Invalid date for ${field}.`,
      { field, value: String(value) },
    );
  }
  return date;
}

function clampMin(a: Date, b: Date): Date {
  return a.getTime() <= b.getTime() ? a : b;
}

export function addUtcMonthClamped(dateInput: string | Date): Date {
  const date = parseDate(dateInput, "date");
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const targetYear = year + Math.floor((month + 1) / 12);
  const targetMonth = (month + 1) % 12;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

export interface ConfirmationLinkInput {
  issuedAt: string | Date;
  usedAt?: string | Date | null;
  expiresAt?: string | Date;
}

export interface ConfirmationEvaluation {
  valid: boolean;
  reason: string;
  expiresAt: string;
}

export function evaluateConfirmationLink(
  link: ConfirmationLinkInput,
  nowInput: string | Date,
): ConfirmationEvaluation {
  const now = parseDate(nowInput, "now");
  const issuedAt = parseDate(link.issuedAt, "issuedAt");
  const hardExpiry = new Date(issuedAt.getTime() + CONFIRMATION_LIFETIME_MS);
  const explicitExpiry = link.expiresAt
    ? parseDate(link.expiresAt, "expiresAt")
    : undefined;
  const expiresAt = explicitExpiry ? clampMin(hardExpiry, explicitExpiry) : hardExpiry;

  if (link.usedAt !== undefined && link.usedAt !== null) {
    return {
      valid: false,
      reason: "already_used",
      expiresAt: expiresAt.toISOString(),
    };
  }
  if (now.getTime() < issuedAt.getTime()) {
    return {
      valid: false,
      reason: "not_yet_valid",
      expiresAt: expiresAt.toISOString(),
    };
  }
  if (now.getTime() >= expiresAt.getTime()) {
    return {
      valid: false,
      reason: "expired",
      expiresAt: expiresAt.toISOString(),
    };
  }
  return {
    valid: true,
    reason: "valid",
    expiresAt: expiresAt.toISOString(),
  };
}

export const evaluateConfirmation = evaluateConfirmationLink;

export interface StatusSessionInput {
  issuedAt: string | Date;
  expiresAt?: string | Date;
}

export interface SessionEvaluation {
  valid: boolean;
  reason: string;
  expiresAt: string;
}

export function evaluateSession(
  session: StatusSessionInput,
  nowInput: string | Date,
): SessionEvaluation {
  const now = parseDate(nowInput, "now");
  const issuedAt = parseDate(session.issuedAt, "issuedAt");
  const hardExpiry = new Date(issuedAt.getTime() + SESSION_LIFETIME_MS);
  const explicitExpiry = session.expiresAt
    ? parseDate(session.expiresAt, "expiresAt")
    : undefined;
  const expiresAt = explicitExpiry ? clampMin(hardExpiry, explicitExpiry) : hardExpiry;

  if (now.getTime() < issuedAt.getTime()) {
    return {
      valid: false,
      reason: "not_yet_valid",
      expiresAt: expiresAt.toISOString(),
    };
  }
  if (now.getTime() >= expiresAt.getTime()) {
    return {
      valid: false,
      reason: "expired",
      expiresAt: expiresAt.toISOString(),
    };
  }
  return {
    valid: true,
    reason: "valid",
    expiresAt: expiresAt.toISOString(),
  };
}

export interface AccessWindowInput {
  handoffAt?: string | Date | null;
  returnDeliveredAt?: string | Date | null;
  pickupConfirmedAt?: string | Date | null;
  now: string | Date;
}

export interface AccessEvaluation {
  open: boolean;
  reason: string;
  endAt: string | null;
}

export function evaluateAccess(input: AccessWindowInput): AccessEvaluation {
  const now = parseDate(input.now, "now");
  let basis: Date | undefined;

  if (input.pickupConfirmedAt !== undefined && input.pickupConfirmedAt !== null) {
    basis = parseDate(input.pickupConfirmedAt, "pickupConfirmedAt");
  } else if (
    input.handoffAt !== undefined &&
    input.handoffAt !== null &&
    input.returnDeliveredAt !== undefined &&
    input.returnDeliveredAt !== null
  ) {
    const handoffAt = parseDate(input.handoffAt, "handoffAt");
    const deliveredAt = parseDate(input.returnDeliveredAt, "returnDeliveredAt");
    if (deliveredAt.getTime() >= handoffAt.getTime()) {
      basis = deliveredAt;
    }
  }

  if (!basis) {
    return {
      open: true,
      reason: "no_access_end_scheduled",
      endAt: null,
    };
  }

  const endAt = addUtcMonthClamped(basis);
  const open = now.getTime() < endAt.getTime();
  return {
    open,
    reason: open ? "access_open" : "access_ended",
    endAt: endAt.toISOString(),
  };
}
