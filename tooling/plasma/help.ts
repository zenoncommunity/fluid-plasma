const DOCS_URL = "https://fp.zenon.community/cli";

type Row = readonly [string, string];

function table(rows: readonly Row[]): string[] {
  const width = Math.max(...rows.map(([term]) => term.length));
  return rows.map(([term, text]) => `  ${term.padEnd(width)}  ${text}`);
}

function section(title: string, lines: readonly string[]): string[] {
  return ["", `${title}:`, ...lines];
}

const EXIT_ROWS = {
  success: ["0", "success"],
  unexpected: ["1", "unexpected error"],
  usage: ["2", "usage error"],
  registry: ["3", "registry error, including unknown items"],
  integrity: ["4", "integrity mismatch"],
  install: ["5", "dependency-install failure"],
  interrupted: ["130", "interrupted with Ctrl-C"],
} as const satisfies Record<string, Row>;

const GLOBAL_ROWS: readonly Row[] = [
  ["--registry <dir>", "Read items from this directory"],
  ["--json", "Print JSON"],
  ["--plain", "Print one record per line"],
  ["-q, --quiet", "Print errors only"],
  ["--no-color", "Disable color"],
  ["--no-input", "Never prompt"],
  ["-h, --help", "Show help"],
  ["--version", "Show the version"],
];

const ENV_ROWS: readonly Row[] = [
  ["PLASMA_REGISTRY", 'Registry directory, or "bundled" for the built-in one'],
  ["PLASMA_NO_INPUT=1", "Never prompt"],
  ["PLASMA_TIMEOUT", "Install timeout in seconds (default 120)"],
  ["NO_COLOR", "Disable color (FORCE_COLOR enables it)"],
  ["DEBUG=1", "Print stack traces for unexpected errors"],
];

const DRY_RUN: Row = ["-n, --dry-run", "Show what would change and write nothing"];
const NO_INSTALL: Row = ["--no-install", "Print the install command without running it"];
const TIMEOUT: Row = ["--timeout <sec>", "Install timeout in seconds (default 120)"];

interface Help {
  summary: string;
  usage: string;
  details?: readonly string[];
  commands?: readonly Row[];
  examples: readonly string[];
  flags?: readonly Row[];
  exits: readonly Row[];
}

function render(help: Help): string {
  return [
    help.summary,
    ...section("Usage", [`  ${help.usage}`]),
    ...(help.details ? ["", ...help.details] : []),
    ...(help.commands ? section("Commands", table(help.commands)) : []),
    ...section(
      "Examples",
      help.examples.map((line) => `  ${line}`),
    ),
    ...(help.flags ? section("Flags", table(help.flags)) : []),
    ...section("Global flags", table(GLOBAL_ROWS)),
    ...section("Environment", table(ENV_ROWS)),
    ...section("Exit codes", table(help.exits)),
    "",
    `Docs: ${DOCS_URL}`,
  ].join("\n");
}

export const TOP_HELP = render({
  summary: "fp - copy Fluid Plasma components into your project as source you own",
  usage: "fp <command> [arguments] [flags]",
  commands: [
    ["init", "Write plasma.config.json and copy the global styles"],
    ["add <item...>", "Copy items and their dependencies, then install packages"],
    ["view [item...]", "List items, or show the details of some"],
    ["diff [item...]", "Show how your copies differ from the registry"],
    ["update [item...]", "Replace your copies with the registry's versions"],
    ["help [command]", "Show help for a command"],
  ],
  examples: ["fp init", "fp add button", "fp view", "fp diff", "fp update"],
  exits: Object.values(EXIT_ROWS),
});

