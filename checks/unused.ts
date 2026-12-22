// CHECKS.md "Unused code": every export of our own packages is imported by another file, and every
// dependency is named by the package that lists it.
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { blankComments, tokenize, type Token } from "./lexer.ts";
import { matchesAny, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

/** Every name of a file, as `import * as x` and a dynamic import take them. */
const ALL = "*";
const DECLARED = new Set(["const", "let", "function", "class", "interface", "type", "enum"]);
const BEFORE_NAME = new Set(["async", "abstract", "declare", "*"]);

interface Taken {
  readonly from: string;
  readonly names: readonly string[];
}

/** The names in the braces that open at `open`: the outer one of `a as b`, or the inner one. */
function namesIn(tokens: readonly Token[], open: number, side: "inner" | "outer") {
  const names: string[] = [];
  let at = open + 1;
  for (; at < tokens.length && tokens[at]?.text !== "}"; at += 1) {
    if (tokens[at]?.kind !== "word") continue;
    if (tokens[at]?.text === "type" && tokens[at + 1]?.kind === "word") continue;
    const other = tokens[at + 1]?.text === "as" ? tokens[at + 2]?.text : undefined;
    names.push((side === "outer" ? other : undefined) ?? tokens[at]?.text ?? "");
    if (other !== undefined) at += 2;
  }
  return { names, end: at };
}

/** What an `import` or an `export … from` at `at` takes from another file, or undefined. */
function takenAt(tokens: readonly Token[], at: number): Taken | undefined {
  if (tokens[at + 1]?.text === "(" && tokens[at + 2]?.kind === "string")
    return { from: tokens[at + 2]?.text ?? "", names: [ALL] };
  if (tokens[at + 1]?.kind === "string") return { from: tokens[at + 1]?.text ?? "", names: [] };
  const names: string[] = [];
  for (let i = at + 1; i < tokens.length; i += 1) {
    const { kind, text } = tokens[i] ?? { kind: "punct", text: ";" };
    if (text === "from" && tokens[i + 1]?.kind === "string")
      return { from: tokens[i + 1]?.text ?? "", names };
    if (kind === "punct" && text === "{") {
      const inner = namesIn(tokens, i, "inner");
      names.push(...inner.names);
      i = inner.end;
    } else if (kind === "punct" && text === "*") names.push(ALL);
    else if (kind === "word" && text !== "type" && text !== "as") {
      if (DECLARED.has(text)) return undefined;
      if (tokens[i - 1]?.text !== "as") names.push("default");
    } else if (text !== ",") {
      if (kind !== "word") return undefined;
    }
  }
  return undefined;
}

function takenBy(tokens: readonly Token[]): Taken[] {
  return tokens.flatMap((token, at) => {
    if (token.kind !== "word" || (token.text !== "import" && token.text !== "export")) return [];
    const taken = takenAt(tokens, at);
    return taken === undefined ? [] : [taken];
  });
}

/** The names `tokens` exports, apart from those of an `export *`, which its source answers for. */
function exportsOf(tokens: readonly Token[]): string[] {
  return tokens.flatMap((token, at) => {
    if (token.kind !== "word" || token.text !== "export") return [];
    let next = at + 1;
    if (tokens[next]?.text === "type" && tokens[next + 1]?.text === "{") next += 1;
    if (tokens[next]?.text === "{") return namesIn(tokens, next, "outer").names;
    if (tokens[next]?.text === "default") return ["default"];
    while (BEFORE_NAME.has(tokens[next]?.text ?? "")) next += 1;
    if (!DECLARED.has(tokens[next]?.text ?? "")) return [];
    next += 1;
    if (tokens[next]?.text === "*") next += 1;
    return tokens[next]?.kind === "word" ? [tokens[next]?.text ?? ""] : [];
  });
}

/** The file each `@applycalm/…` entry names. */
export function entriesOf(manifests: readonly TextFile[]): Map<string, string> {
  const entries = new Map<string, string>();
  for (const { path, text } of manifests) {
    const manifest: unknown = JSON.parse(text);
    if (typeof manifest !== "object" || manifest === null) continue;
    if (!("name" in manifest) || typeof manifest.name !== "string") continue;
    const exported = "exports" in manifest ? manifest.exports : undefined;
    for (const [entry, file] of Object.entries(exported ?? {})) {
      const name = posix.join(manifest.name, entry);
      if (typeof file === "string") entries.set(name, posix.join(posix.dirname(path), file));
    }
  }
  return entries;
}

const isOwn = (path: string): boolean =>
  /^(?:apps|packages)\/[^/]+\/src\/.*(?<!\.d)\.tsx?$/.test(path);

/** Everything the files take from one another, as `<path>:<name>`. */
function takenAnywhere(
  read: readonly { readonly path: string; readonly tokens: readonly Token[] }[],
  entries: ReadonlyMap<string, string>,
): Set<string> {
  const used = new Set<string>();
  for (const { path, tokens } of read) {
    for (const { from, names } of takenBy(tokens)) {
      const plain = from.replace(/\?.*$/, "");
      const own = plain.startsWith(".") ? posix.join(posix.dirname(path), plain) : undefined;
      for (const name of names) used.add(`${own ?? entries.get(plain)}:${name}`);
    }
    // The build starts a file by its path, as "src/pi/prompt.ts", and takes all of it.
    // The address of an import says which names it takes, so it counts above alone.
    for (const [at, { kind, text }] of tokens.entries()) {
      const isImport = /^(?:from|import)$/.test(tokens[at - 1]?.text ?? "");
      if (kind === "string" && !isImport && /[\w-]\.tsx?$/.test(text))
        used.add(posix.basename(text));
    }
  }
  return used;
}

/**
 * The words of `text` that can use a name, read as text, since a name can stand inside a template,
 * as `${W_NS}` does. What a re-export names is no use of it, and neither is a path.
 */
const wordsOf = (text: string): string[] =>
  blankComments(text)
    .replaceAll(/\bexport (?:type )?\{[^}]*\} from "[^"]*"|\bfrom "[^"]*"/g, "")
    .split(/[^\w$]+/);

