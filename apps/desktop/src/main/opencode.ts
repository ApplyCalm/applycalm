import { statSync } from "node:fs";
import { userInfo } from "node:os";
import { delimiter, join, parse } from "node:path";
import { isMissing } from "./file-errors.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";

// OpenCode gives these sources precedence over ApplyCalm's per-run permissions.
function managedFiles(platform: NodeJS.Platform) {
  if (platform === "darwin") {
    const directory = "/Library/Managed Preferences";
    const name = "ai.opencode.managed.plist";
    return [
      "/Library/Application Support/opencode",
      join(directory, name),
      join(directory, userInfo().username, name),
    ];
  }
  if (platform === "win32")
    return [
      join(parse(process.env["SystemRoot"] ?? process.execPath).root, "ProgramData", "opencode"),
    ];
  return ["/etc/opencode"];
}

function managed(path: string) {
  try {
    statSync(path);
    return true;
  } catch (error) {
    return !isMissing(error);
  }
}

export function openCodeInstallation(roots: SearchRoots, sources = managedFiles(roots.platform)) {
  if (sources.some(managed)) return undefined;
  const found = findTool(PROVIDERS.opencode, roots, null);
  return found
    ? {
        program: found.path,
        path: roots.pathDirs.join(delimiter),
        home: roots.home,
        ...(roots.dataHome ? { dataHome: roots.dataHome } : {}),
      }
    : undefined;
}
