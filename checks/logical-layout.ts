import { lineOf, withoutComments, withoutToolDescriptions, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// ARCHITECTURE §12.3: layout uses start and end, so Arabic mirrors it. These name a side instead.
const appCode = /^(apps|packages)\/[^/]+\/src\/.*\.(tsx?|css)$/;
const suffix = String.raw`(?:-[\w.\[\]/%]+)`;
const sideClass = new RegExp(
  String.raw`(?<![\w-])(?:[\w\[\]&@.]+:)*!?-?(?:` +
    String.raw`(?:m[lr]|p[lr]|scroll-[mp][lr])${suffix}+|` +
    String.raw`(?:left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr]|` +
    String.raw`(?:text|float|clear)-(?:left|right)|origin-(?:top-|bottom-)?(?:left|right)|` +
    String.raw`(?:bg|object)-(?:left|right)|bg-(?:linear|gradient)-to-[tb]?[lr])${suffix}*` +
    String.raw`)(?![\w-])`,
  "g",
);
const sideProperties = [
  /(?:^|[\s;{])(?:margin|padding|border|scroll-margin|scroll-padding|inset)-(?:left|right)\b/,
  /(?:^|[\s;{])border-(?:top|bottom)-(?:left|right)-radius\b/,
  /(?:^|[\s;{])(?:left|right)\s*:/,
  /(?:text-align|float|clear)\s*:\s*(?:left|right)\b/,
];
// Four values give top, right, bottom and left, so a different right and left names a side.
const fourValues =
  /(?:^|[\s;{])(?:margin|padding|inset)\s*:\s*([^\s;{}]+)\s+([^\s;{}]+)\s+([^\s;{}]+)\s+([^\s;{}!]+)/g;
const stringLiteral = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
const sideStyleName =
  /\b(?:(?:margin|padding|border|scrollMargin|scrollPadding|inset)(?:Left|Right)\w*|border(?:Top|Bottom)(?:Left|Right)Radius)\b/g;
const styleObject = /\bstyle\s*=\s*\{\{[^}]*\}\}/g;
// The debugger protocol's own name for the main mouse button, which no layout reads.
const mouseButton = /\bbutton: "left"/g;
const sideKey = /\b(?:left|right)(?=\s*:)/g;

interface Found {
  readonly offset: number;
  readonly text: string;
}

function cssFaults(line: string): string[] {
  const asymmetric = [...line.matchAll(fourValues)].some((values) => values[2] !== values[4]);
  return asymmetric || sideProperties.some((pattern) => pattern.test(line)) ? [line.trim()] : [];
}

const matchesOf = (text: string, pattern: RegExp, base = 0): Found[] =>
  [...text.matchAll(pattern)].map((match) => ({ offset: base + match.index, text: match[0] }));

/** In code, a class lives in a string, and a style in a style object or a style's name. */
function codeFaults(text: string): Found[] {
  const code = text.replaceAll(mouseButton, (named) => " ".repeat(named.length));
  const inStrings = [...code.matchAll(stringLiteral)].flatMap((literal) => {
    const withoutCode = literal[0].replaceAll(/\$\{[^}]*\}/g, (part) => " ".repeat(part.length));
    return matchesOf(withoutCode, sideClass, literal.index);
  });
  const inStyles = [...code.matchAll(styleObject)].flatMap((style) =>
    matchesOf(style[0], sideKey, style.index),
  );
  return [...inStrings, ...inStyles, ...matchesOf(code, sideStyleName)].toSorted(
    (a, b) => a.offset - b.offset,
  );
}

function faultsIn(path: string, text: string): Array<{ line: number; found: string }> {
  const code = withoutToolDescriptions(path, withoutComments(path, text));
  if (path.endsWith(".css")) {
    return code
      .split("\n")
      .flatMap((line, index) => cssFaults(line).map((found) => ({ line: index + 1, found })));
  }
  return codeFaults(code).map((found) => ({ line: lineOf(code, found.offset), found: found.text }));
}

/** Rule 23 and ARCHITECTURE §12.3: no left or right in a class, a style or a style sheet. */
export function findLayoutFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => appCode.test(file.path))
    .flatMap((file) =>
      faultsIn(file.path, file.text).map(({ line, found }) => ({
        check: "logical-layout",
        file: file.path,
        message: `Line ${line} names left or right: ${found}`,
        fix: "Use start and end: ms-, me-, ps-, pe-, start-, end-, text-start, margin-inline-start.",
      })),
    );
}

export const isAppCode = (path: string): boolean => appCode.test(path);
