import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PlasmaError, type PlasmaConfig, type PlasmaLock, type RegistryItem } from "./domain.ts";

export const CONFIG_NAME = "plasma.config.json";
export const LOCK_NAME = "plasma.lock.json";

type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

function readJsonFile(path: string, missingMessage: string): Record<string, unknown> {
  if (!existsSync(path)) throw new PlasmaError(missingMessage);
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new PlasmaError(`${path}: expected a JSON object`);
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof PlasmaError) throw error;
    throw new PlasmaError(`${path}: ${(error as Error).message}`);
  }
}

export function loadConfig(projectDir: string): PlasmaConfig {
  const raw = readJsonFile(
    join(projectDir, CONFIG_NAME),
    `no ${CONFIG_NAME} found — run "fp init" first`,
  );
  const registry = raw.registry;
  const aliases = raw.aliases;
  if (typeof registry !== "string" || registry.length === 0) {
    throw new PlasmaError(`${CONFIG_NAME}: "registry" must be a non-empty string`);
  }
  if (typeof aliases !== "object" || aliases === null) {
    throw new PlasmaError(`${CONFIG_NAME}: "aliases" must be an object`);
  }
  const components = (aliases as Record<string, unknown>).components;
  const styles = (aliases as Record<string, unknown>).styles;
  if (typeof components !== "string" || typeof styles !== "string") {
    throw new PlasmaError(`${CONFIG_NAME}: aliases "components" and "styles" must be strings`);
  }
  return { registry, aliases: { components, styles } };
}

export function configExists(projectDir: string): boolean {
  return existsSync(join(projectDir, CONFIG_NAME));
}

export function saveConfig(projectDir: string, config: PlasmaConfig): void {
  writeFileSync(join(projectDir, CONFIG_NAME), `${JSON.stringify(config, null, 2)}\n`);
}

export function loadLock(projectDir: string): PlasmaLock {
  const path = join(projectDir, LOCK_NAME);
  if (!existsSync(path)) {
    return { version: 1, registryName: "", registryVersion: "", items: {} };
  }
  const raw = readJsonFile(path, `${LOCK_NAME}: unreadable`);
  const items = raw.items;
  if (typeof items !== "object" || items === null) {
    throw new PlasmaError(`${LOCK_NAME}: "items" must be an object`);
  }
  const parsedItems: PlasmaLock["items"] = {};
  for (const [name, value] of Object.entries(items as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null) {
      throw new PlasmaError(`${LOCK_NAME}: item "${name}" must be an object`);
    }
    const files = (value as Record<string, unknown>).files;
    const standalone = (value as Record<string, unknown>).standalone;
    if (typeof files !== "object" || files === null || typeof standalone !== "boolean") {
      throw new PlasmaError(`${LOCK_NAME}: item "${name}" has an invalid shape`);
    }
    const parsedFiles: Record<string, string> = {};
    for (const [target, hash] of Object.entries(files as Record<string, unknown>)) {
      if (typeof hash !== "string") {
        throw new PlasmaError(
          `${LOCK_NAME}: item "${name}" file "${target}" hash must be a string`,
        );
      }
      parsedFiles[target] = hash;
    }
    parsedItems[name] = { standalone, files: parsedFiles };
    const npm = (value as Record<string, unknown>).npmDependencies;
    if (npm !== undefined) {
      if (!Array.isArray(npm) || npm.some((entry) => typeof entry !== "string")) {
        throw new PlasmaError(
          `${LOCK_NAME}: item "${name}" "npmDependencies" must be an array of strings`,
        );
      }
      parsedItems[name].npmDependencies = npm as string[];
    }
  }
  return {
    version: 1,
    registryName: typeof raw.registryName === "string" ? raw.registryName : "",
    registryVersion: typeof raw.registryVersion === "string" ? raw.registryVersion : "",
    items: parsedItems,
  };
}

export function saveLock(projectDir: string, lock: PlasmaLock): void {
  const sorted: PlasmaLock = {
    version: 1,
    registryName: lock.registryName,
    registryVersion: lock.registryVersion,
    items: Object.fromEntries(
      Object.entries(lock.items)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, entry]) => [
          name,
          {
            standalone: entry.standalone,
            files: Object.fromEntries(
              Object.entries(entry.files).sort(([a], [b]) => a.localeCompare(b)),
            ),
            npmDependencies: entry.npmDependencies && [...entry.npmDependencies].sort(),
          },
        ]),
    ),
  };
  writeFileSync(join(projectDir, LOCK_NAME), `${JSON.stringify(sorted, null, 2)}\n`);
}

