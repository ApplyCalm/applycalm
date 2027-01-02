// The app's fixed shortcuts, and Settings' list of them (docs/T3_FEATURES.md §11), on made-up data
// and the local form server: from the app's own screens and from a web page in the browser, in
// English and Arabic. The list is drawn light and dark into apps/desktop/dist/e2e/app-shortcuts.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts app-shortcuts
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar, tabPage } from "./fill-steps.ts";
import { boxOf } from "./find-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { within } from "./waits.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("employer");
const shots = join(import.meta.dirname, "../../dist/e2e/app-shortcuts");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** The part of the window that holds the focus. */
const partNow = (page: Page) =>
  page.evaluate(() => {
    const places = "[data-part=sidebar-dock], [data-part=agent], [data-part=browser]";
    const part = document.activeElement?.closest<HTMLElement>(places);
    return part?.dataset["part"] ?? document.activeElement?.closest("nav, main")?.tagName;
  });

/** Waits until the page has drawn its first words, since Chromium drops every key before that. */
const drawn = (tab: Page) =>
  within(
    tab.evaluate(async () => {
      await new Promise<void>((done) => {
        new PerformanceObserver((list) => {
          if (list.getEntriesByName("first-contentful-paint").length > 0) done();
        }).observe({ type: "paint", buffered: true });
      });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }),
    "The page drew no words",
  );

/** Asks the app's own main process for a person's press in the page (page-keys-main.ts). */
const pressIn = (tab: Page) => (keys: string) =>
  tab.evaluate((asked) => {
    console.log(`press ${asked}`);
  }, keys);

/** The app's main process, which also presses the keys `pressIn` asks for. */
const MAIN = { main: join(import.meta.dirname, "page-keys-main.ts") };

/** Opens the made-up page at `address`, named `title`, in the browser of the app. */
async function onPage(app: Awaited<ReturnType<typeof startApp>>, address: string, title: string) {
  const { page } = app;
  await page.goto("applycalm://app/index.html#workspace/new");
  await shown(browserBar(page));
  assert.ok(await page.evaluate((url) => window.applycalm.openPage(url), address));
  await shown(page.getByRole("button", { name: title }), { timeout: STEP_MS });
  const tab = tabPage(app, address);
  await drawn(tab);
  return { page, tab, press: pressIn(tab) };
}

const onEmployer = (app: Awaited<ReturnType<typeof startApp>>) =>
  onPage(app, FORM, "Careers at Orchard Lane");

const goesTo = (page: Page, address: string) =>
  shownWhen(page, ({ hash }) => location.hash === hash, { hash: address });

/** The list of applications is walked by its order, and Settings opens over the page. */
async function walks(page: Page, say: Say): Promise<void> {
  await openScreen(page, "workspace/kestrel");
  const list = page.locator("[data-part=sidebar] .working-list a");
  const order = await list.evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  const at = order.indexOf("#preview/workspace/kestrel");
  const [second, next] = [order[1], order[at + 1]];
  assert.ok(second && next);
  await page.keyboard.press("ControlOrMeta+Shift+BracketRight");
  await goesTo(page, next);
  await page.keyboard.press("ControlOrMeta+Shift+BracketLeft");
  await goesTo(page, "#preview/workspace/kestrel");
  await page.keyboard.press("ControlOrMeta+2");
  await goesTo(page, second);
  await page.keyboard.press("ControlOrMeta+Comma");
  await goesTo(page, "#preview/settings");
  await shown(page.getByRole("dialog", { name: say("frame.settings") }));
}

/** F6 goes round the parts of the window, and back to the control each part had last. */
async function parts(page: Page, say: Say): Promise<void> {
  await openScreen(page, "workspace/kestrel");
  await boxOf(page, say).focus();
  const seen = [];
  for (let step = 0; step < 3; step += 1) {
    await page.keyboard.press("F6");
    seen.push(await partNow(page));
  }
  assert.deepEqual(seen, ["browser", "sidebar-dock", "agent"]);
  assert.equal(await boxOf(page, say).evaluate((box) => document.activeElement === box), true);
  await page.keyboard.press("Shift+F6");
  assert.equal(await partNow(page), "sidebar-dock");
  // Settings stands over the app and keeps the keys among its own parts.
  await openScreen(page, "settings/shortcuts");
  // Asked for again, Settings stays on the section the person reads.
  await page.keyboard.press("ControlOrMeta+Comma");
  await goesTo(page, "#preview/settings/shortcuts");
  await page.keyboard.press("F6");
  assert.equal(await partNow(page), "NAV");
  await page.keyboard.press("F6");
  assert.equal(await partNow(page), "NAV", "The list of shortcuts holds nothing to press");
}

