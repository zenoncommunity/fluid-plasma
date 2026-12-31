import { loadLock } from "../consumer.ts";
import {
  fileLines,
  okOutcome,
  palette,
  type CliIO,
  type CommandOutcome,
  type OutputMode,
} from "../output.ts";
import {
  applyPlan,
  assertIntegrity,
  classifyPlan,
  collectNpmDependencies,
  ensureDependencies,
  leftBehind,
  loadProjectConfig,
  loadProjectRegistry,
  lockTargets,
  lookupItem,
  missingLockDependencies,
  normalPlan,
  recordLock,
  resolveProjectRegistryDir,
  timeoutMs,
} from "../plan.ts";

export interface UpdateFlags {
  registry?: string;
  noInstall: boolean;
  timeout?: string;
  force: boolean;
  dryRun: boolean;
}

export async function runUpdate(
  io: CliIO,
  mode: OutputMode,
  flags: UpdateFlags,
  names: string[],
): Promise<CommandOutcome> {
  const projectDir = io.cwd;
  const config = loadProjectConfig(projectDir);
  const registryDir = resolveProjectRegistryDir(flags.registry, io.env, config, projectDir);
  const registry = loadProjectRegistry(registryDir);
  const lock = loadLock(projectDir);
  const selected = names.length > 0 ? names : Object.keys(lock.items).sort();
  if (selected.length === 0) {
    const human = "Nothing copied yet - run `fp add <item>` first.";
    return okOutcome(
      human,
      {
        ok: true,
        command: "update",
        items: [],
        files: { created: [], updated: [], skipped: [], orphaned: [] },
        unneededDependencies: [],
        installed: null,
        installRan: false,
      },
      [],
    );
  }
  const items = selected.map((name) => lookupItem(registry, name));
  const { plan: lockedPlan, standaloneNames } = lockTargets(
    projectDir,
    registryDir,
    registry,
    config,
    selected,
  );
  const missingDeps = missingLockDependencies(lock, registry, selected);
  const allItems = [...items, ...missingDeps];
  assertIntegrity(registryDir, registry, allItems);
  const plan = [...lockedPlan, ...normalPlan(registryDir, config, registry, missingDeps)];
  const updatedNames = [...selected, ...missingDeps.map((item) => item.name)];
  const report = classifyPlan(projectDir, plan);
  const left = leftBehind(projectDir, lock, registry, plan, standaloneNames, updatedNames);
  const paint = palette(mode.color);
  const baseHuman = [
    `${paint.bold(`${flags.dryRun ? "Would update" : "Updated"} ${updatedNames.join(", ")}`)}`,
    fileLines(flags.dryRun ? "would create" : "created", report.created),
    fileLines(flags.dryRun ? "would update" : "updated", report.updated),
    fileLines(flags.dryRun ? "would skip" : "skipped", report.skipped),
    left.files.length === 0
      ? ""
      : `  ${left.files.length} file(s) ${flags.dryRun ? "would no longer be" : "are no longer"} in the registry for your installed items. ${flags.dryRun ? "Update keeps them" : "Kept"}, safe to delete if nothing imports them:\n${left.files.map((file) => `    ${file}`).join("\n")}`,
    ...left.npmDependencies.map(
      (name) =>
        `  ${name} ${flags.dryRun ? "would no longer be" : "is no longer"} needed by Fluid Plasma`,
    ),
  ]
    .filter((line) => line !== "")
    .join("\n");
  const baseJson = {
    ok: true,
    command: "update",
    dryRun: flags.dryRun,
    items: updatedNames,
    files: {
      created: report.created,
      updated: report.updated,
      skipped: report.skipped,
      orphaned: left.files,
    },
    unneededDependencies: left.npmDependencies,
  };
  const basePlain = [
    ...report.created.map((file) => `created ${file}`),
    ...report.updated.map((file) => `updated ${file}`),
    ...report.skipped.map((file) => `skipped ${file}`),
    ...left.files.map((file) => `orphaned ${file}`),
    ...left.npmDependencies.map((name) => `unneeded ${name}`),
  ];
  if (flags.dryRun) {
    return okOutcome(
      baseHuman,
      { ...baseJson, installed: null, installRan: false },
      basePlain,
      "Dry run - nothing written or installed.",
    );
  }
  const written = new Set([...report.created, ...report.updated]);
  applyPlan(projectDir, plan, written);
  recordLock(projectDir, registry, plan, standaloneNames, updatedNames);
  const install = ensureDependencies(
    io,
    projectDir,
    collectNpmDependencies(allItems),
    flags.noInstall,
    timeoutMs(flags.timeout, io.env),
  );
  const installLine =
    install.command === null
      ? "Dependencies already satisfied."
      : install.ran
        ? `Installed dependencies: ${install.command}`
        : `Skipped install (--no-install): ${install.command}`;
  return okOutcome(
    `${baseHuman}\n  ${installLine}`,
    {
      ...baseJson,
      dryRun: false,
      installed: install.ran ? install.command : null,
      installRan: install.ran,
    },
    install.ran && install.command !== null
      ? [...basePlain, `installed ${install.command}`]
      : basePlain,
  );
}
