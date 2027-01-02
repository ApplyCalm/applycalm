// The menu's shortcuts pressed in a page (ARCHITECTURE §4.3). Copy and the zoom ask the app for
// something, so they neither take the tab from the agent nor begin a form. Select all changes the
// box that has the focus, which may be the agent's, so it takes the tab as any other key does.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts menu-keys
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar, read, tabPage, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { goesTo } from "./gone-steps.ts";
import { endings } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { drawn, MAIN, pressIn } from "./page-keys-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const FORM = forms.pageUrl("greenhouse");
const TITLE = "Job Application for Support Engineer at Orchard Lane";
const LOOK = { language: "en", appearance: "light" } as const;
/** A fill turn that types one field, then works until it is stopped. */
const WAITING_TURN = { calls: [read, type("First name *", "Rana")], waits: true };

/** Has the page note the keys it hears. */
const notes = (tab: Page) =>
  tab.evaluate(() => {
    window.addEventListener("keydown", ({ code }) => {
      document.body.dataset["pressed"] = `${document.body.dataset["pressed"] ?? ""} ${code}`;
    });
  });
/** Answers once the page heard the key `code`, which the app hears before it. */
const hears = (tab: Page, code: string) =>
  shownWhen(
    tab,
    ({ wanted }) => document.body.dataset["pressed"]?.split(" ").at(-1) === wanted,
    { wanted: code },
    { timeout: STEP_MS },
  );

/** Copies, zooms out and goes back to the actual size, in the page that has the keys. */
async function copiesAndZooms(tab: Page): Promise<void> {
  const press = pressIn(tab);
  for (const [keys, code] of [
    ["C mod", "KeyC"],
    ["- mod", "Minus"],
    ["0 mod", "Digit0"],
  ] as const) {
    await press(keys);
    await hears(tab, code);
  }
}

void test(
  "copy and the zoom leave the tab with the agent, and select all takes it",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("menu-keys-fill");
    const turns = turnsIn("en", FORM, [WAITING_TURN]);
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(folder, LOOK, MAIN);
    const { page } = app;
    try {
      await toFill(page, say, FORM);
      const tab = tabPage(app, FORM);
      await shownWhen(
        tab,
        () => document.querySelector<HTMLInputElement>("#first_name")?.value === "Rana",
        {},
        { timeout: STEP_MS },
      );
      const bar = browserBar(page);
      const before = await endings(page);
      await notes(tab);
      await copiesAndZooms(tab);
      assert.deepEqual(await endings(page), before);
      await shown(bar.getByRole("button", { name: say("browser.takeControl") }));
      await pressIn(tab)("A mod");
      await untilEnded(page, "ended: tookControl");
      await shown(bar.getByRole("button", { name: say("browser.handBack") }));
    } finally {
      await app.close();
    }
  },
);

void test("copy and the zoom begin no form in a page the person opened", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await startApp(freshFolder("menu-keys-page"), LOOK, MAIN);
  const { page } = app;
  const close = page.getByRole("button", { name: say("browser.closeTab") }).first();
  const asks = page.getByRole("alertdialog");
  const opens = async () => {
    await goesTo(page, say, FORM);
    await shown(page.getByRole("button", { name: TITLE }), { timeout: STEP_MS });
    const tab = tabPage(app, FORM);
    await drawn(tab);
    await notes(tab);
    return tab;
  };
  try {
    const tab = await opens();
    await pressIn(tab)("X");
    await hears(tab, "KeyX");
    await close.click();
    await shown(asks, { timeout: STEP_MS });
    await asks.getByRole("button", { name: say("browser.closeYes"), exact: true }).click();
    await shown(browserBar(page).getByText(say("browser.noPage"), { exact: true }));

    await copiesAndZooms(await opens());
    await close.click();
    await shown(browserBar(page).getByText(say("browser.noPage"), { exact: true }));
    assert.equal(await asks.count(), 0);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
