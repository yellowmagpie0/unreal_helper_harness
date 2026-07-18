export interface FileEntry {
  name: string;
  path: string;
  kind: "file" | "directory" | "symlink" | "other";
  size?: number;
}

export interface FileStat {
  path: string;
  kind: FileEntry["kind"];
  size: number;
  modifiedAt: string;
}

export interface SearchMatch {
  path: string;
  line: number;
  column: number;
  preview: string;
}

export interface ReadOnlyFsOptions {
  roots: string[];
  maxFileBytes: number;
  maxResultBytes: number;
  maxSearchMatches: number;
}

