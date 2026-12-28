// The app's page runs in a browser, which has none of Node's modules. A build drops the parts of a
// file the page does not use, so it hides such an import. The dev server serves each file whole, and
// the dev window stays empty. This follows every import of the page's code, file by file.
import { isBuiltin } from "node:module";
import { posix } from "node:path";
import { valueSpecifiers } from "./layers.ts";
import type { Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

const PAGE = /^apps\/desktop\/src\/renderer\/.*\.tsx?$/;

/** The file behind each `@applycalm/*` import, such as `@applycalm/core/job-groups`. */
function entryFiles(manifests: readonly TextFile[]): Map<string, string> {
  const entries = new Map<string, string>();
  for (const { path, text } of manifests) {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) continue;
    if (!("name" in parsed) || typeof parsed.name !== "string" || !("exports" in parsed)) continue;
    const { name, exports } = parsed;
    const listed: object =
      typeof exports === "object" && exports !== null ? exports : { ".": exports };
    for (const [entry, file] of Object.entries(listed))
      if (typeof file === "string")
        entries.set(posix.join(name, entry), posix.join(posix.dirname(path), file));
  }
  return entries;
}

const isCode = (path: string): boolean => /^$|^\.[cm]?[jt]sx?$/.test(posix.extname(path));

/** The imports of the page's code as it runs, each with the project's own file it names, if any. */
function importsOf(file: TextFile, entries: ReadonlyMap<string, string>) {
  return valueSpecifiers(file.text).map((named) => {
    // Vite takes what follows a question mark, as in `./worker.ts?worker`.
    const specifier = named.split("?")[0] ?? named;
    const relative = specifier.startsWith(".");
    const own = relative || specifier.startsWith("@applycalm/");
    const target = relative
      ? posix.join(posix.dirname(file.path), specifier)
      : entries.get(specifier);
    return { named, builtin: isBuiltin(specifier), own, target };
  });
}

/**
 * Refuses each file the page's code loads that imports a module of Node, with the way to it, and
 * each import of the project's own code that names no file, since nobody could follow it.
 */
export function findPageImportFaults(
  files: readonly TextFile[],
  manifests: readonly TextFile[],
): Finding[] {
  const entries = entryFiles(manifests);
  const texts = new Map(files.map((file) => [file.path, file]));
  const ways = new Map<string, readonly string[]>();
  for (const path of texts.keys()) if (PAGE.test(path)) ways.set(path, [path]);
  const findings: Finding[] = [];
  // A Map gives also the files added while it is walked.
  for (const [path, way] of ways) {
    const imports = importsOf(texts.get(path) ?? { path, text: "" }, entries);
    for (const { named, builtin, own, target } of imports) {
      const known = target !== undefined && texts.has(target);
      if (known && !ways.has(target)) ways.set(target, [...way, target]);
      if (builtin)
        findings.push({
          check: "page-imports",
          file: path,
          message: `Imports "${named}", and the app's page loads this file: ${way.join(" > ")}.`,
          fix: "Move what the page needs into a file of its own that imports nothing of Node.",
        });
      if (own && !known && (target === undefined || isCode(target)))
        findings.push({
          check: "page-imports",
          file: path,
          message: `Imports "${named}", which names no file this check can follow.`,
          fix: "Name the file with its ending, or one path for the entry in the package's exports.",
        });
    }
  }
  return findings;
}
