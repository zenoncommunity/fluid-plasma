const STATIC_SOURCES = [
  { field: "props", target: "attributes", mapName: (n) => n },
  { field: "events", target: "events", mapName: (n) => n },
  { field: "slots", target: "slots", mapName: (n) => (n === "default" ? "" : n) },
];

export { STATIC_SOURCES, readStaticList };

export function fpStaticsPlugin() {
  return {
    name: "fp-statics-mapping",

    packageLinkPhase({ customElementsManifest }) {
      const byClass = new Map();
      for (const mod of customElementsManifest.modules ?? []) {
        for (const decl of mod.declarations ?? []) {
          if (decl.kind === "class") byClass.set(decl.name, decl);
        }
      }
      for (const mod of customElementsManifest.modules ?? []) {
        for (const decl of mod.declarations ?? []) {
          if (decl.kind !== "class" || !decl.tagName) continue;
          normalizeQuotedFieldNames(decl);
          for (const { field, target, mapName } of STATIC_SOURCES) {
            for (const name of readStaticList(decl, field, byClass).map(mapName)) {
              decl[target] ??= [];
              if (!decl[target].some((entry) => entry.name === name)) {
                decl[target].push({ name });
              }
            }
          }
        }
      }
    },
  };
}

const ENTRY = /\.\.\.(\w+)\.(\w+)|\{\s*name:\s*["']([^"']+)["'][^}]*\}|["']([^"']+)["']/g;

function readStaticList(decl, field, byClass = new Map(), seen = new Set()) {
  const member = decl.members?.find(
    (m) => m.static && m.name === field && typeof m.default === "string",
  );
  if (!member || seen.has(decl)) return [];
  seen.add(decl);
  const names = [];
  for (const [, spreadClass, spreadField, objectName, plainName] of member.default.matchAll(
    ENTRY,
  )) {
    if (spreadClass) {
      const parent = byClass.get(spreadClass);
      if (parent) names.push(...readStaticList(parent, spreadField, byClass, seen));
    } else {
      names.push(objectName ?? plainName);
    }
  }
  return names;
}

function normalizeQuotedFieldNames(decl) {
  for (const member of decl.members ?? []) {
    const match = typeof member.name === "string" ? member.name.match(/^\[(['"])(.+)\1\]$/) : null;
    if (match) member.name = match[2];
  }
}
