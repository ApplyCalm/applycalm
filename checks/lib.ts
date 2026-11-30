import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** One fault a check found. `fix` says exactly what to change. */
export interface Finding {
  readonly check: string;
  readonly file: string;
  readonly message: string;
  readonly fix: string;
}

export function git(args: readonly string[]): string {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout;
}

export function lines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** Every file git tracks or would add, so a new file is checked before its first commit. */
export function repositoryFiles(): string[] {
  return lines(git(["ls-files", "--cached", "--others", "--exclude-standard"]));
}

/** Reads a list file: one entry per line, `#` starts a comment, text after `: ` is the reason. */
export function readList(path: string): string[] {
  return lines(readFileSync(path, "utf8"))
    .filter((line) => !line.startsWith("#"))
    .map((line) => line.split(": ")[0] ?? line);
}

/** A list entry that ends in `/` matches everything under that folder. */
export function matchesAny(path: string, entries: readonly string[]): boolean {
  return entries.some((entry) => (entry.endsWith("/") ? path.startsWith(entry) : path === entry));
}

export function isDocument(path: string): boolean {
  return /\.(md|txt)$/.test(path) || path.startsWith("docs/") || path === ".gitignore";
}

export function printFindings(findings: readonly Finding[]): void {
  for (const finding of findings) {
    console.error(`${finding.file}: [${finding.check}] ${finding.message}\n  Fix: ${finding.fix}`);
  }
}
