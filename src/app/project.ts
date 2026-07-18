import { readdir, realpath, stat } from "node:fs/promises";
import { dirname, extname, join, parse, resolve } from "node:path";

export interface ProjectSelection {
  projectFile: string;
  projectDirectory: string;
  projectRoot: string;
  candidates: string[];
}

async function existsDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function findVcsRoot(start: string): Promise<string | undefined> {
  let current = start;
  while (true) {
    if (await existsDirectory(join(current, ".git"))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

async function findProjects(directory: string, maxDepth = 4): Promise<string[]> {
  const found: string[] = [];
  const visit = async (current: string, depth: number): Promise<void> => {
    if (depth > maxDepth) return;
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".git" || entry.name === "Binaries" || entry.name === "Intermediate") {
        continue;
      }
      const full = join(current, entry.name);
      if (entry.isFile() && extname(entry.name).toLowerCase() === ".uproject") {
        found.push(await realpath(full));
      } else if (entry.isDirectory()) {
        await visit(full, depth + 1);
      }
    }
  };
  await visit(directory, 0);
  return found.sort();
}

export async function discoverProject(input: string): Promise<ProjectSelection> {
  const absolute = resolve(input);
  const inputStat = await stat(absolute).catch(() => undefined);
  if (!inputStat) throw new Error(`Project path does not exist: ${absolute}`);

  let candidates: string[];
  if (inputStat.isFile()) {
    if (extname(absolute).toLowerCase() !== ".uproject") {
      throw new Error(`Expected a .uproject file: ${absolute}`);
    }
    candidates = [await realpath(absolute)];
  } else if (inputStat.isDirectory()) {
    candidates = await findProjects(await realpath(absolute));
  } else {
    throw new Error(`Unsupported project path: ${absolute}`);
  }

  if (candidates.length === 0) {
    throw new Error(`No .uproject file found under ${absolute}`);
  }
  if (candidates.length > 1) {
    throw new Error(`Multiple .uproject files found; select one explicitly:\n${candidates.join("\n")}`);
  }

  const projectFile = candidates[0];
  if (!projectFile) throw new Error("Project discovery produced no candidate");
  const projectDirectory = dirname(projectFile);
  const projectRoot = (await findVcsRoot(projectDirectory)) ?? projectDirectory;
  return {
    projectFile,
    projectDirectory,
    projectRoot,
    candidates,
  };
}

export function projectName(selection: ProjectSelection): string {
  return parse(selection.projectFile).name;
}

