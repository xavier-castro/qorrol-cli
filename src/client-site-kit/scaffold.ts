import path from "path";
import fs from "fs-extra";
import { buildChecklist, buildSiteConfig, emptyExampleConfig, renderChecklistMarkdown } from "./config.js";
import type { SetupChecklist } from "./config.js";
import type { BuildSiteConfigInput, SiteConfig } from "./types.js";

export interface PlannedFile {
  path: string;
  content: string;
}

export interface ClientSiteKitPlan {
  files: PlannedFile[];
  config: SiteConfig;
  checklist: SetupChecklist;
}

function renderReadme(config: SiteConfig): string {
  const selected = Object.keys(config.modules);
  const lines: string[] = [];

  lines.push(`# ${config.site.name} client site kit`);
  lines.push("");
  lines.push(`Site slug: \`${config.site.slug}\``);
  if (config.site.domain) {
    lines.push(`Domain: \`${config.site.domain}\``);
  }
  lines.push("");
  lines.push("## Modules are off until configured and approved");
  lines.push("");
  lines.push(
    "Every module and service starts disabled. All approvals in the generated config are false until you fill in the required settings and record explicit approval for each live service.",
  );
  lines.push("");
  lines.push(`Selected modules: ${selected.length > 0 ? selected.join(", ") : "none"}.`);
  lines.push("");
  lines.push("## Files");
  lines.push("");
  lines.push("- `client-site.config.json` — this site's generated configuration.");
  lines.push(
    "- `client-site.config.example.json` — blank configuration with every module and setting key.",
  );
  lines.push("- `setup-checklist.md` — required settings and disabled services to review.");
  lines.push("");
  lines.push("## Commands");
  lines.push("");
  lines.push("```bash");
  lines.push("# Preview this site's generated files without writing");
  lines.push(
    `qorrol create client-site-kit --dry-run --json --name ${config.site.slug} --config client-site.config.json`,
  );
  lines.push("");
  lines.push("# Generate files with selected modules");
  lines.push(
    "qorrol create client-site-kit --name <directory> --modules square,support,seo,analytics,updates --config client-site.config.json",
  );
  lines.push("");
  lines.push("# Discover and resolve templates");
  lines.push("qorrol --json list");
  lines.push("qorrol --json resolve client-site-kit");
  lines.push("```");
  lines.push("");
  lines.push(
    "Start with `setup-checklist.md`. Keep approvals false until the settings and approval rules for each service are verified.",
  );
  lines.push("");

  return lines.join("\n");
}

export function planClientSiteKit(input: BuildSiteConfigInput): ClientSiteKitPlan {
  const config = buildSiteConfig(input);
  const checklist = buildChecklist(config);

  const files: PlannedFile[] = [
    {
      path: "client-site.config.json",
      content: `${JSON.stringify(config, null, 2)}\n`,
    },
    {
      path: "client-site.config.example.json",
      content: `${JSON.stringify(emptyExampleConfig(), null, 2)}\n`,
    },
    {
      path: "setup-checklist.md",
      content: renderChecklistMarkdown(config),
    },
    {
      path: "README.md",
      content: renderReadme(config),
    },
  ];

  return { files, config, checklist };
}

export async function writeClientSiteKit(
  files: readonly PlannedFile[],
  targetDir: string,
): Promise<void> {
  const root = path.resolve(targetDir);
  await fs.ensureDir(root);
  for (const file of files) {
    const destination = path.resolve(root, file.path);
    const relative = path.relative(root, destination);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error(`Refusing to write outside target directory: ${file.path}`);
    }
    await fs.ensureDir(path.dirname(destination));
    await fs.writeFile(destination, file.content, "utf8");
  }
}
