import { blankStrings } from "./lexer.ts";
import { lineOf, withoutComments, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// Rule 18: a test gives the same answer every time. The tests under checks/ hold these
// faults as data, so only the tests of the app and its packages are read.
const testCode = /^(apps|packages)\/[^/]+\/tests\/.*\.tsx?$/;
const testName = String.raw`(?:"[^"\n]*"|'[^'\n]*'|` + "`[^`]*`)";
// Options count only where a test call takes them, so test data with a `skip` key passes.
const testOptions = (keys: string): RegExp =>
  new RegExp(
    String.raw`\b(?:test|it|describe|suite)\s*\(\s*(?:${testName}\s*,\s*)?\{[^}]*?\b(?:${keys})\s*:(?!\s*false\b)`,
    "g",
  );
const notRun = [
  /\b(?:test|it|describe|suite)\.(?:skip|only|todo)\b/g,
  testOptions("skip|only|todo"),
  /\b\w+\.(?:skip|todo)\s*\(/g,
];
const unsteady = [
  /\bwaitForTimeout\s*\(/g,
  /\bawait\s+new\s+Promise\b[^;]*?\bsetTimeout\s*\(/g,
  /\bawait\s+(?:sleep|delay|wait|setTimeout|Bun\.sleep|scheduler\.wait)\s*\(/g,
  testOptions("retry|retries"),
];

/** What stands before a text that can be a script: a template's own mark, or a page's `evaluate(`. */
const PAGE_SCRIPT = /[`}]$|\bevaluate\w*\(\s*["']$/;

function linesMatching(code: string, patterns: readonly RegExp[]): Set<number> {
  return new Set(
    patterns.flatMap((pattern) => [...code.matchAll(pattern)].map((m) => lineOf(code, m.index))),
  );
}

/** One fault per line, where the match starts. A line that skips a test is not also a wait. */
function faultsIn({ path, text }: TextFile): Array<{ line: number; fault: string }> {
  // What a string in quotes writes runs nothing, and its quotes stay for a test's title.
  const written = withoutComments(path, text);
  const code = blankStrings(written, (at) =>
    PAGE_SCRIPT.test(written.slice(Math.max(0, at - 80), at)),
  );
  const shown = text.split("\n");
  const skipped = linesMatching(code, notRun);
  const waits = [...linesMatching(code, unsteady)].filter((line) => !skipped.has(line));
  return [
    ...[...skipped].map((line) => ({ line, fault: "skips, focuses or leaves a test unfinished" })),
    ...waits.map((line) => ({ line, fault: "retries or waits a fixed time" })),
  ]
    .toSorted((a, b) => a.line - b.line)
    .map(({ line, fault }) => ({ line, fault: `${fault}: ${shown[line - 1]?.trim() ?? ""}` }));
}

/** Rule 18: no test is skipped, focused, left unfinished or retried, and none waits a fixed time. */
export function findSteadyTestFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => testCode.test(file.path))
    .flatMap((file) =>
      faultsIn(file).map(({ line, fault }) => ({
        check: "steady-tests",
        file: file.path,
        message: `Line ${line} ${fault}`,
        fix: "Run the test every time, and wait for the state it needs, never for a time.",
      })),
    );
}

export const isAppTest = (path: string): boolean => testCode.test(path);
