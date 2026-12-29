import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import { shown } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import { held, holds, pick, type Sent } from "./picture-steps.ts";

export async function holdWorker(page: Page, release: Promise<void>, url = /worker_file/u) {
  const started = Promise.withResolvers<void>();
  await page.context().route(
    url,
    async (route) => {
      started.resolve();
      await release;
      await route.continue();
    },
    { times: 1 },
  );
  return () => started.promise;
}

export async function checkShortName(
  page: Page,
  language: "en" | "ar",
  blocks: Sent,
  path: string,
) {
  const say = messagesOf(language);
  const release = Promise.withResolvers<void>();
  try {
    const status = page.locator("[data-part=photo-status][role=status]");
    const original = await status.elementHandles();
    const started = await holdWorker(page, release.promise);
    const name = language === "ar" ? "a.heic" : "ص.heic";
    await pick(page, [{ ...blocks, name }]);
    await started();
    const tile = page.locator("[data-part=preparing-photo]");
    await shown(tile);
    await page.screenshot({ path });
    await checkTile(tile);
    assert.equal(original.length, 1);
    assert.equal(await original[0]?.evaluate((el) => el.isConnected), true);
    assert.ok((await status.textContent())?.includes(name));
    assert.ok((await status.textContent())?.includes(say("composer.preparing")));
    release.resolve();
    await holds(page, say, 1);
    assert.equal(await status.textContent(), "");
  } finally {
    release.resolve();
  }
}

/** A double click on the Remove of `ready` leaves the photo that takes its place. */
export async function checkDoubleClick(page: Page, say: Say, blocks: Sent, ready: string) {
  const release = Promise.withResolvers<void>();
  try {
    const started = await holdWorker(page, release.promise);
    await pick(page, [blocks]);
    await started();
    const preparing = page.locator("[data-part=preparing-photo]");
    await shown(preparing);
    await page
      .getByRole("button", { name: say("composer.removePicture", { name: ready }) })
      .dblclick();
    assert.deepEqual(await held(page, say), []);
    assert.equal(await preparing.count(), 1, "the second click removed the next photo");
    release.resolve();
    await holds(page, say, 1);
  } finally {
    release.resolve();
  }
}

async function checkTile(tile: Locator) {
  const measured = await tile.evaluate((panel) => {
    const icon = panel.querySelector("svg")?.getBoundingClientRect();
    const file = panel.querySelector("bdi");
    const status = panel.querySelector("span");
    const remove = panel.parentElement?.querySelector("button")?.getBoundingClientRect();
    if (!icon || !file || !status || !remove) throw new Error("Incomplete photo tile");
    const text = new Range();
    text.selectNodeContents(file);
    const name = text.getBoundingClientRect();
    text.selectNodeContents(status);
    const label = text.getBoundingClientRect();
    const rtl = document.dir === "rtl";
    const start = (rect: DOMRect) => (rtl ? rect.right : rect.left);
    return {
      iconInside: icon.top >= panel.getBoundingClientRect().top,
      clear: file.getBoundingClientRect().top >= remove.bottom,
      aligned: Math.abs(start(name) - start(icon)) < 1,
      labelFits: text.getClientRects().length === 1 && label.width <= status.clientWidth + 1,
      labelInside: label.bottom <= panel.getBoundingClientRect().bottom,
    };
  });
  assert.deepEqual(measured, {
    iconInside: true,
    clear: true,
    aligned: true,
    labelFits: true,
    labelInside: true,
  });
}