export const INIT_HELP = render({
  summary: "fp init - set up a project",
  usage: "fp init [--components <dir>] [--styles <dir>] [--no-styles] [-f|--force] [-n|--dry-run]",
  details: ["Writes plasma.config.json and copies the global styles."],
  examples: [
    "fp init",
    "fp init --components src/ui --styles src/css",
    "fp init --registry ./vendor/registry --force",
  ],
  flags: [
    ["--components <dir>", "Where components go (default: src/components)"],
    ["--styles <dir>", "Where styles go (default: src/styles)"],
    ["--no-styles", "Write the config without copying styles"],
    ["-f, --force", "Overwrite an existing config and changed files"],
    DRY_RUN,
  ],
  exits: [
    EXIT_ROWS.success,
    EXIT_ROWS.unexpected,
    ["2", "usage error, or the config exists and --force is missing"],
    EXIT_ROWS.registry,
    EXIT_ROWS.integrity,
    EXIT_ROWS.interrupted,
  ],
});

export const ADD_HELP = render({
  summary: "fp add - copy items into the project",
  usage:
    "fp add <item...> [--standalone] [--no-install] [--timeout <sec>] [-f|--force] [-n|--dry-run]",
  details: [
    "Copies each item and everything it depends on, checks file integrity, installs",
    "the npm packages the sources import, and records it all in plasma.lock.json.",
    "Relative imports are rewritten to match your directories. Running it again is",
    "safe: identical files are skipped. A changed file prompts before it is",
    "overwritten; without a terminal, or with --no-input, pass --force.",
  ],
  examples: [
    "fp add button",
    "fp add button input --no-install",
    "fp add spinner --standalone",
    "fp add button --dry-run",
  ],
  flags: [
    ["--standalone", "Copy one self-contained file when the item has one"],
    NO_INSTALL,
    TIMEOUT,
    ["-f, --force", "Overwrite changed files without asking"],
    DRY_RUN,
  ],
  exits: Object.values(EXIT_ROWS),
});

export const VIEW_HELP = render({
  summary: "fp view - list items or show their details",
  usage: "fp view [item...]",
  details: [
    "Without names, lists every item. With names, shows files, dependencies, CSS,",
    "tokens and element tags. Never writes files.",
  ],
  examples: ["fp view", "fp view button", "fp view button input --json"],
  exits: [EXIT_ROWS.success, EXIT_ROWS.unexpected, EXIT_ROWS.usage, EXIT_ROWS.registry],
});

export const DIFF_HELP = render({
  summary: "fp diff - compare your copies with the registry",
  usage: "fp diff [item...]",
  details: [
    "Without names, compares everything in plasma.lock.json. Lines starting with",
    "- are in the registry, lines starting with + are yours. Never writes files.",
    "Exits 0 whether or not files differ.",
  ],
  examples: ["fp diff", "fp diff button", "fp diff button --json"],
  exits: [
    ["0", "success, with or without differences"],
    EXIT_ROWS.unexpected,
    EXIT_ROWS.usage,
    EXIT_ROWS.registry,
    EXIT_ROWS.integrity,
  ],
});

export const UPDATE_HELP = render({
  summary: "fp update - replace your copies with the registry's versions",
  usage: "fp update [item...] [--no-install] [--timeout <sec>] [-n|--dry-run]",
  details: [
    "Without names, updates everything in plasma.lock.json. It overwrites local",
    "edits without asking, so commit them first. Files that left the registry are",
    "kept and listed, as are npm packages no installed item needs any more.",
  ],
  examples: ["fp update", "fp update button", "fp update --dry-run"],
  flags: [NO_INSTALL, TIMEOUT, ["-f, --force", "Accepted; update never prompts"], DRY_RUN],
  exits: Object.values(EXIT_ROWS),
});

export const ADD_CONCISE_HELP = [
  "name at least one item to add.",
  "",
  "fp add - copy items into the project",
  "",
  "Usage:",
  "  fp add <item...> [--standalone] [--no-install] [-f|--force] [-n|--dry-run]",
  "",
  "Examples:",
  "  fp add button",
  "  fp view          list every item",
  "",
  'Run "fp add --help" for all flags.',
].join("\n");
