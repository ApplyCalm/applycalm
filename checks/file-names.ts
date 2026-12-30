import type { Finding } from "./lib.ts";

/** The names Windows keeps for devices, with any ending or none. */
const DEVICE = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
/** A character Windows refuses in a name, or a dot or a space it drops at the end. */
const REFUSED = /[<>:"|?*\\]|[. ]$/;

const fault = (file: string, message: string): Finding => ({
  check: "file-names",
  file,
  message,
  fix: "Rename it, and every place that names it.",
});

/** Every folder that holds `file`, in lower case. */
function foldersOf(file: string): string[] {
  const parts = file.toLowerCase().split("/");
  return parts.slice(1).map((_, at) => parts.slice(0, at + 1).join("/"));
}

/** Git checks a project out on Windows only when Windows can hold each path. */
export function findNameFaults(files: readonly string[]): Finding[] {
  const seen = new Set<string>();
  const folders = new Set(files.flatMap(foldersOf));
  return files.flatMap((file) => {
    const folded = file.toLowerCase();
    const twin = seen.has(folded);
    seen.add(folded);
    if (folders.has(folded)) return [fault(file, "A folder differs from it only in case.")];
    if (twin) return [fault(file, "Another path differs from it only in case.")];
    const kept = file.split("/").some((part) => DEVICE.test(part) || REFUSED.test(part));
    return kept ? [fault(file, "Windows cannot hold this name.")] : [];
  });
}
