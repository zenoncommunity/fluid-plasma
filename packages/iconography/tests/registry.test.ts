import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const { iconRegistry } = await import("../src/registry.ts");
const manifest = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
) as { dependencies?: Record<string, string> };
const subset = JSON.parse(
  await readFile(new URL("../icon-subset.json", import.meta.url), "utf8"),
) as {
  fallback: string;
  icons: string[];
  weights?: readonly string[];
  custom: { regular: Record<string, string>; color: Record<string, string> };
};
const shipped = [...subset.icons, ...Object.keys(subset.custom.regular)];

const allWeights = ["thin", "light", "regular", "bold", "fill", "duotone"] as const;
const configuredWeights = new Set<string>(subset.weights ?? allWeights);

test("registry covers the declared subset with a usable fallback", () => {
  for (const name of shipped) {
    const icon = iconRegistry[name];
    assert.ok(icon !== undefined, `${name} missing from generated registry`);
    assert.equal(icon.name, name);
    assert.ok(icon.paths.regular !== undefined, `${name} must ship a regular weight`);
  }
  assert.ok(subset.icons.includes(subset.fallback));
  assert.ok(iconRegistry[subset.fallback] !== undefined);
});

test("every generated weight carries at least one path", () => {
  for (const icon of Object.values(iconRegistry)) {
    for (const [weight, paths] of Object.entries(icon.paths)) {
      assert.ok(paths!.length > 0, `${icon.name}/${weight} has no paths`);
      for (const path of paths!) {
        assert.match(path.d, /^M/, `${icon.name}/${weight} path data must start with a moveto`);
      }
    }
  }
});

test("registry keys match the subset exactly — nothing stale, nothing missing", () => {
  const listed = new Set(shipped);
  const registryKeys = Object.keys(iconRegistry);
  assert.equal(
    registryKeys.length,
    listed.size,
    "registry size must equal the subset size (no duplicate or extra keys)",
  );
  for (const key of registryKeys) {
    assert.ok(
      listed.has(key),
      `"${key}" is in the generated registry but not in icon-subset.json — run npm run icons after editing the subset`,
    );
  }
});

test("src/icons modules match the subset exactly — no unlisted module survives", async () => {
  const modules = (await readdir(new URL("../src/icons/", import.meta.url))).filter((file) =>
    file.endsWith(".ts"),
  );
  const listed = new Set(shipped.map((name) => `${name}.ts`));
  assert.equal(
    modules.length,
    listed.size,
    "module count must equal the subset size (generator prunes stale modules)",
  );
  for (const file of modules) {
    assert.ok(
      listed.has(file),
      `src/icons/${file} is not listed in icon-subset.json — run npm run icons to prune it`,
    );
  }
});

test("generated weights stay within the configured weights and ship the default weight", () => {
  const defaultWeight = "regular";
  for (const icon of Object.values(iconRegistry)) {
    for (const weight of Object.keys(icon.paths)) {
      assert.ok(
        configuredWeights.has(weight),
        `${icon.name}/${weight} exceeds the weights configured in icon-subset.json`,
      );
    }
    assert.ok(
      icon.paths[defaultWeight] !== undefined,
      `${icon.name} must ship the ${defaultWeight} weight — fp-icon degrades every missing weight to it`,
    );
  }
});

test("duotone layering is preserved as numeric opacity", () => {
  for (const icon of Object.values(iconRegistry)) {
    const duotone = icon.paths.duotone;
    if (duotone === undefined) continue;
    assert.ok(duotone.length >= 2, `${icon.name} duotone must be layered`);
    assert.equal(duotone[0]!.opacity, 0.2);
  }
});

test("fp-icon stays zero-dependency at runtime", () => {
  assert.equal(manifest.dependencies, undefined);
});
