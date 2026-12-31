import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { BUNDLED_REGISTRY_VERSION } from "../bundled-files.ts";
import { bundledRegistryDir } from "../bundled.ts";
import { run } from "../cli.ts";
import type { Registry } from "../domain.ts";
import type { CliIO } from "../output.ts";
import { EXIT_OK } from "../output.ts";
import { resolveProjectRegistryDir } from "../plan.ts";
import { buildTargetIndex, posixResolve, rewriteConsumerImports } from "../rewrite.ts";

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(TESTS_DIR, "../../..");
const REGISTRY = join(REPO, "registry");

function scratchRoot(): string {
  const base = join("/tmp/opencode", "fp-tests");
  mkdirSync(base, { recursive: true });
  return mkdtempSync(join(base, "case-"));
}

interface Harness {
  io: CliIO;
  outText: () => string;
  errText: () => string;
}

function harness(
  cwd: string,
  options?: {
    stdinTTY?: boolean;
    stdoutTTY?: boolean;
    env?: Record<string, string | undefined>;
    answers?: string[];
  },
): Harness {
  let out = "";
  let err = "";
  const answers = [...(options?.answers ?? [])];
  const io: CliIO = {
    cwd,
    env: {
      TERM: "xterm",
      NO_COLOR: "1",
      PATH: process.env.PATH,
      ...options?.env,
    },
    stdinIsTTY: options?.stdinTTY ?? false,
    stdoutIsTTY: options?.stdoutTTY ?? false,
    stderrIsTTY: false,
    out: (text: string) => {
      out += text;
    },
    err: (text: string) => {
      err += text;
    },
    ask: async (question: string) => {
      err += `${question}\n`;
      return answers.shift() ?? null;
    },
  };
  return { io, outText: () => out, errText: () => err };
}

async function runCli(
  args: string[],
  cwd: string,
  options?: Parameters<typeof harness>[1],
): Promise<{ code: number; out: string; err: string }> {
  const capture = harness(cwd, options);
  const code = await run(args, capture.io);
  return { code, out: capture.outText(), err: capture.errText() };
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

async function initProject(
  dir: string,
  extra?: string[],
): Promise<{ code: number; out: string; err: string }> {
  return runCli(["init", "--registry", REGISTRY, ...(extra ?? [])], dir);
}

async function addButton(
  dir: string,
  extra?: string[],
): Promise<{ code: number; out: string; err: string }> {
  return runCli(["add", "--registry", REGISTRY, "--no-install", "button", ...(extra ?? [])], dir);
}

test("help routing prints to stdout and exits 0", async () => {
  const dir = scratchRoot();
  for (const args of [["--help"], ["-h"], ["help"], ["help", "add"], ["add", "--help"]]) {
    const result = await runCli(args, dir);
    assert.equal(result.code, 0, args.join(" "));
    assert.match(result.out, /\bfp\b/, args.join(" "));
    assert.equal(result.err, "", args.join(" "));
  }
});

test("bare run prints concise help and runs nothing", async () => {
  const dir = scratchRoot();
  const result = await runCli([], dir);
  assert.equal(result.code, 0);
  assert.match(result.out, /Usage/);
  assert.equal(existsSync(join(dir, "plasma.config.json")), false);
});

test("--version prints the version on stdout", async () => {
  const dir = scratchRoot();
  const result = await runCli(["--version"], dir);
  assert.equal(result.code, 0);
  assert.match(result.out, /^fp \S+/);
});

test("unknown command exits 2 with a suggestion", async () => {
  const dir = scratchRoot();
  const result = await runCli(["ad"], dir);
  assert.equal(result.code, 2);
  assert.equal(result.out, "");
  assert.match(result.err, /did you mean "add"/);
});

test("unknown flag exits 2 on stderr only", async () => {
  const dir = scratchRoot();
  const result = await runCli(["add", "--definitely-not-a-flag"], dir);
  assert.equal(result.code, 2);
  assert.equal(result.out, "");
  assert.match(result.err, /--definitely-not-a-flag/);
  assert.match(result.err, /fp add --help/);
});

test("init writes config, vendors styles, and records the lock", async () => {
  const dir = scratchRoot();
  const result = await initProject(dir);
  assert.equal(result.code, EXIT_OK, result.err);
  const config = readJson(join(dir, "plasma.config.json")) as {
    registry: string;
    aliases: { components: string; styles: string };
  };
  assert.equal(config.aliases.components, "src/components");
  assert.equal(config.aliases.styles, "src/styles");
  assert.ok(existsSync(join(dir, "src/styles/plasma/plasma.css")));
  assert.ok(existsSync(join(dir, "src/styles/plasma/fluid-tokens.css")));
  const lock = readJson(join(dir, "plasma.lock.json")) as {
    items: Record<string, { files: Record<string, string> }>;
  };
  assert.ok(lock.items.styles, "styles recorded in the lock");
  assert.match(result.out, /created/);
});

test("init refuses to clobber without --force", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  const second = await initProject(dir);
  assert.equal(second.code, 2);
  assert.match(second.err, /-f\/--force/);
  assert.equal((await runCli(["init", "--registry", REGISTRY, "-f"], dir)).code, 0);
});

