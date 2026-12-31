const NPM_IMPORT_PATTERN =
  /import\s+(type\s+)?(?:\{([^}]*)\}|(\*\s+as\s+\w+)|(\w+))\s+from\s+"([^."][^"]*)";/gs;
const RELATIVE_IMPORT_PATTERN =
  /import\s+(type\s+)?(?:\{([^}]*)\}|(\*\s+as\s+\w+)|(\w+))\s+from\s+"(\.[^"]*)";/gs;
const SIDE_EFFECT_IMPORT_PATTERN = /^import\s+"(\.[^"]*)";\n?/gm;
const EXPORT_REEXPORT_PATTERN = /export\s*\{[^}]*\}\s*from\s+"[^"]*";/gs;
const EXPORT_DECLARATION_PATTERN =
  /^export\s+(?=(const|let|var|function|class|abstract|type|interface|declare|async)\b)/gm;

export interface SourceModule {
  path: string;
  source: string;
}

export interface StandaloneResult {
  source: string;
  inlined: string[];
  npmImports: string[];
}

interface ParsedImport {
  path: string;
  typeOnly: boolean;
  names: string[];
  namespace: string | null;
  defaultName: string | null;
}

function parseImports(source: string, pattern: RegExp): ParsedImport[] {
  const imports: ParsedImport[] = [];
  for (const match of source.matchAll(pattern)) {
    const typeOnly = Boolean(match[1]);
    const braceList = match[2] ?? "";
    const namespace = match[3] ?? null;
    const defaultName = match[4] ?? null;
    const path = match[5];
    const names = braceList
      .split(",")
      .map((specifier) => specifier.trim())
      .filter((specifier) => specifier.length > 0)
      .map((specifier) => specifier.replace(/\s+type\s+/, "type:"));
    imports.push({ path, typeOnly, names, namespace, defaultName });
  }
  return imports;
}

function stripImports(source: string, keepExports: boolean): string {
  let result = source.replace(NPM_IMPORT_PATTERN, "");
  result = result.replace(RELATIVE_IMPORT_PATTERN, "");
  result = result.replace(SIDE_EFFECT_IMPORT_PATTERN, "");
  result = result.replace(EXPORT_REEXPORT_PATTERN, "");
  if (!keepExports) result = result.replace(EXPORT_DECLARATION_PATTERN, "");
  return result;
}

const DECLARATION_NAME_PATTERN =
  /^(?:async\s+function|const|let|var|function|abstract\s+class|class|type|interface)\s+(\w+)/gm;

function topLevelNames(body: string, modulePath: string): string[] {
  const names: string[] = [];
  for (const match of body.matchAll(DECLARATION_NAME_PATTERN)) {
    names.push(match[1]);
  }
  const declareGlobals = [...body.matchAll(/^declare global \{/gm)].length;
  if (declareGlobals > 1) fail(`multiple "declare global" blocks in ${modulePath}`);
  return names;
}

function fail(message: string): never {
  throw new Error(`standalone inliner: ${message}`);
}

export function buildStandalone(
  entry: SourceModule,
  resolve: (fromPath: string, specifier: string) => SourceModule | null,
): StandaloneResult {
  const order: SourceModule[] = [];
  const visited = new Set<string>();
  const npmImports = new Map<string, Set<string>>();
  const npmNamespaces = new Map<string, string>();
  const npmDefaults = new Map<string, string>();
  const declareGlobals: string[] = [];

  const walk = (module: SourceModule): void => {
    if (visited.has(module.path)) return;
    visited.add(module.path);
    const npm = parseImports(module.source, NPM_IMPORT_PATTERN);
    for (const imported of npm) {
      if (imported.typeOnly) continue;
      if (imported.namespace) {
        const existing = npmNamespaces.get(imported.path);
        if (existing && existing !== imported.namespace) {
          fail(`conflicting namespace imports for "${imported.path}"`);
        }
        npmNamespaces.set(imported.path, imported.namespace);
        continue;
      }
      if (imported.defaultName) {
        const existing = npmDefaults.get(imported.path);
        if (existing && existing !== imported.defaultName) {
          fail(`conflicting default imports for "${imported.path}"`);
        }
        npmDefaults.set(imported.path, imported.defaultName);
        continue;
      }
      const names = npmImports.get(imported.path) ?? new Set<string>();
      for (const name of imported.names) {
        if (name.startsWith("type:")) continue;
        names.add(name);
      }
      npmImports.set(imported.path, names);
    }
    for (const [, specifier] of module.source.matchAll(SIDE_EFFECT_IMPORT_PATTERN)) {
      const resolved = resolve(module.path, specifier);
      if (!resolved) fail(`unresolved relative import "${specifier}" in ${module.path}`);
      walk(resolved);
    }
    const relative = parseImports(module.source, RELATIVE_IMPORT_PATTERN);
    for (const imported of relative) {
      if (imported.typeOnly) continue;
      const resolved = resolve(module.path, imported.path);
      if (!resolved) fail(`unresolved relative import "${imported.path}" in ${module.path}`);
      walk(resolved);
    }
    order.push(module);
  };

  walk(entry);

  const claimed = new Map<string, string>();
  const bodies: string[] = [];
  for (const module of order) {
    const body = stripImports(module.source, module === entry).replace(
      /^declare global \{([\s\S]*?)\n\}/m,
      (_match, inner: string) => {
        if (module === entry || !module.path.endsWith("icon/fp-icon.ts"))
          declareGlobals.push(inner);
        return "";
      },
    );
    for (const name of topLevelNames(body, module.path)) {
      const owner = claimed.get(name);
      if (owner) fail(`top-level name "${name}" declared in both ${owner} and ${module.path}`);
      claimed.set(name, module.path);
    }
    bodies.push(body.trim());
  }

  const importLines: string[] = [];
  for (const [path, names] of npmImports) {
    const sorted = [...names].sort();
    if (sorted.length > 0) importLines.push(`import { ${sorted.join(", ")} } from "${path}";`);
  }
  for (const [path, alias] of npmNamespaces) {
    importLines.push(`import * as ${alias} from "${path}";`);
  }
  for (const [path, name] of npmDefaults) {
    importLines.push(`import ${name} from "${path}";`);
  }
  importLines.sort();

  const globalBlock =
    declareGlobals.length > 0
      ? [`declare global {`, ...declareGlobals.map((inner) => inner.trimEnd()), `}`].join("\n")
      : "";

  const sections = [...importLines, "", bodies.join("\n\n")];
  if (globalBlock) sections.push("", globalBlock);
  const source = `${sections
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()}\n`;

  if (/(?:from\s+|^import\s+)"\./m.test(source)) {
    fail("output still contains relative imports");
  }

  return {
    source,
    inlined: order.map((module) => module.path),
    npmImports: [
      ...new Set([...npmImports.keys(), ...npmNamespaces.keys(), ...npmDefaults.keys()]),
    ].sort(),
  };
}
