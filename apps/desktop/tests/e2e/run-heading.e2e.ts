import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { drawn } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";
import { atEnd, growNewest, readBack } from "./thread-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/run-heading");
mkdirSync(shots, { recursive: true });

function position(button: Element) {
  const feed = button.closest("[data-part=feed]");
  if (!feed) throw new Error("No feed around the heading");
  const view = feed.getBoundingClientRect();
  const box = button.getBoundingClientRect();
  return { top: box.top - view.top, bottom: view.bottom - box.bottom };
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Scroll to end leaves the heading clear for a second press`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`run-press-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await openScreen(page, "workspace/kestrel/heldSent");
        const heading = page.locator("[data-part=run] > button").last();
        const end = page.getByRole("button", { name: say("feed.toEnd") });
        await page.evaluate(readBack, 39);
        await drawn(page);
        await shown(heading);
        assert.equal(await end.count(), 0);
        const box = await heading.boundingBox();
        assert.ok(box);
        const x = language === "en" ? box.x + box.width - 16 : box.x + 16;
        const y = box.y + box.height - 1;
        await page.mouse.click(x, y);
        await shown(end);
        const control = await end.boundingBox();
        const opened = await heading.boundingBox();
        assert.ok(control && opened);
        assert.deepEqual(opened, box);
        assert.ok(
          opened.y + opened.height <= control.y ||
            control.y + control.height <= opened.y ||
            opened.x + opened.width <= control.x ||
            control.x + control.width <= opened.x,
          JSON.stringify({ opened, control }),
        );
        await page.screenshot({ path: join(shots, `${language}-clear.png`) });
        await page.mouse.click(x, y);
        await drawn(page);
        assert.equal(await heading.getAttribute("aria-expanded"), "false");
        await heading.press("Enter");
        await shown(end);
        await page.evaluate(readBack, 160);
        await drawn(page);
        assert.equal(await end.evaluate((button) => getComputedStyle(button).translate), "none");
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, opening a finished run at the end keeps its heading in place`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`run-heading-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await openScreen(page, "workspace/kestrel/heldSent");
        const line = language === "en" ? "Another project" : "مشروع آخر";
        await page.locator("#composer").fill(Array.from({ length: 12 }, () => line).join("\n"));
        await drawn(page);
        const run = page.locator("[data-part=run]").last();
        const heading = run.locator(":scope > button");
        const end = page.getByRole("button", { name: say("feed.toEnd") });
        await shown(heading);
        assert.ok(await page.evaluate(atEnd));
        const before = await heading.evaluate(position);
        assert.ok(before.top >= 0 && before.bottom >= 0, JSON.stringify(before));
        if (language === "en") await heading.click();
        else await heading.press("Enter");
        await shown(run.locator("[data-part=step]").first());
        await drawn(page);
        assert.deepEqual(await heading.evaluate(position), before);
        await shown(end);
        await heading.press("Space");
        await drawn(page);
        assert.equal(await heading.getAttribute("aria-expanded"), "false");
        assert.ok(await page.evaluate(atEnd));
        assert.equal(await end.count(), 0);
        await page.locator("#composer").clear();
        await setPageSize(page, { width: 1280, height: 800 });
        await drawn(page);
        await heading.click();
        await shown(end);
        await page.screenshot({ path: join(shots, `${language}-opened.png`) });
      } finally {
        await app.close();
      }
    },
  );

  void test(`in ${language}, reopening live work keeps its heading in place`, LIMIT, async () => {
    const app = await startApp(freshFolder(`run-heading-reopen-${language}`), {
      language,
      appearance: "light",
    });
    try {
      const { page } = app;
      await setPageSize(page, { width: 960, height: 640 });
      await openScreen(page, "workspace/kestrel/filling");
      const live = page.locator("[data-part=run]").last();
      const heading = live.locator(":scope > button");
      await shown(heading);
      assert.ok(await page.evaluate(atEnd));
      for (const press of ["click", "Enter"]) {
        await heading.click();
        await drawn(page);
        assert.equal(await heading.getAttribute("aria-expanded"), "false");
        const before = await heading.evaluate(position);
        assert.ok(before.top >= 0 && before.bottom >= 0, JSON.stringify(before));
        if (press === "Enter") await heading.press("Enter");
        else await heading.click();
        await shown(live.locator("[data-part=step]").first());
        await drawn(page);
        assert.deepEqual(await heading.evaluate(position), before);
        await shown(page.getByRole("button", { name: messagesOf(language)("feed.toEnd") }));
      }
      const open = await heading.evaluate(position);
      await page.evaluate(growNewest);
      assert.deepEqual(await heading.evaluate(position), open);
      await page.screenshot({ path: join(shots, `${language}-live.png`) });
    } finally {
      await app.close();
    }
  });

  void test(
    `in ${language}, the end still follows a live run when an earlier run opens`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`run-heading-live-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        await openScreen(page, "workspace/kestrel/heldNotSent");
        const runs = page.locator("[data-part=run]");
        const previous = runs.nth(-2);
        const heading = previous.locator(":scope > button");
        await shown(heading);
        assert.ok(await page.evaluate(atEnd));
        for (const press of ["click", "Enter"]) {
          if (press === "click") await heading.click();
          else await heading.press("Enter");
          await shown(previous.locator("[data-part=step]").first());
          await drawn(page);
          assert.ok(await page.evaluate(atEnd));
          await heading.press("Space");
          await drawn(page);
          assert.equal(await heading.getAttribute("aria-expanded"), "false");
        }
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, pressing a heading stops a move towards live work`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`run-heading-move-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        await openScreen(page, "workspace/kestrel/heldNotSent");
        const previous = page.locator("[data-part=run]").nth(-2);
        const heading = previous.locator(":scope > button");
        const end = page.getByRole("button", { name: messagesOf(language)("feed.toEnd") });
        await page.evaluate(readBack, 120);
        await shown(end);
        await shown(heading);
        // Press on the first scroll event, while the heading is still in view.
        const pressed = await end.evaluate(async (button) => {
          if (!(button instanceof HTMLButtonElement)) throw new Error("No Scroll to end button");
          const feed = document.querySelector("[data-part=feed]");
          const target = [...document.querySelectorAll("[data-part=run] > button")].at(-2);
          if (!(feed instanceof HTMLElement) || !(target instanceof HTMLButtonElement))
            throw new Error("No earlier run in the feed");
          const moved = new Promise((resolve) =>
            feed.addEventListener("scroll", resolve, { once: true }),
          );
          button.click();
          await moved;
          const top = target.getBoundingClientRect().top;
          const back = feed.scrollHeight - feed.clientHeight - feed.scrollTop;
          target.click();
          return { top, back, view: feed.getBoundingClientRect().top };
        });
        assert.ok(pressed.back > 40 && pressed.top >= pressed.view, JSON.stringify(pressed));
        await shown(previous.locator("[data-part=step]").first());
        await drawn(page);
        assert.equal(await heading.evaluate((h) => h.getBoundingClientRect().top), pressed.top);
        await shown(end);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
