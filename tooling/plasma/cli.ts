#!/usr/bin/env node
import { createInterface } from "node:readline";
import { parseArgs, type ParseArgsConfig } from "node:util";
import { BUNDLED_REGISTRY_VERSION } from "./bundled-files.ts";
import { runAdd } from "./commands/add.ts";
import { runDiff } from "./commands/diff.ts";
import { runInit } from "./commands/init.ts";
import { runUpdate } from "./commands/update.ts";
import { runView } from "./commands/view.ts";
import { ADD_HELP, DIFF_HELP, INIT_HELP, TOP_HELP, UPDATE_HELP, VIEW_HELP } from "./help.ts";
import {
  closestMatch,
  colorEnabled,
  palette,
  present,
  reportFailure,
  usageError,
  type CliIO,
  type OutputMode,
} from "./output.ts";

const COMMANDS = ["init", "add", "view", "diff", "update"] as const;
type Command = (typeof COMMANDS)[number];

const HELP_TEXT: Record<Command, string> = {
  init: INIT_HELP,
  add: ADD_HELP,
  view: VIEW_HELP,
  diff: DIFF_HELP,
  update: UPDATE_HELP,
};

interface GlobalFlags {
  json: boolean;
  plain: boolean;
  quiet: boolean;
  noColor: boolean;
  noInput: boolean;
  registry?: string;
  timeout?: string;
}

function splitGlobals(raw: string[]): { globals: GlobalFlags; rest: string[] } {
  const globals: GlobalFlags = {
    json: false,
    plain: false,
    quiet: false,
    noColor: false,
    noInput: false,
  };
  const rest: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const arg = raw[i];
    if (arg === "--json") globals.json = true;
    else if (arg === "--plain") globals.plain = true;
    else if (arg === "-q" || arg === "--quiet") globals.quiet = true;
    else if (arg === "--no-color") globals.noColor = true;
    else if (arg === "--no-input") globals.noInput = true;
    else if (arg === "--registry" || arg === "--timeout") {
      const next = raw[i + 1];
      if (next === undefined || next.startsWith("-")) {
        throw usageError(
          `${arg} needs a value - for example ${arg} ${arg === "--registry" ? "./registry" : "120"}.`,
        );
      }
      if (arg === "--registry") globals.registry = next;
      else globals.timeout = next;
      i += 1;
    } else if (arg.startsWith("--registry=")) {
      globals.registry = arg.slice("--registry=".length);
    } else if (arg.startsWith("--timeout=")) {
      globals.timeout = arg.slice("--timeout=".length);
    } else {
      rest.push(arg);
    }
  }
  return { globals, rest };
}

type ParsedValues = Record<string, string | boolean | undefined>;

function parseCommandArgs<T extends ParsedValues>(
  command: Command,
  args: string[],
  options: ParseArgsConfig["options"],
): { values: T; positionals: string[] } {
  try {
    const parsed = parseArgs({ args, options, strict: true, allowPositionals: true });
    return { values: parsed.values as T, positionals: parsed.positionals };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw usageError(`${detail} - run "fp ${command} --help" to list flags.`);
  }
}

function outputMode(io: CliIO, globals: GlobalFlags): OutputMode {
  return {
    json: globals.json,
    plain: !globals.json && globals.plain,
    quiet: globals.quiet,
    color: colorEnabled(globals.noColor, io.env, io.stdoutIsTTY),
  };
}

function versionString(): string {
  return `fp ${BUNDLED_REGISTRY_VERSION}`;
}

function styleHeadings(help: string, color: boolean): string {
  const paint = palette(color);
  return help.replace(/^[A-Z][A-Za-z ]*:$/gm, (heading) => paint.bold(heading));
}

function unknownCommand(command: string): Error {
  const suggestion = closestMatch(command, COMMANDS);
  const hint = suggestion ? ` - did you mean "${suggestion}"?` : ".";
  return usageError(`unknown command "${command}"${hint} Run "fp help" to list commands.`);
}

function printHelp(io: CliIO, globals: GlobalFlags, target: string | undefined): number {
  const color = colorEnabled(globals.noColor, io.env, io.stdoutIsTTY);
  if (target === undefined || target.startsWith("-")) {
    io.out(`${styleHeadings(TOP_HELP, color)}\n`);
    return 0;
  }
  if ((COMMANDS as readonly string[]).includes(target)) {
    io.out(`${styleHeadings(HELP_TEXT[target as Command], color)}\n`);
    return 0;
  }
  throw unknownCommand(target);
}

export async function run(rawArgs: string[], io: CliIO): Promise<number> {
  try {
    return await dispatch(rawArgs, io);
  } catch (error) {
    const color = colorEnabled(rawArgs.includes("--no-color"), io.env, io.stderrIsTTY);
    return reportFailure(io, error, color);
  }
}

