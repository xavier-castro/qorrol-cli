import {
  CAPABILITIES,
  MODULES,
  MODULE_IDS,
  capabilitiesForModule,
  getModuleDefinition,
} from "./modules.js";
import {
  ClientSiteKitError,
  type ApprovalKey,
  type BuildSiteConfigInput,
  type CapabilityId,
  type ModuleId,
  type RawClientSiteConfig,
  type SiteApprovals,
  type SiteConfig,
} from "./types.js";

export type { RawClientSiteConfig } from "./types.js";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface CapabilityStatus {
  id: CapabilityId;
  enabled: boolean;
  reason: string;
}

export interface ModuleChecklistItem {
  module: ModuleId;
  selected: boolean;
  missingSettings: string[];
  capabilities: CapabilityStatus[];
}

export interface SetupChecklist {
  site: {
    name: string;
    slug: string;
  };
  modules: ModuleChecklistItem[];
  missingSettings: string[];
  disabledServices: CapabilityId[];
}

const APPROVAL_KEYS: readonly ApprovalKey[] = [
  "livePayments",
  "outboundEmail",
  "tracking",
  "accessChanges",
  "deployment",
];

export function defaultApprovals(): SiteApprovals {
  return {
    livePayments: false,
    outboundEmail: false,
    tracking: false,
    accessChanges: false,
    deployment: false,
  };
}

function isBlank(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function clonePlain<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => clonePlain(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = clonePlain(item);
    }
    return out as T;
  }
  return value;
}

export function slugifySiteName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function validateSlug(slug: string): void {
  if (!SLUG_PATTERN.test(slug)) {
    throw new ClientSiteKitError(
      "invalid_config",
      `Invalid site slug "${slug}". Use lowercase letters, numbers, and single hyphens.`,
      { slug },
    );
  }
}

function resolveSelectedModules(input: BuildSiteConfigInput): ModuleId[] {
  const requested =
    input.selectedModules !== undefined
      ? input.selectedModules
      : input.config?.modules !== undefined
        ? input.config.modules
        : [...MODULE_IDS];

  if (!Array.isArray(requested)) {
    throw new ClientSiteKitError(
      "invalid_config",
      "Selected modules must be a list of module ids.",
    );
  }

  const unknown: string[] = [];
  const chosen = new Set<ModuleId>();
  for (const raw of requested) {
    if (typeof raw !== "string") {
      unknown.push(String(raw));
      continue;
    }
    const normalized = raw.trim();
    if (!(MODULE_IDS as readonly string[]).includes(normalized)) {
      unknown.push(raw);
      continue;
    }
    chosen.add(normalized as ModuleId);
  }

  if (unknown.length > 0) {
    throw new ClientSiteKitError(
      "invalid_config",
      `Unknown module id${unknown.length === 1 ? "" : "s"}: ${unknown.join(", ")}. Available modules: ${MODULE_IDS.join(", ")}.`,
      { unknownModules: unknown, availableModules: [...MODULE_IDS] },
    );
  }

  return MODULES.filter((m) => chosen.has(m.id)).map((m) => m.id);
}

export function buildSiteConfig(input: BuildSiteConfigInput): SiteConfig {
  const rawSite = input.config?.site;
  const siteName =
    (input.siteName && input.siteName.trim()) ||
    (rawSite?.name && rawSite.name.trim()) ||
    "";
  if (!siteName) {
    throw new ClientSiteKitError(
      "invalid_config",
      "A site name is required to build a client site config.",
    );
  }

  const explicitSlug =
    (input.slug && input.slug.trim()) ||
    (rawSite?.slug && rawSite.slug.trim()) ||
    "";
  const slug = explicitSlug || slugifySiteName(siteName);
  validateSlug(slug);

  const domainRaw = input.domain ?? rawSite?.domain;
  const domain =
    typeof domainRaw === "string" && domainRaw.trim().length > 0
      ? domainRaw.trim()
      : undefined;

  const selected = resolveSelectedModules(input);
  const modules: Partial<Record<ModuleId, Record<string, unknown>>> = {};

  for (const moduleId of selected) {
    const definition = getModuleDefinition(moduleId);
    const rawSettings = input.config?.settings?.[moduleId] ?? {};
    const settings: Record<string, unknown> = {};

    if (rawSettings !== null && typeof rawSettings === "object") {
      for (const [key, value] of Object.entries(rawSettings)) {
        if (isBlank(value)) continue;
        if (!definition.settingsKeys.includes(key)) continue;
        settings[key] = clonePlain(value);
      }
    }

    modules[moduleId] = settings;
  }

  return {
    site: domain === undefined ? { name: siteName, slug } : { name: siteName, slug, domain },
    modules,
    approvals: defaultApprovals(),
  };
}

