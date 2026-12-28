// The end-to-end files of the guard release suite (ENGINEERING §2.1): each one that starts the
// local form server or drives a real tab. Together they hold every try to submit.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** What a test file imports when it opens the form server's pages, itself or on a tab of its own. */
const FORMS = ['"../forms/server.ts"', '"./tab-host-run.ts"'];

/** The test files in `folder` that open the form server's pages. Fails when there is none. */
export function formSuites(folder: string): string[] {
  const suites = readdirSync(folder)
    .filter((name) => name.endsWith(".e2e.ts"))
    .filter((name) => {
      const text = readFileSync(join(folder, name), "utf8");
      return FORMS.some((helper) => text.includes(helper));
    })
    .toSorted();
  if (suites.length === 0) throw new Error(`${folder} holds no test of the forms.`);
  return suites;
}
