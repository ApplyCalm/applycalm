// Settings' bookmark for the person's usual browser ("Open in ApplyCalm"): a drag gives a browser's
// bookmarks bar its name and its address, a press copies it, and the app itself never runs it. In
// English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts job-bookmark
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { JOB_BOOKMARK } from "../../src/shared/job-link.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { messagesOf } from "./messages.ts";
import { breakCopy, MAIN, nothingStarted, routeOf } from "./open-link-steps.ts";

// The test that runs MAIN starts Electron's own app.
const neverInFront = [watchFront(), watchFront("com.github.Electron")];
const shots = join(import.meta.dirname, "../../dist/e2e/job-bookmark");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** What a drag of `part` carries to another program. The page stops it, so the system sees none. */
async function dragged(page: Page, part: Locator): Promise<readonly string[]> {
  const carried = part.evaluate(
    (link) =>
      new Promise<readonly string[]>((resolve) => {
        const read = (event: Event) => {
          if (!(event instanceof DragEvent) || event.dataTransfer === null) return;
          event.preventDefault();
          const written = new DOMParser().parseFromString(
            event.dataTransfer.getData("text/html"),
            "text/html",
          );
          resolve([
            event.dataTransfer.getData("text/uri-list"),
            written.querySelector("a")?.textContent ?? "",
          ]);
        };
        link.addEventListener("dragstart", read, { once: true });
      }),
  );
  // The mouse goes to a place in the window, so the bookmark has to be in it.
  await part.scrollIntoViewIfNeeded();
  const box = await part.boundingBox();
  if (box === null) throw new Error("The bookmark is not drawn");
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y + 40, { steps: 5 });
  await page.mouse.up();
  return carried;
}

for (const [language, appearance] of [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const) {
  const name = `${language}-${appearance}`;
  void test(`the bookmark can be dragged and copied (${name})`, LIMIT, async () => {
    const say = messagesOf(language);
    const userData = freshFolder(`job-bookmark-${name}`);
    const copied = join(userData, "copied");
    const app = await startApp(userData, { language, appearance });
    try {
      const { page } = app;
      await setPageSize(page, { width: 1280, height: 800 });
      await openSettings(page, "browser");
      const row = page.locator("[data-part=job-bookmark]");
      const link = row.getByRole("link", { name: say("settings.jobBookmark.name"), exact: true });
      await shown(link);
      await page.screenshot({ path: join(shots, `${name}.png`) });

      const title = say("settings.jobBookmark.name");
      // Chromium writes the quotes as %27. A browser decodes such an address before it runs it.
      const [address = "", named] = await dragged(page, link);
      assert.equal(decodeURIComponent(address), JOB_BOOKMARK);
      assert.equal(named, title);
      assert.equal(existsSync(copied), false);

      // A press on the button copies it too, and the app's page runs no part of it.
      await link.click();
      await shown(row.getByRole("status").getByText(say("settings.jobBookmark.copied")));
      assert.equal(readFileSync(copied, "utf8"), JOB_BOOKMARK);
      await page.screenshot({ path: join(shots, `${name}-copied.png`) });
      rmSync(copied);
      await row
        .getByRole("button", { name: say("settings.jobBookmark.copy"), exact: true })
        .click();
      await shown(row.getByRole("status"));
      assert.equal(readFileSync(copied, "utf8"), JOB_BOOKMARK);
      assert.equal(await routeOf(page), "settings/browser");
      await nothingStarted(page, userData);

      await setPageSize(page, { width: 960, height: 640 });
      await link.scrollIntoViewIfNeeded();
      await shown(link);
      await page.screenshot({ path: join(shots, `${name}-smallest.png`) });
    } finally {
      await app.close();
    }
  });
}

void test("a copy that fails says so, after one that worked", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("job-bookmark-fails");
  const app = await startApp(userData, { language: "en", appearance: "light" }, { main: MAIN });
  try {
    const { page } = app;
    await openSettings(page, "browser");
    const row = page.locator("[data-part=job-bookmark]");
    const copy = row.getByRole("button", { name: say("settings.jobBookmark.copy"), exact: true });
    await copy.click();
    await shown(row.getByRole("status").getByText(say("settings.jobBookmark.copied")));
    await breakCopy(page);
    await copy.click();
    await shown(row.getByRole("alert").getByText(say("settings.jobBookmark.copyFailed")));
    assert.equal(await row.getByRole("status").count(), 0);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", () => {
  for (const check of neverInFront) check();
});
