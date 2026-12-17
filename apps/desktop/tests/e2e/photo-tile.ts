import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";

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

export async function checkTile(tile: Locator) {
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
