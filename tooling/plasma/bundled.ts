import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { BUNDLED_FILES, BUNDLED_HASH, BUNDLED_REGISTRY_VERSION } from "./bundled-files.ts";

export const BUNDLED_SENTINEL = "bundled";

const MARKER = ".plasma-bundle.json";

function homeDir(env: Record<string, string | undefined>): string | undefined {
  return env.HOME ?? env.USERPROFILE;
}

export function bundledCacheDir(env: Record<string, string | undefined>): string {
  const home = homeDir(env);
  const fromEnv = env.XDG_CACHE_HOME;
  const cacheBase =
    fromEnv !== undefined && fromEnv !== ""
      ? fromEnv
      : home !== undefined
        ? join(home, ".cache")
        : tmpdir();
  return join(cacheBase, "plasma", `registry-${BUNDLED_REGISTRY_VERSION}`);
}

function cacheIsFresh(dir: string): boolean {
  try {
    const marker = JSON.parse(readFileSync(join(dir, MARKER), "utf8")) as {
      version?: unknown;
      hash?: unknown;
    };
    return marker.version === BUNDLED_REGISTRY_VERSION && marker.hash === BUNDLED_HASH;
  } catch {
    return false;
  }
}

function materialize(dir: string): void {
  for (const [path, content] of Object.entries(BUNDLED_FILES)) {
    const absolute = join(dir, path);
    mkdirSync(dirname(absolute), { recursive: true });
    const current = existsSync(absolute) ? readFileSync(absolute, "utf8") : null;
    if (current !== content) writeFileSync(absolute, content);
  }
  writeFileSync(
    join(dir, MARKER),
    `${JSON.stringify({ version: BUNDLED_REGISTRY_VERSION, hash: BUNDLED_HASH })}\n`,
  );
}

export function bundledRegistryDir(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): string {
  const dir = bundledCacheDir(env);
  if (!cacheIsFresh(dir)) materialize(dir);
  return dir;
}
