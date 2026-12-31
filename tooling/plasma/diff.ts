export interface DiffLine {
  kind: "context" | "added" | "removed";
  text: string;
}

export function diffLines(before: string[], after: string[]): DiffLine[] {
  const rows = before.length + 1;
  const columns = after.length + 1;
  const table: number[][] = Array.from({ length: rows }, () =>
    Array.from<number>({ length: columns }).fill(0),
  );
  for (let i = rows - 2; i >= 0; i -= 1) {
    for (let j = columns - 2; j >= 0; j -= 1) {
      table[i][j] =
        before[i] === after[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      result.push({ kind: "context", text: before[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      result.push({ kind: "removed", text: before[i] });
      i += 1;
    } else {
      result.push({ kind: "added", text: after[j] });
      j += 1;
    }
  }
  while (i < before.length) {
    result.push({ kind: "removed", text: before[i] });
    i += 1;
  }
  while (j < after.length) {
    result.push({ kind: "added", text: after[j] });
    j += 1;
  }
  return result;
}

const CONTEXT_LINES = 3;

export function renderUnifiedDiff(path: string, lines: DiffLine[]): string {
  const marker: Record<DiffLine["kind"], string> = { context: " ", added: "+", removed: "-" };
  const hunks: { start: number; end: number }[] = [];
  lines.forEach((line, index) => {
    if (line.kind === "context") return;
    const start = Math.max(0, index - CONTEXT_LINES);
    const end = Math.min(lines.length, index + CONTEXT_LINES + 1);
    const last = hunks.at(-1);
    if (last && start <= last.end) last.end = end;
    else hunks.push({ start, end });
  });
  const body = hunks.map(({ start, end }) => {
    const before = lines.slice(0, start);
    const hunk = lines.slice(start, end);
    const count = (part: DiffLine[], skip: DiffLine["kind"]): number =>
      part.filter((line) => line.kind !== skip).length;
    const oldCount = count(hunk, "added");
    const newCount = count(hunk, "removed");
    const oldStart = oldCount === 0 ? 0 : count(before, "added") + 1;
    const newStart = newCount === 0 ? 0 : count(before, "removed") + 1;
    const header = `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`;
    return [header, ...hunk.map((line) => `${marker[line.kind]}${line.text}`)].join("\n");
  });
  return [`--- registry/${path}`, "+++ installed", ...body].join("\n");
}
