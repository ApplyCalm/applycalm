import { lineOf, withoutComments, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// Rule 30: every state an end-to-end test waits for is reviewed as a designer would. `shown`,
// `shownAt` and `shownWhen` wait and then review, so shown.ts alone calls Playwright's own waits.
// A wait for an event, such as `waitForEvent` or `waitForLoadState`, waits for no screen.
const e2eCode = /^apps\/desktop\/tests\/e2e\/.*\.tsx?$/;
const SHOWN = "apps/desktop/tests/e2e/shown.ts";
const dottedWait = /\.waitFor(?:Function|URL|Selector)?\s*\(/g;
const bracketWait = /\[\s*(["'`])waitFor(?:Function|URL|Selector)?\1\s*\]\s*\(/g;
const plainString = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.|\$(?!\{))*`/g;
const blank = (text: string): string => text.replaceAll(/[^\n]/g, " ");

/** The offset of each wait in `text` that skips the review, a name in a string left out. */
function waitsIn(text: string): number[] {
  const code = withoutComments(text);
  const dotted = [...code.replaceAll(plainString, blank).matchAll(dottedWait)];
  return [...dotted, ...code.matchAll(bracketWait)]
    .map((match) => match.index)
    .toSorted((one, other) => one - other);
}

/** Rule 30: no end-to-end test waits for a state without the design review of `shown`. */
export function findDesignReviewFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => e2eCode.test(file.path) && file.path !== SHOWN)
    .flatMap((file) => {
      const lines = file.text.split("\n");
      return waitsIn(file.text).map((offset) => {
        const line = lineOf(file.text, offset);
        return {
          check: "design-review",
          file: file.path,
          message: `Line ${line} waits without the design review: ${lines[line - 1]?.trim() ?? ""}`,
          fix: "Wait with shown(locator), shownAt(page, address) or shownWhen(page, test) from app.ts, which then review the screen as a designer would.",
        };
      });
    });
}

export const isE2eCode = (path: string): boolean => e2eCode.test(path);