test("init --dry-run never asks about overwriting edited styles", async () => {
  const dir = scratchRoot();
  const edited = join(dir, "src/styles/plasma/reset.css");
  mkdirSync(dirname(edited), { recursive: true });
  writeFileSync(edited, "body {}\n");
  const result = await initProject(dir, ["--dry-run", "--no-input"]);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /would update/);
  assert.equal(readFileSync(edited, "utf8"), "body {}\n");
});

test("init --no-styles writes config without vendoring", async () => {
  const dir = scratchRoot();
  const result = await initProject(dir, ["--no-styles"]);
  assert.equal(result.code, 0, result.err);
  assert.ok(existsSync(join(dir, "plasma.config.json")));
  assert.equal(existsSync(join(dir, "src/styles/plasma/plasma.css")), false);
  assert.match(result.out, /--no-styles/);
});

test("init --dry-run writes nothing", async () => {
  const dir = scratchRoot();
  const result = await initProject(dir, ["--dry-run"]);
  assert.equal(result.code, 0, result.err);
  assert.equal(existsSync(join(dir, "plasma.config.json")), false);
  assert.equal(existsSync(join(dir, "src")), false);
});

test("add vendors closure, writes lock, and reruns idempotently", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  const first = await addButton(dir);
  assert.equal(first.code, 0, first.err);
  assert.ok(existsSync(join(dir, "src/components/button.ts")));
  assert.ok(existsSync(join(dir, "src/components/runtime/cn.ts")));
  assert.ok(existsSync(join(dir, "src/components/icon/fp-icon.ts")));
  assert.match(first.out, /created/);
  const lock = readJson(join(dir, "plasma.lock.json")) as {
    items: Record<string, unknown>;
  };
  for (const name of ["button", "runtime", "icon"]) assert.ok(name in lock.items, name);
  const second = await addButton(dir);
  assert.equal(second.code, 0, second.err);
  assert.match(second.out, /skipped/);
  assert.doesNotMatch(second.out, /created \d*[1-9]/);
});

test("add --json and --plain emit machine-readable records", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  const first = await runCli(
    ["add", "--registry", REGISTRY, "--no-install", "--json", "button"],
    dir,
  );
  assert.equal(first.code, 0, first.err);
  const payload = JSON.parse(first.out) as {
    command: string;
    items: string[];
    files: { created: string[] };
  };
  assert.equal(payload.command, "add");
  assert.ok(payload.items.includes("button"));
  assert.ok(payload.files.created.includes("src/components/button.ts"));
  const second = await runCli(
    ["add", "--registry", REGISTRY, "--no-install", "--plain", "button"],
    dir,
  );
  assert.equal(second.code, 0);
  assert.ok(second.out.split("\n").some((line) => line === "skipped src/components/button.ts"));
});

test("add validates input before side effects", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  const noNames = await runCli(["add", "--registry", REGISTRY, "--no-install"], dir);
  assert.equal(noNames.code, 2);
  assert.match(noNames.err, /fp add/);
  const unknown = await runCli(["add", "--registry", REGISTRY, "--no-install", "nope"], dir);
  assert.equal(unknown.code, 3);
  assert.match(unknown.err, /unknown registry item/);
  const badRegistry = await runCli(
    ["add", "--registry", join(dir, "does-not-exist"), "--no-install", "button"],
    dir,
  );
  assert.equal(badRegistry.code, 3);
});

test("add overwrite prompts only on a TTY and otherwise needs --force", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  assert.equal((await addButton(dir)).code, 0);
  const target = join(dir, "src/components/button.ts");
  writeFileSync(target, "// local edit\n");
  const piped = await addButton(dir);
  assert.equal(piped.code, 2);
  assert.match(piped.err, /-f\/--force/);
  assert.equal(readFileSync(target, "utf8"), "// local edit\n");
  const declined = await runCli(["add", "--registry", REGISTRY, "--no-install", "button"], dir, {
    stdinTTY: true,
    answers: ["n"],
  });
  assert.equal(declined.code, 2);
  assert.equal(readFileSync(target, "utf8"), "// local edit\n");
  const accepted = await runCli(["add", "--registry", REGISTRY, "--no-install", "button"], dir, {
    stdinTTY: true,
    answers: ["y"],
  });
  assert.equal(accepted.code, 0, accepted.err);
  assert.doesNotMatch(readFileSync(target, "utf8"), /local edit/);
  writeFileSync(target, "// local edit again\n");
  const noInput = await runCli(
    ["add", "--registry", REGISTRY, "--no-install", "--no-input", "button"],
    dir,
    { stdinTTY: true },
  );
  assert.equal(noInput.code, 2);
  assert.match(noInput.err, /-f\/--force/);
  const forced = await runCli(["add", "--registry", REGISTRY, "--no-install", "-f", "button"], dir);
  assert.equal(forced.code, 0, forced.err);
  assert.match(forced.out, /updated 1/);
});

