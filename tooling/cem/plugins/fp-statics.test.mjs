import { create, ts } from "@custom-elements-manifest/analyzer";
import assert from "node:assert/strict";
import test from "node:test";
import { fpStaticsPlugin, readStaticList } from "./fp-statics.mjs";

function declWith(defaults) {
  return {
    members: Object.entries(defaults).map(([name, def]) => ({
      static: true,
      name,
      default: def,
    })),
  };
}

test("single-line static list parses", () => {
  const decl = declWith({ props: '["variant", "label", "disabled"]' });
  assert.deepEqual(readStaticList(decl, "props"), ["variant", "label", "disabled"]);
});

test("multiline static list with Prettier trailing comma parses", () => {
  const collapsed = '[ "variant", "size", "type", "name", "value", "label", ]';
  const decl = declWith({ props: collapsed });
  assert.deepEqual(readStaticList(decl, "props"), [
    "variant",
    "size",
    "type",
    "name",
    "value",
    "label",
  ]);
});

test("multiline static list without trailing comma parses", () => {
  const collapsed = '[ "click" ]';
  const decl = declWith({ events: collapsed });
  assert.deepEqual(readStaticList(decl, "events"), ["click"]);
});

test("object entries contribute their name only", () => {
  const decl = declWith({ props: '[{ name: "text", reflect: false }, "variant"]' });
  assert.deepEqual(readStaticList(decl, "props"), ["text", "variant"]);
});

test("spread entries pull the list from the parent class", () => {
  const parent = declWith({ props: '["name", "value"]' });
  const child = declWith({ props: '[...FpParent.props, "rows"]' });
  const byClass = new Map([["FpParent", parent]]);
  assert.deepEqual(readStaticList(child, "props", byClass), ["name", "value", "rows"]);
});

test("non-string entries are ignored", () => {
  const decl = declWith({ props: '["variant", 3, true, null]' });
  assert.deepEqual(readStaticList(decl, "props"), ["variant"]);
});

test("odd defaults never throw", () => {
  const decl = declWith({ props: '["variant",,', events: "3" });
  assert.deepEqual(readStaticList(decl, "props"), ["variant"]);
  assert.deepEqual(readStaticList(decl, "events"), []);
});

test("missing static member yields no entries", () => {
  assert.deepEqual(readStaticList({ members: [] }, "props"), []);
  assert.deepEqual(readStaticList({}, "props"), []);
});

test("multiline trailing-comma statics map through the full analyzer pipeline", () => {
  const source = [
    "class FpIconButton extends HTMLElement {",
    '  static tagName = "fp-icon-button";',
    '  static events = ["click"];',
    "  static props = [",
    '    "variant",',
    '    "size",',
    '    "label",',
    '    "icon",',
    '    "caret",',
    '    "disabled",',
    '    "loading",',
    "  ];",
    '  static slots = ["default"];',
    "}",
    "",
    'customElements.define("fp-icon-button", FpIconButton);',
    "",
  ].join("\n");
  const module = ts.createSourceFile("src/icon-button.ts", source, ts.ScriptTarget.ES2015, true);
  const manifest = create({
    modules: [module],
    plugins: [fpStaticsPlugin()],
    context: { dev: false },
  });

  const decl = manifest.modules
    .flatMap((mod) => mod.declarations ?? [])
    .find((d) => d.kind === "class");
  assert.ok(decl, "class declaration missing from fixture manifest");
  assert.deepEqual(
    (decl.attributes ?? []).map((a) => a.name),
    ["variant", "size", "label", "icon", "caret", "disabled", "loading"],
  );
  assert.deepEqual(
    (decl.events ?? []).map((e) => e.name),
    ["click"],
  );
  assert.deepEqual(
    (decl.slots ?? []).map((s) => s.name),
    [""],
  );
});

test("string-named class fields lose their bracket syntax in member names", () => {
  const source = [
    "class FpIconEnd extends HTMLElement {",
    '  static tagName = "fp-icon-end";',
    '  ["icon-end"] = "";',
    '  render() { return this["icon-end"]; }',
    "}",
    "",
    'customElements.define("fp-icon-end", FpIconEnd);',
    "",
  ].join("\n");
  const module = ts.createSourceFile("src/icon-end.ts", source, ts.ScriptTarget.ES2015, true);
  const manifest = create({
    modules: [module],
    plugins: [fpStaticsPlugin()],
    context: { dev: false },
  });

  const decl = manifest.modules
    .flatMap((mod) => mod.declarations ?? [])
    .find((d) => d.kind === "class");
  assert.ok(decl, "class declaration missing from fixture manifest");
  const fieldNames = (decl.members ?? [])
    .filter((m) => m.kind === "field" && !m.static)
    .map((m) => m.name);
  assert.ok(fieldNames.includes("icon-end"), `expected plain icon-end, got ${fieldNames}`);
  assert.ok(!fieldNames.some((n) => n.startsWith("[")), "no bracket-wrapped member names");
});
