export type ModuleId = "square" | "support" | "seo" | "analytics" | "updates";

export type CapabilityId =
  | "payments"
  | "outboundEmail"
  | "tracking"
  | "accessChanges"
  | "deployment";

export type ApprovalKey =
  | "livePayments"
  | "outboundEmail"
  | "tracking"
  | "accessChanges"
  | "deployment";

export interface SiteApprovals {
  livePayments: boolean;
  outboundEmail: boolean;
  tracking: boolean;
  accessChanges: boolean;
  deployment: boolean;
}

export interface SiteInfo {
  name: string;
  slug: string;
  domain?: string;
}

export interface SiteConfig {
  site: SiteInfo;
  modules: Partial<Record<ModuleId, Record<string, unknown>>>;
  approvals: SiteApprovals;
}

export interface RawClientSiteConfig {
  site?: {
    name?: string;
    slug?: string;
    domain?: string;
  };
  modules?: string[];
  settings?: Partial<Record<string, Record<string, unknown>>>;
  approvals?: Partial<Record<ApprovalKey, boolean>>;
}

export interface BuildSiteConfigInput {
  siteName: string;
  slug?: string;
  domain?: string;
  selectedModules?: string[];
  config?: RawClientSiteConfig;
}

export type ClientSiteKitErrorCode =
  | "invalid_config"
  | "invalid_slug"
  | "validation_error"
  | "invalid_confirmation";

export class ClientSiteKitError extends Error {
  readonly code: ClientSiteKitErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ClientSiteKitErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ClientSiteKitError";
    this.code = code;
    this.details = details;
  }
}

export type ServicePricing =
  | { kind: "fixed"; amountCents: number }
  | { kind: "quote" };

export interface ServiceRow {
  id: string;
  label: string;
  pricing: ServicePricing;
}

export interface ServiceSelection {
  serviceId: string;
  quantity?: number;
}

export interface QuoteLine {
  serviceId: string;
  label: string;
  quantity: number;
  amountCents: number;
  pricingKind: ServicePricing["kind"];
}

export interface TaxDescriptor {
  requested: boolean;
  source: "square";
  note: string;
}

export interface FixedQuote {
  kind: "fixed";
  subtotalCents: number;
  lines: QuoteLine[];
  tax: TaxDescriptor;
}

export interface QuoteOnlyResult {
  kind: "quote";
  reasons: string[];
}

export type QuoteResult = FixedQuote | QuoteOnlyResult;

export interface CheckoutContext {
  reference: string;
  locationId?: string;
  buyerEmail?: string;
  idempotencyKey?: string;
  pickup?: boolean;
}

export interface CheckoutRequestLine {
  serviceId: string;
  label: string;
  quantity: number;
  amountCents: number;
}

export interface CheckoutRequestDescriptor {
  kind: "checkout_request";
  reference: string;
  idempotencyKey: string;
  lineItems: CheckoutRequestLine[];
  subtotalCents: number;
  taxRequested: boolean;
  tax: TaxDescriptor;
  pickup?: boolean;
  locationId?: string;
  buyerEmail?: string;
}

export type PaymentStatus =
  | "unpaid"
  | "paid"
  | "partially_refunded"
  | "refunded";

export type OrderStage =
  | "pending_payment"
  | "paid"
  | "invoice_held"
  | "approved"
  | "refunded";

export interface InvoiceState {
  status: "held" | "paid";
  totalCents: number;
  paidCents: number;
}

export interface OrderApproval {
  approvedBy: string;
  approvedAt: string;
}

export interface OrderLine {
  serviceId: string;
  label?: string;
  quantity: number;
  amountCents: number;
}

export interface Order {
  id: string;
  reference: string;
  lines: OrderLine[];
  subtotalCents: number;
  paymentStatus: PaymentStatus;
  invoiceStatus?: InvoiceState;
  approval?: OrderApproval;
  squarePaymentId?: string;
  squareInvoiceId?: string;
  refundedCents: number;
  stage: OrderStage;
  createdAt: string;
}

export interface CheckoutPaymentEvent {
  type: "checkout_payment";
  eventId: string;
  paymentId: string;
  reference: string;
  merchantId: string;
  locationId: string;
  currency: string;
  amountCents: number;
  paymentStatus: string;
  lines?: OrderLine[];
  createdAt?: string;
  expectedAmountCents?: number;
}

