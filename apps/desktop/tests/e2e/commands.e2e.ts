import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { appWith } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import type { Locator, Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { boxOf, fieldOf } from "./find-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { awayAfter, PAGE_THERE } from "./waits.ts";
import { HOLD_MS } from "../../src/renderer/workspace/more-menu.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "../../dist/e2e/commands", name + ".png") });
const hash = (page: Page) => page.evaluate(() => location.hash);
const palette = (page: Page) => page.getByRole("dialog").getByRole("combobox");
const colourOf = (part: Locator) =>
  part
    .locator("svg")
    .first()
    .evaluate((icon) => getComputedStyle(icon).color);
const isFocused = (element: Element) => document.activeElement === element;
const toggle = (page: Page) => page.keyboard.press("ControlOrMeta+k");

async function fromRow(page: Page, say: Say, language: string) {
  await openScreen(page, "workspace/saffron");
  const row = page.getByRole("link", { name: /Kestrel Maps/ });
  await row.click({ button: "right" });
  await shown(palette(page));
  assert.equal(await hash(page), "#preview/workspace/saffron");
  await shot(page, language + "-menu");
  await page.keyboard.press("Escape");
  await shown(palette(page), { state: "hidden" });
  assert.equal(await row.evaluate(isFocused), true);
  await row.press("Shift+F10");
  await shown(palette(page));
  await palette(page).fill(say("find.label"));
  await page.keyboard.press("Enter");
  const field = fieldOf(page, say);
  await shown(field);
  assert.equal(await hash(page), "#preview/workspace/kestrel");
  assert.equal(await field.evaluate(isFocused), true);
  await field.fill("Kestrel");
  await toggle(page);
  await shown(palette(page));
  await shot(page, language + "-palette");
  // A page's icon has one colour in the sidebar and in the palette.
  for (const id of ["applications", "workspace", "profile", "cv", "answers", "settings"]) {
    const link = page.locator(`nav a[href="#preview/${id}"]`).first();
    const words = (await link.innerText()).trim();
    const option = page.getByRole("option").filter({ has: page.getByText(words, { exact: true }) });
    assert.equal(await colourOf(option.first()), await colourOf(link), id);
  }
  await palette(page).fill("> " + say("find.label"));
  await shown(page.getByRole("option", { name: say("find.label") }));
  assert.equal(await page.getByRole("option").count(), 1);
  await page.keyboard.press("Enter");
  await shown(field);
  assert.equal(await field.evaluate(isFocused), true);
  assert.deepEqual(
    await field.evaluate((input) =>
      input instanceof HTMLInputElement ? [input.selectionStart, input.selectionEnd] : [],
    ),
    [0, 7],
  );
  await field.press("Escape");
  await shown(boxOf(page, say));
  assert.equal(await boxOf(page, say).evaluate(isFocused), true);
}

async function fromPalette(page: Page, say: Say, language: string) {
  await openScreen(page, "profile");
  await setPageSize(page, { width: 960, height: 640 });
  await toggle(page);
  await shown(palette(page));
  assert.equal(await page.getByRole("option", { name: say("find.label") }).count(), 0);
  await palette(page).fill("Kestrel");
  const option = page.getByRole("option", { name: /Kestrel Maps/ });
  await shown(option);
  await shot(page, language + "-results");
  const gap = await option.evaluate((item) => {
    const icon = item.querySelector("svg");
    const label = icon?.nextElementSibling;
    if (!icon || !label) throw new Error("Missing application label");
    const range = document.createRange();
    range.selectNodeContents(label);
    const words = range.getBoundingClientRect();
    const mark = icon.getBoundingClientRect();
    return getComputedStyle(item).direction === "rtl"
      ? mark.left - words.right
      : words.left - mark.right;
  });
  assert.ok(Math.abs(gap - 8) < 1, `The title starts ${gap} from its icon`);
  await option.click();
  await shown(boxOf(page, say));
  assert.equal(await hash(page), "#preview/workspace/kestrel");
  await toggle(page);
  await shown(palette(page));
  await toggle(page);
  await shown(palette(page), { state: "hidden" });
  assert.equal(await boxOf(page, say).evaluate(isFocused), true);
  await toggle(page);
  await shown(palette(page));
  await page.keyboard.press("ControlOrMeta+f");
  await shown(fieldOf(page, say));
  assert.equal(await fieldOf(page, say).evaluate(isFocused), true);
  await page.getByRole("button", { name: say("frame.showSidebar") }).click();
  const overlay = page.locator("[data-overlay]");
  await shown(overlay);
  await overlay.getByRole("link", { name: /Saffron Pay/ }).click({ button: "right" });
  await shown(palette(page));
  await page.getByRole("option", { name: say("find.label") }).click();
  await shownWhen(page, () => location.hash === "#preview/workspace/saffron");
  await shown(overlay, { state: "hidden" });
  await shown(fieldOf(page, say));
  assert.equal(await fieldOf(page, say).evaluate(isFocused), true);
}

async function keys(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  await setPageSize(page, { width: 960, height: 640 });
  await page.getByRole("button", { name: say("frame.showSidebar") }).click();
  const overlay = page.locator("[data-overlay]");
  await shown(overlay);
  await toggle(page);
  await shown(palette(page));
  assert.equal(await palette(page).evaluate(isFocused), true);
  assert.equal(await page.locator("[role=option][data-highlighted]").count(), 1);
  await page.keyboard.press("Enter");
  assert.equal(await palette(page).count(), 0);
  await shown(fieldOf(page, say));
  assert.equal(await overlay.count(), 0);
  await toggle(page);
  await shown(palette(page));
  await palette(page).fill("> Kestrel");
  await shown(page.getByText(say("picker.none"), { exact: true }));
  await palette(page).fill("");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await shownWhen(page, () => location.hash === "#preview/workspace/new");
  // The app hears of the new address after it changes, and closes the palette then.
  await shown(page.getByText(say("start.title")));
  await toggle(page);
  await shown(palette(page));
  await palette(page).fill(say("settings.general.title"));
  await shown(page.getByRole("option", { name: say("settings.general.title") }));
  await page.keyboard.press("ControlOrMeta+1");
  await shownWhen(page, () => location.hash === "#preview/settings/general");
  await shown(page.getByRole("dialog"));
}

async function paletteDismiss(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  await setPageSize(page, { width: 960, height: 640 });
  await page.getByRole("button", { name: say("frame.showSidebar") }).click();
  const overlay = page.locator("[data-overlay]");
  await shown(overlay);
  await toggle(page);
  await shown(palette(page));
  await page.keyboard.press("Escape");
  await shown(palette(page), { state: "hidden" });
  assert.ok(await overlay.evaluate((node) => node.contains(document.activeElement)));
}

async function rowKeys(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  const row = page.getByRole("link", { name: /Saffron Pay/ });
  await row.click({ button: "right" });
  await shown(palette(page));
  await page.keyboard.press("ControlOrMeta+f");
  assert.equal(await palette(page).count(), 1);
  assert.equal(await hash(page), "#preview/workspace/kestrel");
  assert.equal(await fieldOf(page, say).count(), 0);
}

async function firstView(page: Page, say: Say, language: string) {
  await openScreen(page, "profile");
  await page.getByRole("link", { name: /Saffron Pay/ }).click({ button: "right" });
  await shown(palette(page));
  await page.getByRole("option", { name: say("find.label") }).click();
  await shown(fieldOf(page, say));
  const feed = page.locator("[data-part=feed]");
  const gap = () => feed.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
  assert.ok(await feed.evaluate((el) => el.scrollHeight > el.clientHeight + 100));
  assert.ok((await gap()) <= 1, `Find opened ${await gap()} px from the newest entry`);
  await shot(page, "long-" + language);
  await page.keyboard.press("Escape");
  await shown(fieldOf(page, say), { state: "hidden" });
  assert.ok((await gap()) <= 1);
}

async function arabicDigit(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  await toggle(page);
  await shown(palette(page));
  const mac = process.platform === "darwin";
  await palette(page).dispatchEvent("keydown", {
    key: "١",
    code: "Digit1",
    metaKey: mac,
    ctrlKey: !mac,
    bubbles: true,
    cancelable: true,
  });
  assert.equal(await palette(page).count(), 0);
  await shown(fieldOf(page, say));
}

async function sidebarIcon(page: Page, say: Say, language: string) {
  await openScreen(page, "workspace/kestrel");
  await toggle(page);
  await shown(palette(page));
  const icon = page.getByRole("option", { name: say("frame.hideSidebar") }).locator("svg");
  await shown(icon);
  const scale = await icon.evaluate((svg) => getComputedStyle(svg).scale);
  assert.equal(scale.startsWith("-1"), language === "ar");
}

void test(
  "a press outside the palette or on Find keeps the native page away for the second press",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const form = forms.pageUrl("greenhouse");
    const app = await appWith("commands-hold", "en", [{ calls: firstTurnCalls(form) }]);
    try {
      const { page } = app;
      await send(page, say, forms.pageUrl("employer"));
      await siteCard(page, say, form);
      const browser = page.locator("[data-part=page]");
      const box = await browser.boundingBox();
      assert.ok(box);
      for (const outside of [true, false]) {
        await toggle(page);
        await shown(palette(page));
        await shown(browser, { state: "hidden" });
        const press = () =>
          outside
            ? page.mouse.click(box.x + box.width - 20, box.y + 30)
            : page.getByRole("option", { name: say("find.label") }).click();
        const duration = await awayAfter(page, press, PAGE_THERE);
        await shown(browser);
        assert.ok(duration >= HOLD_MS - 1, `Native view could return after ${duration} ms`);
      }
    } finally {
      await app.close();
    }
  },
);

