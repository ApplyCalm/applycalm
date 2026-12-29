// Drops a made-up CV on the import, as a person drags one from their files.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test file.
const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages");
const fixture = (name: string) => [
  ...readFileSync(join(packages, "resume-engine", "tests", "fixtures", name)),
];
const CV_PDF = fixture("cv.pdf");
const NO_TEXT_PDF = fixture("blank.pdf");

/** Drops one file on the import's drop zone, named as the person's computer names it. */
export async function dropFile(page: Page, file: string): Promise<void> {
  await dropFiles(page, [file]);
}

/** Drops each of `files` by itself, one right after the other. */
export async function dropEach(page: Page, files: readonly string[]): Promise<void> {
  await page.locator("[data-part=drop]").evaluate(
    (zone, { names, bytes }) => {
      for (const name of names) {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(bytes)], name));
        zone.dispatchEvent(
          new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }),
        );
      }
    },
    { names: files, bytes: CV_PDF },
  );
}

/**
 * Drops `files` together on the import's drop zone, as one drag of several files. Those named in
 * `scans` hold no text, as a scan does.
 */
export async function dropFiles(
  page: Page,
  files: readonly string[],
  scans: readonly string[] = [],
): Promise<void> {
  await page.locator("[data-part=drop]").evaluate(
    (zone, sent) => {
      const data = new DataTransfer();
      for (const { name, bytes } of sent) data.items.add(new File([new Uint8Array(bytes)], name));
      zone.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }),
      );
    },
    files.map((name) => ({ name, bytes: scans.includes(name) ? NO_TEXT_PDF : CV_PDF })),
  );
}