test("view lists items and shows details without writing", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  const list = await runCli(["view", "--registry", REGISTRY], dir);
  assert.equal(list.code, 0, list.err);
  assert.match(list.out, /button/);
  const before = existsSync(join(dir, "src/components/button.ts"));
  const detail = await runCli(["view", "--registry", REGISTRY, "--json", "button"], dir);
  assert.equal(detail.code, 0, detail.err);
  const payload = JSON.parse(detail.out) as { items: { name: string }[] };
  assert.equal(payload.items[0].name, "button");
  assert.equal(existsSync(join(dir, "src/components/button.ts")), before);
  const unknown = await runCli(["view", "--registry", REGISTRY, "nope"], dir);
  assert.equal(unknown.code, 3);
});

test("diff reports clean, then modified, and update re-vendors", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  assert.equal((await addButton(dir)).code, 0);
  const clean = await runCli(["diff", "--registry", REGISTRY, "button"], dir);
  assert.equal(clean.code, 0, clean.err);
  assert.match(clean.out, /No differences/);
  const target = join(dir, "src/components/button.ts");
  writeFileSync(target, `${readFileSync(target, "utf8")}\n// local tweak\n`);
  const changed = await runCli(["diff", "--registry", REGISTRY, "--json", "button"], dir);
  assert.equal(changed.code, 0, changed.err);
  const payload = JSON.parse(changed.out) as {
    files: { target: string; status: string }[];
  };
  assert.equal(payload.files.length, 1);
  assert.equal(payload.files[0].status, "modified");
  const patch = await runCli(["diff", "--registry", REGISTRY, "button"], dir);
  assert.match(patch.out, /^\+\/\/ local tweak$/m);
  const preview = await runCli(
    ["update", "--registry", REGISTRY, "--no-install", "-n", "button"],
    dir,
  );
  assert.equal(preview.code, 0, preview.err);
  assert.match(preview.out, /would update 1/);
  assert.match(readFileSync(target, "utf8"), /local tweak/);
  const updated = await runCli(["update", "--registry", REGISTRY, "--no-install", "button"], dir);
  assert.equal(updated.code, 0, updated.err);
  assert.doesNotMatch(readFileSync(target, "utf8"), /local tweak/);
  const cleanAgain = await runCli(["diff", "--registry", REGISTRY, "button"], dir);
  assert.equal(cleanAgain.code, 0);
  assert.match(cleanAgain.out, /No differences/);
});

test("add --standalone writes one file and skips the inlined runtime", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  const result = await runCli(
    ["add", "--registry", REGISTRY, "--no-install", "--standalone", "spinner"],
    dir,
  );
  assert.equal(result.code, 0, result.err);
  assert.ok(existsSync(join(dir, "src/components/spinner.standalone.ts")));
  assert.equal(existsSync(join(dir, "src/components/runtime/cn.ts")), false);
  const lock = readJson(join(dir, "plasma.lock.json")) as {
    items: Record<string, { standalone: boolean }>;
  };
  assert.equal(lock.items.spinner.standalone, true);
  const clean = await runCli(["diff", "--registry", REGISTRY, "spinner"], dir);
  assert.equal(clean.code, 0, clean.err);
  assert.match(clean.out, /No differences/);
  const noBundle = await runCli(
    ["add", "--registry", REGISTRY, "--no-install", "--standalone", "styles"],
    dir,
  );
  assert.equal(noBundle.code, 2);
});

