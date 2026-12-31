import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

test("the emitted bin runs on plain Node through a symlink", (context) => {
  const work = mkdtempSync(join(tmpdir(), "fp-bin-"));
  context.after(() => rmSync(work, { recursive: true, force: true }));
  const build = spawnSync(
    process.execPath,
    [
      join(REPO, "node_modules/@typescript/native/bin/tsc"),
      "-p",
      join(REPO, "tooling/plasma/tsconfig.build.json"),
      "--outDir",
      join(work, "dist"),
    ],
    { encoding: "utf8" },
  );
  assert.equal(build.status, 0, `${build.stdout}${build.stderr}`);
  writeFileSync(join(work, "package.json"), '{ "type": "module" }\n');
  const entry = join(work, "dist/cli.js");
  assert.match(readFileSync(entry, "utf8"), /^#!\/usr\/bin\/env node\n/);
  const link = join(work, "fp");
  symlinkSync(entry, link);
  const env = { PATH: process.env.PATH, HOME: work };
  for (const args of [["--help"], ["--version"], ["view"], ["init", "--dry-run"]]) {
    const result = spawnSync(process.execPath, [link, ...args], {
      cwd: work,
      env,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, `${args.join(" ")}: ${result.stderr}`);
    assert.equal(result.stderr, "", args.join(" "));
    assert.notEqual(result.stdout, "", args.join(" "));
  }
});
