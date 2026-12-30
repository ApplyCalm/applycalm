import type { Finding } from "./lib.ts";

const dependencyFields = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];
// What follows the first hyphen are letters, digits and hyphens between points, as npm reads it.
const exactVersion = /^\d+\.\d+\.\d+(?:-[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Every dependency of one package.json, as name and version. */
export function readDependencies(manifestText: string): [string, string][] {
  const manifest: unknown = JSON.parse(manifestText);
  if (!isRecord(manifest)) return [];
  const found: [string, string][] = [];
  for (const field of dependencyFields) {
    const block = manifest[field];
    if (!isRecord(block)) continue;
    for (const [name, version] of Object.entries(block)) found.push([name, String(version)]);
  }
  return found;
}

/** A version must be an exact pin, and the package must be on the approved list. */
export function findPinFaults(
  file: string,
  manifestText: string,
  approved: readonly string[],
): Finding[] {
  const findings: Finding[] = [];
  for (const [name, version] of readDependencies(manifestText)) {
    if (!exactVersion.test(version) && !version.startsWith("workspace:")) {
      findings.push({
        check: "pins",
        file,
        message: `"${name}" has the version "${version}", which is not an exact version.`,
        fix: `Write the exact version, such as "1.2.3", then run \`bun install\`.`,
      });
    }
    if (!approved.includes(name)) {
      findings.push({
        check: "pins",
        file,
        message: `"${name}" is not in approved-dependencies.txt.`,
        fix: "Ask the owner. After a yes, add the line `<name>: <reason>` to approved-dependencies.txt.",
      });
    }
  }
  return findings;
}
