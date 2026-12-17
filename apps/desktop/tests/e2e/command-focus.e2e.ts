import assert from "node:assert/strict";
import { join } from "node:path";
import { createServer } from "vite";
import { test } from "node:test";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  startDevApp,
  watchFront,
} from "./app.ts";
import { boxOf } from "./find-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const search = (page: Page) =>
  page.locator("[role=dialog]:not([data-page-window]) [role=combobox]");
const toggle = (page: Page) => page.keyboard.press("ControlOrMeta+k");
const focused = (element: Element) => document.activeElement === element;
const row = (page: Page) => page.getByRole("link", { name: /Kestrel Maps/ });

async function resized(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  await row(page).press("Shift+F10");
  await shown(search(page));
  await setPageSize(page, { width: 960, height: 640 });
  await shown(page.getByRole("button", { name: say("frame.showSidebar") }));
  assert.equal(await search(page).count(), 0);
  assert.ok(await boxOf(page, say).evaluate(focused));
  await page.getByRole("button", { name: say("frame.showSidebar") }).click();
  await row(page).press("Shift+F10");
  await shown(search(page));
  await setPageSize(page, { width: 1440, height: 900 });
  await shown(page.locator("[data-overlay]"), { state: "hidden" });
  assert.equal(await search(page).count(), 0);
  assert.ok(await boxOf(page, say).evaluate(focused));
}

async function current(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  await row(page).press("Shift+F10");
  await shown(search(page));
  await page.getByRole("option", { name: say("commands.open") }).click();
  await shown(search(page), { state: "hidden" });
  assert.ok(await boxOf(page, say).evaluate(focused));
}

async function hide(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  await toggle(page);
  await shown(search(page));
  await page.getByRole("option", { name: say("frame.hideSidebar") }).click();
  await shown(page.getByRole("button", { name: say("frame.showSidebar") }));
  assert.ok(await boxOf(page, say).evaluate(focused));
}

async function words(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  await toggle(page);
  await shown(search(page));
  const providers = say("settings.providers.title");
  await search(page).fill(providers.normalize("NFKD").replace(/\p{M}/gu, ""));
  assert.equal(await page.getByRole("option", { name: providers }).count(), 1);
}

async function heading(page: Page) {
  await openScreen(page, "workspace/kestrel");
  await row(page).press("Shift+F10");
  await shown(search(page));
  assert.equal(await page.getByRole("dialog", { name: "Kestrel Maps", exact: true }).count(), 1);
  assert.equal(
    await page
      .getByRole("listbox")
      .getByText("Kestrel Maps", { exact: true })
      .evaluate((el) => getComputedStyle(el).direction),
    "ltr",
  );
}

async function firstFrame(page: Page, say: Say) {
  await openScreen(page, "workspace/kestrel");
  await boxOf(page, say).focus();
  const ready = await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const observer = new MutationObserver(() => {
          const field = document.querySelector("[role=dialog] [role=combobox]");
          if (!field) return;
          observer.disconnect();
          resolve(document.activeElement === field);
        });
        observer.observe(document.body, { childList: true, subtree: true });
        const mac = navigator.platform.startsWith("Mac");
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "k",
            code: "KeyK",
            ctrlKey: !mac,
            metaKey: mac,
            bubbles: true,
            cancelable: true,
          }),
        );
      }),
  );
  await shown(search(page));
  assert.ok(ready, "The first key goes to the search field before the next frame");
  await page.mouse.click(10, 10, { button: "right" });
  await toggle(page);
  assert.equal(await search(page).count(), 0);
}

async function settings(page: Page, say: Say) {
  await page.getByRole("link", { name: say("frame.settings"), exact: true }).click();
  const window = page.locator("[data-page-window]");
  await shown(window);
  await toggle(page);
  assert.equal(await search(page).count(), 1);
  await shown(search(page));
  const language = await page.evaluate(() => document.documentElement.lang);
  await page.screenshot({
    path: join(import.meta.dirname, "../../dist/e2e/commands", language + "-settings.png"),
  });
  assert.equal(await page.getByRole("option", { name: say("find.label") }).count(), 0);
  await page.keyboard.press("Escape");
  await shown(window);
  assert.ok(await window.evaluate((el) => el.contains(document.activeElement)));
}

async function historyBack(page: Page, say: Say) {
  await page.getByRole("link", { name: say("frame.settings"), exact: true }).click();
  await shown(page.locator("[data-page-window]"));
  await page.getByRole("button", { name: say("settings.close") }).click();
  await shown(page.locator("[data-page-window]"), { state: "hidden" });
  await toggle(page);
  await shown(search(page));
  await page.evaluate(() => history.back());
  await shownWhen(page, () => location.hash === "#settings");
  await shown(page.locator("[data-page-window]"));
  assert.equal(await search(page).count(), 0);
}

for (const language of ["en", "ar"] as const) {
  for (const run of [resized, current, hide, words, heading, firstFrame, settings, historyBack]) {
    void test(`in ${language}, command focus — ${run.name}`, LIMIT, async () => {
      const app = await startApp(freshFolder(`focus-${language}-${run.name}`), {
        language,
        appearance: language === "ar" ? "dark" : "light",
      });
      try {
        await run(app.page, messagesOf(language));
      } finally {
        await app.close();
      }
    });
  }
}
void test(
  "Find holds a newly opened activity feed across Strict Mode's second mount",
  LIMIT,
  async () => {
    const desktop = join(import.meta.dirname, "../..");
    const server = await createServer({
      root: join(desktop, "src", "renderer"),
      configFile: join(desktop, "vite.config.ts"),
      server: { host: "127.0.0.1", port: 0 },
      logLevel: "warn",
    });
    try {
      await server.listen();
      const address = server.resolvedUrls?.local[0];
      assert.ok(address);
      const app = await startDevApp(freshFolder("command-dev"), new URL(address).origin);
      try {
        const { page } = app;
        await shown(page.locator("[data-screen]"));
        await setPageSize(page, { width: 1360, height: 900 });
        await page.evaluate(() => {
          location.hash = "#preview/profile";
        });
        await page.getByRole("link", { name: /Saffron Pay/ }).press("Shift+F10");
        await shown(search(page));
        await page.keyboard.press("Enter");
        await shown(page.locator("[data-part=find]"));
        const feed = page.locator("[data-part=feed]");
        const top = await feed.evaluate((el) => el.scrollTop);
        assert.ok(top > 0);
        await setPageSize(page, { width: 1360, height: 640 });
        await shown(feed);
        assert.ok(
          await feed.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop > 40),
        );
        assert.equal(await feed.evaluate((el) => el.scrollTop), top);
      } finally {
        await app.close();
      }
    } finally {
      await server.close();
    }
  },
);
void test("the app never came to the front while the tests ran", neverInFront);
