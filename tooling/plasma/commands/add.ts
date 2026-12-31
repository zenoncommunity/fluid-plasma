import { resolveClosure, type RegistryItem } from "../domain.ts";
import { ADD_CONCISE_HELP } from "../help.ts";
import {
  fileLines,
  okOutcome,
  palette,
  registryError,
  usageError,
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
  ensureOverwrite,
  importReachableItems,
  loadProjectConfig,
  loadProjectRegistry,
  lookupItem,
  missingCssTargets,
  normalPlan,
  readRegistryFile,
  recordLock,
  resolveProjectRegistryDir,
  standaloneEntry,
  standaloneTargets,
  timeoutMs,
  type PlannedFile,
} from "../plan.ts";

export interface AddFlags {
  registry?: string;
  standalone: boolean;
  noInstall: boolean;
  timeout?: string;
  force: boolean;
  dryRun: boolean;
  noInput: boolean;
}

export async function runAdd(
  io: CliIO,
  mode: OutputMode,
  flags: AddFlags,
  names: string[],
): Promise<CommandOutcome> {
  const projectDir = io.cwd;
  if (names.length === 0) throw usageError(ADD_CONCISE_HELP);
  const config = loadProjectConfig(projectDir);
  const registryDir = resolveProjectRegistryDir(flags.registry, io.env, config, projectDir);
  const registry = loadProjectRegistry(registryDir);
  const requested = names.map((name) => lookupItem(registry, name));
  let closure: RegistryItem[];
  try {
    closure = resolveClosure(
      registry,
      requested.map((item) => item.name),
    );
  } catch (error) {
    throw registryError(error instanceof Error ? error.message : String(error));
  }
  assertIntegrity(registryDir, registry, closure);
  const standaloneNames = new Set<string>();
  let plan: PlannedFile[];
  if (flags.standalone) {
    for (const item of requested) {
      if (item.standalone === null) {
        throw usageError(
          `"${item.name}" ships no standalone bundle - rerun without --standalone, or check "fp view ${item.name}".`,
        );
      }
    }
    const entries = requested.map((item) => {
      const entry = standaloneEntry(item);
      if (entry === null) {
        throw registryError(
          `"${item.name}" lists a standalone bundle but no installable source - the registry at ${registryDir} looks corrupt; regenerate it with tooling/plasma/build-registry.ts.`,
        );
      }
      return entry;
    });
    const inlined = importReachableItems(registryDir, registry, entries);
    const targets = standaloneTargets(
      config,
      requested.map((item) => item.name),
    );
    plan = [];
    for (const item of requested) {
      const bundle = item.standalone as string;
      plan.push({
        itemName: item.name,
        registryPath: bundle,
        targetRel: targets.get(item.name) as string,
        content: readRegistryFile(registryDir, bundle),
      });
      standaloneNames.add(item.name);
    }
    const rest = closure.filter(
      (item) => !standaloneNames.has(item.name) && !inlined.has(item.name),
    );
    plan.push(...normalPlan(registryDir, config, registry, rest));
    const inlinedItems = closure.filter(
      (item) => !standaloneNames.has(item.name) && inlined.has(item.name),
    );
    plan.push(
      ...normalPlan(registryDir, config, registry, inlinedItems)
        .filter(
          (file) => file.registryPath.endsWith("/NOTICE") || file.registryPath.endsWith(".d.ts"),
        )
        .map((file) => ({ ...file, itemName: requested[0]!.name })),
    );
  } else {
    plan = normalPlan(registryDir, config, registry, closure);
  }
  const report = classifyPlan(projectDir, plan);
  if (report.updated.length > 0 && !flags.dryRun) {
    await ensureOverwrite(
      io,
      flags.noInput,
      flags.force,
      `add would overwrite ${report.updated.length} file(s) you already have (${report.updated.slice(0, 5).join(", ")}${report.updated.length > 5 ? ", ..." : ""}).`,
    );
  }
  const paint = palette(mode.color);
  const dependencyNames = closure
    .map((item) => item.name)
    .filter((name) => !requested.some((item) => item.name === name));
  const verb = flags.dryRun ? "Would add" : "Added";
  const header = flags.standalone
    ? `${verb} ${requested.map((item) => item.name).join(", ")} (standalone)`
    : `${verb} ${requested.map((item) => item.name).join(", ")}${dependencyNames.length > 0 ? ` (+${dependencyNames.length} dependencies: ${dependencyNames.join(", ")})` : ""}`;
  const npmDependencies = collectNpmDependencies(closure);
  const missingCss = missingCssTargets(registry, config, projectDir, requested);
  const baseHuman = [
    `${paint.bold(header)}`,
    fileLines(flags.dryRun ? "would create" : "created", report.created),
    fileLines(flags.dryRun ? "would update" : "updated", report.updated),
    fileLines(flags.dryRun ? "would skip" : "skipped", report.skipped),
  ]
    .filter((line) => line !== "")
    .join("\n");
  const baseJson = {
    ok: true,
    command: "add",
    dryRun: flags.dryRun,
    standalone: flags.standalone,
    items: closure.map((item) => item.name),
    files: { created: report.created, updated: report.updated, skipped: report.skipped },
  };
  const basePlain = [
    ...report.created.map((file) => `created ${file}`),
    ...report.updated.map((file) => `updated ${file}`),
    ...report.skipped.map((file) => `skipped ${file}`),
  ];
  const cssNote =
    missingCss.length > 0
      ? `note: ${requested.map((item) => item.name).join(", ")} needs global CSS (${missingCss.join(", ")}) - run "fp add styles" or "fp init".`
      : "";
  if (flags.dryRun) {
    const notes = [cssNote, "Dry run - nothing written or installed."]
      .filter((line) => line !== "")
      .join("\n");
    return okOutcome(
      baseHuman,
      {
        ...baseJson,
        installed: null,
        installRan: false,
        notes: notes === "" ? [] : [cssNote].filter((line) => line !== ""),
      },
      basePlain,
      notes,
    );
  }
  const written = new Set([...report.created, ...report.updated]);
  applyPlan(projectDir, plan, written);
  recordLock(projectDir, registry, plan, standaloneNames);
  const install = ensureDependencies(
    io,
    projectDir,
    npmDependencies,
    flags.noInstall,
    timeoutMs(flags.timeout, io.env),
  );
  const installLine =
    install.command === null
      ? "Dependencies already satisfied."
      : install.ran
        ? `Installed dependencies: ${install.command}`
        : `Skipped install (--no-install): ${install.command}`;
  const notes = [cssNote].filter((line) => line !== "").join("\n");
  const plain =
    install.command !== null && !install.ran && flags.noInstall
      ? [...basePlain, `install-skipped ${install.command}`]
      : install.ran && install.command !== null
        ? [...basePlain, `installed ${install.command}`]
        : basePlain;
  return okOutcome(
    `${baseHuman}\n  ${installLine}\nNext: import the copied files and load the global CSS.`,
    {
      ...baseJson,
      dryRun: false,
      installed: install.ran ? install.command : null,
      installRan: install.ran,
      installSkipped: !install.ran && install.command !== null,
      missingCss,
    },
    plain,
    notes,
  );
}
