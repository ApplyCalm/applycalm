// Find on page, as a person uses it over the browser's tab: the shortcut in the browser pane,
// More's Find on page, the count, both steps and what closes the bar. It never
// takes the tab from the agent. In English and Arabic, against the local form server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-page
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
  type RunningApp,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { fieldOf } from "./find-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { endings, send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { menuOf } from "./more-steps.ts";
import { until } from "./until.ts";
import { within } from "./waits.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const WORDS = forms.pageUrl("find-words");
const shots = join(import.meta.dirname, "../../dist/e2e/find-page");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FIND_KEYS = "ControlOrMeta+f";
const barOf = (page: Page) => page.locator("[data-part=page-find]");
const pageField = (page: Page, say: Say) =>
  page.getByRole("searchbox", { name: say("browser.find"), exact: true });
const addressOf = (page: Page, say: Say) =>
  page.getByRole("textbox", { name: say("browser.address"), exact: true });

/** Waits until the page's bar counts `count`, such as 1/3. */
const counts = (page: Page, count: string) =>
  shown(barOf(page).locator("[data-part=find-count]").getByText(count, { exact: true }));
const hasFocus = (page: Page, part: string) =>
  shownWhen(page, ({ want }) => document.activeElement?.matches(String(want)) === true, {
    want: part,
  });
const gone = (page: Page) => shown(barOf(page), { state: "detached" });

async function openWords({ page }: RunningApp, say: Say): Promise<void> {
  await addressOf(page, say).fill(WORDS);
  await addressOf(page, say).press("Enter");
  await shown(page.getByRole("button", { name: "Beekeeper - Orchard Lane", exact: true }));
}

for (const [language, appearance] of [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const) {
  const say = messagesOf(language);
  void test(
    `find on page counts, steps both ways and closes (${language}, ${appearance})`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const app = await startApp(freshFolder(`find-page-${name}`), { language, appearance });
      const { page } = app;
      try {
        // With no page open there is nothing to search.
        await addressOf(page, say).press(FIND_KEYS);
        assert.equal(await barOf(page).count(), 0);
        await openWords(app, say);
        await addressOf(page, say).press(FIND_KEYS);
        const field = pageField(page, say);
        await shown(field);
        await field.fill("hive");
        await counts(page, "1/3");
        await attachmentShot(page, join(shots, `${name}-found.png`));
        await field.press("Enter");
        await counts(page, "2/3");
        await field.press("Shift+Enter");
        await field.press("Shift+Enter");
        await counts(page, "3/3");
        await barOf(page)
          .getByRole("button", { name: say("find.next") })
          .click();
        await counts(page, "1/3");
        await barOf(page)
          .getByRole("button", { name: say("find.previous") })
          .click();
        await counts(page, "3/3");
        await field.fill("orchid");
        await counts(page, "0/0");
        assert.equal(
          await barOf(page)
            .getByRole("button", { name: say("find.next") })
            .isDisabled(),
          true,
        );
        await attachmentShot(page, join(shots, `${name}-none.png`));
        // Escape gives the keys to More, which stays in the browser pane, so the shortcut opens
        // the bar again.
        await field.press("Escape");
        await gone(page);
        await hasFocus(page, "[data-part=more]");
        // More offers it too, and its choice gives the field the keys.
        await page.getByRole("combobox", { name: say("browser.more"), exact: true }).click();
        const offered = menuOf(app).getByRole("option", { name: say("browser.find") });
        await shown(offered);
        await page.screenshot({ path: join(shots, `${name}-menu.png`) });
        await offered.click();
        await shown(field);
        await hasFocus(page, "[data-part=page-find] input");
        await field.fill("hive");
        await counts(page, "1/3");
        // Another page has other words, so the bar goes with the page it searched.
        await addressOf(page, say).fill(forms.pageUrl("account"));
        await addressOf(page, say).press("Enter");
        await gone(page);
      } finally {
        await app.close();
      }
    },
  );
}

/** Sends another job from elsewhere, which waits in the line, and gives its application. */
async function sendOther(page: Page, link: string): Promise<string> {
  const sent = await page.evaluate(
    (to) => window.applycalm.startJob(to, { provider: "codex", model: null }),
    link,
  );
  assert.ok(sent.kind === "started");
  // The find stays, as the turn it searches beside goes on.
  assert.equal((await endings(page)).at(-1), "working");
  assert.equal(await barOf(page).count(), 1);
  return sent.application;
}

