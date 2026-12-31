import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { BUNDLED_SENTINEL } from "../bundled.ts";
import { CONFIG_NAME, saveConfig } from "../consumer.ts";
import { type PlasmaConfig } from "../domain.ts";
import {
  EXIT_OK,
  fileLines,
  okOutcome,
  palette,
  usageError,
  type CliIO,
  type CommandOutcome,
  type OutputMode,
} from "../output.ts";
import {
  applyPlan,
  assertIntegrity,
  classifyPlan,
  defaultConfigRegistry,
  ensureOverwrite,
  loadProjectRegistry,
  normalPlan,
  recordLock,
  resolveProjectRegistryDir,
} from "../plan.ts";

export interface InitFlags {
  registry?: string;
  components?: string;
  styles?: string;
  noStyles: boolean;
  force: boolean;
  dryRun: boolean;
  noInput: boolean;
}

interface StoredRegistry {
  value: string;
  omittedSource: "--registry" | "PLASMA_REGISTRY" | null;
  omittedRaw: string | null;
}

function findGitRoot(dir: string): string | null {
  let current = resolve(dir);
  while (true) {
    if (existsSync(join(current, ".git"))) return current;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function storedRegistry(
  projectDir: string,
  flagValue: string | undefined,
  env: Record<string, string | undefined>,
): StoredRegistry {
  let raw: string | undefined;
  let source: "--registry" | "PLASMA_REGISTRY" | null = null;
  if (flagValue !== undefined && flagValue !== "") {
    raw = flagValue;
    source = "--registry";
  } else if (env.PLASMA_REGISTRY !== undefined && env.PLASMA_REGISTRY !== "") {
    raw = env.PLASMA_REGISTRY;
    source = "PLASMA_REGISTRY";
  }
  if (raw === undefined || raw === BUNDLED_SENTINEL) {
    return { value: defaultConfigRegistry(), omittedSource: null, omittedRaw: null };
  }
  const base = resolve(projectDir);
  const target = resolve(base, raw);
  const rel = relative(base, target);
  const posixRel = rel.split(sep).join("/");
  if (posixRel === "") {
    return { value: ".", omittedSource: null, omittedRaw: null };
  }
  const segments = posixRel.split("/");
  if (!isAbsolute(rel) && segments[0] !== "..") {
    return { value: `./${posixRel}`, omittedSource: null, omittedRaw: null };
  }
  if (!isAbsolute(rel)) {
    let upCount = 0;
    while (segments[upCount] === "..") upCount += 1;
    const projectGit = findGitRoot(base);
    const sameRepo = projectGit !== null && projectGit === findGitRoot(target);
    if (sameRepo || (!isAbsolute(raw) && upCount <= 2)) {
      return { value: posixRel, omittedSource: null, omittedRaw: null };
    }
  }
  return { value: defaultConfigRegistry(), omittedSource: source, omittedRaw: raw };
}

export async function runInit(
  io: CliIO,
  mode: OutputMode,
  flags: InitFlags,
): Promise<CommandOutcome> {
  const projectDir = io.cwd;
  const configPath = join(projectDir, CONFIG_NAME);
  if (existsSync(configPath) && !flags.force) {
    throw usageError(
      `${CONFIG_NAME} already exists in ${projectDir} - rerun with -f/--force to overwrite it, or edit it directly.`,
    );
  }
  const stored = storedRegistry(projectDir, flags.registry, io.env);
  const config: PlasmaConfig = {
    registry: stored.value,
    aliases: {
      components: flags.components ?? "src/components",
      styles: flags.styles ?? "src/styles",
    },
  };
  const registryDir = resolveProjectRegistryDir(flags.registry, io.env, undefined, projectDir);
  const registry = loadProjectRegistry(registryDir);
  const styles = registry.items.find((item) => item.name === "styles") ?? null;
  const plan = styles && !flags.noStyles ? normalPlan(registryDir, config, registry, [styles]) : [];
  if (styles && plan.length > 0) assertIntegrity(registryDir, registry, [styles]);
  const report = classifyPlan(projectDir, plan);
  if (report.updated.length > 0 && !flags.dryRun) {
    await ensureOverwrite(
      io,
      flags.noInput,
      flags.force,
      `init would overwrite ${report.updated.length} file(s) you already have.`,
    );
  }
  const paint = palette(mode.color);
  const stylesNote = flags.noStyles
    ? "styles skipped (--no-styles passed)."
    : styles === null
      ? "styles skipped (no styles item in the registry)."
      : `${report.created.length + report.updated.length} style file(s) ${flags.dryRun ? "to copy" : "copied"}.`;
  const registryNote =
    stored.omittedSource !== null
      ? `note: ${stored.omittedSource} (${stored.omittedRaw}) was not saved to ${CONFIG_NAME}; pass --registry or set PLASMA_REGISTRY on later commands to keep using it.`
      : "";
  const human = [
    `${paint.bold(flags.dryRun ? "Would set up fp" : "Set up fp")} in ${projectDir}`,
    `  config: ${CONFIG_NAME} (registry ${config.registry})`,
    registryNote === "" ? "" : `  ${registryNote}`,
    `  aliases: components=${config.aliases.components} styles=${config.aliases.styles}`,
    `  ${stylesNote}`,
    fileLines(flags.dryRun ? "would create" : "created", report.created),
    fileLines(flags.dryRun ? "would update" : "updated", report.updated),
    fileLines(flags.dryRun ? "would skip" : "skipped", report.skipped),
    flags.dryRun ? "Dry run - nothing written." : "Next: run `fp add <item>` to copy a component.",
  ]
    .filter((line) => line !== "")
    .join("\n");
  const json = {
    ok: true,
    command: "init",
    dryRun: flags.dryRun,
    config,
    registrySaved: stored.omittedSource === null,
    registryNote: registryNote === "" ? null : registryNote,
    styles: styles !== null && !flags.noStyles ? "vendored" : "skipped",
    stylesReason:
      flags.noStyles && styles !== null
        ? "--no-styles passed"
        : styles === null
          ? "no styles item in the registry"
          : null,
    files: { created: report.created, updated: report.updated, skipped: report.skipped },
  };
  const plain = [
    `config ${CONFIG_NAME}`,
    ...report.created.map((file) => `created ${file}`),
    ...report.updated.map((file) => `updated ${file}`),
    ...report.skipped.map((file) => `skipped ${file}`),
  ];
  if (flags.dryRun) return okOutcome(human, json, plain);
  saveConfig(projectDir, config);
  if (plan.length > 0) {
    const written = new Set([...report.created, ...report.updated]);
    applyPlan(projectDir, plan, written);
    recordLock(projectDir, registry, plan, new Set());
  } else {
    recordLock(projectDir, registry, [], new Set());
  }
  return { code: EXIT_OK, human, notes: "", json: { ...json, dryRun: false }, plain };
}
