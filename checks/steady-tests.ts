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

/** `holdClock` is the tests' own helper for it, which a file imports. */
const holdsAtTop = /^(?:mock\.timers\.enable|holdClock)\s*\(/;
const holdsInBefore = /\btimers\.enable\s*\(|\bholdClock\b/;

/**
 * The lines that hold the clock from the first test of a file or a group on, in a `before` or
 * outside every test. One process runs many test files, so it then stands still for all of them.
 */
function heldForAll(code: string): Set<number> {
  /** How far the open `before` is indented. */
  let open: number | undefined;
  return new Set(
    code.split("\n").flatMap((line, at) => {
      const indent = line.search(/\S/);
      const isNext = indent !== -1 && !/^\s*[)}\]]/.test(line);
      if (/^\s*before\s*\(/.test(line)) open = indent;
      else if (open !== undefined && isNext && indent <= open) open = undefined;
      const holds = open === undefined ? holdsAtTop : holdsInBefore;
      return holds.test(line) ? [at + 1] : [];
    }),
  );
}

/** What stands before a text that can be a script: a template's own mark, or a page's `evaluate(`. */
const PAGE_SCRIPT = /[`}]$|\bevaluate\w*\(\s*["']$/;

function linesMatching(code: string, patterns: readonly RegExp[]): Set<number> {
  return new Set(
    patterns.flatMap((pattern) => [...code.matchAll(pattern)].map((m) => lineOf(code, m.index))),
  );
}

const RUNS = "Run the test every time, and wait for the state it needs, never for a time.";
const HOLDS =
  "Hold the clock in each test that needs it, and give it back at the end of that test.";

interface Fault {
  readonly line: number;
  readonly fault: string;
  readonly fix: string;
}

/** One fault per line, where the match starts. A line that skips a test is not also a wait. */
function faultsIn({ path, text }: TextFile): Fault[] {
  // What a string in quotes writes runs nothing, and its quotes stay for a test's title.
  const written = withoutComments(path, text);
  const code = blankStrings(written, (at) =>
    PAGE_SCRIPT.test(written.slice(Math.max(0, at - 80), at)),
  );
  const shown = text.split("\n");
  const skipped = linesMatching(code, notRun);
  const waits = [...linesMatching(code, unsteady)].filter((line) => !skipped.has(line));
  const found = (lines: Iterable<number>, fault: string, fix: string) =>
    [...lines].map((line) => ({ line, fault: `${fault}: ${shown[line - 1]?.trim() ?? ""}`, fix }));
  return [
    ...found(skipped, "skips, focuses or leaves a test unfinished", RUNS),
    ...found(waits, "retries or waits a fixed time", RUNS),
    ...found(heldForAll(code), "holds the clock for every test of the run", HOLDS),
  ].toSorted((a, b) => a.line - b.line);
}

/** Rule 18: no test is skipped, focused, left unfinished or retried, none waits a fixed time and no
 * file holds the clock for all of them. */
export function findSteadyTestFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => testCode.test(file.path))
    .flatMap((file) =>
      faultsIn(file).map(({ line, fault, fix }) => ({
        check: "steady-tests",
        file: file.path,
        message: `Line ${line} ${fault}`,
        fix,
      })),
    );
}

export const isAppTest = (path: string): boolean => testCode.test(path);
