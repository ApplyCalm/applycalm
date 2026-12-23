// What an "Open in ApplyCalm" link leaves alone: the open application and its search tabs, the
// address that already waits, and the keyboard, which goes to nothing an Enter could send. It
// keeps pictures of the notices in apps/desktop/dist/e2e/open-link-keeps.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts open-link-keeps
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxSays, pressInBox } from "./box-file.ts";
import { boxOf, boxReads } from "./draft-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import {
  JOB,
  keysAt,
  keysNow,
  linkTo,
  MAIN,
  noticeGone,
  noticeOf,
  nothingFocused,
  openLinks,
  openUrl,
  OTHER,
  press,
  pressEnter,
  routeOf,
  tabAt,
  tabTakesKeys,
} from "./open-link-steps.ts";
import { until } from "./until.ts";

// The tests that run MAIN start Electron's own app.
const neverInFront = [watchFront(), watchFront("com.github.Electron")];
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/open-link-keeps");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const ENGLISH = { language: "en", appearance: "light" } as const;
const posting = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const helper = forms.pageUrl("consent");
const SEARCH = { calls: [], finds: [[posting, form]], says: posting };
const READS = { calls: firstTurnCalls(form) };

/** The page of the tab that shows the form. */
const formTab = (app: RunningApp): Page => tabAt(app, form);

/** Waits until the box holds `address` and no notice is left. */
async function boxTook(page: Page, address: string): Promise<void> {
  await boxReads(page, address);
  await noticeGone(page);
}

const started = (page: Page) => page.evaluate(() => window.applycalm.listApplications());

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `links leave an open application, its search tab and the first address (${language})`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await appWith(
        `open-link-keeps-${language}`,
        language,
        [SEARCH, READS],
        appearance,
      );
      try {
        const { page, userData } = app;
        await setPageSize(page, { width: 1280, height: 800 });
        await send(page, say, "Orchard Lane, garden planner");
        await siteCard(page, say, form);
        const application = shownId(page);
        const ask = { application, link: form };
        assert.ok(await page.evaluate((request) => window.applycalm.openSearchLink(request), ask));
        const tabs = page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");
        await shown(tabs.nth(1).getByText("Job Application"), { timeout: STEP_MS });
        const field = formTab(app).getByRole("textbox").first();
        await field.fill("Rana");
        // A window the result opened leaves with it, so its words are at stake too.
        await formTab(app).evaluate((address) => void window.open(address), helper);
        await shown(tabs.nth(2), { timeout: STEP_MS });
        const helperField = tabAt(app, helper).getByRole("textbox").first();
        await helperField.fill("Lina");

        await openLinks(userData, linkTo(JOB));
        await shown(noticeOf(page).getByText(JOB, { exact: true }));
        await shown(noticeOf(page).getByText(say("jobLink.application")));
        assert.equal(await noticeOf(page).getByText(say("jobLink.later")).count(), 0);
        await page.screenshot({ path: join(shots, `${language}-application.png`) });

        // Neither another address nor a refused link takes the place of the one that waits.
        for (const link of [linkTo("javascript:alert(1)"), linkTo(OTHER)]) {
          await openLinks(userData, link);
          await shown(noticeOf(page).getByText(say("jobLink.later")));
          await shown(noticeOf(page).getByText(JOB, { exact: true }));
          assert.equal(await noticeOf(page).getByText(OTHER).count(), 0);
        }
        await page.screenshot({ path: join(shots, `${language}-later.png`) });
        await setPageSize(page, { width: 960, height: 640 });
        await shown(noticeOf(page));
        await attachmentShot(page, join(shots, `${language}-later-smallest.png`));

        assert.equal(await routeOf(page), `workspace/${application}`);
        assert.equal(await field.inputValue(), "Rana");
        assert.equal(await helperField.inputValue(), "Lina");
        assert.equal(await tabs.count(), 3);

        // The press is the person's own way out of the application, which ends its search tabs.
        await press(page, say, "jobLink.open");
        await boxTook(page, JOB);
        assert.equal(await routeOf(page), "workspace/new");
        // The person asked for the box, so they can write in it at once.
        await shownWhen(page, () => document.activeElement?.id === "composer");
        assert.equal((await started(page)).length, 1);

        // The Applications page has a picker with a choice in it, which is nothing typed.
        await boxOf(page, say).fill("");
        await page.evaluate((name) => window.applycalm.addSearch(name), "Orchard");
        await page.reload();
        await page.goto("applycalm://app/index.html#applications");
        await shown(page.locator("[data-part=search-filter]").first());
        await openLinks(userData, linkTo(OTHER));
        await boxTook(page, OTHER);
      } finally {
        await app.close();
      }
    },
  );

