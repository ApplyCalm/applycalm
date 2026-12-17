import assert from "node:assert/strict";
import { copyFileSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { drawnPng, holds, pick, type Sent } from "./picture-steps.ts";
import { messagesOf } from "./messages.ts";
import { freshFolder, shown } from "./app.ts";
import { holdWorker } from "./photo-tile.ts";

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
  const input = await chooseOnDisk(page, "[data-part=attach-input]", [first, second, last]);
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

export async function interruptReplacement(page: Page, folder: string, name: string) {
  const file = join(folder, name);
  copyFileSync(pdf, file);
  const input = await chooseOnDisk(page, "[data-part=reattach-input]", [file]);
  unlinkSync(file);
  await input.dispatchEvent("change", { bubbles: true });
}

export async function chooseOnDisk(page: Page, selector: string, files: string[]) {
  const input = page.locator(selector);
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
      selector,
    });
    await session.send("DOM.setFileInputFiles", { nodeId, files });
  } finally {
    await session.detach();
  }
  return input;
}

export async function checkReplacement(
  page: Page,
  action: "remove" | "replace" | "cancel active",
  blocks: Sent,
) {
  const say = messagesOf("en");
  const release = Promise.withResolvers<void>();
  try {
    await interrupt(page, freshFolder(`queue-files-${action}`));
    await shown(page.getByText(kept, { exact: true }));
    const remove = (name: string) =>
      page.getByRole("button", { name: say("composer.removePicture", { name }) });
    await remove(photo).click();
    await page.locator("#composer").fill("Compare the documents.");
    const started = await holdWorker(page, release.promise);
    if (action === "cancel active") {
      await page.locator("[data-part=reattach-input]").setInputFiles({
        name: blocks.name,
        mimeType: blocks.type,
        buffer: Buffer.from(blocks.bytes),
      });
      await started();
      await shown(page.locator("[data-part=preparing-photo]"));
      await remove(missing).click();
      await shown(page.getByRole("button", { name: say("composer.send"), disabled: false }));
      assert.equal(await page.locator("[data-part=preparing-photo]").count(), 0);
      assert.equal(await page.locator("[data-part=attach-refused]").textContent(), "");
      await shown(page.getByText(kept, { exact: true }));
      return;
    }
    await pick(page, [blocks]);
    await started();
    const choose = (name: string) =>
      page.locator("[data-part=reattach-input]").setInputFiles({
        name,
        mimeType: "application/pdf",
        buffer: readFileSync(pdf),
      });
    await choose("First.pdf");
    const waiting = page.locator("[data-part=cancel-waiting]");
    await shown(waiting);
    if (action === "remove") {
      await remove(missing).click();
      assert.equal(await waiting.count(), 0);
    } else {
      await choose("Second.pdf");
    }
    release.resolve();
    await holds(page, say, 1);
    await shown(page.getByRole("button", { name: say("composer.send"), disabled: false }));
    assert.equal(await page.getByText("First.pdf", { exact: true }).count(), 0);
    assert.equal(
      await page.getByText("Second.pdf", { exact: true }).count(),
      action === "replace" ? 1 : 0,
    );
    await shown(page.getByText(kept, { exact: true }));
  } finally {
    release.resolve();
  }
}
