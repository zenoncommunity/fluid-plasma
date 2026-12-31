export function fpHeritagePlugin() {
  return {
    name: "fp-heritage-define",

    packageLinkPhase({ customElementsManifest }) {
      const byModule = new Map();
      for (const mod of customElementsManifest.modules ?? []) {
        for (const decl of mod.declarations ?? []) {
          if (decl.kind === "class") {
            byModule.set(`${norm(mod.path)}#${decl.name}`, decl);
          }
        }
      }

      const isElenaDerived = (decl, seen = new Set()) => {
        if (!decl?.superclass?.name || seen.has(decl)) return false;
        seen.add(decl);
        if (decl.customElement || decl.superclass.name === "ElenaElement") return true;
        const parentKey = `${norm(decl.superclass.module)}#${decl.superclass.name}`;
        const parent = byModule.get(parentKey);
        return parent ? isElenaDerived(parent, seen) : false;
      };

      for (const mod of customElementsManifest.modules ?? []) {
        for (const decl of mod.declarations ?? []) {
          if (decl.kind !== "class" || !isElenaDerived(decl)) continue;
          if (decl.tagName) continue;

          const tagField = decl.members?.find(
            (m) => m.static && m.name === "tagName" && typeof m.default === "string",
          );
          const tagName = tagField && parseDefault(tagField.default);
          if (!tagName) continue;

          decl.tagName = tagName;
          decl.customElement = true;
          mod.exports ??= [];
          if (
            !mod.exports.some((e) => e.kind === "custom-element-definition" && e.name === tagName)
          ) {
            mod.exports.push({
              kind: "custom-element-definition",
              name: tagName,
              declaration: { name: decl.name, module: mod.path },
            });
          }
        }
      }
    },
  };
}

function norm(path) {
  return path?.startsWith("/") ? path : "/" + path;
}

function parseDefault(value) {
  const m = value.match(/^["'`](.+?)["'`]$/);
  return m ? m[1] : undefined;
}