/**
 * The exports no other file imports and their own file never uses again. One its own file still
 * uses is live code, and only its `export` is spare, so it passes.
 */
export function findUnusedExports(
  files: readonly TextFile[],
  entries: ReadonlyMap<string, string>,
): Finding[] {
  const read = files.map((file) => ({ ...file, tokens: tokenize(file.text) }));
  const used = takenAnywhere(read, entries);
  return read.flatMap(({ path, text, tokens }) => {
    if (!isOwn(path) || used.has(`${path}:${ALL}`)) return [];
    const words = wordsOf(text);
    const uses = (name: string) => words.filter((word) => word === name).length;
    const spare = (name: string) =>
      name === "default" ? !used.has(posix.basename(path)) : uses(name) < 2;
    return exportsOf(tokens)
      .filter((name) => !used.has(`${path}:${name}`) && spare(name))
      .map((name) => ({
        check: "unused",
        file: path,
        message: `Nothing uses "${name}".`,
        fix: "Remove it.",
      }));
  });
}

/** Tools that `bun run` starts by another name, or that another tool loads. */
const RUN_AS: Readonly<Record<string, string>> = {
  typescript: "tsc",
  "oxlint-tsgolint": "--type-aware",
};

/** Whether a file names it in quotes, or a script of the package.json names it as a word. */
function isNamed(name: string, texts: readonly string[], scripts: string): boolean {
  const base = name.replace(/^@types\//, "");
  if (base === "node" || base === "bun") return true;
  const run = RUN_AS[base] ?? base;
  const escaped = run.replaceAll(/[.*+?^$()[\]\\]/g, String.raw`\$&`);
  const quoted = new RegExp(`["'\`(/]${escaped}["'\`/]`);
  return (
    new RegExp(`["/ ]${escaped}["/ ]`).test(scripts) || texts.some((text) => quoted.test(text))
  );
}

/**
 * The dependencies of each package.json that no file of its package names. `peersOf` gives what a
 * dependency asks its user to install beside it, as the ACP SDK asks for zod.
 */
export function findUnusedDependencies(
  files: readonly TextFile[],
  peersOf: (folder: string, name: string) => readonly string[],
): Finding[] {
  const manifests = files.filter(({ path }) =>
    /^(?:(?:apps|packages)\/[^/]+\/)?package\.json$/.test(path),
  );
  return manifests.flatMap(({ path, text }) => {
    const manifest: unknown = JSON.parse(text);
    if (typeof manifest !== "object" || manifest === null) return [];
    const folder = posix.dirname(path);
    const scripts = "scripts" in manifest ? JSON.stringify(manifest.scripts) : "";
    const own = files.filter((file) =>
      folder === "." ? file.path.startsWith("checks/") : matchesAny(file.path, [`${folder}/`]),
    );
    const texts = own.filter((file) => file.path !== path).map((file) => blankComments(file.text));
    const listed = ["dependencies", "devDependencies"].flatMap((kind) =>
      Object.keys(Object.entries(manifest).find(([key]) => key === kind)?.[1] ?? {}),
    );
    const peers = new Set(listed.flatMap((name) => peersOf(folder, name)));
    return listed
      .filter((name) => !peers.has(name) && !isNamed(name, texts, scripts))
      .map((name) => ({
        check: "unused",
        file: path,
        message: `Nothing in the package names "${name}".`,
        fix: "Remove the dependency.",
      }));
  });
}

/** The peers the installed `name` lists, from the package in `folder` or from the root. */
export function installedPeers(folder: string, name: string): string[] {
  const path = [folder, "."]
    .map((base) => posix.join(base, "node_modules", name, "package.json"))
    .find((candidate) => existsSync(candidate));
  if (path === undefined) return [];
  const manifest: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof manifest !== "object" || manifest === null) return [];
  return "peerDependencies" in manifest ? Object.keys(manifest.peerDependencies ?? {}) : [];
}
