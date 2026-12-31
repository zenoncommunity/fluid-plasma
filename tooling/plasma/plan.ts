import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { BUNDLED_SENTINEL, bundledRegistryDir } from "./bundled.ts";
import {
  detectPackageManager,
  installCommand,
  loadConfig,
  loadLock,
  missingNpmDependencies,
  runInstall,
  saveLock,
} from "./consumer.ts";
import { diffLines, renderUnifiedDiff } from "./diff.ts";
import {
  expandTarget,
  findItem,
  installableFiles,
  loadRegistry,
  resolveClosure,
  sha256Base64,
  type IntegrityMismatch,
  type PlasmaConfig,
  type PlasmaLock,
  type Registry,
  type RegistryItem,
} from "./domain.ts";
import {
  closestMatch,
  installError,
  integrityError,
  registryError,
  usageError,
  wantsInput,
  type CliIO,
} from "./output.ts";
import { buildTargetIndex, posixResolve, rewriteConsumerImports } from "./rewrite.ts";

export interface PlannedFile {
  itemName: string;
  registryPath: string;
  targetRel: string;
  content: string;
}

export interface FileReport {
  created: string[];
  updated: string[];
  skipped: string[];
}

export function flagRegistryDir(
  flagValue: string | undefined,
  env: Record<string, string | undefined>,
): string | undefined {
  if (flagValue !== undefined && flagValue !== "") return flagValue;
  const fromEnv = env.PLASMA_REGISTRY;
  if (fromEnv !== undefined && fromEnv !== "") return fromEnv;
  return undefined;
}

export function resolveProjectRegistryDir(
  flagValue: string | undefined,
  env: Record<string, string | undefined>,
  config: PlasmaConfig | undefined,
  projectDir?: string,
): string {
  const base = projectDir ?? process.cwd();
  const direct = flagRegistryDir(flagValue, env);
  if (direct !== undefined) {
    return direct === BUNDLED_SENTINEL ? bundledRegistryDir(env) : resolve(base, direct);
  }
  const fromConfig = config?.registry;
  if (fromConfig === undefined || fromConfig === "" || fromConfig === BUNDLED_SENTINEL) {
    return bundledRegistryDir(env);
  }
  return resolve(base, fromConfig);
}

export function loadProjectConfig(projectDir: string): PlasmaConfig {
  try {
    return loadConfig(projectDir);
  } catch (error) {
    throw registryError(error instanceof Error ? error.message : String(error));
  }
}

export function loadProjectRegistry(registryDir: string): Registry {
  try {
    return loadRegistry(registryDir);
  } catch (error) {
    throw registryError(error instanceof Error ? error.message : String(error));
  }
}

export function lookupItem(registry: Registry, name: string): RegistryItem {
  try {
    return findItem(registry, name);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const suggestion = closestMatch(
      name,
      registry.items.map((item) => item.name),
    );
    throw registryError(suggestion ? `${message}. Did you mean "${suggestion}"?` : message);
  }
}

export function readRegistryFile(registryDir: string, registryPath: string): string {
  try {
    return readFileSync(join(registryDir, registryPath), "utf8");
  } catch {
    throw registryError(
      `registry file "${registryPath}" is listed but unreadable under ${registryDir} - regenerate the registry with tooling/plasma/build-registry.ts.`,
    );
  }
}

export function assertIntegrity(
  registryDir: string,
  registry: Registry,
  items: RegistryItem[],
): void {
  const mismatches: IntegrityMismatch[] = [];
  for (const item of items) {
    for (const file of item.files) {
      let actual: string;
      try {
        actual = sha256Base64(readFileSync(join(registryDir, file.path)));
      } catch {
        actual = "missing";
      }
      if (actual !== file.integrity) {
        mismatches.push({ item: item.name, path: file.path, expected: file.integrity, actual });
      }
    }
  }
  if (mismatches.length > 0) {
    const lines = mismatches.map(
      (entry) => `  ${entry.item}/${entry.path}: expected ${entry.expected}, found ${entry.actual}`,
    );
    throw integrityError(
      `integrity mismatch in ${mismatches.length} registry file(s):\n${lines.join("\n")}\nRegenerate the registry with tooling/plasma/build-registry.ts or reinstall the CLI.`,
    );
  }
}

