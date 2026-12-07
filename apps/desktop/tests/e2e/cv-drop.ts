// Drops a made-up CV on the import, as a person drags one from their files.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test file.
const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages");
const CV_PDF = [...readFileSync(join(packages, "resume-engine", "tests", "fixtures", "cv.pdf"))];

/** Drops one file on the import's drop zone, named as the person's computer names it. */
export async function dropFile(page: Page, file: string): Promise<void> {
  await page.locator("[data-part=drop]").evaluate(
    (zone, sent) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(sent.bytes)], sent.name));
      zone.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }),
      );
    },
    { name: file, bytes: CV_PDF },
  );
}
