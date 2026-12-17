import assert from "node:assert/strict";
import { copyFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { drawnPng } from "./picture-steps.ts";

export const pdf = join(
  import.meta.dirname,
  "../../../../packages/resume-engine/tests/fixtures/cv.pdf",
);
export const missing = "Portfolio.pdf";
export const photo = "صورة.png";
export const kept = "Sample.pdf";

export async function interrupt(page: Page, folder: string) {
  const first = join(folder, missing);
  const second = join(folder, photo);
  const last = join(folder, kept);
  copyFileSync(pdf, first);
  writeFileSync(second, Uint8Array.from(await drawnPng(page, "Sample")));
  copyFileSync(pdf, last);
  const input = page.locator("[data-part=attach-input]");
  // Hold the change until the files have gone, so the first read always sees the same failure.
  await input.evaluate((element) => {
    element.addEventListener("change", (event) => event.stopPropagation(), { once: true });
  });
  // Playwright copies files into memory for remote connections. Keep the actual files here.
  const session = await page.context().newCDPSession(page);
  try {
    const { root } = await session.send("DOM.getDocument");
    const { nodeId } = await session.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "[data-part=attach-input]",
    });
    await session.send("DOM.setFileInputFiles", { nodeId, files: [first, second, last] });
  } finally {
    await session.detach();
  }
  unlinkSync(first);
  unlinkSync(second);
  const reads = await input.evaluate(async (element) => {
    if (!(element instanceof HTMLInputElement) || !element.files) throw new Error("Missing files");
    const results = await Promise.allSettled([...element.files].map((file) => file.arrayBuffer()));
    return results.map((result) => result.status);
  });
  assert.deepEqual(reads, ["rejected", "rejected", "fulfilled"]);
  await input.dispatchEvent("change", { bubbles: true });
}
