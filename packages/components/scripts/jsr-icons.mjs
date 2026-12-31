import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { format as oxfmtFormat } from "oxfmt";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "../iconography");
const target = join(root, "jsr-icons");
const files = new Set(["fp-icon.ts", "icons/question.ts"]);

for (const path of readdirSync(join(root, "src"), { recursive: true })) {
  if (!path.endsWith(".ts")) continue;
  const text = readFileSync(join(root, "src", path), "utf8");
  for (const [, icon] of text.matchAll(/["']@znn\/fp-icons\/(icons\/[\w-]+\.ts)["']/g)) {
    files.add(icon);
  }
}

const outputs = new Map();
for (const file of files) {
  const path = join(source, "src", file);
  const text = readFileSync(path, "utf8");
  let content = text;
  if (file === "fp-icon.ts") {
    const stripped = text
      .replace(/\/\*\*[\s\S]*?\*\//g, "")
      .replace(/\ndeclare global\s*\{[\s\S]*?\}\s*$/, "\n");
    const formatted = await oxfmtFormat(path, stripped, {
      printWidth: 100,
    });
    if (formatted.errors.length > 0) {
      throw new Error(
        `oxfmt failed on ${file}: ${formatted.errors.map((error) => error.message).join("; ")}`,
      );
    }
    content = formatted.code;
  }
  outputs.set(file, content);
}
const notice = readFileSync(join(source, "NOTICE"), "utf8");
const license = notice.indexOf("MIT License");
if (license === -1) throw new Error("Missing Phosphor license");
outputs.set(
  "LICENSE",
  "Icon paths from Phosphor Icons (https://github.com/phosphor-icons/phosphor-core)\n\n" +
    notice.slice(license),
);

for (const [file, content] of outputs) {
  const path = join(target, file);
  if (process.argv.includes("--check")) {
    if (readFileSync(path, "utf8") !== content)
      throw new Error("Run node packages/components/scripts/jsr-icons.mjs to refresh " + file);
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}