void test("an Enter goes to no form and no draft once a link comes", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("open-link-keys");
  const app = await startApp(userData, ENGLISH, { main: MAIN });
  try {
    const { page } = app;
    assert.ok(await page.evaluate((address) => window.applycalm.openPage(address), form));
    await shown(
      page.getByRole("list", { name: say("browser.tabs") }).getByText("Job Application"),
      {
        timeout: STEP_MS,
      },
    );
    const field = formTab(app).getByRole("textbox").first();
    await field.fill("Rana");
    for (const { link, draft, ends } of [
      // One that is refused, one that waits behind a draft and one that goes in by itself.
      { link: linkTo("javascript:alert(1)"), draft: "", ends: say("jobLink.refused") },
      { link: linkTo(JOB), draft: "Kestrel Maps, courier app", ends: JOB },
      { link: linkTo(JOB), draft: "", ends: undefined },
    ]) {
      await boxOf(page, say).fill(draft);
      await field.focus();
      await tabTakesKeys(page, userData, form);
      await openUrl(page, link);
      await keysAt(userData, "applycalm://");
      if (ends === undefined) await boxReads(page, JOB);
      else await shown(noticeOf(page).getByText(ends, { exact: true }));
      assert.ok(await nothingFocused(page));
      await page.keyboard.press("Enter");
      assert.deepEqual(await started(page), []);
      assert.equal(await field.inputValue(), "Rana");
      if (ends !== undefined) await press(page, say, "errors.dismiss");
      await noticeGone(page);
      // A key of the person's in the app, so a tab may have the keyboard again.
      assert.equal(await pressEnter(page, userData), "passed");
    }
  } finally {
    await app.close();
  }
});

void test(
  "Send has no focus after the link of the page that is in the box already",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("open-link-again");
    const app = await startApp(userData, ENGLISH, {
      main: MAIN,
      words: [`--open-url=${linkTo(JOB)}`],
    });
    try {
      const { page } = app;
      await boxReads(page, JOB);
      const sends = page.getByRole("button", { name: say("composer.send"), exact: true });
      await sends.focus();
      // The Enter comes before the page took the link, and the app keeps it from the page.
      assert.equal(await pressEnter(page, userData, linkTo(JOB)), "stopped");
      await shownWhen(page, () => document.activeElement === document.body);
      await page.keyboard.press("Enter");
      assert.deepEqual(await started(page), []);
      await boxReads(page, JOB);
      // The keyboard works again once the page took the link.
      await page.keyboard.press("Tab");
      assert.equal(await nothingFocused(page), false);
    } finally {
      await app.close();
    }
  },
);

void test("a link leaves a form whose page is about to go under Settings", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("open-link-turning");
  const app = await startApp(userData, ENGLISH);
  try {
    const { page } = app;
    // The address says Settings already, and the page hears of it after the link. This listener is
    // there before the app's, so it runs first.
    await page.addInitScript(() => {
      addEventListener("hashchange", (event) => {
        if (document.documentElement.dataset["held"] === "yes") event.stopImmediatePropagation();
      });
    });
    await page.reload();
    await page.goto("applycalm://app/index.html#profile/contact");
    const field = page.getByRole("textbox").first();
    await field.fill("Rana");
    await page.evaluate(() => {
      document.documentElement.dataset["held"] = "yes";
      location.hash = "settings/general";
    });
    await openLinks(userData, linkTo(JOB));
    await shown(noticeOf(page).getByText(JOB, { exact: true }));
    assert.equal(await page.getByRole("dialog").count(), 0);
    await page.evaluate(() => {
      delete document.documentElement.dataset["held"];
      dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await shown(page.getByRole("dialog", { name: say("frame.settings"), exact: true }));
    assert.equal(await routeOf(page), "settings/general");
    await page.goBack();
    assert.equal(await routeOf(page), "profile/contact");
    assert.equal(await field.inputValue(), "Rana");
    await shown(noticeOf(page).getByText(say("jobLink.form")));
  } finally {
    await app.close();
  }
});

void test("the window waits to come forward while a site asks the person", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("open-link-box");
  const app = await startApp(userData, ENGLISH, { main: MAIN });
  try {
    const { page } = app;
    assert.ok(await page.evaluate((address) => window.applycalm.openPage(address), form));
    await shown(
      page.getByRole("list", { name: say("browser.tabs") }).getByText("Job Application"),
      {
        timeout: STEP_MS,
      },
    );
    await boxOf(page, say).fill("Kestrel Maps, courier app");
    await tabTakesKeys(page, userData, form);
    const answered = formTab(app).evaluate(() => confirm("Send your application?"));
    await until("box", () => boxSays(userData));
    await openUrl(page, linkTo(JOB));
    // The page has the link at once, and the keyboard stays where the box is.
    await shown(noticeOf(page).getByText(JOB, { exact: true }));
    assert.equal(keysNow(userData), form);
    await pressInBox(userData, "Send your application?", 1);
    assert.equal(await answered, false);
    await keysAt(userData, "applycalm://");
  } finally {
    await app.close();
  }
});

