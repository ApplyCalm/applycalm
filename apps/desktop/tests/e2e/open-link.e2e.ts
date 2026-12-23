// The "Open in ApplyCalm" link: a job's address from the person's usual browser goes into the box
// of a new application, and nothing starts until they press Send. The link comes with a first
// start, a second start and macOS's open-url. In English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts open-link
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { boxOf, boxReads } from "./draft-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";
import {
  JOB,
  linkTo,
  MAIN,
  noticeGone,
  noticeOf,
  nothingFocused,
  nothingStarted,
  openLinks,
  openUrl,
  OTHER,
  press,
  routeOf,
  settingsOf,
} from "./open-link-steps.ts";

// The test that runs MAIN starts Electron's own app.
const neverInFront = [watchFront(), watchFront("com.github.Electron")];
const shots = join(import.meta.dirname, "../../dist/e2e/open-link");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: join(shots, `${name}.png`) });

const ENGLISH = { language: "en", appearance: "light" } as const;
const USUAL = { width: 1280, height: 800 };
const SMALLEST = { width: 960, height: 640 };

for (const [language, appearance, words] of [
  ["en", "light", "Orchard Lane, support engineer"],
  ["ar", "dark", "أورتشارد لين، مهندس دعم"],
] as const) {
  const say = messagesOf(language);
  const name = `${language}-${appearance}`;
  void test(
    `a link that starts the app fills the box, and a draft stays until the person replaces it (${name})`,
    LIMIT,
    async () => {
      const userData = freshFolder(`open-link-${name}`);
      const app = await startApp(userData, { language, appearance }, { words: [linkTo(JOB)] });
      try {
        const { page } = app;
        await setPageSize(page, USUAL);
        await boxReads(page, JOB);
        await noticeGone(page);
        // Send waits for the person, and an Enter typed as the window comes up goes nowhere.
        assert.ok(await nothingFocused(page));
        await shown(page.getByRole("button", { name: say("composer.send"), exact: true }));
        await shot(page, `${name}-box`);
        await nothingStarted(page, userData);

        await boxOf(page, say).fill(words);
        await openLinks(userData, linkTo(OTHER));
        await shown(noticeOf(page).getByText(OTHER, { exact: true }));
        await shown(noticeOf(page).getByText(say("jobLink.words")));
        await boxReads(page, words);
        await shot(page, `${name}-draft`);
        await setPageSize(page, SMALLEST);
        await shown(noticeOf(page));
        await attachmentShot(page, join(shots, `${name}-draft-smallest.png`));
        await setPageSize(page, USUAL);

        await press(page, say, "errors.dismiss");
        await noticeGone(page);
        await boxReads(page, words);

        await openLinks(userData, linkTo(OTHER));
        await press(page, say, "jobLink.replace");
        await noticeGone(page);
        await boxReads(page, OTHER);
        // The person asked for the box, so they can write in it at once.
        assert.equal(await page.evaluate(() => document.activeElement?.id), "composer");
        await nothingStarted(page, userData);
      } finally {
        await app.close();
      }
    },
  );

  void test(`a link the app refuses says so, and changes nothing (${name})`, LIMIT, async () => {
    const userData = freshFolder(`open-link-refused-${name}`);
    const app = await startApp(userData, { language, appearance });
    try {
      const { page } = app;
      await setPageSize(page, USUAL);
      await page.goto("applycalm://app/index.html#applications");
      await shown(page.locator("[data-screen=applications]"));
      const settings = settingsOf(userData);
      await openLinks(userData, linkTo("javascript:alert(1)"));
      await shown(noticeOf(page).getByText(say("jobLink.refused"), { exact: true }));
      await shot(page, `${name}-refused`);
      assert.equal(await noticeOf(page).getByRole("button").count(), 1);
      await press(page, say, "errors.dismiss");
      await noticeGone(page);
      assert.equal(await routeOf(page), "applications");
      assert.equal(settingsOf(userData), settings);
      await nothingStarted(page, userData);
    } finally {
      await app.close();
    }
  });
}

void test("hostile links put nothing in the box and move no page", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("open-link-hostile");
  const app = await startApp(userData, ENGLISH);
  try {
    const { page } = app;
    await page.goto("applycalm://app/index.html#applications");
    await shown(page.locator("[data-screen=applications]"));
    const settings = settingsOf(userData);
    for (const links of [
      [linkTo("file:///Users/rana/cv.pdf")],
      [linkTo("https://rana:secret@orchard-lane.example/careers")],
      [linkTo(`https://orchard-lane.example/${"a".repeat(3000)}`)],
      [linkTo(`${JOB} ${OTHER}`)],
      [`${linkTo(JOB)}&address=${encodeURIComponent(OTHER)}`],
      [linkTo(JOB), linkTo(OTHER)],
      [linkTo("applycalm://app/index.html#settings/advanced")],
      [`${linkTo(JOB)}&send=1`],
    ]) {
      await openLinks(userData, ...links);
      await shown(noticeOf(page).getByText(say("jobLink.refused"), { exact: true }));
      await press(page, say, "errors.dismiss");
      await noticeGone(page);
    }
    // The app's own address and a bare one are no link at all, so they only bring it forward.
    await openLinks(userData, "applycalm://app/index.html#settings/advanced", JOB);
    assert.equal(await page.evaluate(() => window.applycalm.takeJobLink()), undefined);
    assert.equal(await noticeOf(page).count(), 0);
    assert.equal(await routeOf(page), "applications");
    assert.equal(settingsOf(userData), settings);
    await nothingStarted(page, userData);
    await page.goto("applycalm://app/index.html#workspace/new");
    await boxReads(page, "");
  } finally {
    await app.close();
  }
});

