// The browser's More menu as a person uses it: it opens over a still picture of the page, with a
// search box over its looks, and its Appearance changes the look of the tab's pages, after the look
// Settings gives every tab. Against the local form server, with no agent.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts browser-more
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { HOLD_MS } from "../../src/renderer/workspace/more-menu.ts";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  AR,
  EN,
  marked,
  menuOf,
  moreOf,
  openLooks,
  openTold,
  still,
  told,
  watchMenu,
} from "./more-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const TOLD = forms.pageUrl("told-scheme");

/** The tab's own page, as the DevTools connection sees it. */
function toldPage(app: RunningApp): Page {
  const pages = app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages());
  const tab = pages?.find((page) => page.url() === TOLD);
  if (tab === undefined) throw new Error("No page of the app shows the tab");
  return tab;
}

for (const [language, words] of [
  ["en", EN],
  ["ar", AR],
] as const) {
  void test(
    `More opens over a still picture of the page and closes back to the live page (${language})`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`more-still-${language}`), {
        language,
        appearance: "light",
      });
      try {
        await setPageSize(app.page, { width: 960, height: 640 });
        // Before a page opens there is no tab to change, so More is off.
        assert.equal(await moreOf(app, words).isDisabled(), true);
        // It keeps its name on hover, as the toolbar's other icon buttons do.
        assert.equal(await moreOf(app, words).getAttribute("title"), words.more);
        await openTold(app, words, TOLD);
        assert.equal(await still(app).count(), 0);
        // The menu draws only once the picture of the page lies under it.
        const menu = await app.page.evaluateHandle(watchMenu, STEP_MS);
        const looks = await openLooks(app, words);
        assert.equal(await menu.evaluate((seen) => seen.over), true);
        assert.deepEqual(
          await looks.evaluateAll((items) => items.map((item) => item.textContent)),
          [words.system, words.light, words.dark],
        );
        await shown(menuOf(app).getByText(words.appearance, { exact: true }));
        // The picture is the page's, drawn, and lies exactly where the page did.
        const drawn = await still(app).evaluate(
          (one) => one instanceof HTMLImageElement && one.complete && one.naturalWidth > 0,
        );
        assert.equal(drawn, true);
        const area = app.page.locator("[data-part=browser] [data-part=page]");
        assert.deepEqual(await still(app).boundingBox(), await area.boundingBox());
        await app.page.keyboard.press("Escape");
        await shown(menuOf(app), { state: "detached" });
        // The live page is back, and the picture is dropped.
        await shown(still(app), { state: "detached" });
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "Appearance marks the tab's look, and Dark, the app's own and Light each reach the page",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("more-look"), { language: "en", appearance: "light" });
    try {
      await openTold(app, EN, TOLD);
      const looks = await openLooks(app, EN);
      assert.deepEqual(await marked(looks), [EN.system]);
      // A choice closes the menu, so the live page shows in its new look.
      await looks.filter({ hasText: EN.dark }).click();
      await shown(told(app, "dark"));
      await shown(still(app), { state: "detached" });
      assert.equal(await menuOf(app).count(), 0);
      const again = await openLooks(app, EN);
      assert.deepEqual(await marked(again), [EN.dark]);
      // The app is light, so its own look takes Dark off the page.
      await again.filter({ hasText: EN.system }).click();
      await shown(told(app, "light"));
      // More is pressed again while the picture still holds the page's place.
      const third = await openLooks(app, EN);
      assert.deepEqual(await marked(third), [EN.system]);
      await third.filter({ hasText: EN.light }).click();
      await shown(still(app), { state: "detached" });
      assert.deepEqual(await marked(await openLooks(app, EN)), [EN.light]);
    } finally {
      await app.close();
    }
  },
);

/**
 * How long the picture stayed on the app's page after the next press of the pointer, in
 * milliseconds, read by the page itself once the picture has left.
 */
const stayed = (app: RunningApp): Promise<number> =>
  app.page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let pressed = 0;
        const note = (event: PointerEvent): void => {
          pressed = event.timeStamp;
        };
        addEventListener("pointerdown", note, { capture: true, once: true });
        const watch = new MutationObserver(() => {
          if (pressed === 0 || document.querySelector("[data-part=still]") !== null) return;
          watch.disconnect();
          resolve(performance.now() - pressed);
        });
        watch.observe(document.body, { childList: true, subtree: true });
      }),
  );