void test(
  "a link that opens the box from another page leaves it without the keys",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("open-link-moves");
    const app = await startApp(userData, ENGLISH);
    try {
      const { page } = app;
      await page.goto("applycalm://app/index.html#answers");
      await shown(page.locator("[data-screen=answers]"));
      // This button stays as the page changes, so only the app takes the focus off it.
      const name = say("start.newApplication");
      await page.getByRole("button", { name, exact: true }).focus();
      await openLinks(userData, linkTo(JOB));
      await boxReads(page, JOB);
      assert.ok(await nothingFocused(page));
      await page.keyboard.press("Enter");
      assert.deepEqual(await started(page), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "two links before the page is there leave the first, and say another came",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await startApp(freshFolder("open-link-two"), ENGLISH, {
      main: MAIN,
      words: [linkTo(JOB), `--open-url=${linkTo(OTHER)}`],
    });
    try {
      const { page } = app;
      await shown(noticeOf(page).getByText(say("jobLink.later")));
      await shown(noticeOf(page).getByText(JOB, { exact: true }));
      await boxReads(page, "");
      await press(page, say, "jobLink.open");
      await boxTook(page, JOB);
    } finally {
      await app.close();
    }
  },
);

void test(
  "Settings keeps what is typed there, and the search and the links under it",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("open-link-settings");
    const app = await startApp(userData, ENGLISH);
    try {
      const { page } = app;
      await page.evaluate((name) => window.applycalm.addSearch(name), "Orchard");
      await page.reload();
      const route = "workspace/new/1";
      await page.goto(`applycalm://app/index.html#${route}`);
      await boxReads(page, "");
      await page.evaluate(() => (location.hash = "settings/providers"));
      const dialog = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
      await shown(dialog);
      const field = dialog.getByRole("textbox").first();
      await field.fill("Rana");

      await openLinks(userData, linkTo(JOB));
      await shown(noticeOf(page).getByText(say("jobLink.settings"), { exact: true }));
      assert.deepEqual(await noticeOf(page).getByRole("button").allTextContents(), [
        say("errors.dismiss"),
      ]);
      assert.equal(await field.inputValue(), "Rana");
      await page.keyboard.press("Escape");
      await shown(dialog, { state: "detached" });
      await boxTook(page, JOB);
      assert.equal(await routeOf(page), route);

      // The person reads that a second link came, so the first waits for their press.
      await boxOf(page, say).fill("");
      await page.evaluate(() => (location.hash = "settings/general"));
      await shown(dialog);
      await openLinks(userData, linkTo(JOB));
      await openLinks(userData, linkTo(OTHER));
      await shown(noticeOf(page).getByText(say("jobLink.later")));
      await page.keyboard.press("Escape");
      await shown(dialog, { state: "detached" });
      await shown(noticeOf(page).getByText(say("jobLink.later")));
      await boxReads(page, "");
      await press(page, say, "jobLink.open");
      await boxTook(page, JOB);
      assert.equal(await routeOf(page), route);
      await shownWhen(page, () => document.activeElement?.id === "composer");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", () => {
  for (const check of neverInFront) check();
});
