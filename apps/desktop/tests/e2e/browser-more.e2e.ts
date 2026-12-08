// The browser's More menu as a person uses it: it opens over a still picture of the page, and its
// Appearance changes the look of the tab's pages. Against the local form server, with no agent.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

/** The words of the menu in one language of the app. */
interface Words {
  readonly address: string;
  readonly more: string;
  readonly appearance: string;
  readonly system: string;
  readonly light: string;
  readonly dark: string;
}

const EN: Words = {
  address: "Address",
  more: "More",
  appearance: "Appearance",
  system: "Same as the app",
  light: "Light",
  dark: "Dark",
};
const AR: Words = {
  address: "العنوان",
  more: "المزيد",
  appearance: "المظهر",
  system: "مثل التطبيق",
  light: "فاتح",
  dark: "داكن",
};

/** The tab whose page says in its title which colour scheme it is told. */
const told = (app: RunningApp, scheme: "light" | "dark"): Locator =>
  app.page.getByRole("button", { name: `Told ${scheme}`, exact: true });

/** Opens the page that names the scheme it is told, and waits until it says light. */
async function openTold(app: RunningApp, words: Words): Promise<void> {
  const address = app.page.getByRole("textbox", { name: words.address });
  await address.fill(forms.pageUrl("told-scheme"));
  await address.press("Enter");
  await shown(told(app, "light"));
}

/** The tab's own page, as the DevTools connection sees it. */
function toldPage(app: RunningApp): Page {
  const pages = app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages());
  const tab = pages?.find((page) => page.url() === forms.pageUrl("told-scheme"));
  if (tab === undefined) throw new Error("No page of the app shows the tab");
  return tab;
}

const still = (app: RunningApp): Locator =>
  app.page.locator("[data-part=browser] [data-part=still]");

/** Opens More and its Appearance, and gives the three looks in the menu's order. */
async function openLooks(app: RunningApp, words: Words): Promise<Locator> {
  await app.page.getByRole("button", { name: words.more, exact: true }).click();
  const appearance = app.page.getByRole("menuitem", { name: words.appearance });
  await shown(appearance);
  await appearance.click();
  const looks = app.page.getByRole("menuitemradio");
  await shown(looks.first());
  return looks;
}

/** Which of the menu's looks is marked as the tab's. */
const marked = (looks: Locator): Promise<(string | null)[]> =>
  looks.evaluateAll((items) =>
    items
      .filter((item) => item.getAttribute("aria-checked") === "true")
      .map((item) => item.textContent),
  );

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
        const more = app.page.getByRole("button", { name: words.more, exact: true });
        assert.equal(await more.isDisabled(), true);
        await openTold(app, words);
        assert.equal(await still(app).count(), 0);
        const looks = await openLooks(app, words);
        assert.deepEqual(
          await looks.evaluateAll((items) => items.map((item) => item.textContent)),
          [words.system, words.light, words.dark],
        );
        // The picture is the page's, drawn, and lies exactly where the page did.
        const drawn = await still(app).evaluate(
          (one) => one instanceof HTMLImageElement && one.complete && one.naturalWidth > 0,
        );
        assert.equal(drawn, true);
        const area = app.page.locator("[data-part=browser] [data-part=page]");
        assert.deepEqual(await still(app).boundingBox(), await area.boundingBox());
        await app.page.keyboard.press("Escape");
        await app.page.keyboard.press("Escape");
        await shown(app.page.getByRole("menu").first(), { state: "detached" });
        // The live page is back, and the picture is dropped.
        await shown(still(app), { state: "detached" });
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "Appearance marks the tab's look, and Dark, Light and the app's own each reach the page",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("more-look"), { language: "en", appearance: "light" });
    try {
      await openTold(app, EN);
      const looks = await openLooks(app, EN);
      assert.deepEqual(await marked(looks), [EN.system]);
      // A choice closes the menu, so the live page shows in its new look.
      await looks.filter({ hasText: EN.dark }).click();
      await shown(told(app, "dark"));
      await shown(still(app), { state: "detached" });
      assert.equal(await app.page.getByRole("menu").count(), 0);
      const again = await openLooks(app, EN);
      assert.deepEqual(await marked(again), [EN.dark]);
      await again.filter({ hasText: EN.light }).click();
      await shown(told(app, "light"));
      const third = await openLooks(app, EN);
      assert.deepEqual(await marked(third), [EN.light]);
      await third.filter({ hasText: EN.system }).click();
      await shown(still(app), { state: "detached" });
      assert.deepEqual(await marked(await openLooks(app, EN)), [EN.system]);
    } finally {
      await app.close();
    }
  },
);

void test(
  "the picture of a page the tab has left is dropped, and the menu stays",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("more-left"), { language: "en", appearance: "light" });
    try {
      await openTold(app, EN);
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

void test("the app never came to the front while the tests ran", neverInFront);
