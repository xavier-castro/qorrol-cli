import path from "path";
import fs from "fs-extra";
import chalk from "chalk";
import ora from "ora";
import { CreateOptions } from "../types/index.js";
import { scaffoldFromTemplate } from "../scaffolding/index.js";
import type { TemplateRegistry } from "../registry/types.js";
import type { RawClientSiteConfig, SetupChecklist } from "../client-site-kit/index.js";
import { emitErrorAndExit, emitSuccess } from "../utils/output.js";

export async function createProject(
  templateName: string,
  options: CreateOptions,
  registry: TemplateRegistry,
): Promise<void> {
  const json = Boolean(options.json);
  const projectName = options.name;
  const locationMessage = projectName
    ? `Creating project "${projectName}" from template "${templateName}"`
    : `Creating project in current directory from template "${templateName}"`;

  let rawConfig: RawClientSiteConfig | undefined;
  if (options.config !== undefined) {
    const configPath = path.resolve(process.cwd(), options.config);
    try {
      const text = await fs.readFile(configPath, "utf8");
      const parsed: unknown = JSON.parse(text);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Config file must contain a JSON object");
      }
      rawConfig = parsed as RawClientSiteConfig;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      emitErrorAndExit(
        json,
        "invalid_config",
        `Failed to load config file "${options.config}": ${message}`,
        undefined,
        () => {
          console.error(
            chalk.red(`Failed to load config file "${options.config}": ${message}`),
          );
        },
      );
    }
  }

  const selectedModules =
    options.modules !== undefined
      ? options.modules
          .split(",")
          .map((moduleId) => moduleId.trim())
          .filter((moduleId) => moduleId.length > 0)
      : undefined;

  if (!json) {
    console.log(chalk.blue(`\n🚀 ${locationMessage}\n`));
  }

  let spinner = json ? null : ora("Cloning template repository...");

  const result = await scaffoldFromTemplate(
    {
      templateName,
      projectName: options.name,
      cwd: process.cwd(),
      registry,
      dryRun: options.dryRun,
      clientSiteKit: {
        selectedModules,
        config: rawConfig,
      },
    },
    (progress) => {
      if (json) return;
      if (progress.phase === "validated" && progress.warnedNonEmptyCwd) {
        console.log(
          chalk.yellow(
            "Current directory is not empty. This will add template files to the existing directory.",
          ),
        );
      }
      if (progress.phase === "materialize") {
        spinner?.start();
      }
      if (progress.phase === "rename_package") {
        if (spinner) spinner.text = "Updating package.json...";
      }
    },
  );

  if (!result.ok) {
    spinner?.stop();
    switch (result.code) {
      case "template_not_found":
        emitErrorAndExit(
          json,
          result.code,
          result.message,
          { availableTemplateNames: result.availableTemplateNames },
          () => {
            console.log(chalk.red(result.message));
            if (result.availableTemplateNames?.length) {
              console.log(chalk.gray("Available templates:"));
              result.availableTemplateNames.forEach((name) =>
                console.log(chalk.gray(`  - ${name}`)),
              );
            }
          },
        );
      case "invalid_project_name":
        emitErrorAndExit(
          json,
          result.code,
          result.message,
          { validationErrors: result.validationErrors },
          () => {
            console.log(
              chalk.red(
                `Invalid project name: ${result.validationErrors?.join(", ") ?? result.message}`,
              ),
            );
          },
        );
      case "target_directory_exists":
        emitErrorAndExit(json, result.code, result.message, undefined, () => {
          console.log(chalk.red(result.message));
        });
      case "invalid_config":
        if (!json) spinner?.fail("Invalid configuration");
        emitErrorAndExit(json, result.code, result.message, undefined, () => {
          console.error(chalk.red("Error:"), result.message);
        });
      case "materialize_failed":
        if (!json) spinner?.fail("Failed to create project");
        emitErrorAndExit(json, result.code, result.message, undefined, () => {
          console.error(chalk.red("Error:"), result.message);
        });
    }
    return;
  }

  const data: Record<string, unknown> = {
    template: result.template,
    targetDir: result.targetDir,
    projectName: result.projectName,
    renamedPackage: result.renamedPackage,
    warnedNonEmptyCwd: result.warnedNonEmptyCwd,
    dryRun: result.dryRun,
  };
  if (result.files) data.files = result.files;
  if (result.checklist) data.checklist = result.checklist;
  if (result.config) data.config = result.config;

  const printChecklistSummary = (checklist: SetupChecklist): void => {
    const selected = checklist.modules
      .filter((item) => item.selected)
      .map((item) => item.module);
    console.log(
      chalk.gray(`  modules: ${selected.length > 0 ? selected.join(", ") : "none"}`),
    );
    console.log(
      chalk.gray(
        `  missing settings: ${checklist.missingSettings.length > 0 ? checklist.missingSettings.join(", ") : "none"}`,
      ),
    );
    console.log(
      chalk.gray(
        `  disabled services: ${checklist.disabledServices.length > 0 ? checklist.disabledServices.join(", ") : "none"}`,
      ),
    );
  };

  emitSuccess(json, "create", data, () => {
    if (result.dryRun) {
      console.log(chalk.yellow("Dry run — no files written"));
      console.log(chalk.gray(`  template: ${result.template.name}`));
      console.log(chalk.gray(`  target:   ${result.targetDir}`));
      if (result.files) {
        console.log(chalk.gray(`  planned files: ${result.files.join(", ")}`));
      }
      if (result.checklist) {
        printChecklistSummary(result.checklist);
      }
      return;
    }
    spinner?.succeed(
      result.files
        ? "Client site kit generated successfully"
        : "Template cloned successfully (repoless)",
    );
    if (result.renamedPackage) {
      console.log(chalk.green("Package.json updated with new project name"));
    }
    if (result.files) {
      console.log(chalk.gray(`  written files: ${result.files.join(", ")}`));
    }
    if (result.checklist) {
      printChecklistSummary(result.checklist);
    }

    const successMessage = result.projectName
      ? `\n✅ Successfully created project "${result.projectName}"!`
      : `\n✅ Successfully created project in current directory!`;

    console.log(chalk.green.bold(successMessage));
  });
}
