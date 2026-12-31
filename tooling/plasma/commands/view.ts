import { type RegistryItem } from "../domain.ts";
import { okOutcome, type CliIO, type CommandOutcome, type OutputMode } from "../output.ts";
import {
  loadProjectConfig,
  loadProjectRegistry,
  lookupItem,
  resolveProjectRegistryDir,
} from "../plan.ts";

export interface ViewFlags {
  registry?: string;
}

function fileLine(item: RegistryItem, path: string, target: string | null): string {
  return `file ${item.name} ${path} -> ${target ?? "(view-only)"}`;
}

function describeItem(item: RegistryItem): string[] {
  const lines = [
    `${item.name} (${item.type}) - ${item.description}`,
    `  registryDependencies: ${item.registryDependencies.length > 0 ? item.registryDependencies.join(", ") : "(none)"}`,
    `  npmDependencies: ${
      Object.keys(item.npmDependencies).length > 0
        ? Object.entries(item.npmDependencies)
            .map(([name, range]) => `${name}@${range}`)
            .join(", ")
        : "(none)"
    }`,
    `  css: ${item.css.length > 0 ? item.css.join(", ") : "(none)"}`,
    `  tokens: ${item.tokens.length > 0 ? item.tokens.join(", ") : "(none)"}`,
    `  tags: ${item.cem && item.cem.tags.length > 0 ? item.cem.tags.join(", ") : "(none)"}`,
    `  standalone: ${item.standalone ?? "(none)"}`,
    "  files:",
  ];
  for (const file of item.files) lines.push(`    ${fileLine(item, file.path, file.target)}`);
  return lines;
}

export async function runView(
  io: CliIO,
  _mode: OutputMode,
  flags: ViewFlags,
  names: string[],
): Promise<CommandOutcome> {
  const projectDir = io.cwd;
  let registryDir: string;
  try {
    const config = loadProjectConfig(projectDir);
    registryDir = resolveProjectRegistryDir(flags.registry, io.env, config, projectDir);
  } catch {
    registryDir = resolveProjectRegistryDir(flags.registry, io.env, undefined, projectDir);
  }
  const registry = loadProjectRegistry(registryDir);
  if (names.length === 0) {
    const nameWidth = Math.max(0, ...registry.items.map((item) => item.name.length));
    const typeWidth = Math.max(0, ...registry.items.map((item) => item.type.length));
    const human = registry.items
      .map(
        (item) =>
          `${item.name.padEnd(nameWidth)}  ${item.type.padEnd(typeWidth)}  ${item.description}`,
      )
      .join("\n");
    return okOutcome(
      human,
      {
        ok: true,
        command: "view",
        items: registry.items.map((item) => ({
          name: item.name,
          type: item.type,
          description: item.description,
        })),
      },
      registry.items.map((item) => `${item.name} ${item.type} ${item.description}`),
    );
  }
  const items = names.map((name) => lookupItem(registry, name));
  const human = items.map((item) => describeItem(item).join("\n")).join("\n\n");
  const plain: string[] = [];
  for (const item of items) {
    plain.push(`item ${item.name} ${item.type}`);
    for (const file of item.files) plain.push(fileLine(item, file.path, file.target));
    for (const dependency of item.registryDependencies)
      plain.push(`dependency ${item.name} ${dependency}`);
    for (const [name, range] of Object.entries(item.npmDependencies)) {
      plain.push(`npm ${item.name} ${name}@${range}`);
    }
    for (const css of item.css) plain.push(`css ${item.name} ${css}`);
    for (const token of item.tokens) plain.push(`token ${item.name} ${token}`);
  }
  return okOutcome(human, { ok: true, command: "view", items }, plain);
}
