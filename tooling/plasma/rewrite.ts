import { posix, sep } from "node:path";
import { expandTarget, installableFiles, type PlasmaConfig, type Registry } from "./domain.ts";

export function posixResolve(fromPath: string, specifier: string): string {
  const stack = fromPath.split("/");
  stack.pop();
  for (const segment of specifier.split("/")) {
    if (segment === "." || segment === "") continue;
    if (segment === "..") stack.pop();
    else stack.push(segment);
  }
  return stack.join("/");
}

export function buildTargetIndex(registry: Registry, config: PlasmaConfig): Map<string, string> {
  const index = new Map<string, string>();
  for (const item of registry.items) {
    for (const file of installableFiles(item)) {
      index.set(file.path, expandTarget(file.target as string, config));
    }
  }
  return index;
}

const SPECIFIER_PATTERN =
  /(^|[^@\w$])((?:import|export)\s+(?:type\s+)?(?:[^"']*?\s+from\s+)?)(["'])(\.[^"']+)\3/g;

function resolveTarget(
  targets: Map<string, string>,
  fromRegistryPath: string,
  specifier: string,
): string | null {
  const direct = targets.get(posixResolve(fromRegistryPath, specifier));
  if (direct !== undefined) return direct;
  return targets.get(`${posixResolve(fromRegistryPath, specifier)}.ts`) ?? null;
}

export function rewriteConsumerImports(
  source: string,
  fromRegistryPath: string,
  fromTargetRel: string,
  targets: Map<string, string>,
): string {
  const fromPosix = fromTargetRel.split(sep).join(posix.sep);
  return source.replace(
    SPECIFIER_PATTERN,
    (match: string, lead: string, head: string, quote: string, specifier: string): string => {
      const mapped = resolveTarget(targets, fromRegistryPath, specifier);
      if (mapped === null) return match;
      const targetPosix = mapped.split(sep).join(posix.sep);
      let rewritten = posix.relative(posix.dirname(fromPosix), targetPosix);
      if (!rewritten.startsWith(".")) rewritten = `./${rewritten}`;
      if (rewritten === specifier) return match;
      return `${lead}${head}${quote}${rewritten}${quote}`;
    },
  );
}
