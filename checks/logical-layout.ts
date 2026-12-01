import type { Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// ARCHITECTURE §12.3: layout uses start and end, so Arabic mirrors it. These name a side instead.
const appCode = /^apps\/[^/]+\/src\/.*\.(tsx?|css)$/;
const suffix = String.raw`(?:-[\w.\[\]/%]+)`;
const sideClass = new RegExp(
  String.raw`(?<![\w-])(?:[\w\[\]&@.]+:)*!?-?(?:` +
    String.raw`(?:m[lr]|p[lr]|scroll-[mp][lr])${suffix}+|` +
    String.raw`(?:left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr]|` +
    String.raw`(?:text|float|clear)-(?:left|right)|origin-(?:top-|bottom-)?(?:left|right))${suffix}*` +
    String.raw`)(?![\w-])`,
  "g",
);
const sideProperties = [
  /(?:^|[\s;{])(?:margin|padding|border|scroll-margin|scroll-padding|inset)-(?:left|right)\b/,
  /(?:^|[\s;{])border-(?:top|bottom)-(?:left|right)-radius\b/,
  /(?:^|[\s;{])(?:left|right)\s*:/,
  /(?:text-align|float|clear)\s*:\s*(?:left|right)\b/,
];

/** Blanks out comments and keeps the line count, so a line number still points at its line. */
function withoutComments(text: string): string[] {
  const blanked = text.replaceAll(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replaceAll(/[^\n]/g, " "),
  );
  return blanked.split("\n").map((line) => line.replace(/(^|\s)\/\/.*$/, "$1"));
}

function lineFaults(path: string, line: string): string[] {
  if (path.endsWith(".css")) {
    return sideProperties.some((pattern) => pattern.test(line)) ? [line.trim()] : [];
  }
  return [...line.matchAll(sideClass)].map((match) => match[0]);
}

/** Rule 23 and ARCHITECTURE §12.3: no left or right in a class, a style or a style sheet. */
export function findLayoutFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => appCode.test(file.path))
    .flatMap((file) =>
      withoutComments(file.text).flatMap((line, index) =>
        lineFaults(file.path, line).map((found) => ({
          check: "logical-layout",
          file: file.path,
          message: `Line ${index + 1} names left or right: ${found}`,
          fix: "Use start and end: ms-, me-, ps-, pe-, start-, end-, text-start, margin-inline-start.",
        })),
      ),
    );
}

export const isAppCode = (path: string): boolean => appCode.test(path);