export function normalPlan(
  registryDir: string,
  config: PlasmaConfig,
  registry: Registry,
  items: RegistryItem[],
): PlannedFile[] {
  const targets = buildTargetIndex(registry, config);
  const plan: PlannedFile[] = [];
  for (const item of items) {
    for (const file of installableFiles(item)) {
      const target = file.target as string;
      const targetRel = expandTarget(target, config);
      const raw = readRegistryFile(registryDir, file.path);
      plan.push({
        itemName: item.name,
        registryPath: file.path,
        targetRel,
        content: rewriteConsumerImports(raw, file.path, targetRel, targets),
      });
    }
  }
  return plan;
}

const RELATIVE_IMPORT_PATTERN = /(?:from\s+|^import\s+)"(\.[^"]*)"/gm;

export function importReachableItems(
  registryDir: string,
  registry: Registry,
  entryPaths: string[],
): Set<string> {
  const owner = new Map<string, string>();
  for (const item of registry.items) {
    for (const file of item.files) owner.set(file.path, item.name);
  }
  const reachable = new Set<string>();
  const visited = new Set<string>();
  const walk = (path: string): void => {
    if (visited.has(path)) return;
    visited.add(path);
    let source: string;
    try {
      source = readFileSync(join(registryDir, path), "utf8");
    } catch {
      return;
    }
    for (const match of source.matchAll(RELATIVE_IMPORT_PATTERN)) {
      const resolved = posixResolve(path, match[1]);
      const itemName = owner.get(resolved);
      if (itemName === undefined) continue;
      reachable.add(itemName);
      const target = registry.items.find((item) => item.name === itemName);
      const files = target?.files.map((file) => file.path) ?? [];
      for (const file of files) walk(file);
    }
  };
  for (const entry of entryPaths) walk(entry);
  return reachable;
}

export function standaloneEntry(item: RegistryItem): string | null {
  const sources = item.files.filter((file) => file.target !== null && file.path.endsWith(".ts"));
  if (sources.length === 0) return null;
  const direct = sources.find(
    (file) => file.path.split("/").pop()?.replace(/\.ts$/, "") === item.name,
  );
  const ordered = [...sources].sort((a, b) => a.path.localeCompare(b.path));
  return (direct ?? ordered[0]).path;
}

export function standaloneTargets(config: PlasmaConfig, names: string[]): Map<string, string> {
  const targets = new Map<string, string>();
  for (const name of names)
    targets.set(name, join(config.aliases.components, `${name}.standalone.ts`));
  return targets;
}