test("tampered registry files fail with integrity exit 4", async () => {
  const dir = scratchRoot();
  const fake = join(scratchRoot(), "registry");
  mkdirSync(join(fake, "files"), { recursive: true });
  writeFileSync(join(fake, "files", "widget.ts"), "export const widget = 1;\n");
  writeFileSync(
    join(fake, "registry.json"),
    JSON.stringify({
      name: "fake",
      version: "0",
      schema: "./registry.schema.json",
      items: [
        {
          name: "widget",
          type: "component",
          description: "w",
          files: [
            { path: "files/widget.ts", target: "$components/widget.ts", integrity: "sha256-bogus" },
          ],
          registryDependencies: [],
          npmDependencies: {},
          css: [],
          tokens: [],
          cem: null,
          standalone: null,
        },
      ],
    }),
  );
  assert.equal((await runCli(["init", "--registry", fake], dir)).code, 0);
  const result = await runCli(["add", "--registry", fake, "--no-install", "widget"], dir);
  assert.equal(result.code, 4);
  assert.match(result.err, /integrity mismatch/);
  assert.equal(existsSync(join(dir, "src/components/widget.ts")), false);
});

test("fake registry with correct integrity vendors and installs", async () => {
  const dir = scratchRoot();
  const fake = join(scratchRoot(), "registry");
  mkdirSync(join(fake, "files"), { recursive: true });
  const source = "export const widget = 1;\n";
  writeFileSync(join(fake, "files", "widget.ts"), source);
  const integrity = `sha256-${createHash("sha256").update(source).digest("base64")}`;
  writeFileSync(
    join(fake, "registry.json"),
    JSON.stringify({
      name: "fake",
      version: "0",
      schema: "./registry.schema.json",
      items: [
        {
          name: "widget",
          type: "component",
          description: "w",
          files: [{ path: "files/widget.ts", target: "$components/widget.ts", integrity }],
          registryDependencies: [],
          npmDependencies: { "some-pkg": "1.2.3" },
          css: [],
          tokens: [],
          cem: null,
          standalone: null,
        },
      ],
    }),
  );
  assert.equal((await runCli(["init", "--registry", fake], dir)).code, 0);
  const skipped = await runCli(["add", "--registry", fake, "--no-install", "widget"], dir);
  assert.equal(skipped.code, 0, skipped.err);
  assert.ok(existsSync(join(dir, "src/components/widget.ts")));
  assert.match(skipped.out, /some-pkg/);
  const bin = join(scratchRoot(), "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "npm"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const previousPath = process.env.PATH;
  process.env.PATH = `${bin}:${previousPath ?? ""}`;
  try {
    const failed = await runCli(["add", "--registry", fake, "-f", "widget"], dir);
    assert.equal(failed.code, 5);
    assert.match(failed.err, /dependency install failed/);
  } finally {
    process.env.PATH = previousPath;
  }
});

test("registry precedence is flag over env over config", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  const bad = join(dir, "does-not-exist");
  const viaEnv = await runCli(["view", "button"], dir, { env: { PLASMA_REGISTRY: REGISTRY } });
  assert.equal(viaEnv.code, 0, viaEnv.err);
  const config = JSON.parse(readFileSync(join(dir, "plasma.config.json"), "utf8")) as Record<
    string,
    unknown
  >;
  writeFileSync(join(dir, "plasma.config.json"), JSON.stringify({ ...config, registry: bad }));
  const stillEnv = await runCli(["view", "button"], dir, { env: { PLASMA_REGISTRY: REGISTRY } });
  assert.equal(stillEnv.code, 0, stillEnv.err);
  const viaFlag = await runCli(["view", "--registry", REGISTRY, "button"], dir, {
    env: { PLASMA_REGISTRY: bad },
  });
  assert.equal(viaFlag.code, 0, viaFlag.err);
  const fallsToConfig = await runCli(["view", "button"], dir);
  assert.equal(fallsToConfig.code, 3);
});

test("piped output carries no color and quiet suppresses confirmations", async () => {
  const dir = scratchRoot();
  const help = await runCli(["--help"], dir, { env: { NO_COLOR: "", TERM: "xterm" } });
  assert.equal(help.code, 0);
  assert.equal(help.out.includes("\u001b"), false);
  assert.equal((await initProject(dir)).code, 0);
  const quiet = await runCli(["add", "--registry", REGISTRY, "--no-install", "-q", "button"], dir);
  assert.equal(quiet.code, 0, quiet.err);
  assert.equal(quiet.out, "");
});

test("exit codes are documented in --help", async () => {
  const dir = scratchRoot();
  const top = await runCli(["--help"], dir);
  assert.match(top.out, /0\s+success/);
  assert.match(top.out, /5\s+dependency-install failure/);
  for (const command of ["init", "add", "view", "diff", "update"]) {
    const result = await runCli(["help", command], dir);
    assert.equal(result.code, 0);
    assert.match(result.out, /Exit codes/, command);
  }
});

test("update refuses unknown items and handles an empty lock", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir, ["--no-styles"])).code, 0);
  const empty = await runCli(["update", "--registry", REGISTRY], dir);
  assert.equal(empty.code, 0);
  assert.match(empty.out, /Nothing copied/);
  const unknown = await runCli(["update", "--registry", REGISTRY, "button"], dir);
  assert.equal(unknown.code, 2);
  assert.match(unknown.err, /not been added/);
});

