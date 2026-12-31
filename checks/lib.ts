import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { blankComments } from "./lexer.ts";

/** One fault a check found. `fix` says exactly what to change. */
export interface Finding {
  readonly check: string;
  readonly file: string;
  readonly message: string;
  readonly fix: string;
}

function run(args: readonly string[], env: NodeJS.ProcessEnv): string {
  const result = spawnSync("git", args, { encoding: "utf8", env });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout;
}

/** Runs git on this repository. A hook's own calls need the index that GIT_INDEX_FILE names. */
export function git(args: readonly string[]): string {
  return run(args, process.env);
}

/**
 * This process's environment without the variables that name a repository, such as the GIT_DIR a
 * hook sets. Git obeys them over `-C` and over the folder it runs in.
 */
export function withoutRepository(): NodeJS.ProcessEnv {
  const named = new Set(lines(git(["rev-parse", "--local-env-vars"])));
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !named.has(name)));
}

/** Runs git on the repository in `folder`, whichever repository a hook runs for. */
export function gitIn(folder: string, args: readonly string[]): string {
  return run(["-C", folder, ...args], withoutRepository());
}

/**
 * How many cores APPLYCALM_CHECK_CORES lets the checks use, so a person can go on working on the
 * same computer, or undefined when nobody set it.
 */
export function checkCores(env: NodeJS.ProcessEnv): number | undefined {
  const set = env["APPLYCALM_CHECK_CORES"];
  if (set === undefined) return undefined;
  const cores = /^[1-9]\d*$/.test(set) ? Number(set) : Number.NaN;
  if (!Number.isSafeInteger(cores)) {
    const most = Number.MAX_SAFE_INTEGER;
    throw new Error(
      `APPLYCALM_CHECK_CORES has to be a whole number from 1 to ${most}, not "${set}"`,
    );
  }
  return cores;
}

export function lines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** The paths a git command given `-z` lists, as they are. Without it git quotes some of them. */
export const listedPaths = (listed: string): string[] =>
  listed.split("\0").filter((path) => path !== "");

/** Each file `git diff --name-status --no-renames -z` lists, with the letter of what became of it. */
export function changedFiles(listed: string): { readonly status: string; readonly path: string }[] {
  const parts = listedPaths(listed);
  return parts.flatMap((status, at) => {
    const path = parts[at + 1];
    return at % 2 === 1 || path === undefined ? [] : [{ status, path }];
  });
}

/** Every file git tracks or would add, so a new file is checked before its first commit. */
export function repositoryFiles(): string[] {
  return listedPaths(git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]));
}

/**
 * Those files by name, also one a sparse checkout leaves out, but none deleted here. `ask` runs git
 * on the repository.
 */
export function namedPaths(ask: (args: readonly string[]) => string = git): string[] {
  const list = (...kinds: readonly string[]) => listedPaths(ask(["ls-files", "-z", ...kinds]));
  const deleted = new Set(list("--deleted"));
  return list("--cached", "--others", "--exclude-standard").filter((path) => !deleted.has(path));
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

const blank = (comment: string): string => comment.replaceAll(/[^\n]/g, " ");

// A comment mark inside a string of a style sheet starts no comment.
const cssCommentOrString = /\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g;

/** Blanks out comments and keeps every offset and line, so a match still points at its line. */
export const withoutComments = (path: string, text: string): string =>
  path.endsWith(".css")
    ? text.replaceAll(cssCommentOrString, (found) =>
        found.startsWith("/*") ? blank(found) : found,
      )
    : blankComments(text);

// A tool's description is the agent's text, in English, and never shown to a person (ARCHITECTURE
// §12.1). The owner chose on 2026-12-02 that the screen and layout checks skip it.
const toolCode = /^packages\/harness-bridge\/src\/tools\//;
const toolDescription = /(?<![\w.-])description\s*:\s*(?:"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g;

/** Blanks out each tool's description in the tool server's code, and keeps every offset. */
export function withoutToolDescriptions(path: string, code: string): string {
  return toolCode.test(path) ? code.replaceAll(toolDescription, blank) : code;
}

/** The line, counted from 1, that holds the character at `offset`. */
export function lineOf(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length;
}

export function printFindings(findings: readonly Finding[]): void {
  for (const finding of findings) {
    console.error(`${finding.file}: [${finding.check}] ${finding.message}\n  Fix: ${finding.fix}`);
  }
}
