import { loadLock } from "../consumer.ts";
import { okOutcome, palette, type CliIO, type CommandOutcome, type OutputMode } from "../output.ts";
import {
  assertIntegrity,
  comparePlan,
  loadProjectConfig,
  loadProjectRegistry,
  lockTargets,
  lookupItem,
  missingLockDependencies,
  normalPlan,
  resolveProjectRegistryDir,
} from "../plan.ts";

export interface DiffFlags {
  registry?: string;
}

export async function runDiff(
  io: CliIO,
  mode: OutputMode,
  flags: DiffFlags,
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
    const json = { ok: true, command: "diff", files: [] };
    return okOutcome(human, json, []);
  }
  const items = selected.map((name) => lookupItem(registry, name));
  const { plan: lockedPlan } = lockTargets(projectDir, registryDir, registry, config, selected);
  const missingDeps = missingLockDependencies(lock, registry, selected);
  assertIntegrity(registryDir, registry, [...items, ...missingDeps]);
  const plan = [...lockedPlan, ...normalPlan(registryDir, config, registry, missingDeps)];
  const diffedNames = [...selected, ...missingDeps.map((item) => item.name)];
  const changed = comparePlan(projectDir, plan);
  const paint = palette(mode.color);
  const header =
    changed.length === 0
      ? paint.green("No differences - your files match the registry.")
      : paint.yellow(
          `${changed.length} changed file(s): ${changed.map((file) => `${file.targetRel} (${file.status})`).join(", ")}`,
        );
  const colorLine = (line: string): string => {
    if (line.startsWith("+")) return paint.green(line);
    if (line.startsWith("-")) return paint.red(line);
    return line;
  };
  const bodies = changed
    .filter((file) => file.diff !== "")
    .map((file) => file.diff.split("\n").map(colorLine).join("\n"))
    .join("\n\n");
  const human = bodies === "" ? header : `${header}\n\n${bodies}`;
  return okOutcome(
    human,
    {
      ok: true,
      command: "diff",
      items: diffedNames,
      files: changed.map((file) => ({
        target: file.targetRel,
        status: file.status,
        diff: file.diff === "" ? null : file.diff,
      })),
    },
    changed.map((file) => `${file.status} ${file.targetRel}`),
  );
}
