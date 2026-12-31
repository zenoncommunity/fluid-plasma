import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

export type RegistryItemType = "foundation" | "runtime" | "component" | "iconography";

export interface RegistryFile {
  path: string;
  target: string | null;
  integrity: string;
}

export interface RegistryCem {
  manifest: string;
  modules: string[];
  tags: string[];
}

export interface RegistryItem {
  name: string;
  type: RegistryItemType;
  description: string;
  files: RegistryFile[];
  registryDependencies: string[];
  npmDependencies: Record<string, string>;
  css: string[];
  tokens: string[];
  cem: RegistryCem | null;
  standalone: string | null;
}

export interface Registry {
  name: string;
  version: string;
  schema: string;
  items: RegistryItem[];
}

export interface PlasmaConfig {
  registry: string;
  aliases: {
    components: string;
    styles: string;
  };
}

export interface LockEntry {
  standalone: boolean;
  files: Record<string, string>;
  npmDependencies?: string[];
}

export interface PlasmaLock {
  version: 1;
  registryName: string;
  registryVersion: string;
  items: Record<string, LockEntry>;
}

export class PlasmaError extends Error {}

export function sha256Base64(content: string | Buffer): string {
  return `sha256-${createHash("sha256").update(content).digest("base64")}`;
}

export function defaultRegistryDir(): string {
  return resolve(new URL(".", import.meta.url).pathname, "../../registry");
}

export function resolveRegistryDir(
  flagValue: string | undefined,
  configValue: string | undefined,
): string {
  if (flagValue) return resolve(flagValue);
  if (configValue) return resolve(configValue);
  return defaultRegistryDir();
}

function fail(message: string): never {
  throw new PlasmaError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(source: Record<string, unknown>, key: string, where: string): string {
  const value = source[key];
  if (typeof value !== "string" || value.length === 0)
    fail(`${where}: "${key}" must be a non-empty string`);
  return value;
}

function requireStringArray(source: Record<string, unknown>, key: string, where: string): string[] {
  const value = source[key];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    fail(`${where}: "${key}" must be an array of strings`);
  }
  return value as string[];
}

const ITEM_TYPES: readonly RegistryItemType[] = [
  "foundation",
  "runtime",
  "component",
  "iconography",
];

export function parseRegistry(raw: unknown, where: string): Registry {
  if (!isRecord(raw)) fail(`${where}: registry must be a JSON object`);
  const schema = requireString(raw, "schema", where);
  const name = requireString(raw, "name", where);
  const version = requireString(raw, "version", where);
  if (!Array.isArray(raw.items)) fail(`${where}: "items" must be an array`);
  const items: RegistryItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw.items) {
    if (!isRecord(entry)) fail(`${where}: every item must be an object`);
    const itemWhere = `${where} item`;
    const itemName = requireString(entry, "name", itemWhere);
    if (seen.has(itemName)) fail(`${where}: duplicate item "${itemName}"`);
    seen.add(itemName);
    const typeValue = requireString(entry, "type", itemWhere);
    if (!ITEM_TYPES.includes(typeValue as RegistryItemType)) {
      fail(`${itemWhere} "${itemName}": unknown type "${typeValue}"`);
    }
    if (!Array.isArray(entry.files)) fail(`${itemWhere} "${itemName}": "files" must be an array`);
    const files: RegistryFile[] = [];
    const fileTargets = new Set<string>();
    for (const fileEntry of entry.files) {
      if (!isRecord(fileEntry)) fail(`${itemWhere} "${itemName}": every file must be an object`);
      const path = requireString(fileEntry, "path", `${itemWhere} "${itemName}" file`);
      const integrity = requireString(fileEntry, "integrity", `${itemWhere} "${itemName}" file`);
      const target = fileEntry.target;
      if (target !== null && typeof target !== "string") {
        fail(`${itemWhere} "${itemName}" file "${path}": "target" must be a string or null`);
      }
      if (typeof target === "string") {
        if (!target.startsWith("$")) {
          fail(`${itemWhere} "${itemName}" file "${path}": target must start with "$"`);
        }
        if (fileTargets.has(target)) {
          fail(`${itemWhere} "${itemName}": duplicate target "${target}"`);
        }
        fileTargets.add(target);
      }
      files.push({ path, target, integrity });
    }
    const npmRaw = entry.npmDependencies;
    const npmDependencies: Record<string, string> = {};
    if (npmRaw !== undefined) {
      if (!isRecord(npmRaw))
        fail(`${itemWhere} "${itemName}": "npmDependencies" must be an object`);
      for (const [pkg, range] of Object.entries(npmRaw)) {
        if (typeof range !== "string")
          fail(`${itemWhere} "${itemName}": npm range for "${pkg}" must be a string`);
        npmDependencies[pkg] = range;
      }
    }
    let cem: RegistryCem | null = null;
    if (entry.cem !== null && entry.cem !== undefined) {
      if (!isRecord(entry.cem)) fail(`${itemWhere} "${itemName}": "cem" must be an object`);
      cem = {
        manifest: requireString(entry.cem, "manifest", `${itemWhere} "${itemName}" cem`),
        modules: requireStringArray(entry.cem, "modules", `${itemWhere} "${itemName}" cem`),
        tags: requireStringArray(entry.cem, "tags", `${itemWhere} "${itemName}" cem`),
      };
    }
    const standalone = entry.standalone;
    if (standalone !== null && standalone !== undefined && typeof standalone !== "string") {
      fail(`${itemWhere} "${itemName}": "standalone" must be a string or null`);
    }
    items.push({
      name: itemName,
      type: typeValue as RegistryItemType,
      description: typeof entry.description === "string" ? entry.description : "",
      files,
      registryDependencies: requireStringArray(entry, "registryDependencies", itemWhere),
      npmDependencies,
      css: requireStringArray(entry, "css", itemWhere),
      tokens: requireStringArray(entry, "tokens", itemWhere),
      cem,
      standalone: typeof standalone === "string" ? standalone : null,
    });
  }
  return { name, version, schema, items };
}

