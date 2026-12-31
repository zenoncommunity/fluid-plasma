const MAX_CELLS = 4_000_000;

export interface DiffLine {
  kind: "same" | "add" | "remove";
  text: string;
  before: number | null;
  after: number | null;
}

export interface DiffChunk {
  lines: DiffLine[];
  fold?: number;
}

const split = (text: string): string[] =>
  text === "" ? [] : text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");

function middle(a: string[], b: string[]): DiffLine["kind"][] {
  if (a.length * b.length > MAX_CELLS) {
    return [...a.map(() => "remove" as const), ...b.map(() => "add" as const)];
  }
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * width + j] =
        a[i] === b[j]
          ? table[(i + 1) * width + j + 1]! + 1
          : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    }
  }
  const out: DiffLine["kind"][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push("same");
      i += 1;
      j += 1;
    } else if (
      i < a.length &&
      (j >= b.length || table[(i + 1) * width + j]! >= table[i * width + j + 1]!)
    ) {
      out.push("remove");
      i += 1;
    } else {
      out.push("add");
      j += 1;
    }
  }
  return out;
}

/** Line-level difference between two texts, with line numbers on both sides. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = split(before);
  const b = split(after);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail += 1;
  }
  const kinds: DiffLine["kind"][] = [
    ...Array<"same">(head).fill("same"),
    ...middle(a.slice(head, a.length - tail), b.slice(head, b.length - tail)),
    ...Array<"same">(tail).fill("same"),
  ];
  let i = 0;
  let j = 0;
  return kinds.map((kind) => {
    const text = kind === "add" ? b[j]! : a[i]!;
    return {
      kind,
      text,
      before: kind === "add" ? null : ++i,
      after: kind === "remove" ? null : ++j,
    };
  });
}

/** Splits lines into shown runs and folds of unchanged lines far from any change. */
export function foldDiff(lines: DiffLine[], context: number, opened: Set<number>): DiffChunk[] {
  const near = lines.map(() => false);
  lines.forEach((line, index) => {
    if (line.kind === "same") return;
    const end = Math.min(lines.length - 1, index + context);
    for (let k = Math.max(0, index - context); k <= end; k++) near[k] = true;
  });
  const chunks: DiffChunk[] = [];
  let at = 0;
  while (at < lines.length) {
    let end = at;
    while (end < lines.length && near[end] === near[at]) end += 1;
    const run = lines.slice(at, end);
    const folded = !near[at] && run.length > 1 && !opened.has(at);
    const last = chunks.at(-1);
    if (folded) chunks.push({ lines: run, fold: at });
    else if (last && last.fold === undefined) last.lines.push(...run);
    else chunks.push({ lines: [...run] });
    at = end;
  }
  return chunks;
}

/** Rows of a side by side view: removals sit beside the additions that replace them. */
export function pairDiff(lines: DiffLine[]): [DiffLine | null, DiffLine | null][] {
  const rows: [DiffLine | null, DiffLine | null][] = [];
  let removed: DiffLine[] = [];
  let added: DiffLine[] = [];
  const flush = (): void => {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      rows.push([removed[i] ?? null, added[i] ?? null]);
    }
    removed = [];
    added = [];
  };
  for (const line of lines) {
    if (line.kind === "remove") removed.push(line);
    else if (line.kind === "add") added.push(line);
    else {
      flush();
      rows.push([line, line]);
    }
  }
  flush();
  return rows;
}
