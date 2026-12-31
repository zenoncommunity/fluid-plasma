import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codeFont, textFont } from "./matrix.ts";

const FONTTOOLS_PIN = "fonttools[woff]==4.64.0";
const repoRoot = new URL("../../", import.meta.url);
const fontsRoot = new URL("../../packages/fonts/", import.meta.url);
const driverPath = new URL("fontops.py", import.meta.url);

const resolve = (relative: string): string => new URL(relative, fontsRoot).pathname;
const sourcePath = resolve(textFont.sourceFile);
const subsetDest = resolve(textFont.subsetFile);

type VerifyRange = { label: string; source: number; retained: number; lost: number };

type VerifyResult = {
  ok: boolean;
  failures?: string[];
  error?: string;
  report?: {
    subsetAxes: unknown[][];
    subsetGlyphs: number;
    sourceGlyphs: number;
    textRanges: VerifyRange[];
    codexChecksums: Record<string, { expected: string; actual: string }>;
    codexReportOnly: { label: string; covered: string }[];
    files: Record<string, { path: string; bytes: number }>;
  };
};

function runFontops(payload: unknown): { stdout: string; status: number | null; error: string } {
  const result = spawnSync(
    "uv",
    ["run", "--no-project", "--quiet", "--with", FONTTOOLS_PIN, "python", driverPath.pathname],
    {
      input: JSON.stringify(payload),
      encoding: "utf8",
      cwd: repoRoot.pathname,
    },
  );
  return {
    stdout: result.stdout,
    status: result.status,
    error: result.stderr?.trim() ?? "",
  };
}

function parseResult(run: { stdout: string; status: number | null; error: string }): VerifyResult {
  let parsed: VerifyResult;
  try {
    parsed = JSON.parse(run.stdout) as VerifyResult;
  } catch {
    throw new Error(`fontops returned invalid JSON (status ${run.status}):\n${run.stdout}`);
  }
  return parsed;
}

const sha256 = (path: string): string =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
const bytes = (path: string): number => statSync(path).size;

const unicodes = textFont.retained.flatMap((range) => {
  const points: number[] = [];
  for (let cp = range.from; cp <= range.to; cp += 1) points.push(cp);
  return points;
});

const workDir = mkdtempSync(join(tmpdir(), "fp-font-subset-"));
const subsetRun1 = join(workDir, "run1.woff2");
const subsetRun2 = join(workDir, "run2.woff2");

try {
  const subsetPayload = { command: "subset", input: sourcePath, output: subsetRun1, unicodes };
  const run1 = parseResult(runFontops({ ...subsetPayload }));
  if (!run1.ok) throw new Error(`subset run 1 failed: ${run1.error ?? "unknown"}`);
  const run2 = parseResult(runFontops({ ...subsetPayload, output: subsetRun2 }));
  if (!run2.ok) throw new Error(`subset run 2 failed: ${run2.error ?? "unknown"}`);

  const hash1 = sha256(subsetRun1);
  const hash2 = sha256(subsetRun2);
  if (hash1 !== hash2) {
    throw new Error(`subsetting is not deterministic:\n  ${hash1}\n  ${hash2}`);
  }

  const verifyRun = runFontops({
    command: "verify",
    source: sourcePath,
    subset: subsetRun1,
    codex: resolve(codeFont.woff2File),
    codexTtf: resolve(codeFont.ttfFile),
    checksumsPath: resolve(codeFont.checksumsFile),
    textRanges: textFont.retained,
    codeRequiredFull: codeFont.requiredFull,
    codeRequiredPoints: codeFont.requiredCodepoints,
    codeReport: codeFont.reportOnly,
  });
  const verify = parseResult(verifyRun);
  if (!verify.ok) {
    const detail = verify.failures?.join("\n  ") ?? verify.error ?? "unknown";
    throw new Error(`verification failed:\n  ${detail}`);
  }
  const report = verify.report;
  if (!report) throw new Error("verification report missing");

  copyFileSync(subsetRun1, subsetDest);
  chmodSync(subsetDest, 0o644);

  const sourceBytes = bytes(sourcePath);
  const subsetBytes = bytes(subsetDest);
  const saved = ((sourceBytes - subsetBytes) / sourceBytes) * 100;
  console.log(`Giphurs subset: ${sourceBytes} B -> ${subsetBytes} B (${saved.toFixed(1)}% saved)`);
  console.log(`  sha256: ${hash1}`);
  console.log(
    `  glyphs: ${report.sourceGlyphs} -> ${report.subsetGlyphs}; axes: ${JSON.stringify(report.subsetAxes)}`,
  );
  for (const range of report.textRanges) {
    console.log(`  ${range.label}: ${range.retained}/${range.source} retained, ${range.lost} lost`);
  }
  console.log(
    `CodexMono canonical (unsubsetted): woff2 ${bytes(resolve(codeFont.woff2File))} B, ttf ${bytes(resolve(codeFont.ttfFile))} B`,
  );
  for (const [name, result] of Object.entries(report.codexChecksums)) {
    console.log(
      `  ${name}: sha256 ${result.actual === result.expected ? "matches" : "MISMATCHES"} vendor CHECKSUMS.md`,
    );
  }
  console.log("  required matrix: full ranges + core codepoint sets covered");
  console.log(
    "  report-only coverage:",
    report.codexReportOnly.map((r) => `${r.label} ${r.covered}`).join(", "),
  );
  console.log("OK");
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