export function loadRegistry(registryDir: string): Registry {
  const registryPath = join(registryDir, "registry.json");
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(registryPath, "utf8"));
  } catch (error) {
    fail(`cannot read registry at ${registryPath}: ${(error as Error).message}`);
  }
  const registry = parseRegistry(raw, registryPath);
  const names = new Set(registry.items.map((item) => item.name));
  for (const item of registry.items) {
    for (const dependency of item.registryDependencies) {
      if (!names.has(dependency)) {
        fail(`registry item "${item.name}" depends on missing item "${dependency}"`);
      }
    }
    for (const cssRef of item.css) {
      if (!names.has("styles"))
        fail(`registry item "${item.name}" references css but no styles item exists`);
      const stylesItem = registry.items.find((candidate) => candidate.name === "styles");
      if (!stylesItem?.files.some((file) => file.path === cssRef)) {
        fail(`registry item "${item.name}" css ref "${cssRef}" is not a styles file`);
      }
    }
    if (item.standalone !== null && !item.files.some((file) => file.path === item.standalone)) {
      fail(
        `registry item "${item.name}" standalone ref "${item.standalone}" is not one of its files`,
      );
    }
  }
  return registry;
}

export function findItem(registry: Registry, name: string): RegistryItem {
  const item = registry.items.find((candidate) => candidate.name === name);
  if (!item) fail(`unknown registry item "${name}" — run "fp view" to list items`);
  return item;
}

export function resolveClosure(registry: Registry, names: string[]): RegistryItem[] {
  const resolved = new Map<string, RegistryItem>();
  const visiting = new Set<string>();
  const visit = (name: string): void => {
    if (resolved.has(name)) return;
    if (visiting.has(name)) fail(`registry dependency cycle at "${name}"`);
    visiting.add(name);
    const item = findItem(registry, name);
    for (const dependency of item.registryDependencies) visit(dependency);
    visiting.delete(name);
    resolved.set(name, item);
  };
  for (const name of names) visit(name);
  return [...resolved.values()];
}

export interface IntegrityMismatch {
  item: string;
  path: string;
  expected: string;
  actual: string;
}

export function verifyRegistryIntegrity(
  registry: Registry,
  registryDir: string,
): IntegrityMismatch[] {
  const mismatches: IntegrityMismatch[] = [];
  for (const item of registry.items) {
    for (const file of item.files) {
      const absolute = isAbsolute(file.path) ? file.path : join(registryDir, file.path);
      let actual: string;
      try {
        actual = sha256Base64(readFileSync(absolute));
      } catch {
        mismatches.push({
          item: item.name,
          path: file.path,
          expected: file.integrity,
          actual: "missing",
        });
        continue;
      }
      if (actual !== file.integrity) {
        mismatches.push({ item: item.name, path: file.path, expected: file.integrity, actual });
      }
    }
  }
  return mismatches;
}

export function expandTarget(target: string, config: PlasmaConfig): string {
  const alias = target.slice(0, target.indexOf("/"));
  const rest = target.slice(target.indexOf("/") + 1);
  if (alias === "$components") return join(config.aliases.components, rest);
  if (alias === "$styles") return join(config.aliases.styles, rest);
  fail(`unknown target alias "${alias}" in "${target}"`);
}

export function installableFiles(item: RegistryItem): RegistryFile[] {
  return item.files.filter((file) => file.target !== null);
}
