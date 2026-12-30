// Layer boundaries (CHECKS.md "Layers"): only apps/desktop and packages/browser-engine may import
// electron (or electron/*), and cross-package imports go only through declared package.json exports.
import { posix } from "node:path";
import { tokenize, type Token } from "./lexer.ts";
import type { Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

const ELECTRON_ALLOWED_PREFIXES = ["apps/desktop/src/", "packages/browser-engine/src/"];

function fault(file: string, message: string, fix: string): Finding {
  return { check: "layers", file, message, fix };
}

export function isLayerSource(path: string): boolean {
  return /^(?:apps|packages)\/[^/]+\/src\/.*\.tsx?$/.test(path);
}

/** Reads `@applycalm/*` package exports from each `packages/<name>/package.json`. */
export function readPackageExports(
  manifests: readonly TextFile[],
): Map<string, ReadonlySet<string>> {
  const map = new Map<string, ReadonlySet<string>>();
  for (const manifest of manifests) {
    if (!/^packages\/[^/]+\/package\.json$/.test(manifest.path)) continue;
    const parsed: unknown = JSON.parse(manifest.text);
    if (typeof parsed !== "object" || parsed === null) continue;
    const name = "name" in parsed && typeof parsed.name === "string" ? parsed.name : undefined;
    if (name === undefined) continue;
    const rawExports = "exports" in parsed ? parsed.exports : undefined;
    if (typeof rawExports === "string") map.set(name, new Set(["."]));
    else if (typeof rawExports === "object" && rawExports !== null)
      map.set(name, new Set(Object.keys(rawExports)));
    else map.set(name, new Set());
  }
  return map;
}

const packageRootOf = (file: string): string => file.split("/").slice(0, 2).join("/");

const isWord = (token: Token | undefined, text: string): boolean =>
  token?.kind === "word" && token.text === text;
const isPunct = (token: Token | undefined, text: string): boolean =>
  token?.kind === "punct" && token.text === text;

function collectFromClause(tokens: readonly Token[], start: number): string | undefined {
  let depth = 0;
  for (let i = start; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (isPunct(token, "{")) depth += 1;
    else if (isPunct(token, "}")) depth = Math.max(0, depth - 1);
    else if (depth === 0 && isPunct(token, ";")) return undefined;
    else if (depth === 0 && isWord(token, "from") && tokens[i + 1]?.kind === "string") {
      return tokens[i + 1]?.text;
    } else if (
      depth === 0 &&
      ["const", "function", "class", "interface"].some((word) => isWord(token, word))
    ) {
      return undefined;
    }
  }
  return undefined;
}

function specifiersIn(tokens: readonly Token[]): string[] {
  const specs: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const next = tokens[i + 1];
    if ((isWord(token, "import") || isWord(token, "require")) && isPunct(next, "(")) {
      if (tokens[i + 2]?.kind === "string") specs.push(tokens[i + 2]?.text ?? "");
      continue;
    }
    if (isWord(token, "import") && next?.kind === "string") {
      specs.push(next.text);
      continue;
    }
    if (isWord(token, "import") || isWord(token, "export")) {
      const spec = collectFromClause(tokens, i + 1);
      if (spec !== undefined) specs.push(spec);
    }
  }
  return specs;
}

/** The files a page starts as workers, each named as `new URL("./file.ts", import.meta.url)`. */
function workerSpecifiers(tokens: readonly Token[]): string[] {
  return tokens.flatMap((token, at) => {
    const [open, file, comma, base] = tokens.slice(at + 1, at + 5);
    const named = isWord(token, "URL") && isPunct(open, "(") && file?.kind === "string";
    return named && isPunct(comma, ",") && isWord(base, "import") ? [file.text] : [];
  });
}

/** What a file still imports as it runs: an `import type` or `export type` is gone by then. */
export function valueSpecifiers(text: string): string[] {
  const tokens = tokenize(text);
  const typesOnly = (at: number): boolean =>
    (isWord(tokens[at], "import") || isWord(tokens[at], "export")) &&
    isWord(tokens[at + 1], "type") &&
    !isWord(tokens[at + 2], "from");
  return [
    ...specifiersIn(tokens.filter((_token, at) => !typesOnly(at))),
    ...workerSpecifiers(tokens),
  ];
}

function checkSpecifier(
  file: string,
  named: string,
  exportsByPkg: ReadonlyMap<string, ReadonlySet<string>>,
): Finding | undefined {
  // Vite takes what follows a question mark, as in `@applycalm/core/looks?worker`.
  const specifier = named.replace(/\?.*$/, "");
  const isElectron = specifier === "electron" || specifier.startsWith("electron/");
  if (isElectron && !ELECTRON_ALLOWED_PREFIXES.some((prefix) => file.startsWith(prefix))) {
    return fault(
      file,
      `Imports "${specifier}" from a non-Electron package.`,
      "Keep Electron imports inside apps/desktop or packages/browser-engine.",
    );
  }
  if (specifier.startsWith("@applycalm/")) {
    const parts = specifier.split("/");
    const pkg = `${parts[0]}/${parts[1]}`;
    const subpath = parts.length <= 2 ? "." : `./${parts.slice(2).join("/")}`;
    const declared = exportsByPkg.get(pkg);
    if (declared !== undefined && !declared.has(subpath)) {
      return fault(
        file,
        `Imports undeclared package subpath "${specifier}".`,
        `Import an entry declared in ${pkg}'s package.json exports.`,
      );
    }
  }
  if (specifier.startsWith(".")) {
    const target = posix.normalize(posix.join(posix.dirname(file), specifier));
    const root = packageRootOf(file);
    if (!target.startsWith(`${root}/`) && target !== root) {
      return fault(
        file,
        `Relative import "${specifier}" escapes ${root}.`,
        "Import other packages through their @applycalm/* package exports.",
      );
    }
  }
  return undefined;
}

export function findLayerFaults(
  files: readonly TextFile[],
  exportsByPkg: ReadonlyMap<string, ReadonlySet<string>>,
): Finding[] {
  const findings: Finding[] = [];
  for (const file of files) {
    for (const specifier of specifiersIn(tokenize(file.text))) {
      const found = checkSpecifier(file.path, specifier, exportsByPkg);
      if (found !== undefined) findings.push(found);
    }
  }
  return findings;
}
