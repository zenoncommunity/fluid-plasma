const DEFINE_CALLEES = new Set([
  "customElements.define",
  "window.customElements.define",
  "globalThis.customElements.define",
]);

export function fpDefinePlugin() {
  const tagByClass = new Map();

  return {
    name: "fp-define-tag-const",

    analyzePhase({ ts, node, moduleDoc }) {
      if (ts.isClassDeclaration(node)) addConstAttributes(ts, node, moduleDoc);
      if (!ts.isCallExpression(node) || !DEFINE_CALLEES.has(node.expression.getText())) return;
      const [tagArg, classArg] = node.arguments;
      if (!tagArg || !classArg) return;
      if (!ts.isIdentifier(tagArg) || !ts.isIdentifier(classArg)) return;
      const tagName = resolveStringConst(ts, node.getSourceFile(), tagArg.text);
      if (!tagName) return;
      tagByClass.set(`${moduleDoc.path}#${classArg.text}`, tagName);
    },

    packageLinkPhase({ customElementsManifest }) {
      for (const mod of customElementsManifest.modules ?? []) {
        if (
          mod.exports?.some((entry) => entry.kind === "custom-element-definition" && !entry.name)
        ) {
          mod.exports = mod.exports.filter(
            (entry) => !(entry.kind === "custom-element-definition" && !entry.name),
          );
        }
        for (const decl of mod.declarations ?? []) {
          if (decl.kind !== "class") continue;
          const tagName = tagByClass.get(`${mod.path}#${decl.name}`);
          if (!tagName) continue;
          decl.tagName = tagName;
          decl.customElement = true;
          mod.exports = (mod.exports ?? []).filter(
            (entry) =>
              !(
                entry.kind === "custom-element-definition" &&
                entry.declaration?.name === decl.name &&
                entry.name !== tagName
              ),
          );
          if (
            !mod.exports.some(
              (entry) => entry.kind === "custom-element-definition" && entry.name === tagName,
            )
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

function addConstAttributes(ts, node, moduleDoc) {
  const getter = node.members.find(
    (member) =>
      ts.isGetAccessor(member) &&
      member.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword) &&
      member.name.getText() === "observedAttributes",
  );
  const returned = getter?.body?.statements.find((s) => ts.isReturnStatement(s))?.expression;
  if (!returned || !ts.isIdentifier(returned)) return;

  let list = resolveConstInitializer(ts, node.getSourceFile(), returned.text);
  if (list && ts.isAsExpression(list)) list = list.expression;
  if (!list || !ts.isArrayLiteralExpression(list)) return;

  const decl = moduleDoc.declarations?.find((entry) => entry.name === node.name?.text);
  if (!decl) return;
  decl.attributes ??= [];
  for (const element of list.elements) {
    if (!ts.isStringLiteral(element)) continue;
    if (decl.attributes.some((attribute) => attribute.name === element.text)) continue;
    decl.attributes.push({ name: element.text });
  }
}

function resolveStringConst(ts, sourceFile, name) {
  const initializer = resolveConstInitializer(ts, sourceFile, name);
  return initializer && ts.isStringLiteral(initializer) ? initializer.text : undefined;
}

function resolveConstInitializer(ts, sourceFile, name) {
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (decl.name.getText() === name) return decl.initializer;
    }
  }
  return undefined;
}