void test("macOS's links come before the app is ready and while it runs", LIMIT, async () => {
  const userData = freshFolder("open-link-event");
  const app = await startApp(userData, ENGLISH, {
    main: MAIN,
    words: [`--open-url=${linkTo(JOB)}`],
  });
  try {
    const { page } = app;
    await boxReads(page, JOB);
    await boxOf(page, messagesOf("en")).fill("");
    await page.goto("applycalm://app/index.html#answers");
    await shown(page.locator("[data-screen=answers]"));
    // From a page with nothing unsaved, the link opens the new application by itself.
    await openUrl(page, linkTo(OTHER));
    await boxReads(page, OTHER);
    assert.equal(await routeOf(page), "workspace/new");
    await noticeGone(page);
    await nothingStarted(page, userData);
  } finally {
    await app.close();
  }
});

for (const [language, appearance] of [
  ["en", "dark"],
  ["ar", "light"],
] as const) {
  const say = messagesOf(language);
  const name = `${language}-${appearance}`;
  void test(`an open dialog, Settings and a form stay as they are (${name})`, LIMIT, async () => {
    const userData = freshFolder(`open-link-covered-${name}`);
    const app = await startApp(userData, { language, appearance });
    try {
      const { page } = app;
      await setPageSize(page, USUAL);
      await page.getByRole("button", { name: say("searches.new"), exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("textbox").fill("Orchard");
      await openLinks(userData, linkTo(JOB));
      await shownWhen(page, () => document.querySelector("[data-part=job-link]") !== null);
      assert.equal(await dialog.getByRole("textbox").inputValue(), "Orchard");
      assert.ok(await nothingFocused(page));
      await page.keyboard.press("Escape");
      await shown(dialog, { state: "detached" });
      await shown(noticeOf(page));
      await press(page, say, "jobLink.open");
      await boxReads(page, JOB);
      await boxOf(page, say).fill("");

      await page.goto("applycalm://app/index.html#profile/contact");
      const field = page.getByRole("textbox").first();
      await field.fill("Rana");
      await openLinks(userData, linkTo(JOB));
      await shown(noticeOf(page).getByText(say("jobLink.form")));
      assert.equal(await routeOf(page), "profile/contact");
      assert.equal(await field.inputValue(), "Rana");
      await shot(page, `${name}-form`);
      await press(page, say, "errors.dismiss");

      await openSettings(page, "general");
      await openLinks(userData, linkTo(OTHER));
      await shown(noticeOf(page).getByText(OTHER, { exact: true }));
      assert.equal(await routeOf(page), "settings/general");
      await shown(noticeOf(page).getByText(say("jobLink.settings"), { exact: true }));
      assert.equal(await noticeOf(page).getByRole("button").count(), 1);
      await shot(page, `${name}-settings`);
      await page.keyboard.press("Escape");
      await shown(page.getByRole("dialog"), { state: "detached" });
      assert.equal(await routeOf(page), "profile/contact");
      await press(page, say, "jobLink.open");
      await boxReads(page, OTHER);
      await noticeGone(page);
      await nothingStarted(page, userData);
    } finally {
      await app.close();
    }
  });
}

void test("a link that comes with a first run is in the box after the set-up", LIMIT, async () => {
  const userData = freshFolder("open-link-setup");
  const app = await startApp(userData, undefined, { words: [linkTo(JOB)] });
  try {
    const { page } = app;
    await setPageSize(page, USUAL);
    const language =
      (await page.evaluate(() => document.documentElement.lang)) === "ar" ? "ar" : "en";
    const say = messagesOf(language);
    await shown(noticeOf(page).getByText(say("jobLink.setup")));
    assert.equal(await routeOf(page), "setup");
    assert.equal(await noticeOf(page).getByRole("button").count(), 1);
    await shot(page, "setup");
    await page.getByRole("button", { name: say("setup.leave"), exact: true }).click();
    await boxReads(page, JOB);
    await noticeGone(page);
    await nothingStarted(page, userData);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", () => {
  for (const check of neverInFront) check();
});
