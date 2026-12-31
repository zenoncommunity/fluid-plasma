const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const MAX_DEPTH = 8;

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/;

const INLINE =
  /\\([\\`*_[\]()#+\-.!>~<])|(`+)([\s\S]*?[^`])\2(?!`)|(!?)\[([^\][]*)\]\(\s*((?:[^()\s]|\([^()\s]*\))*)(?:\s+"[^"]*")?\s*\)|<((?:https?|mailto):[^\s<>]+)>|\*\*([^\s*](?:(?:[^*]|\*(?!\*))*[^\s*])?)\*\*|__([^\s_](?:(?:[^_]|_(?!_))*[^\s_])?)__|\*([^\s*](?:[^*]*[^\s*])?)\*|(?<![\p{L}\p{N}])_([^\s_](?:[^_]*[^\s_])?)_(?![\p{L}\p{N}])| {2,}\n/gu;

/** The address when it is safe to link to, else null. */
export function safeUrl(url: string): string | null {
  const value = url.trim();
  if (!value) return null;
  try {
    return SAFE_PROTOCOLS.has(new URL(value, "https://relative.invalid/").protocol) ? value : null;
  } catch {
    return null;
  }
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(href: string, label: string, depth: number): Node {
  const safe = safeUrl(href);
  const content = inline(label || href, depth + 1);
  if (!safe) return content;
  const anchor = make("a");
  anchor.setAttribute("href", safe);
  anchor.setAttribute("rel", "noopener noreferrer");
  anchor.append(content);
  return anchor;
}

function wrap(tag: "strong" | "em", text: string, depth: number): HTMLElement {
  const node = make(tag);
  node.append(inline(text, depth + 1));
  return node;
}

function inline(source: string, depth = 0): DocumentFragment {
  const out = document.createDocumentFragment();
  if (depth > MAX_DEPTH) {
    out.append(source);
    return out;
  }
  let from = 0;
  for (const match of source.matchAll(INLINE)) {
    const [whole, escaped, ticks, code, , label, href, auto, bold, under, star, low] = match;
    out.append(source.slice(from, match.index));
    from = match.index + whole.length;
    if (escaped !== undefined) out.append(escaped);
    else if (ticks !== undefined) out.append(make("code", code));
    else if (href !== undefined) out.append(link(href, label, depth));
    else if (auto !== undefined) out.append(link(auto, auto, depth));
    else if (bold !== undefined || under !== undefined) {
      out.append(wrap("strong", bold ?? under, depth));
    } else if (star !== undefined || low !== undefined) {
      out.append(wrap("em", star ?? low, depth));
    } else out.append(make("br"));
  }
  out.append(source.slice(from));
  return out;
}

function startsBlock(line: string): boolean {
  return (
    FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line)
  );
}

function blocks(lines: string[], depth: number): DocumentFragment {
  const out = document.createDocumentFragment();
  if (depth > MAX_DEPTH) {
    out.append(make("p", lines.join("\n")));
    return out;
  }
  let at = 0;
  while (at < lines.length) {
    const line = lines[at]!;
    const fence = FENCE.exec(line);
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line);
    if (!line.trim()) {
      at += 1;
    } else if (fence) {
      const body: string[] = [];
      for (at += 1; at < lines.length && !lines[at]!.trim().startsWith(fence[1]!); at += 1) {
        body.push(lines[at]!);
      }
      at += 1;
      const pre = make("pre");
      pre.tabIndex = 0;
      pre.append(make("code", body.join("\n")));
      out.append(pre);
    } else if (heading) {
      const node = make(`h${heading[1]!.length}` as "h1");
      node.append(inline(heading[2]!));
      out.append(node);
      at += 1;
    } else if (RULE.test(line)) {
      out.append(make("hr"));
      at += 1;
    } else if (QUOTE.test(line)) {
      const body: string[] = [];
      for (; at < lines.length && QUOTE.test(lines[at]!); at += 1) {
        body.push(lines[at]!.replace(QUOTE, ""));
      }
      const quote = make("blockquote");
      quote.append(blocks(body, depth + 1));
      out.append(quote);
    } else if (item) {
      at = list(out, lines, at, item, depth);
    } else {
      const body = [line.trimStart()];
      for (at += 1; at < lines.length; at += 1) {
        const next = lines[at]!;
        if (!next.trim() || startsBlock(next)) break;
        body.push(next.trimStart());
      }
      const paragraph = make("p");
      paragraph.append(inline(body.join("\n")));
      out.append(paragraph);
    }
  }
  return out;
}

function list(
  out: DocumentFragment,
  lines: string[],
  start: number,
  first: RegExpExecArray,
  depth: number,
): number {
  const indent = first[1]!.length;
  const ordered = /\d/.test(first[2]!);
  const node = make(ordered ? "ol" : "ul");
  if (ordered && parseInt(first[2]!, 10) !== 1) {
    node.setAttribute("start", String(parseInt(first[2]!, 10)));
  }
  let at = start;
  while (at < lines.length) {
    const match = ITEM.exec(lines[at]!);
    if (!match || match[1]!.length !== indent || /\d/.test(match[2]!) !== ordered) break;
    const text = [match[3]!];
    const nested: string[] = [];
    for (at += 1; at < lines.length; at += 1) {
      const next = lines[at]!;
      const inside = next.search(/\S/) > indent;
      if (!inside) break;
      if (nested.length || startsBlock(next.trimStart())) nested.push(next);
      else text.push(next.trim());
    }
    const entry = make("li");
    entry.append(inline(text.join("\n")));
    if (nested.length) {
      const cut = Math.min(...nested.filter((l) => l.trim()).map((l) => l.search(/\S/)));
      entry.append(
        blocks(
          nested.map((l) => l.slice(cut)),
          depth + 1,
        ),
      );
    }
    node.append(entry);
    while (at < lines.length - 1 && !lines[at]!.trim() && ITEM.test(lines[at + 1]!)) at += 1;
  }
  out.append(node);
  return at;
}

/**
 * Turns Markdown into DOM nodes. Every character reaches the page through a
 * text node or a checked attribute, so no input can become markup.
 */
export function renderMarkdown(source: string): DocumentFragment {
  return blocks(source.replace(/\r\n?/g, "\n").split("\n"), 0);
}
