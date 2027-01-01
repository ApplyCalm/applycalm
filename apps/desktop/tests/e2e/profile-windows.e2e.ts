// What becomes of a window that a page of an application opened, as the next application begins and as
// its own browser profile changes (ARCHITECTURE §4.1).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts profile-windows
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, type RunningApp, shown, STEP_MS, watchFront } from "./app.ts";
import { tabsAt, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  addsProfile,
  changes,
  mark,
  newWorkspace,
  picks,
  profileOf,
  siteTab,
  untilTabs,
} from "./profile-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/pictures/browser-profiles");
mkdirSync(shots, { recursive: true });

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const POPUPS = forms.pageUrl("popups");
const BESIDE = `${forms.pageUrl("person-sends")}#loads`;
const WORK = "Quince work";
const FIRST_TURN = { calls: firstTurnCalls(FORM) };

/** Begins an application, whose turn ends at its site card with `tabs` on show. */
async function begins({ page }: RunningApp, say: Say, tabs: readonly string[]) {
  await newWorkspace(page);
  await send(page, say, LINK);
  await siteCard(page, say, FORM);
  await untilEnded(page, "ended");
  await untilTabs(page, tabs);
  return shownId(page);
}

/** Has the page of the one job link on show open a window at `address`. */
async function opensBeside(app: RunningApp, address: string): Promise<Page> {
  await (await siteTab(app, LINK)).evaluate((to) => void window.open(to), address);
  await untilTabs(app.page, [LINK, address]);
  return siteTab(app, address);
}

/** Types a name in such a window, as the person would, and gives the page and its field. */
async function typesBeside(app: RunningApp) {
  const beside = await opensBeside(app, BESIDE);
  const name = beside.getByRole("textbox", { name: "Full name" });
  // Keys sent over the DevTools port skip Electron (page-keys-main.ts), so the app hears the click.
  await name.click();
  await name.pressSequentially("Rana Haddad");
  return { beside, name };
}

/** Waits until `window` is closed, which comes a moment after the app let go of it. */
async function closes(window: Page): Promise<void> {
  if (!window.isClosed()) await window.waitForEvent("close", { timeout: STEP_MS });
}

const marksApplied = (application: string) =>
  window.applycalm.moveApplication({ application, status: "applied" });

void test(
  "a window goes with the tabs it stands in, unless the person used it",
  LIMIT,
  async () => {
    const app = await appWith("profile-window", "en", [FIRST_TURN, FIRST_TURN, FIRST_TURN]);
    const { page } = app;
    const say = messagesOf("en");
    try {
      await addsProfile(page, say, WORK);
      await begins(app, say, [LINK]);
      await opensBeside(app, POPUPS);
      // The next application takes the same tabs, as nothing there waits, and the window closes.
      const typedFor = await begins(app, say, [LINK]);
      assert.equal(tabsAt(page, POPUPS), 0);
      const { beside, name } = await typesBeside(app);
      // A window in use keeps these tabs, so the next one gets others.
      const last = await begins(app, say, [LINK]);
      await page.goto(`applycalm://app/index.html#workspace/${typedFor}`);
      await untilTabs(page, [LINK, BESIDE]);
      assert.equal(await name.inputValue(), "Rana Haddad");
      await picks(page, say, WORK);
      await changes(page, say, ["profileReloads", "profileOthers"]);
      await shown(mark(page, WORK));
      await untilTabs(page, [BESIDE]);
      // The window of the first profile goes, and the page alone opens in the other one.
      await closes(beside);
      await siteTab(app, BESIDE);
      assert.notEqual(await profileOf(page, typedFor), "1");
      assert.equal(await profileOf(page, last), "1", "the others stay in theirs");
      assert.equal(tabsAt(page, LINK), 1);
    } finally {
      await app.close();
    }
  },
);

void test("a window of an application that left work is asked about too", LIMIT, async () => {
  const app = await appWith("profile-beside", "en", [FIRST_TURN, FIRST_TURN]);
  const { page } = app;
  const say = messagesOf("en");
  try {
    await addsProfile(page, say, WORK);
    const first = await begins(app, say, [LINK]);
    const { beside, name } = await typesBeside(app);
    assert.equal(await page.evaluate(marksApplied, first), true);
    // It left work, and its tabs with the window in use stay for a minute, so the next application
    // gets others.
    const next = await begins(app, say, [LINK]);
    assert.equal(await name.inputValue(), "Rana Haddad");
    await page.goto(`applycalm://app/index.html#workspace/${first}`);
    await untilTabs(page, [LINK, BESIDE]);
    await shown(mark(page, say("settings.profiles.first")), { timeout: STEP_MS });
    await picks(page, say, WORK);
    const title = say("browser.profileTitle", { name: isolated(WORK) });
    await shown(page.getByRole("alertdialog", { name: title }));
    await attachmentShot(page, join(shots, "beside-en-light.png"));
    await changes(page, say, ["profileReloads", "profileOthers"]);
    await shown(mark(page, WORK));
    await closes(beside);
    await untilTabs(page, [BESIDE]);
    // The page of the next application alone is left at the link of both.
    await siteTab(app, BESIDE);
    assert.equal(tabsAt(page, LINK), 1);
    assert.notEqual(await profileOf(page, first), "1");
    assert.equal(await profileOf(page, next), "1", "the next one stays in its own");
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
