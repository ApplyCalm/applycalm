import { readFile } from "node:fs/promises";
import { join, relative, isAbsolute } from "node:path";
import { isMissing } from "./file-errors.ts";

/** The type each file of the page is served with. A file of another type is not served. */
export const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

/** The file under `root` that a request for `urlPath` names, or undefined when it would leave `root`. */
export function assetPath(root: string, urlPath: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    // A malformed escape is a request the page could not have made from a real file name.
    return undefined;
  }
  const wanted = decoded === "" || decoded === "/" ? "index.html" : decoded;
  const file = join(root, wanted);
  const inside = relative(root, file);
  if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) return undefined;
  return file;
}

/** The bytes of `file`, or undefined when it is not there. */
export async function readAsset(file: string) {
  try {
    return await readFile(file);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}