test("init defaults to the bundled registry without repo paths", async () => {
  const dir = scratchRoot();
  const home = join(scratchRoot(), "home");
  mkdirSync(home, { recursive: true });
  const result = await runCli(["init"], dir, { env: { HOME: home } });
  assert.equal(result.code, 0, result.err);
  const config = readJson(join(dir, "plasma.config.json")) as { registry: string };
  assert.equal(config.registry, "bundled");
  assert.ok(existsSync(join(dir, "src/styles/plasma/plasma.css")));
  const cached = join(home, ".cache", "plasma", `registry-${BUNDLED_REGISTRY_VERSION}`);
  assert.ok(existsSync(join(cached, "registry.json")));
  assert.doesNotMatch(
    JSON.stringify(config),
    new RegExp(REPO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  );
});

test("bundled snapshot matches the repo registry byte for byte", () => {
  const home = join(scratchRoot(), "home");
  mkdirSync(home, { recursive: true });
  const env = { HOME: home };
  const dir = bundledRegistryDir(env);
  assert.equal(dir, join(home, ".cache", "plasma", `registry-${BUNDLED_REGISTRY_VERSION}`));
  for (const rel of [
    "registry.json",
    "registry.schema.json",
    "files/components/button.ts",
    "standalone/button.ts",
    "manifests/components.json",
    "files/styles/plasma.css",
  ]) {
    assert.equal(
      readFileSync(join(dir, rel), "utf8"),
      readFileSync(join(REGISTRY, rel), "utf8"),
      rel,
    );
  }
  assert.equal(bundledRegistryDir(env), dir);
  const config = {
    registry: "bundled",
    aliases: { components: "src/components", styles: "src/styles" },
  };
  assert.equal(resolveProjectRegistryDir(undefined, env, undefined), dir);
  assert.equal(resolveProjectRegistryDir(undefined, env, config), dir);
  assert.equal(resolveProjectRegistryDir("bundled", env, undefined), dir);
  assert.equal(
    resolveProjectRegistryDir(undefined, { ...env, PLASMA_REGISTRY: "bundled" }, undefined),
    dir,
  );
  assert.equal(resolveProjectRegistryDir(REGISTRY, env, config), REGISTRY);
});

test("a cache written from other content is refreshed", () => {
  const xdg = join(scratchRoot(), "xdg");
  const env = { XDG_CACHE_HOME: xdg };
  const dir = bundledRegistryDir(env);
  writeFileSync(join(dir, "registry.json"), "{}\n");
  const marker = join(dir, ".plasma-bundle.json");
  const stamped = readJson(marker) as { version: string };
  writeFileSync(marker, JSON.stringify({ ...stamped, hash: "stale" }));
  bundledRegistryDir(env);
  assert.equal(
    readFileSync(join(dir, "registry.json"), "utf8"),
    readFileSync(join(REGISTRY, "registry.json"), "utf8"),
  );
});

test("XDG_CACHE_HOME relocates the bundled cache", () => {
  const xdg = join(scratchRoot(), "xdg");
  mkdirSync(xdg, { recursive: true });
  const dir = bundledRegistryDir({ XDG_CACHE_HOME: xdg });
  assert.equal(dir, join(xdg, "plasma", `registry-${BUNDLED_REGISTRY_VERSION}`));
  assert.ok(existsSync(join(dir, "registry.json")));
});

test("--version reports the embedded registry version", async () => {
  const dir = scratchRoot();
  const result = await runCli(["--version"], dir);
  assert.equal(result.code, 0);
  assert.equal(result.out.trim(), `fp ${BUNDLED_REGISTRY_VERSION}`);
});

test("relative imports are rewritten to the alias layout", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  assert.equal((await addButton(dir)).code, 0);
  const button = readFileSync(join(dir, "src/components/button.ts"), "utf8");
  assert.match(button, /from "\.\/runtime\/fp-base\.ts"/);
  assert.doesNotMatch(button, /\.\.\/runtime\//);
  const icon = readFileSync(join(dir, "src/components/icon/icons/x.ts"), "utf8");
  assert.match(icon, /from "\.\.\/fp-icon\.ts"/);
  const clean = await runCli(["diff", "--registry", REGISTRY, "button"], dir);
  assert.equal(clean.code, 0, clean.err);
  assert.match(clean.out, /No differences/);
});

test("rewriteConsumerImports handles quotes, guards, and custom aliases", () => {
  const registry = {
    name: "t",
    version: "0",
    schema: "s",
    items: [
      {
        name: "button",
        type: "component",
        description: "",
        files: [
          { path: "files/components/button.ts", target: "$components/button.ts", integrity: "x" },
        ],
        registryDependencies: ["runtime"],
        npmDependencies: {},
        css: [],
        tokens: [],
        cem: null,
        standalone: null,
      },
      {
        name: "runtime",
        type: "runtime",
        description: "",
        files: [
          {
            path: "files/runtime/fp-base.ts",
            target: "$components/runtime/fp-base.ts",
            integrity: "x",
          },
        ],
        registryDependencies: [],
        npmDependencies: {},
        css: [],
        tokens: [],
        cem: null,
        standalone: null,
      },
    ],
  } as unknown as Registry;
  const config = { registry: "bundled", aliases: { components: "src/ui", styles: "src/css" } };
  const targets = buildTargetIndex(registry, config);
  const out = rewriteConsumerImports(
    'import { FpBase } from "../runtime/fp-base.ts";\nimport x from \'../runtime/fp-base.ts\';\n@import "./other.css";\nimport { y } from "./missing.ts";',
    "files/components/button.ts",
    "src/ui/button.ts",
    targets,
  );
  assert.match(out, /from "\.\/runtime\/fp-base\.ts"/);
  assert.match(out, /from '\.\/runtime\/fp-base\.ts'/);
  assert.match(out, /@import "\.\/other\.css"/);
  assert.match(out, /from "\.\/missing\.ts"/);
});

test("init never stores a machine-specific absolute registry path", async () => {
  const dir = scratchRoot();
  const byFlag = await runCli(["init", "--no-styles", "--registry", REGISTRY], dir);
  assert.equal(byFlag.code, 0, byFlag.err);
  const config = readJson(join(dir, "plasma.config.json")) as { registry: string };
  assert.equal(config.registry, "bundled");
  assert.match(byFlag.out, /--registry.*was not saved/);

  const dir2 = scratchRoot();
  const byEnv = await runCli(["init", "--no-styles"], dir2, {
    env: { PLASMA_REGISTRY: REGISTRY },
  });
  assert.equal(byEnv.code, 0, byEnv.err);
  const config2 = readJson(join(dir2, "plasma.config.json")) as { registry: string };
  assert.equal(config2.registry, "bundled");
  assert.match(byEnv.out, /PLASMA_REGISTRY.*was not saved/);
});

test("init stores a relative path when the registry is inside, near, or in the same repo", async () => {
  const dir = scratchRoot();
  const inside = join(dir, "vendor/registry");
  cpSync(REGISTRY, inside, { recursive: true });
  const initInside = await runCli(["init", "--no-styles", "--registry", inside], dir);
  assert.equal(initInside.code, 0, initInside.err);
  const configInside = readJson(join(dir, "plasma.config.json")) as { registry: string };
  assert.equal(configInside.registry, "./vendor/registry");
  assert.doesNotMatch(initInside.out, /was not saved/);
  const viewInside = await runCli(["view", "button"], dir);
  assert.equal(viewInside.code, 0, viewInside.err);

  const ws = scratchRoot();
  const sibling = join(ws, "shared-registry");
  const app = join(ws, "app");
  mkdirSync(app, { recursive: true });
  cpSync(REGISTRY, sibling, { recursive: true });
  const initSibling = await runCli(
    ["init", "--no-styles", "--registry", "../shared-registry"],
    app,
  );
  assert.equal(initSibling.code, 0, initSibling.err);
  const configSibling = readJson(join(app, "plasma.config.json")) as { registry: string };
  assert.equal(configSibling.registry, "../shared-registry");
  const viewSibling = await runCli(["view", "button"], app);
  assert.equal(viewSibling.code, 0, viewSibling.err);

  const monorepo = scratchRoot();
  mkdirSync(join(monorepo, ".git"), { recursive: true });
  const monoReg = join(monorepo, "registry");
  const monoApp = join(monorepo, "apps/web");
  mkdirSync(monoApp, { recursive: true });
  cpSync(REGISTRY, monoReg, { recursive: true });
  const initMono = await runCli(["init", "--no-styles", "--registry", monoReg], monoApp);
  assert.equal(initMono.code, 0, initMono.err);
  const configMono = readJson(join(monoApp, "plasma.config.json")) as { registry: string };
  assert.equal(configMono.registry, "../../registry");
});

test("add button omits highlight and prismjs while add code includes them", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  const button = await addButton(dir);
  assert.equal(button.code, 0, button.err);
  assert.equal(existsSync(join(dir, "src/components/runtime/highlight.ts")), false);
  assert.equal(existsSync(join(dir, "src/components/runtime/prismjs.d.ts")), false);
  assert.doesNotMatch(button.out, /prismjs/);
  const lockAfterButton = readJson(join(dir, "plasma.lock.json")) as {
    items: Record<string, unknown>;
  };
  assert.equal("highlight" in lockAfterButton.items, false);

  const code = await runCli(["add", "--registry", REGISTRY, "--no-install", "code"], dir);
  assert.equal(code.code, 0, code.err);
  assert.ok(existsSync(join(dir, "src/components/runtime/highlight.ts")));
  assert.ok(existsSync(join(dir, "src/components/runtime/prismjs.d.ts")));
  assert.match(code.out, /prismjs/);
  const lockAfterCode = readJson(join(dir, "plasma.lock.json")) as {
    items: Record<string, unknown>;
  };
  assert.ok("highlight" in lockAfterCode.items);
});

