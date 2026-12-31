import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildStandalone, type SourceModule } from "../standalone.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const motionDir = join(root, "packages/components/src/runtime/motion");
const controllers = [
  "blob-spinner",
  "card-stack",
  "drop-popover",
  "liquid-button",
  "liquid-drops",
  "liquid-neck",
];

function load(path: string): SourceModule {
  return { path, source: readFileSync(join(motionDir, path), "utf8") };
}

test("registry: the runtime item carries every motion module", () => {
  const registry = JSON.parse(readFileSync(join(root, "registry/registry.json"), "utf8")) as {
    items: { name: string; files: { path: string; target: string }[] }[];
  };
  const runtime = registry.items.find((item) => item.name === "runtime");
  assert.ok(runtime, "runtime item missing");
  for (const name of readdirSync(motionDir)) {
    const targets: string[] = runtime.files
      .filter((entry) => entry.path === `files/runtime/motion/${name}`)
      .map((entry) => entry.target);
    assert.deepEqual(targets, [`$components/runtime/motion/${name}`], `${name} in the registry`);
  }
});

test("registry: every motion controller inlines to one file that typechecks", () => {
  const scratch = mkdtempSync(join(tmpdir(), "fp-motion-"));
  try {
    const bundle = (entry: SourceModule): string =>
      buildStandalone(entry, (from, specifier) => load(posix.join(posix.dirname(from), specifier)))
        .source;
    const all: SourceModule = {
      path: "all.ts",
      source: controllers
        .map((name) => {
          const exported = load(`${name}.ts`).source.match(/export function (mount\w+)/);
          assert.ok(exported, `${name} exports no mount function`);
          return `import { ${exported[1]} } from "./${name}.ts";`;
        })
        .join("\n"),
    };
    const outputs = [...controllers.map((name) => load(`${name}.ts`)), all].map((entry) => {
      const target = join(scratch, entry.path);
      writeFileSync(target, bundle(entry));
      return target;
    });
    for (const output of outputs) {
      const tsc = spawnSync(
        "bunx",
        [
          "tsc",
          "--noEmit",
          "--strict",
          "--target",
          "esnext",
          "--module",
          "esnext",
          "--moduleResolution",
          "bundler",
          "--lib",
          "dom,dom.iterable,esnext",
          "--ignoreConfig",
          output,
        ],
        { cwd: root, encoding: "utf8" },
      );
      assert.equal(tsc.status, 0, `${output}\n${tsc.stdout}${tsc.stderr}`);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
