// Layer boundaries (CHECKS.md "Layers"): non-Electron packages never import electron, and
// cross-package imports go only through declared package.json exports.
import { dirname, posix } from "node:path";
import { withoutComments, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

const NO_ELECTRON_PREFIXES = [
  "packages/core/src/",
  "packages/resume-engine/src/",
  "packages/ui/src/",
  "packages/harness-bridge/src/",
];

const IMPORT_SPEC =
  /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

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
    const exportsObj =
      "exports" in parsed && typeof parsed.exports === "object" && parsed.exports !== null
        ? parsed.exports
        : undefined;
    if (name === undefined || exportsObj === undefined) continue;
    map.set(name, new Set(Object.keys(exportsObj)));
  }
  return map;
}

function packageRootOf(file: string): string {
  const parts = file.split("/");
  return parts.slice(0, 2).join("/");
}

function checkSpecifier(
  file: string,
  specifier: string,
  exportsByPkg: ReadonlyMap<string, ReadonlySet<string>>,
): Finding | undefined {
  if (specifier === "electron" && NO_ELECTRON_PREFIXES.some((prefix) => file.startsWith(prefix))) {
    return fault(
      file,
      `Imports "electron" from a non-Electron package.`,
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
    const target = posix.normalize(posix.join(dirname(file), specifier));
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
    const code = withoutComments(file.text);
    for (const match of code.matchAll(IMPORT_SPEC)) {
      const specifier = match[1] ?? match[2];
      if (specifier === undefined) continue;
      const found = checkSpecifier(file.path, specifier, exportsByPkg);
      if (found !== undefined) findings.push(found);
    }
  }
  return findings;
}
