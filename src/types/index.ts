export interface Template {
  name: string;
  description: string;
  repo: string;
  branch?: string;
  category?: string;
  generator?: string;
}

export interface CreateOptions {
  name?: string;
  json?: boolean;
  dryRun?: boolean;
  modules?: string;
  config?: string;
}

export interface ProjectConfig {
  name: string;
  template: Template;
  targetDir: string;
}
