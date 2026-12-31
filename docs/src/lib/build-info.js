import { execFileSync } from "node:child_process";
import pkg from "../../../packages/components/package.json";

function revision() {
  try {
    return execFileSync("git", ["describe", "--always", "--dirty", "--exclude", "*"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

let cached = null;

export function buildInfo() {
  if (!cached) {
    const version = pkg.version === "0.0.0" ? "unreleased" : `v${pkg.version}`;
    cached = { name: pkg.name, version, revision: revision() };
  }
  return cached;
}
