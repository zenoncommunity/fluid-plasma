export const EXIT_OK = 0;
export const EXIT_UNEXPECTED = 1;
export const EXIT_USAGE = 2;
export const EXIT_REGISTRY = 3;
export const EXIT_INTEGRITY = 4;
export const EXIT_INSTALL = 5;

export interface CliIO {
  cwd: string;
  env: Record<string, string | undefined>;
  stdinIsTTY: boolean;
  stdoutIsTTY: boolean;
  stderrIsTTY: boolean;
  out: (text: string) => void;
  err: (text: string) => void;
  ask: (question: string) => Promise<string | null>;
}

export interface OutputMode {
  json: boolean;
  plain: boolean;
  quiet: boolean;
  color: boolean;
}

export interface Palette {
  bold: (text: string) => string;
  green: (text: string) => string;
  red: (text: string) => string;
  yellow: (text: string) => string;
  dim: (text: string) => string;
}

export class CliError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.name = "CliError";
    this.code = code;
  }
}

export function usageError(message: string): CliError {
  return new CliError(EXIT_USAGE, message);
}

export function registryError(message: string): CliError {
  return new CliError(EXIT_REGISTRY, message);
}

export function integrityError(message: string): CliError {
  return new CliError(EXIT_INTEGRITY, message);
}

export function installError(message: string): CliError {
  return new CliError(EXIT_INSTALL, message);
}

export function palette(enabled: boolean): Palette {
  const wrap =
    (code: string) =>
    (text: string): string =>
      enabled ? `\u001b[${code}m${text}\u001b[0m` : text;
  return {
    bold: wrap("1"),
    green: wrap("32"),
    red: wrap("31"),
    yellow: wrap("33"),
    dim: wrap("2"),
  };
}

export function colorEnabled(
  noColorFlag: boolean,
  env: Record<string, string | undefined>,
  stdoutIsTTY: boolean,
): boolean {
  if (noColorFlag) return false;
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return false;
  if (env.TERM === "dumb") return false;
  const forced = env.FORCE_COLOR;
  if (forced !== undefined && forced !== "" && forced !== "0") return true;
  return stdoutIsTTY;
}

export function wantsInput(io: CliIO, noInputFlag: boolean): boolean {
  if (noInputFlag) return false;
  const envValue = io.env.PLASMA_NO_INPUT;
  if (envValue === "1" || envValue === "true") return false;
  return io.stdinIsTTY;
}

export function fileLines(label: string, files: string[]): string {
  if (files.length === 0) return "";
  return `  ${label} ${files.length} file(s):\n${files.map((file) => `    ${file}`).join("\n")}`;
}

export interface CommandOutcome {
  code: number;
  human: string;
  notes: string;
  json: unknown;
  plain: string[];
}

export function okOutcome(
  human: string,
  json: unknown,
  plain: string[],
  notes = "",
): CommandOutcome {
  return { code: EXIT_OK, human, notes, json, plain };
}

export function present(io: CliIO, mode: OutputMode, outcome: CommandOutcome): void {
  if (mode.json) {
    io.out(`${JSON.stringify(outcome.json, null, 2)}\n`);
  } else if (mode.plain) {
    for (const line of outcome.plain) io.out(`${line}\n`);
  } else if (outcome.human !== "" && !mode.quiet) {
    io.out(outcome.human.endsWith("\n") ? outcome.human : `${outcome.human}\n`);
  }
  if (outcome.notes !== "" && !mode.quiet) io.err(`${outcome.notes}\n`);
}

export function reportFailure(io: CliIO, error: unknown, color = false): number {
  const label = palette(color).red("error:");
  if (error instanceof CliError) {
    io.err(`${label} ${error.message}\n`);
    return error.code;
  }
  const message = error instanceof Error ? error.message : String(error);
  io.err(`${label} ${message}\n`);
  const debug = io.env.DEBUG ?? io.env.PLASMA_DEBUG;
  if (debug !== undefined && debug !== "" && debug !== "0") {
    io.err(error instanceof Error && error.stack ? `${error.stack}\n` : "");
  } else {
    io.err("This looks like a bug. Set DEBUG=1 and rerun to see details.\n");
  }
  return EXIT_UNEXPECTED;
}

export function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const columns = b.length + 1;
  const table: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: columns }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < columns; j += 1) {
      table[i][j] =
        a[i - 1] === b[j - 1]
          ? table[i - 1][j - 1]
          : Math.min(table[i - 1][j], table[i][j - 1], table[i - 1][j - 1]) + 1;
    }
  }
  return table[a.length][b.length];
}

export function closestMatch(word: string, candidates: readonly string[]): string | null {
  let best: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const score = levenshtein(word, candidate);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  if (best === null) return null;
  return bestScore <= Math.max(2, Math.floor(best.length / 2)) ? best : null;
}
