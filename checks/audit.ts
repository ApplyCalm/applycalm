import { spawnSync } from "node:child_process";

// The owner approved this XML-only tarball on 2026-12-22. Bun applies an ignore to every copy.
const integrity =
  "sha512-uysumyrvkUX0rX/dEVqt8gC3sTBzd4zoWfLeS29nb53imdaXVvLINYXTI2GNqzaMuvacNx4uJQ8+b3zXR0pkgQ==";

export function plistException(lock: unknown): string[] {
  if (!lock || typeof lock !== "object" || !("packages" in lock)) return [];
  if ("patchedDependencies" in lock) {
    const patches = lock.patchedDependencies;
    if (!patches || typeof patches !== "object" || Array.isArray(patches)) return [];
    if (Object.keys(patches).some((name) => name === "plist" || name.startsWith("plist@")))
      return [];
  }
  const entries = lock.packages;
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) return [];
  let found = false;
  for (const [key, entry] of Object.entries(entries)) {
    if (!Array.isArray(entry) || typeof entry[0] !== "string") return [];
    if (key !== "plist" && !key.endsWith("/plist") && !entry[0].startsWith("plist@")) continue;
    if (
      key !== "plist" ||
      entry[0] !== "plist@3.1.0" ||
      entry[1] !== "" ||
      entry.length !== 4 ||
      entry[3] !== integrity
    )
      return [];
    found = true;
  }
  return found ? ["--ignore=GHSA-rwwr-mcmf-whxp"] : [];
}

if (import.meta.main) {
  const lock: unknown = Bun.JSONC.parse(
    await Bun.file(new URL("../bun.lock", import.meta.url)).text(),
  );
  const args = ["audit", ...process.argv.slice(2), ...plistException(lock)];
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
