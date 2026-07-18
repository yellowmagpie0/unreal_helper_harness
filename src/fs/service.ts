import { lstat, readFile, readdir, realpath, stat } from "node:fs/promises";
import { basename, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { redactSecrets, truncateUtf8 } from "./redact.ts";
import type { FileEntry, FileStat, ReadOnlyFsOptions, SearchMatch } from "./types.ts";

const EXCLUDED_SEGMENTS = new Set([
  ".git",
  "Binaries",
  "Intermediate",
  "DerivedDataCache",
  "node_modules",
  ".cache",
]);

const DENIED_NAMES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  "credentials",
  "credentials.json",
  "auth.json",
  "secrets.json",
]);

const DENIED_EXTENSIONS = new Set([".uasset", ".umap", ".pem", ".key", ".p12", ".pfx"]);

function kind(entry: { isFile(): boolean; isDirectory(): boolean; isSymbolicLink(): boolean }): FileEntry["kind"] {
  if (entry.isFile()) return "file";
  if (entry.isDirectory()) return "directory";
  if (entry.isSymbolicLink()) return "symlink";
  return "other";
}

function isWithin(root: string, candidate: string): boolean {
  const path = relative(root, candidate);
  return path === "" || (!path.startsWith(`..${sep}`) && path !== ".." && !isAbsolute(path));
}

function deniedPath(path: string): string | undefined {
  const segments = path.split(/[\\/]+/u);
  const excluded = segments.find((segment) => EXCLUDED_SEGMENTS.has(segment));
  if (excluded) return `Path is excluded by policy: ${excluded}`;
  const name = basename(path).toLowerCase();
  if (DENIED_NAMES.has(name)) return `Sensitive filename is denied: ${name}`;
  const extension = extname(name);
  if (DENIED_EXTENSIONS.has(extension)) return `File type is denied: ${extension}`;
  return undefined;
}

function isProbablyBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 8_192));
  return sample.includes(0);
}

export class ReadOnlyFsService {
  readonly roots: string[];
  readonly options: Readonly<ReadOnlyFsOptions>;

  private constructor(options: ReadOnlyFsOptions, roots: string[]) {
    this.options = Object.freeze({ ...options, roots: [...roots] });
    this.roots = roots;
  }

  static async create(options: ReadOnlyFsOptions): Promise<ReadOnlyFsService> {
    if (options.roots.length === 0) throw new Error("At least one read root is required");
    const roots = [...new Set(await Promise.all(options.roots.map((root) => realpath(resolve(root)))))];
    return new ReadOnlyFsService(options, roots);
  }

  private async authorize(input: string): Promise<string> {
    const unresolved = isAbsolute(input) ? resolve(input) : resolve(this.roots[0]!, input);
    const canonical = await realpath(unresolved).catch(() => {
      throw new Error(`Path does not exist: ${input}`);
    });
    if (!this.roots.some((root) => isWithin(root, canonical))) {
      throw new Error(`Path escapes configured read roots: ${input}`);
    }
    const denied = deniedPath(canonical);
    if (denied) throw new Error(denied);
    return canonical;
  }

  async stat(input: string): Promise<FileStat> {
    const path = await this.authorize(input);
    const value = await lstat(path);
    return {
      path,
      kind: kind(value),
      size: value.size,
      modifiedAt: value.mtime.toISOString(),
    };
  }

  async list(input = "."): Promise<FileEntry[]> {
    const path = await this.authorize(input);
    const entries = await readdir(path, { withFileTypes: true });
    const output: FileEntry[] = [];
    for (const entry of entries) {
      if (EXCLUDED_SEGMENTS.has(entry.name)) continue;
      const full = join(path, entry.name);
      if (deniedPath(full)) continue;
      const value = await lstat(full);
      output.push({
        name: entry.name,
        path: full,
        kind: kind(entry),
        ...(entry.isFile() ? { size: value.size } : {}),
      });
    }
    return output.sort((left, right) => left.name.localeCompare(right.name));
  }

  async read(input: string, offset = 0, length?: number): Promise<string> {
    const path = await this.authorize(input);
    const metadata = await stat(path);
    if (!metadata.isFile()) throw new Error(`Not a file: ${input}`);
    if (metadata.size > this.options.maxFileBytes) {
      throw new Error(`File exceeds ${this.options.maxFileBytes} byte limit: ${input}`);
    }
    const buffer = await readFile(path);
    if (isProbablyBinary(buffer)) throw new Error(`Binary file is denied: ${input}`);
    const text = buffer.toString("utf8");
    const requested = length === undefined ? text.slice(offset) : text.slice(offset, offset + length);
    return truncateUtf8(redactSecrets(requested), this.options.maxResultBytes);
  }

  async glob(pattern: string, root = "."): Promise<string[]> {
    if (isAbsolute(pattern) || pattern.split(/[\\/]+/u).includes("..")) {
      throw new Error("Glob patterns must be relative and cannot contain parent traversal");
    }
    const authorizedRoot = await this.authorize(root);
    const scanner = new Bun.Glob(pattern);
    const matches: string[] = [];
    for await (const relativePath of scanner.scan({ cwd: authorizedRoot, dot: true, onlyFiles: false })) {
      const candidate = await realpath(join(authorizedRoot, relativePath)).catch(() => undefined);
      if (!candidate || !this.roots.some((allowed) => isWithin(allowed, candidate)) || deniedPath(candidate)) {
        continue;
      }
      matches.push(candidate);
      if (matches.length >= this.options.maxSearchMatches) break;
    }
    return matches.sort();
  }

  async search(query: string, root = "."): Promise<SearchMatch[]> {
    if (!query) throw new Error("Search query cannot be empty");
    const paths = await this.glob("**/*", root);
    const output: SearchMatch[] = [];
    for (const path of paths) {
      const metadata = await stat(path);
      if (!metadata.isFile() || metadata.size > this.options.maxFileBytes) continue;
      let content: string;
      try {
        content = await this.read(path);
      } catch {
        continue;
      }
      const lines = content.split(/\r?\n/u);
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]!;
        const column = line.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
        if (column >= 0) {
          output.push({ path, line: index + 1, column: column + 1, preview: line.slice(0, 500) });
          if (output.length >= this.options.maxSearchMatches) return output;
        }
      }
    }
    return output;
  }
}

