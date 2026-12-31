type PrismToken = { type: string; alias?: string | string[]; content: PrismStream; length: number };
type PrismStream = string | PrismToken | (string | PrismToken)[];
type PrismGrammar = Record<string, unknown>;
type PrismApi = {
  languages: Record<string, PrismGrammar | undefined>;
  tokenize(text: string, grammar: PrismGrammar): (string | PrismToken)[];
};

/** Highlight groups a token can paint into. Each maps to `::highlight(fp-code-<group>)`. */
export const HIGHLIGHT_GROUPS = [
  "comment",
  "punctuation",
  "tag",
  "attribute",
  "string",
  "keyword",
  "function",
  "value",
  "property",
] as const;

export type HighlightGroup = (typeof HIGHLIGHT_GROUPS)[number];

const GROUP_BY_TYPE: Record<string, HighlightGroup> = {
  comment: "comment",
  prolog: "comment",
  doctype: "comment",
  cdata: "comment",
  punctuation: "punctuation",
  operator: "punctuation",
  tag: "tag",
  selector: "tag",
  "class-name": "tag",
  "attr-name": "attribute",
  atrule: "attribute",
  builtin: "attribute",
  string: "string",
  "attr-value": "string",
  char: "string",
  url: "string",
  keyword: "keyword",
  important: "keyword",
  function: "function",
  number: "value",
  boolean: "value",
  constant: "value",
  regex: "value",
  variable: "value",
  property: "property",
};

const ALIASES: Record<string, string> = {
  html: "markup",
  xml: "markup",
  svg: "markup",
  js: "javascript",
  ts: "typescript",
  sh: "bash",
  shell: "bash",
};

const GRAMMARS: Record<string, { deps: string[]; load: () => Promise<unknown> }> = {
  markup: { deps: [], load: () => import("prismjs/components/prism-markup.js") },
  css: { deps: [], load: () => import("prismjs/components/prism-css.js") },
  clike: { deps: [], load: () => import("prismjs/components/prism-clike.js") },
  javascript: { deps: ["clike"], load: () => import("prismjs/components/prism-javascript.js") },
  typescript: {
    deps: ["javascript"],
    load: () => import("prismjs/components/prism-typescript.js"),
  },
  bash: { deps: [], load: () => import("prismjs/components/prism-bash.js") },
  json: { deps: [], load: () => import("prismjs/components/prism-json.js") },
};

let prism: Promise<PrismApi> | null = null;
const loaded = new Map<string, Promise<unknown>>();

/** Whether the browser can paint highlights without touching the DOM. */
export const canHighlight = (): boolean =>
  typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight === "function";

function loadPrism(): Promise<PrismApi> {
  prism ??= (async () => {
    const scope = globalThis as { Prism?: unknown };
    scope.Prism = { manual: true, disableWorkerMessageHandler: true };
    const module = (await import("prismjs/components/prism-core.js")) as { default?: PrismApi };
    const api = module.default ?? (scope.Prism as PrismApi);
    scope.Prism = api;
    return api;
  })();
  return prism;
}

async function loadGrammar(name: string): Promise<PrismGrammar | undefined> {
  const api = await loadPrism();
  const entry = GRAMMARS[name];
  if (!entry) return undefined;
  for (const dep of entry.deps) await loadGrammar(dep);
  if (!loaded.has(name)) loaded.set(name, entry.load());
  await loaded.get(name);
  return api.languages[name];
}

function highlightFor(group: HighlightGroup): Highlight {
  const name = `fp-code-${group}`;
  let highlight = CSS.highlights.get(name);
  if (!highlight) {
    highlight = new Highlight();
    CSS.highlights.set(name, highlight);
  }
  return highlight;
}

function groupOf(token: PrismToken): HighlightGroup | undefined {
  const aliases = Array.isArray(token.alias) ? token.alias : token.alias ? [token.alias] : [];
  for (const type of [token.type, ...aliases]) {
    const group = GROUP_BY_TYPE[type];
    if (group) return group;
  }
  return undefined;
}

/**
 * Paints syntax highlights over one text node and returns a function that
 * removes them. The text node is never modified.
 */
export async function paintHighlights(node: Text, language: string): Promise<(() => void) | null> {
  if (!canHighlight()) return null;
  const grammar = await loadGrammar(ALIASES[language] ?? language);
  if (!grammar || !node.isConnected) return null;
  const api = await loadPrism();
  const text = node.data;
  const painted: [Highlight, Range][] = [];

  const walk = (stream: PrismStream, start: number, inherited?: HighlightGroup): number => {
    if (typeof stream === "string") {
      if (inherited && stream.trim()) {
        const range = new Range();
        range.setStart(node, start);
        range.setEnd(node, start + stream.length);
        const highlight = highlightFor(inherited);
        highlight.add(range);
        painted.push([highlight, range]);
      }
      return start + stream.length;
    }
    if (Array.isArray(stream)) {
      let offset = start;
      for (const part of stream) offset = walk(part, offset, inherited);
      return offset;
    }
    return walk(stream.content, start, groupOf(stream) ?? inherited);
  };

  walk(api.tokenize(text, grammar), 0);
  return () => {
    for (const [highlight, range] of painted) highlight.delete(range);
  };
}