void test("a press on Close or beside the report keeps the native page away", LIMIT, async () => {
  const say = messagesOf("en");
  const form = forms.pageUrl("greenhouse");
  const app = await appWith("report-hold", "en", [{ calls: firstTurnCalls(form) }]);
  try {
    const { page } = app;
    await send(page, say, forms.pageUrl("employer"));
    await siteCard(page, say, form);
    const browser = page.locator("[data-part=page]");
    const dialog = page.getByRole("dialog", { name: say("report.title"), exact: true });
    for (const press of [
      () => dialog.getByRole("button", { name: say("report.close"), exact: true }).click(),
      () => page.mouse.click(5, 5),
    ]) {
      await toggle(page);
      await palette(page).fill("GitHub");
      await shown(page.getByRole("option", { name: say("settings.data.report"), exact: true }));
      // A click would hold the page away by itself, for the palette it closes.
      await page.keyboard.press("Enter");
      await shown(dialog);
      await shown(dialog.getByRole("textbox", { name: say("report.details"), exact: true }));
      await shown(browser, { state: "hidden" });
      const duration = await awayAfter(page, press, PAGE_THERE);
      assert.ok(duration >= HOLD_MS - 1, `Native view could return after ${duration} ms`);
    }
  } finally {
    await app.close();
  }
});