export interface InvoiceRecordedEvent {
  type: "invoice_recorded";
  eventId: string;
  invoiceId: string;
  reference: string;
  totalCents: number;
  paidCents: number;
  lines?: OrderLine[];
  createdAt?: string;
}

export interface StaffApprovalEvent {
  type: "staff_approval";
  eventId: string;
  reference?: string;
  orderId?: string;
  approvedBy: string;
  approvedAt: string;
}

export interface RefundCompletedEvent {
  type: "refund_completed";
  eventId: string;
  refundId: string;
  reference?: string;
  orderId?: string;
  paymentId?: string;
  amountCents: number;
  status: string;
  createdAt?: string;
}

export type OrderEvent =
  | CheckoutPaymentEvent
  | InvoiceRecordedEvent
  | StaffApprovalEvent
  | RefundCompletedEvent;

export type NotificationEffectKind =
  | "payment_confirmation"
  | "shop_receipt"
  | "invoice_held"
  | "job_approved"
  | "refund_confirmation";

export interface NotificationEffect {
  kind: NotificationEffectKind;
  orderId: string;
  reference: string;
  recipient: "customer" | "shop";
  createdAt: string;
  eventId: string;
}

export interface OrderBookExpected {
  merchantId: string;
  locationId: string;
  currency: string;
  checkouts?: Record<string, { amountCents: number }>;
}

export interface OrderBook {
  expected: OrderBookExpected;
  orders: Order[];
  processedEventIds: Record<string, string>;
  processedPaymentIds: Record<string, string>;
  processedInvoiceIds: Record<string, string>;
  processedRefundIds: Record<string, string>;
}

export interface OrderEventResult {
  state: OrderBook;
  effects: NotificationEffect[];
  duplicate: boolean;
  accepted: boolean;
  reason?: string;
  orderId?: string;
}

export type MetricValue = number | null;

export interface SubmissionsMetrics {
  fullInquiries: MetricValue;
  quickEmails: MetricValue;
}

export interface BookingsMetrics {
  paidOrders: MetricValue;
  confirmedReservations: MetricValue;
}

export interface SearchMetrics {
  clicks: MetricValue;
  impressions: MetricValue;
  ctr: MetricValue;
  averagePosition: MetricValue;
}

export interface SiteActivityMetrics {
  pageViews: MetricValue;
  visitorDays: MetricValue;
  pricingClicks: MetricValue;
}

export interface HealthMetrics {
  requests: MetricValue;
  cacheHitRate: MetricValue;
  serverErrors: MetricValue;
}

export type ReportPeriod =
  | string
  | {
      start?: string;
      end?: string;
    };

export interface ReportInput {
  title?: string;
  period?: ReportPeriod;
  generatedAt?: string;
  submissions?: Partial<SubmissionsMetrics>;
  bookings?: Partial<BookingsMetrics>;
  search?: Partial<SearchMetrics>;
  siteActivity?: Partial<SiteActivityMetrics>;
  health?: Partial<HealthMetrics>;
}

export interface NormalizedReport {
  title?: string;
  period?: string;
  generatedAt?: string;
  submissions: SubmissionsMetrics;
  bookings: BookingsMetrics;
  search: SearchMetrics;
  siteActivity: SiteActivityMetrics;
  health: HealthMetrics;
  collectingData: boolean;
}

export interface RenderedReport {
  html: string;
  text: string;
  json: NormalizedReport;
}

export interface ReportInvitationInput {
  slug: string;
  host?: string;
  greeting: string;
  sender: string;
  approvedViewers: string[];
  subject?: string;
}

export interface ReportInvitation {
  url: string;
  buttonUrl: string;
  textLink: string;
  qrPngDataUrl: string;
  email: {
    subject: string;
    body: string;
  };
}

export interface UpdateDraftInput {
  id: string;
  title: string;
  clientText?: string;
  privateNotes?: string;
  nextFollowUp?: string;
  coverage: string[];
  createdAt?: string;
}

export interface UpdateDraft {
  id: string;
  title: string;
  clientFacingText: string;
  privateNotes?: string;
  nextFollowUp?: string;
  coverage: string[];
  createdAt?: string;
  status: "draft";
}

export interface ConfirmSendInput {
  draft: UpdateDraft;
  confirmedAt: string;
  coverage?: string[];
  confirmedBy?: string;
}

export interface UpdateSendRecord {
  updateId: string;
  title: string;
  status: "sent";
  confirmedAt: string;
  coverage: string[];
  confirmedBy?: string;
  nextFollowUp?: string;
}
