import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "playwright-core";
import { shown } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import type { Say } from "./messages.ts";
import { pdf } from "./interrupted-steps.ts";
import { drawnPng } from "./picture-steps.ts";

export const shots = join(import.meta.dirname, "../../dist/e2e/composer-folder");
mkdirSync(shots, { recursive: true });

export async function samples(page: Page, base: string) {
  const folder = join(base, "Samples");
  const nested = join(folder, "نماذج");
  mkdirSync(nested, { recursive: true });
  copyFileSync(pdf, join(folder, "Draft.pdf"));
  copyFileSync(pdf, join(nested, "Draft.pdf"));
  writeFileSync(join(folder, "notes.txt"), "Keep local");
  writeFileSync(join(folder, "Map.PNG"), Uint8Array.from(await drawnPng(page, "Map")));
  return folder;
}

export async function dropFolder(page: Page, target: Locator, ...files: string[]) {
  const box = await target.boundingBox();
  assert.ok(box);
  const session = await page.context().newCDPSession(page);
  try {
    for (const type of ["dragEnter", "dragOver", "drop"] as const) {
      await session.send("Input.dispatchDragEvent", {
        type,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        data: { items: [], files, dragOperationsMask: 1 },
      });
    }
  } finally {
    await session.detach();
  }
}

export async function chooseFolder(page: Page, say: Say, folder: string, label: string) {
  const button = page.getByRole("button", { name: say("composer.attach"), exact: true });
  await shown(button);
  assert.equal(await button.getAttribute("aria-haspopup"), "menu");
  await button.press("Enter");
  const menu = page.getByRole("menu");
  await shown(menu);
  await shown(menu.getByRole("menuitem", { name: say("composer.files") }));
  await attachmentShot(page, join(shots, label + "-menu.png"));
  const choosing = page.waitForEvent("filechooser");
  await menu.getByRole("menuitem", { name: say("composer.folder") }).click();
  const input = (await choosing).element();
  assert.ok(await input.evaluate((el) => el instanceof HTMLInputElement && el.webkitdirectory));
  await finishFolderChoice(page, folder);
}

export async function finishFolderChoice(page: Page, folder: string) {
  const session = await page.context().newCDPSession(page);
  try {
    const { root } = await session.send("DOM.getDocument");
    const { nodeId } = await session.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "input[webkitdirectory]",
    });
    await session.send("DOM.setFileInputFiles", { nodeId, files: [folder] });
  } finally {
    await session.detach();
  }
}

export async function pathOrder(dialog: Locator, adjacent = false) {
  const label = dialog.locator("label").filter({ hasText: "نماذج" });
  const order = await label.evaluate((el, inside) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const positions: number[] = [];
    const parts = inside ? /نماذج|طلبات/gu : /Samples|Draft\.pdf/gu;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const match of (node.textContent ?? "").matchAll(parts)) {
        const range = new Range();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        positions.push(range.getBoundingClientRect().x);
      }
    }
    return positions.length === 2 && Number(positions[0]) < Number(positions[1]);
  }, adjacent);
  assert.ok(order, "Folders and filename must stay in path order");
}
