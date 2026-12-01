import { join, relative, isAbsolute } from "node:path";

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
