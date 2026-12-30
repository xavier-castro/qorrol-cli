import type { Template } from "../types/index.js";
import type { TemplateRegistry } from "../registry/types.js";
import type {
  RawClientSiteConfig,
  SetupChecklist,
  SiteConfig,
} from "../client-site-kit/index.js";

/** Materializes template bytes into targetDir (git clone, fixture copy, etc.). */
export type TemplateMaterializer = (
  template: Template,
  targetDir: string,
) => Promise<void>;

export interface ScaffoldInput {
  templateName: string;
  /** When set, scaffold into a new directory with this npm-safe name. */
  projectName?: string;
  cwd: string;
  /** Source of Templates. Required — no default registry in the deep module. */
  registry: TemplateRegistry;
  /** Override how a Template becomes bytes on disk (default: git clone). */
  materialize?: TemplateMaterializer;
  /** Validate and resolve only — do not clone or rewrite package.json. */
  dryRun?: boolean;
  /** Generator-specific options for the client-site-kit template. */
  clientSiteKit?: {
    selectedModules?: string[];
    config?: RawClientSiteConfig;
  };
}

export type ScaffoldFailureCode =
  | "template_not_found"
  | "invalid_project_name"
  | "target_directory_exists"
  | "materialize_failed"
  | "invalid_config";

export type ScaffoldResult =
  | {
      ok: true;
      template: Template;
      targetDir: string;
      projectName?: string;
      renamedPackage: boolean;
      renamedWranglers: number;
      warnedNonEmptyCwd: boolean;
      dryRun: boolean;
      files?: string[];
      checklist?: SetupChecklist;
      config?: SiteConfig;
    }
  | {
      ok: false;
      code: ScaffoldFailureCode;
      message: string;
      availableTemplateNames?: string[];
      validationErrors?: string[];
    };

export type ScaffoldProgress =
  | { phase: "validated"; warnedNonEmptyCwd: boolean }
  | { phase: "materialize" }
  | { phase: "rename_package" }
  | { phase: "rename_wranglers" };