import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

interface NameEntry {
  name: string;
}

interface Member {
  kind: string;
  name: string;
  static?: boolean;
  privacy?: string;
  type?: { text: string };
}

interface ClassDeclaration {
  kind: string;
  name: string;
  tagName?: string;
  customElement?: boolean;
  attributes?: NameEntry[];
  events?: NameEntry[];
  slots?: NameEntry[];
  members?: Member[];
}

interface Module {
  path: string;
  declarations: ClassDeclaration[];
  exports?: { kind: string; name: string; declaration?: { name: string; module: string } }[];
}

interface Manifest {
  schemaVersion: string;
  modules: Module[];
}

const manifest = JSON.parse(
  await readFile(new URL("../custom-elements.json", import.meta.url), "utf8"),
) as Manifest;

function element(tagName: string): { decl: ClassDeclaration; mod: Module } {
  for (const mod of manifest.modules) {
    const decl = mod.declarations.find((d) => d.tagName === tagName);
    if (decl) return { decl, mod };
  }
  throw new Error(`<${tagName}> missing from custom-elements.json — run npm run cem`);
}

function publicProperties(decl: ClassDeclaration): Map<string, string> {
  const properties = new Map<string, string>();
  for (const member of decl.members ?? []) {
    if (member.kind !== "field") continue;
    if (member.static) continue;
    if (member.privacy) continue;
    if (!member.type?.text) continue;
    properties.set(member.name, member.type.text);
  }
  return properties;
}

test("manifest declares schema 1.0.0 with fp-icon as its element", () => {
  assert.equal(manifest.schemaVersion, "1.0.0");
  const tags = manifest.modules
    .flatMap((mod) => mod.declarations)
    .filter((decl) => decl.tagName)
    .map((decl) => decl.tagName);
  assert.deepEqual(tags, ["fp-icon"]);
});

test("fp-icon surfaces observedAttributes as manifest attributes", () => {
  const { decl } = element("fp-icon");
  assert.equal(decl.customElement, true);
  assert.deepEqual(
    (decl.attributes ?? []).map((a) => a.name),
    ["name", "weight", "size", "mirror", "label"],
  );
});

test("fp-icon documents its public properties with types", () => {
  const { decl } = element("fp-icon");
  assert.deepEqual(
    publicProperties(decl),
    new Map([
      ["name", "string | null"],
      ["weight", "string | null"],
      ["size", "string | null"],
      ["mirror", "boolean"],
    ]),
  );
});

test("fp-icon pins its event and slot surfaces as intentionally empty", () => {
  const { decl } = element("fp-icon");
  assert.deepEqual(
    (decl.events ?? []).map((e) => e.name),
    [],
  );
  assert.deepEqual(
    (decl.slots ?? []).map((s) => s.name),
    [],
  );
});

test("fp-icon module ships a matching custom-element-definition export", () => {
  const { mod } = element("fp-icon");
  const definitions = (mod.exports ?? []).filter((e) => e.kind === "custom-element-definition");
  assert.deepEqual(
    definitions.map((d) => d.name),
    ["fp-icon"],
  );
  assert.equal(definitions[0]?.declaration?.name, "FpIcon");
});

test("package manifest exports the CEM file for docs consumption", async () => {
  const packageJson = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  ) as {
    customElements?: string;
    exports?: Record<string, string>;
  };
  assert.equal(packageJson.customElements, "./custom-elements.json");
  assert.equal(packageJson.exports?.["./custom-elements.json"], "./custom-elements.json");
});

test("generated icon path data stays out of the manifest", async () => {
  const raw = await readFile(new URL("../custom-elements.json", import.meta.url), "utf8");
  assert.equal(raw.includes("M229.66"), false);
  assert.deepEqual(
    manifest.modules.map((mod) => mod.path),
    ["src/all.ts", "src/fp-icon.ts", "src/registry.ts"],
  );
});
