// File helpers for tests (T6, plan D17). Paths are relative to the repository root,
// use "/" as separator, and do not depend on the directory vitest is started from.
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function toRepoPath(absolutePath: string): string {
  return relative(REPO_ROOT, absolutePath).split("\\").join("/");
}

/** Reads a text file, e.g. `readRepoFile("public/index.html")`. */
export async function readRepoFile(path: string): Promise<string> {
  return readFile(join(REPO_ROOT, path), "utf8");
}

/** Lists every file under a folder, recursively, e.g. `listRepoFiles("src")` → `["src/main.ts", …]`. */
export async function listRepoFiles(folder: string): Promise<string[]> {
  const entries = await readdir(join(REPO_ROOT, folder), {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => toRepoPath(join(entry.parentPath, entry.name)))
    .sort();
}
