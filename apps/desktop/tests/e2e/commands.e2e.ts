import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { appWith } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import type { Page } from "playwright-core";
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

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "../../dist/e2e/commands", name + ".png") });
const hash = (page: Page) => page.evaluate(() => location.hash);
const palette = (page: Page) => page.getByRole("dialog").getByRole("combobox");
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
  await toggle(page);
  await shown(palette(page));
  await palette(page).fill(say("settings.general.title"));
  await shown(page.getByRole("option", { name: say("settings.general.title") }));
  await page.keyboard.press("ControlOrMeta+1");
  await shownWhen(page, () => location.hash === "#preview/settings/general");
  await shown(page.getByRole("dialog"));
}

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
        await page.getByRole("option", { name: say("find.label") }).click();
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
  for (const run of [fromRow, fromPalette, keys]) {
    void test(
      `in ${language}, Find opens the chosen application via ${run.name}`,
      LIMIT,
      async () => {
        const app = await startApp(freshFolder(`commands-${language}-${run.name}`), {
          language,
          appearance: language === "ar" ? "dark" : "light",
        });
        try {
          await run(app.page, messagesOf(language), language);
        } finally {
          await app.close();
        }
      },
    );
  }
}
void test("the app never came to the front while the tests ran", neverInFront);