// The second press of a double click would land on the live page, and a press on the page lets a
// form leave (ARCHITECTURE §4.4).
void test(
  "after a press closed More, the picture holds the page's place for a double click's length",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("more-hold"), { language: "en", appearance: "light" });
    try {
      await openTold(app, EN, TOLD);
      const looks = await openLooks(app, EN);
      const choose = async (): Promise<void> => {
        await looks.filter({ hasText: EN.dark }).click();
        await shown(still(app), { state: "detached" });
      };
      const [byLook] = await Promise.all([stayed(app), choose()]);
      // A timer may run a fraction of a millisecond early by the page's own clock.
      assert.ok(byLook > HOLD_MS - 1, `the picture left ${byLook} ms after the press on a look`);
      // A press on the look already marked changes nothing, and still closes the menu by a press.
      const marking = await openLooks(app, EN);
      assert.deepEqual(await marked(marking), [EN.dark]);
      const again = async (): Promise<void> => {
        await marking.filter({ hasText: EN.dark }).click();
        await shown(still(app), { state: "detached" });
      };
      const [byMarked] = await Promise.all([stayed(app), again()]);
      assert.ok(byMarked > HOLD_MS - 1, `the picture left ${byMarked} ms after the marked look`);
      // A press on the picture closes the menu too, as a press on the page would.
      await openLooks(app, EN);
      const box = await still(app).boundingBox();
      if (box === null) throw new Error("No picture lies under the menu");
      const onPicture = async (): Promise<void> => {
        await app.page.mouse.click(box.x + box.width / 2, box.y + (box.height * 3) / 4);
        await shown(still(app), { state: "detached" });
      };
      const [byPicture] = await Promise.all([stayed(app), onPicture()]);
      assert.ok(byPicture > HOLD_MS - 1, `the picture left ${byPicture} ms after the press on it`);
      assert.equal(await menuOf(app).count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("a picture asked for as another tab comes on show is not given", LIMIT, async () => {
  const app = await startApp(freshFolder("more-moved"), { language: "en", appearance: "light" });
  try {
    await openTold(app, EN, TOLD);
    await toldPage(app).evaluate(() => window.open("/account") !== null);
    await shown(app.page.locator("[aria-current=true]", { hasText: "Orchard Lane account" }));
    // The kinds only: a picture may show what a person typed, and stays in the app's page.
    const kinds = await app.page.evaluate(async () => {
      const alone = typeof (await window.applycalm.pictureTab());
      const asked = window.applycalm.pictureTab();
      const moved = window.applycalm.showTab(0);
      const across = typeof (await asked);
      await moved;
      return [alone, across];
    });
    assert.deepEqual(kinds, ["string", "undefined"]);
  } finally {
    await app.close();
  }
});

void test(
  "the picture of a page the tab has left is dropped, and the menu stays",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("more-left"), { language: "en", appearance: "light" });
    try {
      await openTold(app, EN, TOLD);
      const looks = await openLooks(app, EN);
      assert.equal(await still(app).count(), 1);
      await toldPage(app).evaluate(() => {
        location.hash = "moved";
      });
      await shown(still(app), { state: "detached" });
      assert.equal(await looks.count(), 3);
    } finally {
      await app.close();
    }
  },
);

void test("with no page drawn, More opens with no picture under it", LIMIT, async () => {
  const app = await startApp(freshFolder("more-none"), { language: "en", appearance: "light" });
  try {
    // Chromium opens no page on the discard port, so the app says the page did not open.
    const address = app.page.getByRole("textbox", { name: EN.address });
    await address.fill("http://127.0.0.1:9/");
    await address.press("Enter");
    await shown(app.page.getByText("This page did not open"));
    const looks = await openLooks(app, EN);
    assert.equal(await looks.count(), 3);
    assert.equal(await still(app).count(), 0);
  } finally {
    await app.close();
  }
});

/** Chooses `look` for the pages of the browser in Settings, and comes back to the Workspace. */
async function chooseInSettings(app: RunningApp, look: string): Promise<void> {
  await openSettings(app.page, "browser");
  const choice = app.page
    .getByRole("radiogroup", { name: "Pages in the browser" })
    .getByRole("radio", { name: look, exact: true });
  await choice.click();
  // The choice shows as current only once the main process has saved it.
  await shown(choice.and(app.page.locator("[aria-checked=true]")));
  await app.page.goto("applycalm://app/index.html#");
  await shown(app.page.getByRole("textbox", { name: EN.address }));
}

void test(
  "a new tab following a dark app reports only dark from its first page script",
  LIMIT,
  async () => {
    const app = await startApp(
      freshFolder("look-follow-dark"),
      { language: "en", appearance: "dark" },
      { preserveTabScheme: true },
    );
    try {
      const address = app.page.getByRole("textbox", { name: EN.address });
      await address.fill(TOLD);
      await address.press("Enter");
      await shown(app.page.getByRole("button", { name: /^Told (light|dark)$/ }));
      assert.equal(await toldPage(app).locator("#told").textContent(), "Schemes told: dark.");
    } finally {
      await app.close();
    }
  },
);

void test(
  "the look chosen in Settings is the one a page opens in, and it stays through a restart",
  LIMIT,
  async () => {
    const folder = freshFolder("look-default");
    const first = await startApp(
      folder,
      { language: "en", appearance: "light" },
      { preserveTabScheme: true },
    );
    try {
      // The app is light, so a page told dark was told so by the look Settings gave its tab.
      await chooseInSettings(first, EN.dark);
      await openTold(first, EN, TOLD, "dark");
      assert.equal(await toldPage(first).locator("#told").textContent(), "Schemes told: dark.");
      assert.deepEqual(await marked(await openLooks(first, EN)), [EN.dark]);
    } finally {
      await first.close();
    }
    // The second start writes no settings, so it reads the ones the first saved.
    const second = await startApp(folder, undefined, { preserveTabScheme: true });
    try {
      await openTold(second, EN, TOLD, "dark");
      assert.equal(await toldPage(second).locator("#told").textContent(), "Schemes told: dark.");
    } finally {
      await second.close();
    }
  },
);

void test(
  "a look chosen in Settings reaches a page that is open, over the look its tab was given",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("look-open"), { language: "en", appearance: "light" });
    try {
      // The app is light, so the page is told light until its tab is given Dark.
      await openTold(app, EN, TOLD);
      await (await openLooks(app, EN)).filter({ hasText: EN.dark }).click();
      await shown(told(app, "dark"));
      // Light for every tab takes the place of the tab's own Dark.
      await chooseInSettings(app, EN.light);
      await shown(told(app, "light"));
      assert.deepEqual(await marked(await openLooks(app, EN)), [EN.light]);
      await app.page.keyboard.press("Escape");
      await shown(still(app), { state: "detached" });
      // Dark for every tab, chosen while Settings shows and the browser is placed nowhere.
      await chooseInSettings(app, EN.dark);
      await shown(told(app, "dark"));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
