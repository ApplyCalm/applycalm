// After an "Open in ApplyCalm" link a tab that takes the keyboard gives it back, so an Enter meant
// for the person's browser presses no employer's Submit. It keeps the keyboard again from the
// person's next press.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts open-link-tab
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { boxOf } from "./draft-steps.ts";
import { messagesOf } from "./messages.ts";
import {
  askSettingsInTab,
  clickTab,
  enterInTab,
  JOB,
  keysAt,
  keysNow,
  linkTo,
  MAIN,
  noticeOf,
  openUrl,
  OTHER,
  pressEnter,
  routeOf,
  tabGivesKeysBack,
  tabTakesKeys,
  touch,
} from "./open-link-steps.ts";
import { tabPage } from "./tab-page.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

const ENGLISH = { language: "en", appearance: "light" } as const;
const form = forms.pageUrl("greenhouse");

void test("a tab keeps no keyboard from a link until the person presses", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("open-link-tab-keys");
  const app = await startApp(userData, ENGLISH, { main: MAIN });
  try {
    const { page } = app;
    assert.ok(await page.evaluate((address) => window.applycalm.openPage(address), form));
    await shown(
      page.getByRole("list", { name: say("browser.tabs") }).getByText("Job Application"),
      { timeout: STEP_MS },
    );
    await boxOf(page, say).fill("Kestrel Maps, courier app");
    await tabTakesKeys(page, userData, form);
    assert.equal(await enterInTab(page, userData, form), "passed");

    // A page that opens takes the keyboard only in the window the person is in, so the test hands
    // it to the tab as Electron does then.
    await openUrl(page, linkTo(JOB));
    await shown(noticeOf(page).getByText(JOB, { exact: true }));
    await keysAt(userData, "applycalm://");
    await tabGivesKeysBack(page, userData, form);
    const route = await routeOf(page);
    await askSettingsInTab(page, form);
    assert.equal(await enterInTab(page, userData, form), "stopped");
    assert.equal(await routeOf(page), route);
    await tabGivesKeysBack(page, userData, form);

    // A press in the tab is the person's, and the tab has the keyboard again.
    await clickTab(page, form);
    await keysAt(userData, form);
    assert.equal(await enterInTab(page, userData, form), "passed");
    assert.equal(keysNow(userData), form);

    // So is a key in the app's own page.
    await openUrl(page, linkTo(OTHER));
    await shown(noticeOf(page).getByText(say("jobLink.later")));
    await tabGivesKeysBack(page, userData, form);
    assert.equal(await pressEnter(page, userData), "passed");
    await tabTakesKeys(page, userData, form);
    assert.equal(await enterInTab(page, userData, form), "passed");
    assert.equal(keysNow(userData), form);

    // So is a finger, in the tab and in the app.
    for (const touched of [tabPage(app, form), page]) {
      await openUrl(page, linkTo(OTHER));
      await keysAt(userData, "applycalm://");
      await tabGivesKeysBack(page, userData, form);
      await touch(touched);
      await tabTakesKeys(page, userData, form);
      assert.equal(await enterInTab(page, userData, form), "passed");
    }
    // The shortcut that did nothing above works again.
    await askSettingsInTab(page, form);
    await shown(page.getByRole("dialog", { name: say("frame.settings"), exact: true }));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
