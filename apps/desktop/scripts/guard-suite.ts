// Prints the end-to-end files of the guard release suite (ENGINEERING §2.1): each one that starts
// the local form server or drives a real tab. Together they hold every try to submit. No file opens the Lever
// or the Ashby page yet (Next 381).
//   bun apps/desktop/scripts/guard-suite.ts 1/4   the first of four parts, for one of four runners
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** What a test file imports when it opens the form server's pages, itself or on a tab of its own. */
const FORMS = ['"../forms/server.ts"', '"./tab-host-run.ts"'];

/** The test files in `folder` that open the form server's pages. */
export function formSuites(folder: string): string[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith(".e2e.ts"))
    .filter((name) => {
      const text = readFileSync(join(folder, name), "utf8");
      return FORMS.some((helper) => text.includes(helper));
    })
    .toSorted();
}

/** The files of `part`, such as 1/4. The parts together hold each file once. */
export function partOf(names: readonly string[], part: string): string[] {
  const [, at, of] = /^(\d+)\/(\d+)$/.exec(part) ?? [];
  const [index, parts] = [Number(at), Number(of)];
  if (!(index >= 1 && index <= parts)) throw new Error(`"${part}" is no part, such as 1/4.`);
  const chosen = names.filter((_, place) => place % parts === index - 1);
  if (chosen.length === 0) throw new Error(`Part ${part} holds no test file.`);
  return chosen;
}

if (import.meta.main) {
  const folder = fileURLToPath(new URL("../tests/e2e", import.meta.url));
  console.log(partOf(formSuites(folder), process.argv[2] ?? "").join("\n"));
}
