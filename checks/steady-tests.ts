import type { Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// Rule 18: a test gives the same answer every time. The tests under checks/ hold these
// faults as data, so only the tests of the app and its packages are read.
const testCode = /^(apps|packages)\/[^/]+\/tests\/.*\.ts$/;
const notRun = [
  /\b(?:test|it|describe|suite)\.(?:skip|only|todo)\b/,
  /\{[^}]*\b(?:skip|only|todo)\s*:/,
  /\bt\.(?:skip|todo)\(/,
];
const unsteady = [
  /\bwaitForTimeout\(/,
  /\bawait\s+new\s+Promise\b[^;]*\bsetTimeout\(/,
  /\bawait\s+(?:sleep|delay|wait)\(/,
  /\{[^}]*\bretr(?:y|ies)\s*:/,
];

function lineFaults(line: string): string[] {
  const code = line.trim();
  if (notRun.some((pattern) => pattern.test(line))) {
    return [`skips, focuses or leaves a test unfinished: ${code}`];
  }
  if (unsteady.some((pattern) => pattern.test(line)))
    return [`retries or waits a fixed time: ${code}`];
  return [];
}

/** Rule 18: no test is skipped, focused, left unfinished or retried, and none waits a fixed time. */
export function findSteadyTestFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => testCode.test(file.path))
    .flatMap((file) =>
      file.text.split("\n").flatMap((line, index) =>
        lineFaults(line).map((fault) => ({
          check: "steady-tests",
          file: file.path,
          message: `Line ${index + 1} ${fault}`,
          fix: "Run the test every time, and wait for the state it needs, never for a time.",
        })),
      ),
    );
}

export const isAppTest = (path: string): boolean => testCode.test(path);