async function dispatch(rawArgs: string[], io: CliIO): Promise<number> {
  if (rawArgs.includes("--version")) {
    io.out(`${versionString()}\n`);
    return 0;
  }
  const isHelpFlag = (arg: string): boolean => arg === "-h" || arg === "--help";
  const { globals, rest } = splitGlobals(rawArgs.filter((arg) => !isHelpFlag(arg)));
  if (rawArgs.some(isHelpFlag)) {
    return printHelp(io, globals, rest[0] === "help" ? rest[1] : rest[0]);
  }
  const mode = outputMode(io, globals);
  if (rest.length === 0 || rest[0] === "help") return printHelp(io, globals, rest[1]);
  const command = rest[0];
  const commandArgs = rest.slice(1);
  if (!(COMMANDS as readonly string[]).includes(command)) {
    if (command.startsWith("-")) {
      throw usageError(`unknown flag "${command}" - run "fp --help" to list flags.`);
    }
    throw unknownCommand(command);
  }
  switch (command as Command) {
    case "init": {
      const { values } = parseCommandArgs<{
        registry?: string;
        components?: string;
        styles?: string;
        "no-styles"?: boolean;
        force?: boolean;
        "dry-run"?: boolean;
      }>(command as Command, commandArgs, {
        registry: { type: "string" },
        components: { type: "string" },
        styles: { type: "string" },
        "no-styles": { type: "boolean", default: false },
        force: { type: "boolean", short: "f", default: false },
        "dry-run": { type: "boolean", short: "n", default: false },
      });
      const outcome = await runInit(io, mode, {
        registry: values.registry ?? globals.registry,
        components: values.components,
        styles: values.styles,
        noStyles: values["no-styles"] ?? false,
        force: values.force ?? false,
        dryRun: values["dry-run"] ?? false,
        noInput: globals.noInput,
      });
      present(io, mode, outcome);
      return outcome.code;
    }
    case "add": {
      const { values, positionals } = parseCommandArgs<{
        registry?: string;
        standalone?: boolean;
        "no-install"?: boolean;
        timeout?: string;
        force?: boolean;
        "dry-run"?: boolean;
      }>(command as Command, commandArgs, {
        registry: { type: "string" },
        standalone: { type: "boolean", default: false },
        "no-install": { type: "boolean", default: false },
        timeout: { type: "string" },
        force: { type: "boolean", short: "f", default: false },
        "dry-run": { type: "boolean", short: "n", default: false },
      });
      const outcome = await runAdd(
        io,
        mode,
        {
          registry: values.registry ?? globals.registry,
          standalone: values.standalone ?? false,
          noInstall: values["no-install"] ?? false,
          timeout: values.timeout ?? globals.timeout,
          force: values.force ?? false,
          dryRun: values["dry-run"] ?? false,
          noInput: globals.noInput,
        },
        positionals,
      );
      present(io, mode, outcome);
      return outcome.code;
    }
    case "view": {
      const { values, positionals } = parseCommandArgs<{ registry?: string }>(
        command as Command,
        commandArgs,
        { registry: { type: "string" } },
      );
      const outcome = await runView(
        io,
        mode,
        {
          registry: values.registry ?? globals.registry,
        },
        positionals,
      );
      present(io, mode, outcome);
      return outcome.code;
    }
    case "diff": {
      const { values, positionals } = parseCommandArgs<{ registry?: string }>(
        command as Command,
        commandArgs,
        { registry: { type: "string" } },
      );
      const outcome = await runDiff(
        io,
        mode,
        {
          registry: values.registry ?? globals.registry,
        },
        positionals,
      );
      present(io, mode, outcome);
      return outcome.code;
    }
    case "update": {
      const { values, positionals } = parseCommandArgs<{
        registry?: string;
        "no-install"?: boolean;
        timeout?: string;
        force?: boolean;
        "dry-run"?: boolean;
      }>(command as Command, commandArgs, {
        registry: { type: "string" },
        "no-install": { type: "boolean", default: false },
        timeout: { type: "string" },
        force: { type: "boolean", short: "f", default: false },
        "dry-run": { type: "boolean", short: "n", default: false },
      });
      const outcome = await runUpdate(
        io,
        mode,
        {
          registry: values.registry ?? globals.registry,
          noInstall: values["no-install"] ?? false,
          timeout: values.timeout ?? globals.timeout,
          force: values.force ?? false,
          dryRun: values["dry-run"] ?? false,
        },
        positionals,
      );
      present(io, mode, outcome);
      return outcome.code;
    }
    default:
      throw unknownCommand(command);
  }
}

function ask(question: string): Promise<string | null> {
  return new Promise((resolveAnswer) => {
    const readline = createInterface({ input: process.stdin, output: process.stderr });
    let answer: string | null = null;
    readline.on("SIGINT", () => {
      process.stderr.write("\n");
      process.exit(130);
    });
    readline.once("close", () => resolveAnswer(answer));
    readline.question(question, (line) => {
      answer = line;
      readline.close();
    });
  });
}

function realIO(): CliIO {
  return {
    cwd: process.cwd(),
    env: process.env as Record<string, string | undefined>,
    stdinIsTTY: process.stdin.isTTY ?? false,
    stdoutIsTTY: process.stdout.isTTY ?? false,
    stderrIsTTY: process.stderr.isTTY ?? false,
    out: (text: string) => process.stdout.write(text),
    err: (text: string) => process.stderr.write(text),
    ask,
  };
}

if (import.meta.main) {
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
    process.exit(0);
  });
  process.exitCode = await run(process.argv.slice(2), realIO());
}
