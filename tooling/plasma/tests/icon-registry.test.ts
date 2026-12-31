import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const componentsDir = join(root, "packages/components/src/components");
const CREATES_ICON =
  /<fp-icon[\s>/]|createElement\("fp-icon"\)|\bensureGlyph\(|\bensureDismiss\(|runtime\/label-info/;

const registry = JSON.parse(readFileSync(join(root, "registry/registry.json"), "utf8")) as {
  items: { name: string; registryDependencies: string[] }[];
};

const creators = readdirSync(componentsDir)
  .filter((file) => file.endsWith(".ts"))
  .filter((file) => CREATES_ICON.test(readFileSync(join(componentsDir, file), "utf8")))
  .map((file) => file.replace(/\.ts$/, ""));

test("registry: the scan sees components that create fp-icon through helpers", () => {
  for (const name of ["banner", "freshness-line", "progress-steps", "stat-tile"]) {
    assert.ok(creators.includes(name), `${name} not seen`);
  }
});

for (const name of creators) {
  test(`registry: ${name} depends on icon`, () => {
    const item = registry.items.find((entry) => entry.name === name);
    assert.ok(item, `${name} missing from the registry`);
    assert.ok(item.registryDependencies.includes("icon"), `${name} lacks the icon dependency`);
  });
}
