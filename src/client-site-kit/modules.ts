import type { ApprovalKey, CapabilityId, ModuleId } from "./types.js";

export interface ModuleDefinition {
  id: ModuleId;
  label: string;
  description: string;
  settingsKeys: readonly string[];
}

export interface CapabilityDefinition {
  id: CapabilityId;
  module: ModuleId;
  approvalKey: ApprovalKey;
  description: string;
}

export const MODULES: readonly ModuleDefinition[] = [
  {
    id: "square",
    label: "Square pricing and order tracking",
    description:
      "Pricing, tax descriptors, checkout request planning, and offline order tracking for Square payments and invoices.",
    settingsKeys: [
      "currency",
      "services",
      "taxSettings",
      "sellerId",
      "locationId",
      "links",
      "webhook",
      "approvalRules",
    ],
  },
  {
    id: "support",
    label: "Customer notifications and status access",
    description:
      "Notification ledger, customer-safe message payloads, confirmation and status access windows, and retention settings.",
    settingsKeys: [
      "sender",
      "replyTo",
      "recipients",
      "permissions",
      "carrier",
      "retentionDays",
      "alertPreferences",
      "tracking",
    ],
  },
  {
    id: "seo",
    label: "Search and site metadata",
    description:
      "Domain, market, services, target pages, wording, images, and search property settings.",
    settingsKeys: [
      "domain",
      "market",
      "services",
      "targetPage",
      "wording",
      "images",
      "searchProperty",
    ],
  },
  {
    id: "analytics",
    label: "Reports and analytics",
    description:
      "Report slug and worker settings, data sources, approved viewers, event names, and QR invitations.",
    settingsKeys: [
      "slug",
      "worker",
      "dataSources",
      "approvedViewers",
      "eventNames",
      "qr",
    ],
  },
  {
    id: "updates",
    label: "Client updates",
    description:
      "Branding, reporting dates, verified release coverage, follow-up notes, and update approval settings.",
    settingsKeys: [
      "branding",
      "reportingDates",
      "verifiedReleases",
      "followUp",
      "approval",
    ],
  },
];

export const CAPABILITIES: readonly CapabilityDefinition[] = [
  {
    id: "payments",
    module: "square",
    approvalKey: "livePayments",
    description: "Take live payments through Square checkout.",
  },
  {
    id: "outboundEmail",
    module: "support",
    approvalKey: "outboundEmail",
    description: "Send customer and shop notifications by email.",
  },
  {
    id: "tracking",
    module: "analytics",
    approvalKey: "tracking",
    description: "Collect and report tracked analytics events.",
  },
  {
    id: "accessChanges",
    module: "support",
    approvalKey: "accessChanges",
    description: "Change who can access customer status and reports.",
  },
  {
    id: "deployment",
    module: "updates",
    approvalKey: "deployment",
    description: "Deploy approved client-facing changes.",
  },
];

export const MODULE_IDS: readonly ModuleId[] = MODULES.map((m) => m.id);

export function getModuleDefinition(id: ModuleId): ModuleDefinition {
  const found = MODULES.find((m) => m.id === id);
  if (!found) {
    throw new Error(`Unknown module "${id}"`);
  }
  return found;
}

export function getModuleDefinitionByString(
  id: string,
): ModuleDefinition | undefined {
  return MODULES.find((m) => m.id === id);
}

export function capabilitiesForModule(
  id: ModuleId,
): readonly CapabilityDefinition[] {
  return CAPABILITIES.filter((c) => c.module === id);
}
