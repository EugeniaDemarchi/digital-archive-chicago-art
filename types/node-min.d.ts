// Minimal Node typings (plan D17): only the members used by tests/ and tools/.
// Replaces @types/node, which the constitution does not allow. Not part of the browser build.
// Add a member here only when a test or tool starts using it.

declare module "node:fs/promises" {
  interface Dirent {
    name: string;
    parentPath: string;
    isFile(): boolean;
  }

  export function readFile(path: string, encoding: "utf8"): Promise<string>;
  export function readFile(path: string): Promise<Uint8Array>;
  export function writeFile(path: string, data: string | Uint8Array, options?: { flag?: string }): Promise<void>;
  export function mkdir(path: string, options: { recursive: true }): Promise<string | undefined>;
  export function access(path: string): Promise<void>;
  export function readdir(
    path: string,
    options: { recursive: true; withFileTypes: true },
  ): Promise<Dirent[]>;
}

declare module "node:path" {
  export function dirname(path: string): string;
  export function join(...paths: string[]): string;
  export function relative(from: string, to: string): string;
  export function resolve(...paths: string[]): string;
}

declare module "node:url" {
  export function fileURLToPath(url: string | URL): string;
}

/** True when the module is the entry point (`node file.ts`), false when imported. */
interface ImportMeta {
  main: boolean;
}

declare var process: {
  argv: string[];
  exitCode: number | undefined;
};