test("diff and update handle projects installed with the old runtime layout", async () => {
  const buttonDir = scratchRoot();
  assert.equal((await initProject(buttonDir)).code, 0);
  assert.equal((await addButton(buttonDir)).code, 0);
  const highlightSrc = readFileSync(join(REGISTRY, "files/runtime/highlight.ts"), "utf8");
  const prismDts = readFileSync(join(REGISTRY, "files/runtime/prismjs.d.ts"), "utf8");
  writeFileSync(join(buttonDir, "src/components/runtime/highlight.ts"), highlightSrc);
  writeFileSync(join(buttonDir, "src/components/runtime/prismjs.d.ts"), prismDts);
  const buttonLockPath = join(buttonDir, "plasma.lock.json");
  const buttonLock = readJson(buttonLockPath) as {
    version: number;
    registryName: string;
    registryVersion: string;
    items: Record<string, { standalone: boolean; files: Record<string, string> }>;
  };
  buttonLock.items.runtime.files["src/components/runtime/highlight.ts"] = "sha256-old";
  buttonLock.items.runtime.files["src/components/runtime/prismjs.d.ts"] = "sha256-old";
  writeFileSync(buttonLockPath, JSON.stringify(buttonLock, null, 2));

  const buttonDiff = await runCli(["diff", "--registry", REGISTRY], buttonDir);
  assert.equal(buttonDiff.code, 0, buttonDiff.err);
  assert.match(buttonDiff.out, /No differences/);
  const buttonUpdate = await runCli(["update", "--registry", REGISTRY, "--no-install"], buttonDir);
  assert.equal(buttonUpdate.code, 0, buttonUpdate.err);
  assert.doesNotMatch(buttonUpdate.out, /install .*prismjs/);
  const updatedButtonLock = readJson(buttonLockPath) as {
    items: Record<string, { files: Record<string, string> }>;
  };
  assert.equal("highlight" in updatedButtonLock.items, false);
  assert.equal(
    "src/components/runtime/highlight.ts" in updatedButtonLock.items.runtime.files,
    false,
  );

  const codeDir = scratchRoot();
  assert.equal((await initProject(codeDir)).code, 0);
  assert.equal(
    (await runCli(["add", "--registry", REGISTRY, "--no-install", "code"], codeDir)).code,
    0,
  );
  const codeLockPath = join(codeDir, "plasma.lock.json");
  const codeLock = readJson(codeLockPath) as {
    version: number;
    registryName: string;
    registryVersion: string;
    items: Record<string, { standalone: boolean; files: Record<string, string> }>;
  };
  const oldHighlightFiles = codeLock.items.highlight.files;
  delete codeLock.items.highlight;
  Object.assign(codeLock.items.runtime.files, oldHighlightFiles);
  writeFileSync(codeLockPath, JSON.stringify(codeLock, null, 2));

  const highlightTarget = join(codeDir, "src/components/runtime/highlight.ts");
  writeFileSync(
    highlightTarget,
    `${readFileSync(highlightTarget, "utf8")}\nexport const tweak = 1;\n`,
  );
  const codeDiff = await runCli(["diff", "--registry", REGISTRY, "code"], codeDir);
  assert.equal(codeDiff.code, 0, codeDiff.err);
  assert.match(codeDiff.out, /src\/components\/runtime\/highlight\.ts/);
  const codeUpdate = await runCli(["update", "--registry", REGISTRY, "--no-install"], codeDir);
  assert.equal(codeUpdate.code, 0, codeUpdate.err);
  assert.doesNotMatch(readFileSync(highlightTarget, "utf8"), /tweak/);
  assert.match(codeUpdate.out, /prismjs/);
  const updatedCodeLock = readJson(codeLockPath) as {
    items: Record<string, unknown>;
  };
  assert.ok("highlight" in updatedCodeLock.items);
});

