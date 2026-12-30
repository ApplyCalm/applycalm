// CHECKS.md "Unused code": every export of our own packages is imported by another file, and every
// dependency is named by the package that lists it.
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { blankComments, matchingToken, partsOf, tokenize, type Token } from "./lexer.ts";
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

const BRACKET = /^[([{]$/;
const CLOSING = /^[)\]}]$/;

/** The names the pattern that opens at `open` binds, as `a`, `c` and `d` in `{ a, b: c, ...d }`. */
function boundIn(tokens: readonly Token[], open: number): string[] {
  return partsOf(tokens, open).flatMap((part) => {
    const keyEnd = part[0]?.text === "[" ? matchingToken(part, 0, "[", "]") + 1 : 1;
    const isKeyed = tokens[open]?.text === "{" && part[keyEnd]?.text === ":";
    const bound = part.slice(isKeyed ? keyEnd + 1 : 0).filter(({ text }) => text !== ".");
    if (/^[[{]$/.test(bound[0]?.text ?? "")) return boundIn(bound, 0);
    return bound[0]?.kind === "word" ? [bound[0].text] : [];
  });
}

/** What can stand after a type's `>`, and after no comparison: `(`, `|`, `[]` or `=>`, say. */
const AFTER_TYPES = /^(?:[(;,)\]}[|&{]|=>)$/;

/** The mark after the one at `at`, with `=>` whole. */
function markAfter(tokens: readonly Token[], at: number): string {
  const { kind, text } = tokens[at + 1] ?? { kind: "punct", text: ";" };
  return kind === "punct" ? text + (text === "=" ? (tokens[at + 2]?.text ?? "") : "") : "";
}

/** Whether the `<` at `at` opens an arrow function's own types, as in `= <T = A>(a: T) =>`. */
const opensDefaults = (tokens: readonly Token[], at: number): boolean =>
  /^(?:=|async)$/.test(tokens[at - 1]?.text ?? "");

/**
 * The end of the types that the `<` at `at` opens, as in `new Map<A, B>()` or `(a): Map<A, B> =>`,
 * or `at` itself for a comparison.
 */
function typesEnd(tokens: readonly Token[], at: number): number {
  let depth = 0;
  for (let i = at; i < tokens.length; i += 1) {
    const { kind, text } = tokens[i] ?? { kind: "punct", text: ";" };
    if (kind !== "punct") continue;
    const isArrow = tokens[i + 1]?.text === ">";
    // In `a < 1, b = c > (d)` the `=` begins another value, and only a default holds one in a type.
    if (text === ";" || (text === "=" && !isArrow && !opensDefaults(tokens, at))) break;
    if (text === "<") depth += 1;
    if (text === ">" && tokens[i - 1]?.text !== "=") depth -= 1;
    if (depth === 0) return AFTER_TYPES.test(markAfter(tokens, i)) ? i : at;
  }
  return at;
}

/** Where the name at `at`, with its type and its value, ends: a comma, a semicolon or a bracket. */
function declaratorEnd(tokens: readonly Token[], at: number): number {
  let depth = 0;
  // After a pattern `at` is the colon itself.
  let isType = tokens[at]?.text === ":" || tokens[at + 1]?.text === ":";
  for (let i = at; i < tokens.length; i += 1) {
    const { kind, text } = tokens[i] ?? { kind: "punct", text: ";" };
    if (kind !== "punct") continue;
    if (depth === 0 && (text === "," || text === ";")) return i;
    const opens = BRACKET.test(text) || (isType && text === "<");
    const closes = CLOSING.test(text) || (isType && text === ">" && tokens[i - 1]?.text !== "=");
    if (!isType && text === "<") i = typesEnd(tokens, i);
    else if (depth === 0 && text === "=" && tokens[i + 1]?.text !== ">") isType = false;
    depth += opens ? 1 : closes ? -1 : 0;
    if (depth < 0) return i;
  }
  return tokens.length;
}

/** Every name the `const` or `let` before `at` declares, as `a` and `b` in `const a = 1, b = 2`. */
function declaredAt(tokens: readonly Token[], at: number): string[] {
  const { kind = "punct", text = "" } = tokens[at] ?? {};
  const isPattern = kind === "punct" && /^[[{]$/.test(text);
  const names = isPattern ? boundIn(tokens, at) : kind === "word" ? [text] : [];
  const last = isPattern ? matchingToken(tokens, at, text, text === "[" ? "]" : "}") : at;
  const end = declaratorEnd(tokens, isPattern ? last + 1 : last);
  return tokens[end]?.text === "," ? [...names, ...declaredAt(tokens, end + 1)] : names;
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
    const declares = tokens[next]?.text ?? "";
    if (!DECLARED.has(declares)) return [];
    next += 1;
    if (declares === "const" || declares === "let") return declaredAt(tokens, next);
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
    // One path in place of a list is the package's own entry.
    const listed = typeof exported === "string" ? { ".": exported } : (exported ?? {});
    for (const [entry, file] of Object.entries(listed)) {
      const name = posix.join(manifest.name, entry);
      if (typeof file === "string") entries.set(name, posix.join(posix.dirname(path), file));
    }
  }
  return entries;
}

const isOwn = (path: string): boolean =>
  /^(?:apps|packages)\/[^/]+\/src\/.*(?<!\.d)\.tsx?$/.test(path);

interface Read {
  readonly path: string;
  readonly tokens: readonly Token[];
}

/** Everything the files take from one another, as `<path>:<name>`. */
function takenAnywhere(read: readonly Read[], entries: ReadonlyMap<string, string>): Set<string> {
  const used = new Set<string>();
  for (const { path, tokens } of read) {
    for (const { from, names } of takenBy(tokens)) {
      const plain = from.replace(/\?.*$/, "");
      const own = plain.startsWith(".") ? posix.join(posix.dirname(path), plain) : undefined;
      for (const name of names) used.add(`${own ?? entries.get(plain)}:${name}`);
    }
  }
  return used;
}

/**
 * The paths the files name in a string, as the build starts "src/pi/prompt.ts", without the dots
 * and the `${…}` before them. The address of an import counts in `takenAnywhere` alone.
 */
const pathsNamed = (read: readonly Read[]): string[] =>
  read.flatMap(({ tokens }) =>
    tokens.flatMap(({ kind, text }, at) =>
      kind === "string" &&
      /[\w-]\.tsx?$/.test(text) &&
      !/^(?:from|import)$/.test(tokens[at - 1]?.text ?? "")
        ? [text.replace(/^.*\}/s, "").replace(/^[./]+/, "")]
        : [],
    ),
  );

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
  const started = pathsNamed(read);
  return read.flatMap(({ path, text, tokens }) => {
    if (!isOwn(path) || used.has(`${path}:${ALL}`)) return [];
    const words = wordsOf(text);
    const uses = (name: string) => words.filter((word) => word === name).length;
    const spare = (name: string) =>
      name === "default" ? !started.some((end) => `/${path}`.endsWith(`/${end}`)) : uses(name) < 2;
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
