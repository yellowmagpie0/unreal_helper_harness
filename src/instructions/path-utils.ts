import { realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

export function pathIsWithin(root: string, candidate: string): boolean {
  const path = relative(root, candidate);
  return path === "" || (!path.startsWith(`..${sep}`) && path !== ".." && !isAbsolute(path));
}

export async function canonicalWithin(root: string, candidate: string): Promise<string> {
  const lexicalRoot = resolve(root);
  const lexicalCandidate = resolve(candidate);
  if (!pathIsWithin(lexicalRoot, lexicalCandidate)) {
    throw new Error(`Agent infrastructure path escapes the project root: ${candidate}`);
  }
  const [canonicalRoot, canonical] = await Promise.all([realpath(lexicalRoot), realpath(lexicalCandidate)]);
  if (!pathIsWithin(canonicalRoot, canonical)) {
    throw new Error(`Agent infrastructure path escapes the project root: ${candidate}`);
  }
  return canonical;
}

export function directoryChain(root: string, target: string): string[] {
  const resolvedRoot = resolve(root);
  let current = resolve(target);
  if (!pathIsWithin(resolvedRoot, current)) {
    throw new Error(`Instruction scope is outside the project: ${target}`);
  }
  const result: string[] = [];
  while (true) {
    result.push(current);
    if (current === resolvedRoot) break;
    current = dirname(current);
  }
  return result.reverse();
}