void test(`the shortcuts work on the app's own screens (ar)`, LIMIT, async () => {
  const say = messagesOf("ar");
  const app = await startApp(freshFolder(`shortcuts-ar`), {
    language: "ar",
    appearance: "light",
  });
  try {
    const { page } = app;
    await setPageSize(page, { width: 1280, height: 900 });
    await walks(page, say);
    await parts(page, say);
  } finally {
    await app.close();
  }
});

/** The keys in the row of Settings' list named `action`, without the marks of their direction. */
const keysOf = async (page: Page, action: string) => {
  const keys = page.getByRole("group", { name: action, exact: true }).locator("kbd");
  return (await keys.allTextContents()).map((words) => words.replaceAll(/\p{Cf}/gu, ""));
};
/** The name of `key` with others held, as this computer's keyboard writes it. */
function held(say: Say, key: string, ...others: readonly ("mod" | "shift")[]): string {
  const [mod, shift] = [others.includes("mod"), others.includes("shift")];
  if (process.platform === "darwin") return `${shift ? "⇧" : ""}${mod ? "⌘" : ""}${key}`;
  const names = [mod && say("frame.keyCtrl"), shift && say("frame.keyShift"), key];
  return names.filter((name) => name !== false).join("+");
}

for (const [language, appearance] of [
  ["en", "dark"],
  ["ar", "light"],
] as const)
  void test(`Settings lists every shortcut (${language}, ${appearance})`, LIMIT, async () => {
    const say = messagesOf(language);
    const folder = freshFolder(`shortcuts-${language}-${appearance}`);
    const app = await startApp(folder, { language, appearance, sendKey: "modEnterForLines" });
    try {
      const { page } = app;
      for (const [width, height] of [
        [1280, 1100],
        [960, 640],
      ] as const) {
        await setPageSize(page, { width, height });
        await openScreen(page, "settings/shortcuts");
        await shown(page.getByRole("heading", { name: say("settings.shortcuts.anywhere") }));
        const paste = say("settings.shortcuts.paste");
        await shown(page.getByRole("heading", { name: paste, exact: true }));
        const file = `${language}-${appearance}-${String(width)}.png`;
        await attachmentShot(page, join(shots, file));
      }
      assert.equal(await page.locator("kbd").count(), 32);
      // The keys that the choice of how to send moves, and the ones to paste a long text as it is.
      const enter = say("settings.shortcuts.enter");
      assert.deepEqual(await keysOf(page, say("settings.shortcuts.send")), [
        enter,
        held(say, enter, "mod"),
      ]);
      assert.deepEqual(await keysOf(page, say("settings.shortcuts.line")), [
        held(say, enter, "shift"),
      ]);
      assert.deepEqual(await keysOf(page, say("settings.shortcuts.paste")), [
        held(say, "V", "mod", "shift"),
      ]);
      // The keys of the message box stand last, out of the first view.
      await page.locator("kbd").last().scrollIntoViewIfNeeded();
      await attachmentShot(page, join(shots, `${language}-${appearance}-960-end.png`));
    } finally {
      await app.close();
    }
  });

for (const language of ["en", "ar"] as const)
  void test(
    `a web page gives the app its shortcuts and keeps its own keys (${language})`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`shortcuts-page-${language}`);
      const app = await startApp(folder, { language, appearance: "light" }, MAIN);
      try {
        const { page, tab, press } = await onEmployer(app);
        await tab.evaluate(() => {
          window.addEventListener("keydown", ({ code }) => {
            document.body.dataset["pressed"] = `${document.body.dataset["pressed"] ?? ""} ${code}`;
          });
        });
        const find = page.locator("[data-part=page-find]");
        await press("F mod");
        await shown(find);
        await find.getByRole("searchbox").press("Escape");
        await shown(find, { state: "detached" });
        await press("A");
        await press("K mod");
        await shown(page.getByRole("dialog").getByRole("combobox"));
        await page.keyboard.press("Escape");
        await press("L mod");
        const address = browserBar(page).getByRole("textbox", { name: say("browser.address") });
        await shown(address.and(page.locator(":focus")));
        await press("F6");
        await shownWhen(
          page,
          () => document.activeElement?.closest("[data-part=sidebar-dock]") !== null,
        );
        await press(", mod");
        await goesTo(page, "#settings");
        const settings = page.getByRole("dialog", { name: say("frame.settings") });
        await settings.getByRole("link", { name: say("settings.shortcuts.title") }).click();
        await goesTo(page, "#settings/shortcuts");
        const listed = settings.getByRole("heading", { name: say("settings.shortcuts.settings") });
        await shown(listed);
        const pressed = await tab.evaluate(() => document.body.dataset["pressed"]);
        assert.doesNotMatch(String(pressed), /KeyF|KeyK|KeyL|F6|Comma/);
        assert.match(String(pressed), /KeyA/);
      } finally {
        await app.close();
      }
    },
  );