test("update reports files and packages it leaves behind", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  assert.equal((await addButton(dir)).code, 0);
  const lockPath = join(dir, "plasma.lock.json");
  const lock = readJson(lockPath) as {
    items: Record<string, { files: Record<string, string>; npmDependencies: string[] }>;
  };
  const gone = "src/components/runtime/gone.ts";
  writeFileSync(join(dir, gone), "export {};\n");
  lock.items.runtime!.files[gone] = "sha256-old";
  lock.items.runtime!.npmDependencies.push("prismjs");
  const before = `${JSON.stringify(lock, null, 2)}\n`;
  writeFileSync(lockPath, before);
  const update = ["update", "--registry", REGISTRY, "--no-install"];

  const preview = await runCli([...update, "--dry-run"], dir);
  assert.equal(preview.code, 0, preview.err);
  assert.match(preview.out, /safe to delete if nothing imports them:\n {4}\S+gone\.ts/);
  assert.match(preview.out, /prismjs would no longer be needed by Fluid Plasma/);
  const json = await runCli([...update, "--dry-run", "--json"], dir);
  const parsed = JSON.parse(json.out) as {
    files: { orphaned: string[] };
    unneededDependencies: string[];
  };
  assert.deepEqual(parsed.files.orphaned, [gone]);
  assert.deepEqual(parsed.unneededDependencies, ["prismjs"]);
  assert.equal(readFileSync(lockPath, "utf8"), before);

  const plain = await runCli([...update, "--plain"], dir);
  assert.equal(plain.code, 0, plain.err);
  assert.match(plain.out, new RegExp(`^orphaned ${gone}$`, "m"));
  assert.match(plain.out, /^unneeded prismjs$/m);
  assert.ok(existsSync(join(dir, gone)));
  const again = await runCli([...update, "--plain"], dir);
  assert.doesNotMatch(again.out, /^(orphaned|unneeded) /m);
});

