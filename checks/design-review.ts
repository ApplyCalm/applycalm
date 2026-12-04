import { lineOf, withoutComments, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// Rule 30: every state an end-to-end test waits for is reviewed as a designer would. `shown`
// waits and then reviews, so it alone calls Playwright's own wait.
const e2eCode = /^apps\/desktop\/tests\/e2e\/.*\.tsx?$/;
const SHOWN = "apps/desktop/tests/e2e/shown.ts";
const bareWait = /\.waitFor\s*\(/g;

/** Rule 30: no end-to-end test waits for a state without the design review of `shown`. */
export function findDesignReviewFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => e2eCode.test(file.path) && file.path !== SHOWN)
    .flatMap((file) => {
      const lines = file.text.split("\n");
      return [...withoutComments(file.text).matchAll(bareWait)].map((match) => {
        const line = lineOf(file.text, match.index);
        return {
          check: "design-review",
          file: file.path,
          message: `Line ${line} waits without the design review: ${lines[line - 1]?.trim() ?? ""}`,
          fix: "Wait with shown(locator) from app.ts, which then reviews the screen as a designer would.",
        };
      });
    });
}

export const isE2eCode = (path: string): boolean => e2eCode.test(path);