export function classifyPlan(projectDir: string, plan: PlannedFile[]): FileReport {
  const report: FileReport = { created: [], updated: [], skipped: [] };
  for (const file of plan) {
    const absolute = join(projectDir, file.targetRel);
    let current: string | null = null;
    try {
      current = readFileSync(absolute, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (current === null) report.created.push(file.targetRel);
    else if (current === file.content) report.skipped.push(file.targetRel);
    else report.updated.push(file.targetRel);
  }
  return report;
}

export function applyPlan(projectDir: string, plan: PlannedFile[], targets: Set<string>): void {
  for (const file of plan) {
    if (!targets.has(file.targetRel)) continue;
    const absolute = join(projectDir, file.targetRel);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, file.content);
  }
}

function entryNpmDependencies(registry: Registry, name: string, standalone: boolean): string[] {
  if (!registry.items.some((item) => item.name === name)) return [];
  const items = standalone ? resolveClosure(registry, [name]) : [findItem(registry, name)];
  return Object.keys(collectNpmDependencies(items)).sort();
}

function nextLockItems(
  previous: PlasmaLock,
  registry: Registry,
  plan: PlannedFile[],
  standaloneNames: Set<string>,
  names: string[] = [],
): PlasmaLock["items"] {
  const byItem = new Map<string, Record<string, string>>(names.map((name) => [name, {}]));
  for (const file of plan) {
    const files = byItem.get(file.itemName) ?? {};
    files[file.targetRel] = sha256Base64(file.content);
    byItem.set(file.itemName, files);
  }
  const items: PlasmaLock["items"] = { ...previous.items };
  for (const [name, files] of byItem) {
    const standalone = standaloneNames.has(name);
    items[name] = {
      standalone,
      files,
      npmDependencies: entryNpmDependencies(registry, name, standalone),
    };
  }
  return items;
}

export function recordLock(
  projectDir: string,
  registry: Registry,
  plan: PlannedFile[],
  standaloneNames: Set<string>,
  names: string[] = [],
): void {
  saveLock(projectDir, {
    version: 1,
    registryName: registry.name,
    registryVersion: registry.version,
    items: nextLockItems(loadLock(projectDir), registry, plan, standaloneNames, names),
  });
}

export interface LeftBehind {
  files: string[];
  npmDependencies: string[];
}

export function leftBehind(
  projectDir: string,
  lock: PlasmaLock,
  registry: Registry,
  plan: PlannedFile[],
  standaloneNames: Set<string>,
  names: string[],
): LeftBehind {
  const next = nextLockItems(lock, registry, plan, standaloneNames, names);
  const keptFiles = new Set(Object.values(next).flatMap((entry) => Object.keys(entry.files)));
  const needed = new Set(
    Object.entries(next).flatMap(
      ([name, entry]) =>
        entry.npmDependencies ?? entryNpmDependencies(registry, name, entry.standalone),
    ),
  );
  const files = Object.values(lock.items)
    .flatMap((entry) => Object.keys(entry.files))
    .filter((file) => !keptFiles.has(file) && existsSync(join(projectDir, file)));
  const npmDependencies = Object.values(lock.items)
    .flatMap((entry) => entry.npmDependencies ?? [])
    .filter((name) => !needed.has(name));
  return {
    files: [...new Set(files)].sort(),
    npmDependencies: [...new Set(npmDependencies)].sort(),
  };
}

export function lockTargets(
  projectDir: string,
  registryDir: string,
  registry: Registry,
  config: PlasmaConfig,
  names: string[],
): { plan: PlannedFile[]; standaloneNames: Set<string> } {
  const lock = loadLock(projectDir);
  const plan: PlannedFile[] = [];
  const standaloneNames = new Set<string>();
  for (const name of names) {
    const entry = lock.items[name];
    if (!entry) {
      throw usageError(`"${name}" has not been added yet - run "fp add ${name}" first.`);
    }
    const item = registry.items.find((candidate) => candidate.name === name);
    if (!item) {
      throw registryError(
        `locked item "${name}" is missing from the registry at ${registryDir} - update the registry or remove the lock entry, then rerun.`,
      );
    }
    if (entry.standalone) {
      if (item.standalone === null) {
        throw registryError(
          `locked item "${name}" was vendored standalone but the registry no longer ships a bundle for it - run "fp add ${name}" without --standalone.`,
        );
      }
      const target = standaloneTargets(config, [name]).get(name) as string;
      plan.push({
        itemName: name,
        registryPath: item.standalone,
        targetRel: target,
        content: readRegistryFile(registryDir, item.standalone),
      });
      standaloneNames.add(name);
      const notices = registry.items
        .filter((candidate) => candidate.name === "icon")
        .flatMap((icon) => normalPlan(registryDir, config, registry, [icon]))
        .filter((file) => file.registryPath.endsWith("/NOTICE") && file.targetRel in entry.files);
      plan.push(...notices.map((file) => ({ ...file, itemName: name })));
    } else {
      const targets = buildTargetIndex(registry, config);
      for (const file of installableFiles(item)) {
        const target = file.target as string;
        const targetRel = expandTarget(target, config);
        const raw = readRegistryFile(registryDir, file.path);
        plan.push({
          itemName: name,
          registryPath: file.path,
          targetRel,
          content: rewriteConsumerImports(raw, file.path, targetRel, targets),
        });
      }
    }
  }
  return { plan, standaloneNames };
}

export function missingLockDependencies(
  lock: PlasmaLock,
  registry: Registry,
  selected: string[],
): RegistryItem[] {
  const roots = selected.filter((name) => lock.items[name] && !lock.items[name].standalone);
  if (roots.length === 0) return [];
  const closure = resolveClosure(registry, roots);
  return closure.filter((item) => !(item.name in lock.items));
}

export function collectNpmDependencies(items: RegistryItem[]): Record<string, string> {
  const collected: Record<string, string> = {};
  for (const item of items) {
    for (const [name, range] of Object.entries(item.npmDependencies)) collected[name] = range;
  }
  return collected;
}

export interface InstallOutcome {
  command: string | null;
  ran: boolean;
  missing: Record<string, string>;
}

export function ensureDependencies(
  io: CliIO,
  projectDir: string,
  dependencies: Record<string, string>,
  noInstall: boolean,
  timeoutMs: number,
): InstallOutcome {
  const names = Object.keys(dependencies);
  if (names.length === 0) return { command: null, ran: false, missing: {} };
  const manager = detectPackageManager(projectDir);
  const missing = missingNpmDependencies(projectDir, manager, dependencies);
  if (Object.keys(missing).length === 0) return { command: null, ran: false, missing: {} };
  const command = installCommand(manager, missing);
  if (noInstall) return { command, ran: false, missing };
  io.err(`Installing dependencies (${command})...\n`);
  try {
    runInstall(projectDir, command, timeoutMs);
  } catch (error) {
    throw installError(
      `${error instanceof Error ? error.message : String(error)} - install the dependencies by hand, then rerun. See "fp add --help".`,
    );
  }
  return { command, ran: true, missing: {} };
}

export function timeoutMs(
  flagValue: string | undefined,
  env: Record<string, string | undefined>,
): number {
  const raw = flagValue ?? env.PLASMA_TIMEOUT;
  if (raw === undefined || raw === "") return 120_000;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw usageError(
      `invalid timeout "${raw}" - pass a positive number of seconds, for example --timeout 120.`,
    );
  }
  return Math.floor(seconds * 1000);
}

