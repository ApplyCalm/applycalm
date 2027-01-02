// The menu's shortcuts pressed in a page (ARCHITECTURE §4.3). Copy and the zoom only ask the app for
// something, so they are no use of the page: they take neither the tab nor a box the page opens from
// the agent, and begin no form. Select all can change an answer, so it does both.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts menu-keys
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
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
import {
  browserBar,
  handoff,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { goesTo } from "./gone-steps.ts";
import { endings } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { copiesAndZooms, drawn, hears, MAIN, notes, pressIn } from "./page-keys-steps.ts";
import { within } from "./waits.ts";

// Each test starts Electron's own app.
const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

const FORM = forms.pageUrl("greenhouse");
const TITLE = "Job Application for Support Engineer at Orchard Lane";
const LOOK = { language: "en", appearance: "light" } as const;
/** A fill turn that types one field, then works until it is stopped. */
const WAITING_TURN = { calls: [read, type("First name *", "Rana")], waits: true };

/** What the page asks in a box of its own. */
const ASKS = () => confirm("Leave this form?");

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
      // ApplyCalm closes a box only while the tab is the agent's, and Playwright one nobody hears.
      tab.on("dialog", () => undefined);
      assert.equal(await within(tab.evaluate(ASKS), "ApplyCalm closed no box"), false);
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
  const noPage = () => shown(browserBar(page).getByText(say("browser.noPage"), { exact: true }));
  try {
    const tab = await opens();
    await pressIn(tab)("A mod");
    await hears(tab, "KeyA");
    await close.click();
    await shown(asks, { timeout: STEP_MS });
    await asks.getByRole("button", { name: say("browser.closeYes"), exact: true }).click();
    await noPage();

    await copiesAndZooms(await opens());
    await close.click();
    await noPage();
    assert.equal(await asks.count(), 0);
  } finally {
    await app.close();
  }
});

void test("a copy while their form is on its way still leads it to Applied", LIMIT, async () => {
  const say = messagesOf("en");
  const sends = `${forms.pageUrl("person-sends")}#script=/sent/slow`;
  const fills = [read, type("Full name", "Rana Example"), handoff("ready_to_submit", "Filled.")];
  const folder = freshFolder("menu-keys-sent");
  const turns = turnsIn("en", sends, [{ calls: fills }]);
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(folder, LOOK, MAIN);
  const { page } = app;
  try {
    await toFill(page, say, sends, "handoff");
    const tab = tabPage(app, sends);
    await notes(tab);
    await tab.getByRole("button", { name: "Submit application" }).click();
    await copiesAndZooms(tab);
    const applied = say("feed.applied", { site: new URL(sends).host });
    await shown(page.locator("[data-part=sent-form]").getByText(applied), { timeout: STEP_MS });
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