/** Starts the waiting `application` now, and waits until its turn works. */
async function startsNow(page: Page, application: string): Promise<void> {
  const started = await page.evaluate((id) => window.applycalm.startWaiting(id), application);
  assert.equal(started, true);
  await until("the other job at work", async () => {
    const view = await page.evaluate((id) => window.applycalm.getJob(id), application);
    return view.working || undefined;
  });
}

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const form = forms.pageUrl("greenhouse");
  void test(
    `find on page leaves the tab with the agent, and goes when another job shows its own (${language})`,
    LIMIT,
    async () => {
      const fill = { calls: [read, type("First name *", "Rana")], waits: true };
      // The other job's agent does nothing yet, so the page in the tab stays as it is.
      const other = { calls: [], waits: true };
      const turns = [...turnsIn(language, form, [fill]), other];
      const app = await appWith(`find-page-agent-${language}`, language, turns);
      const { page } = app;
      try {
        await toFill(page, say, form);
        const bar = browserBar(page);
        const take = bar.getByRole("button", { name: say("browser.takeControl") });
        await shown(take, { timeout: STEP_MS });
        await take.focus();
        await page.keyboard.press(FIND_KEYS);
        const field = pageField(page, say);
        await shown(field);
        await field.fill("name");
        await shown(barOf(page).getByRole("button", { name: say("find.next"), disabled: false }));
        await field.press("Enter");
        // With the keys in the agent's pane, the same shortcut opens the activity's own bar.
        await page.getByRole("textbox", { name: say("composer.label") }).press(FIND_KEYS);
        await shown(fieldOf(page, say));
        assert.equal(await barOf(page).count(), 1);
        await attachmentShot(page, join(shots, `${language}-agent.png`));
        assert.equal(await bar.getByRole("status").innerText(), say("browser.agentDriving"));
        assert.equal((await endings(page)).at(-1), "working");
        const next = await sendOther(page, `${form}?other`);
        await startsNow(page, next);
        // The form the agent filled keeps its tab, so the find stays until the pane shows another.
        assert.equal(await barOf(page).count(), 1);
        await page
          .getByRole("navigation", { name: say("frame.workingOn") })
          .locator(`a[href$="workspace/${next}"]`)
          .click();
        await gone(page);
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "the bar goes when another job takes the tab of one with no form yet",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const calls = [{ name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } }];
    const turns = [
      { calls, waits: true },
      { calls: [], waits: true },
    ];
    const app = await appWith("find-page-taken", "en", turns);
    const { page } = app;
    try {
      await send(page, say, WORDS);
      await shown(page.getByRole("button", { name: "Beekeeper - Orchard Lane", exact: true }), {
        timeout: STEP_MS,
      });
      await addressOf(page, say).press(FIND_KEYS);
      await pageField(page, say).fill("hive");
      await counts(page, "1/3");
      const other = await sendOther(page, `${WORDS}?other`);
      await startsNow(page, other);
      // Its turn takes the tab before it opens a page there.
      await gone(page);
    } finally {
      await app.close();
    }
  },
);

void test("the bar goes when the page becomes another one with no load", LIMIT, async () => {
  const say = messagesOf("en");
  const settings = { language: "en", appearance: "light" } as const;
  const app = await startApp(freshFolder("find-page-moves"), settings);
  const { page } = app;
  const find = async () => {
    await addressOf(page, say).press(FIND_KEYS);
    await pageField(page, say).fill("hive");
    await counts(page, "1/3");
  };
  try {
    await openWords(app, say);
    const tab = tabPage(app, WORDS);
    await find();
    // A page that marks the part in view in its address stays the page it was.
    await tab.evaluate(() => {
      location.hash = "visits";
    });
    await shownWhen(tab, () => location.hash === "#visits", {});
    await pageField(page, say).press("Enter");
    await counts(page, "2/3");
    await tab.evaluate(() => history.pushState({}, "", "?job=2"));
    await gone(page);
    await find();
    await tab.evaluate(() => history.back());
    await gone(page);
  } finally {
    await app.close();
  }
});

void test("with no page drawn, More offers no find and keeps the keys", LIMIT, async () => {
  const say = messagesOf("en");
  const settings = { language: "en", appearance: "light" } as const;
  const app = await startApp(freshFolder("find-page-failed"), settings);
  const { page } = app;
  try {
    // Chromium opens no page on the discard port, so the app says the page did not open.
    await addressOf(page, say).fill("http://127.0.0.1:9/");
    await addressOf(page, say).press("Enter");
    await shown(page.getByText(say("browser.notOpened")));
    await page.getByRole("combobox", { name: say("browser.more"), exact: true }).click();
    await shown(menuOf(app).getByRole("option", { name: say("browser.lookLight") }));
    assert.equal(
      await menuOf(app)
        .getByRole("option", { name: say("browser.find") })
        .count(),
      0,
    );
    await page.keyboard.press("Escape");
    await shown(menuOf(app), { state: "detached" });
    await hasFocus(page, "[data-part=more]");
  } finally {
    await app.close();
  }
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
const press = (tab: Page, keys: string) =>
  tab.evaluate((asked) => {
    console.log(`press ${asked}`);
  }, keys);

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
void test("a page's form stays after the find shortcut pressed in the page", LIMIT, async () => {
  const say = messagesOf("en");
  const main = join(import.meta.dirname, "page-keys-main.ts");
  const settings = { language: "en", appearance: "light" } as const;
  const app = await startApp(freshFolder("find-page-form"), settings, { main });
  const { page } = app;
  try {
    await openWords(app, say);
    const tab = tabPage(app, WORDS);
    await drawn(tab);
    const before = sent();
    // A person's Cmd or Ctrl goes down before the F does.
    await press(tab, `${process.platform === "darwin" ? "meta" : "control"} mod`);
    await press(tab, "F mod");
    await shown(pageField(page, say));
    await sendsForm(tab);
    assert.equal(sent() - before, 0);
    await press(tab, "A");
    await sendsForm(tab);
    const deadline = Date.now() + STEP_MS;
    while (sent() === before && Date.now() < deadline) await setImmediate();
    assert.equal(sent() - before, 1);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