void test("a job awaiting its name has a named menu", LIMIT, async () => {
  const app = await appWith("commands-start", "en", [
    { calls: firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1), waits: true },
  ]);
  try {
    const { page } = app;
    const say = messagesOf("en");
    await send(page, say, forms.pageUrl("employer"));
    await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }));
    const row = page.locator(`a[href="#workspace/${shownId(page)}"]`);
    await shown(row);
    await row.click({ button: "right" });
    await shown(palette(page));
    assert.equal(await page.getByRole("dialog", { name: say("start.newApplication") }).count(), 1);
    await shot(page, "unnamed");
  } finally {
    await app.close();
  }
});

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Find waits for a saved feed and the browser yields to the palette`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const form = forms.pageUrl("greenhouse");
      const app = await appWith(`commands-live-${language}`, language, [
        { calls: firstTurnCalls(form) },
      ]);
      try {
        const { page } = app;
        await send(page, say, forms.pageUrl("employer"));
        await siteCard(page, say, form);
        const id = shownId(page);
        assert.ok(id);
        const browser = page.locator("[data-part=page]");
        await shown(browser);
        await toggle(page);
        await shown(palette(page));
        await shown(browser, { state: "hidden" });
        await palette(page).fill(say("frame.profile"));
        await page.getByRole("option", { name: say("frame.profile"), exact: true }).click();
        await shownWhen(page, () => location.hash === "#profile");
        const row = page.locator(`a[href="#workspace/${id}"]`);
        await shown(row);
        await row.click({ button: "right" });
        await shown(palette(page));
        const find = () => page.getByRole("option", { name: say("find.label") }).click();
        const duration = await awayAfter(page, find, PAGE_THERE);
        assert.ok(
          duration >= HOLD_MS - 1,
          `The application opened its browser after ${duration} ms`,
        );
        await shown(fieldOf(page, say));
        assert.equal(shownId(page), id);
        assert.equal(await fieldOf(page, say).evaluate(isFocused), true);
        await shown(browser);
        await shot(page, language + "-live");
      } finally {
        await app.close();
      }
    },
  );
  for (const run of [
    fromRow,
    fromPalette,
    keys,
    paletteDismiss,
    rowKeys,
    firstView,
    arabicDigit,
    sidebarIcon,
  ]) {
    void test(`in ${language}, application menu and palette — ${run.name}`, LIMIT, async () => {
      const app = await startApp(freshFolder(`commands-${language}-${run.name}`), {
        language,
        appearance: language === "ar" ? "dark" : "light",
      });
      try {
        await run(app.page, messagesOf(language), language);
      } finally {
        await app.close();
      }
    });
  }
}
void test("the app never came to the front while the tests ran", neverInFront);