test("update keeps the icon notice of a standalone install", async () => {
  const dir = scratchRoot();
  assert.equal((await initProject(dir)).code, 0);
  assert.equal(
    (
      await runCli(
        ["add", "--registry", REGISTRY, "--no-install", "--standalone", "copy-text"],
        dir,
      )
    ).code,
    0,
  );
  const notice = "src/components/icon/NOTICE";
  assert.ok(existsSync(join(dir, notice)));
  const result = await runCli(["update", "--registry", REGISTRY, "--no-install", "--plain"], dir);
  assert.equal(result.code, 0, result.err);
  assert.doesNotMatch(result.out, /^orphaned /m);
  const lock = readJson(join(dir, "plasma.lock.json")) as {
    items: Record<string, { files: Record<string, string> }>;
  };
  assert.ok(notice in lock.items["copy-text"]!.files);
});

test("every relative import of a registry item is covered by its dependencies", () => {
  const registry = readJson(join(REGISTRY, "registry.json")) as Registry;
  const owner = new Map(
    registry.items.flatMap((item) => item.files.map((file) => [file.path, item.name] as const)),
  );
  const byName = new Map(registry.items.map((item) => [item.name, item]));
  const closureOf = (name: string, seen = new Set<string>()): Set<string> => {
    if (seen.has(name)) return seen;
    seen.add(name);
    for (const next of byName.get(name)!.registryDependencies) closureOf(next, seen);
    return seen;
  };
  const missing: string[] = [];
  for (const item of registry.items) {
    const closure = closureOf(item.name);
    for (const file of item.files) {
      if (file.target === null || !file.path.endsWith(".ts")) continue;
      const source = readFileSync(join(REGISTRY, file.path), "utf8");
      for (const match of source.matchAll(/(?:from\s+|import\(\s*|^import\s+)"(\.[^"]*)"/gm)) {
        const needed = owner.get(posixResolve(file.path, match[1]!));
        if (needed === undefined || !closure.has(needed)) {
          missing.push(`${item.name}: ${file.path} imports ${match[1]}`);
        }
      }
    }
  }
  assert.deepEqual(missing, []);
});

test("standalone bundles typecheck with no registry siblings beside them", () => {
  const cache = join(REPO, "node_modules/.cache/fp-tests");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, "standalone-"));
  try {
    const registry = readJson(join(REGISTRY, "registry.json")) as Registry;
    const bundles = registry.items.flatMap((item) => {
      if (item.standalone === null) return [];
      const target = join(dir, `${item.name}.standalone.ts`);
      cpSync(join(REGISTRY, item.standalone), target);
      return [target];
    });
    assert.ok(bundles.length > 0);
    const result = spawnSync(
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
        "--skipLibCheck",
        "--allowImportingTsExtensions",
        join(REPO, "packages/components/src/runtime/prismjs.d.ts"),
        ...bundles,
      ],
      { cwd: REPO, encoding: "utf8" },
    );
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