export function detectPackageManager(projectDir: string): PackageManager {
  if (existsSync(join(projectDir, "bun.lockb")) || existsSync(join(projectDir, "bun.lock")))
    return "bun";
  if (existsSync(join(projectDir, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(projectDir, "yarn.lock"))) return "yarn";
  return "npm";
}

export function installCommand(
  packageManager: PackageManager,
  dependencies: Record<string, string>,
): string {
  const specs = Object.entries(dependencies)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, version]) => `${name}@${version}`);
  switch (packageManager) {
    case "bun":
      return `bun add ${specs.join(" ")}`;
    case "pnpm":
      return `pnpm add ${specs.join(" ")}`;
    case "yarn":
      return `yarn add ${specs.join(" ")}`;
    default:
      return `npm install --save-exact ${specs.join(" ")}`;
  }
}

export function runInstall(projectDir: string, command: string, timeoutMs?: number): void {
  const [binary, ...args] = command.split(" ");
  const result = spawnSync(binary, args, {
    cwd: projectDir,
    stdio: ["inherit", process.stderr, process.stderr],
    timeout: timeoutMs,
  });
  if (result.status !== 0) throw new PlasmaError(`dependency install failed: ${command}`);
}

export function missingNpmDependencies(
  projectDir: string,
  _packageManager: PackageManager,
  dependencies: Record<string, string>,
): Record<string, string> {
  const packageJsonPath = join(projectDir, "package.json");
  if (!existsSync(packageJsonPath)) return dependencies;
  const packageJson = readJsonFile(packageJsonPath, "package.json unreadable");
  const declared = {
    ...(typeof packageJson.dependencies === "object" && packageJson.dependencies !== null
      ? (packageJson.dependencies as Record<string, unknown>)
      : {}),
    ...(typeof packageJson.devDependencies === "object" && packageJson.devDependencies !== null
      ? (packageJson.devDependencies as Record<string, unknown>)
      : {}),
  };
  const missing: Record<string, string> = {};
  for (const [name, version] of Object.entries(dependencies)) {
    const entry = declared[name];
    if (typeof entry !== "string" || !entry.includes(version)) missing[name] = version;
  }
  return missing;
}

interface CemManifest {
  modules: {
    path: string;
    declarations: { name: string; tagName?: string; customElement?: boolean }[];
  }[];
}

export interface ElementSnippet {
  tag: string;
  className: string | null;
  modulePath: string;
}

function moduleFileFor(item: RegistryItem, workspaceModule: string): string | null {
  const suffix = workspaceModule.replace(/^src\/components\//, "").replace(/^src\//, "");
  const direct = item.files.find((file) => file.target !== null && file.path.endsWith(suffix));
  if (direct) return direct.target;
  if (suffix === "fp-icon.ts") {
    const iconFile = item.files.find((file) => file.target?.endsWith("icon/fp-icon.ts"));
    return iconFile?.target ?? null;
  }
  return null;
}

export function elementSnippets(
  registryDir: string,
  item: RegistryItem,
  workspaceModule: string,
): ElementSnippet[] {
  if (!item.cem) return [];
  let manifest: CemManifest;
  try {
    manifest = JSON.parse(
      readFileSync(join(registryDir, item.cem.manifest), "utf8"),
    ) as CemManifest;
  } catch {
    return [];
  }
  const modulePath = moduleFileFor(item, workspaceModule);
  if (!modulePath) return [];
  const module = manifest.modules.find((candidate) => candidate.path === workspaceModule);
  if (!module) return [];
  const snippets: ElementSnippet[] = [];
  for (const tag of item.cem.tags) {
    const declaration = module.declarations.find(
      (candidate) => candidate.tagName === tag && candidate.customElement,
    );
    snippets.push({
      tag,
      className: declaration?.name ?? null,
      modulePath: modulePath.replace(/^\$(components|styles)\//, ""),
    });
  }
  return snippets;
}