export function emptyExampleConfig(): SiteConfig {
  const modules: Partial<Record<ModuleId, Record<string, unknown>>> = {};
  for (const definition of MODULES) {
    const settings: Record<string, unknown> = {};
    for (const key of definition.settingsKeys) {
      settings[key] = null;
    }
    modules[definition.id] = settings;
  }

  return {
    site: { name: "", slug: "", domain: "" },
    modules,
    approvals: defaultApprovals(),
  };
}

function capabilityReason(
  capabilityId: CapabilityId,
  selected: boolean,
  missingSettings: string[],
  approvalKey: ApprovalKey,
  approvals: SiteApprovals,
): { enabled: boolean; reason: string } {
  const capability = CAPABILITIES.find((c) => c.id === capabilityId);
  const approval = capability ? approvals[capability.approvalKey] === true : false;
  if (!selected) {
    return { enabled: false, reason: "module not selected" };
  }
  if (missingSettings.length > 0) {
    return {
      enabled: false,
      reason: `missing settings: ${missingSettings.join(", ")}`,
    };
  }
  if (!approval) {
    return { enabled: false, reason: `approval required: ${approvalKey}` };
  }
  return { enabled: true, reason: "enabled" };
}

export function buildChecklist(config: SiteConfig): SetupChecklist {
  const modules: ModuleChecklistItem[] = [];
  const missingSettings: string[] = [];
  const disabledServices: CapabilityId[] = [];

  for (const definition of MODULES) {
    const rawModule = config.modules[definition.id];
    const selected = rawModule !== undefined;
    const settings = rawModule ?? {};
    const missing = selected
      ? definition.settingsKeys.filter((key) => isBlank(settings[key]))
      : [];

    for (const key of missing) {
      missingSettings.push(`${definition.id}.${key}`);
    }

    const capabilities: CapabilityStatus[] = capabilitiesForModule(
      definition.id,
    ).map((capability) => {
      const status = capabilityReason(
        capability.id,
        selected,
        missing,
        capability.approvalKey,
        config.approvals,
      );
      if (!status.enabled) {
        disabledServices.push(capability.id);
      }
      return {
        id: capability.id,
        enabled: status.enabled,
        reason: status.reason,
      };
    });

    modules.push({
      module: definition.id,
      selected,
      missingSettings: missing,
      capabilities,
    });
  }

  return {
    site: { name: config.site.name, slug: config.site.slug },
    modules,
    missingSettings,
    disabledServices,
  };
}

export function renderChecklistMarkdown(config: SiteConfig): string {
  const checklist = buildChecklist(config);
  const lines: string[] = [];

  lines.push(`# Setup checklist: ${config.site.name}`);
  lines.push("");
  lines.push(`Site slug: \`${config.site.slug}\``);
  if (config.site.domain) {
    lines.push(`Domain: \`${config.site.domain}\``);
  }
  lines.push("");
  lines.push(
    "All modules start disabled. Complete the settings below and record explicit approval before enabling live services.",
  );
  lines.push("");
  lines.push("## Modules");
  lines.push("");

  for (const item of checklist.modules) {
    const definition = getModuleDefinition(item.module);
    lines.push(`### ${item.module} — ${definition.label}`);
    lines.push("");
    lines.push(`Selected: ${item.selected ? "yes" : "no"}`);
    lines.push("");

    if (item.selected) {
      lines.push("Settings:");
      const settings = config.modules[item.module] ?? {};
      for (const key of definition.settingsKeys) {
        const present = !isBlank(settings[key]);
        lines.push(`- [${present ? "x" : " "}] ${key}`);
      }
      lines.push("");
    }

    if (item.capabilities.length > 0) {
      lines.push("Capabilities:");
      for (const capability of item.capabilities) {
        lines.push(
          `- [${capability.enabled ? "x" : " "}] ${capability.id} — ${capability.enabled ? "enabled" : "disabled"} (${capability.reason})`,
        );
      }
      lines.push("");
    }
  }

  lines.push("## Missing settings");
  lines.push("");
  if (checklist.missingSettings.length === 0) {
    lines.push("- None");
  } else {
    for (const missing of checklist.missingSettings) {
      lines.push(`- ${missing}`);
    }
  }
  lines.push("");

  lines.push("## Disabled services");
  lines.push("");
  if (checklist.disabledServices.length === 0) {
    lines.push("- None");
  } else {
    for (const service of checklist.disabledServices) {
      lines.push(`- ${service}`);
    }
  }
  lines.push("");

  lines.push("## Approvals");
  lines.push("");
  for (const key of APPROVAL_KEYS) {
    lines.push(`- [${config.approvals[key] ? "x" : " "}] ${key}`);
  }
  lines.push("");

  return lines.join("\n");
}