void test(
  "a form its page sends at a key waits after the menu's copy, and goes at the letter alone",
  LIMIT,
  async () => {
    const folder = freshFolder("shortcuts-form");
    const app = await startApp(folder, { language: "en", appearance: "light" }, MAIN);
    try {
      const at = forms.pageUrl("choice-posts-here");
      const { tab, press } = await onPage(app, at, "Orchard Lane start date");
      await tab.evaluate(() => {
        window.addEventListener("keydown", ({ code }) => {
          if (code === "KeyC") document.querySelector("form")?.requestSubmit();
        });
      });
      const submits = () => forms.requests.filter(({ submit }) => submit).length;
      const stopped = tab.waitForEvent("requestfailed", { timeout: STEP_MS });
      await press("C mod");
      assert.equal((await stopped).method(), "POST");
      assert.equal(submits(), 0);
      const answered = tab.waitForEvent("load", { timeout: STEP_MS });
      await press("C");
      await answered;
      assert.equal(await tab.title(), "Application received");
      assert.equal(submits(), 1);
    } finally {
      await app.close();
    }
  },
);

void test("F6 reaches the browser's bar when the button it left there is off", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await startApp(freshFolder("shortcuts-off"), { language: "en", appearance: "light" });
  try {
    const { page } = await onEmployer(app);
    const inBar = (name: Parameters<Say>[0]) =>
      browserBar(page).getByRole("button", { name: say(name), exact: true });
    await page.evaluate((url) => window.applycalm.openPage(url), forms.pageUrl("consent"));
    await shown(inBar("browser.back").and(page.locator(":enabled")), { timeout: STEP_MS });
    await inBar("browser.back").press("Enter");
    await shown(inBar("browser.back").and(page.locator(":disabled")), { timeout: STEP_MS });
    const seen = [];
    for (let step = 0; step < 3; step += 1) {
      await page.keyboard.press("F6");
      seen.push(await partNow(page));
    }
    assert.deepEqual(seen, ["sidebar-dock", "agent", "browser"]);
    await shown(inBar("browser.forward").and(page.locator(":focus")));
  } finally {
    await app.close();
  }
});

/** The page's own script sends a form, as on a timer, to a frame of its own so the page stays. */
const sendsForm = (tab: Page) =>
  tab.evaluate(async () => {
    const [frame, form] = [document.createElement("iframe"), document.createElement("form")];
    frame.name = "answer";
    form.method = "post";
    form.action = "/applications";
    form.target = frame.name;
    document.body.append(frame, form);
    form.submit();
    // An answer comes after a form that left, and a form ApplyCalm refuses stops this load too.
    await Promise.allSettled([fetch(location.href)]);
  });
const sent = () => forms.requests.filter((request) => request.submit).length;

// Without this, a page could send its form for the five seconds after a shortcut it never saw.
void test(
  "a page's form leaves on a key of the page's, and not on one the app took",
  LIMIT,
  async () => {
    const folder = freshFolder("shortcuts-form");
    const app = await startApp(folder, { language: "en", appearance: "light" }, MAIN);
    try {
      const { page, tab, press } = await onEmployer(app);
      const before = sent();
      await press("K mod");
      await shown(page.getByRole("dialog").getByRole("combobox"));
      await sendsForm(tab);
      assert.equal(sent() - before, 0);
      await page.keyboard.press("Escape");
      await press("A");
      await sendsForm(tab);
      const deadline = Date.now() + STEP_MS;
      while (sent() === before && Date.now() < deadline) await setImmediate();
      assert.equal(sent() - before, 1);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
