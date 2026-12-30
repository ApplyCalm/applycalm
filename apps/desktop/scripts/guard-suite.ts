// The end-to-end files of the guard release suite (ENGINEERING §2.1): each one that starts the
// local form server or drives a real tab. Together they hold every try to submit.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Starts the form server, and drives a tab of its own on its pages.
const STARTS = "startFormServer";
const HOST = "tab-host-run.ts";

/** Whether the test file `name`, or a file beside it that it imports, opens the server's pages. */
function opensForms(folder: string, name: string, seen = new Set<string>()): boolean {
  if (name === HOST) return true;
  if (seen.has(name)) return false;
  seen.add(name);
  const text = readFileSync(join(folder, name), "utf8");
  if (text.includes(STARTS)) return true;
  const beside = [...text.matchAll(/(?:from |import |import\()"\.\/([^"/]+\.ts)"/g)].flatMap(
    ([, file]) => file ?? [],
  );
  return beside.some((file) => opensForms(folder, file, seen));
}

/** The test files in `folder` that open the form server's pages. Fails when there is none. */
export function formSuites(folder: string): string[] {
  const suites = readdirSync(folder)
    .filter((name) => name.endsWith(".e2e.ts") && opensForms(folder, name))
    .toSorted();
  if (suites.length === 0) throw new Error(`${folder} holds no test of the forms.`);
  return suites;
}
