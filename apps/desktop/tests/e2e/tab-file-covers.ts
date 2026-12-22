// What tab-host.ts runs for file-covers.e2e.ts: gives a CV to each file field of a form that draws
// its own look where the field stands.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { inPage, pressesOf, type Run, type Tab, takeOn } from "./tab-press.ts";

const FIELDS = 'Array.from(document.querySelectorAll("[type=file]"), (one) => one.ariaLabel)';

async function uploadsIn(tab: Tab) {
  writeFileSync(join(dirname(tab.run.result), "cv.pdf"), "%PDF-1.4 made-up CV");
  const names = await inPage(tab.page, FIELDS);
  const answers: Record<string, unknown> = {};
  for (const name of Array.isArray(names) ? names.map(String) : [])
    answers[name] = await takeOn(tab, name, (ref) => ({ kind: "upload", ref, path: "cv.pdf" }));
  return { answers, given: await inPage(tab.page, "window.given") };
}

export const fileCoversOfTab = (run: Run): Promise<void> => pressesOf(run, uploadsIn);