export async function ensureOverwrite(
  io: CliIO,
  noInputFlag: boolean,
  force: boolean,
  label: string,
): Promise<void> {
  if (force) return;
  if (!wantsInput(io, noInputFlag)) {
    throw usageError(`${label} - rerun with -f/--force to overwrite, or -n/--dry-run to preview.`);
  }
  const answer = await io.ask(`${label} Overwrite? [y/N] `);
  const normalized = (answer ?? "").trim().toLowerCase();
  if (normalized !== "y" && normalized !== "yes") {
    throw usageError(
      "aborted - nothing written. Rerun with -f/--force to overwrite without prompting.",
    );
  }
}

export function missingCssTargets(
  registry: Registry,
  config: PlasmaConfig,
  projectDir: string,
  items: RegistryItem[],
): string[] {
  const styles = registry.items.find((item) => item.name === "styles");
  const missing: string[] = [];
  for (const item of items) {
    for (const cssRef of item.css) {
      const owner = styles?.files.find((file) => file.path === cssRef);
      if (!owner || owner.target === null) continue;
      const targetRel = expandTarget(owner.target, config);
      if (!existsSync(join(projectDir, targetRel))) missing.push(targetRel);
    }
  }
  return [...new Set(missing)].sort();
}

export interface ChangedFile {
  targetRel: string;
  status: "modified" | "deleted";
  diff: string;
}

export function comparePlan(projectDir: string, plan: PlannedFile[]): ChangedFile[] {
  const changed: ChangedFile[] = [];
  for (const file of plan) {
    let current: string | null = null;
    try {
      current = readFileSync(join(projectDir, file.targetRel), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (current === null) {
      changed.push({ targetRel: file.targetRel, status: "deleted", diff: "" });
    } else if (current !== file.content) {
      const lines = diffLines(file.content.split("\n"), current.split("\n"));
      let rendered = renderUnifiedDiff(file.targetRel, lines);
      const renderedLines = rendered.split("\n");
      if (renderedLines.length > 200) {
        rendered = [
          ...renderedLines.slice(0, 200),
          `... truncated (${renderedLines.length - 200} more lines)`,
        ].join("\n");
      }
      changed.push({ targetRel: file.targetRel, status: "modified", diff: rendered });
    }
  }
  return changed.sort((a, b) => a.targetRel.localeCompare(b.targetRel));
}

export function defaultConfigRegistry(): string {
  return BUNDLED_SENTINEL;
}
