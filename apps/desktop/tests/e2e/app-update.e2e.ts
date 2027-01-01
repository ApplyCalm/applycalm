// The app's own update (ARCHITECTURE §9), on a server of this test in place of GitHub: the person
// looks for a newer version, downloads it and restarts into it, and hears of each step that fails.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts app-update
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  type RunningApp,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { boxSays, pressInBox } from "./box-file.ts";
import { handoff, read, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { linksOf } from "./notice-steps.ts";
import { until } from "./until.ts";
import { NEXT, updateSite } from "./update-site.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/app-update");
mkdirSync(shots, { recursive: true });

const about = (page: Page) => page.locator("[data-part=app-update]");
const press = (page: Page, say: Say, key: string) =>
  about(page)
    .getByRole("button", { name: say(`settings.about.${key}`), exact: true })
    .click();
const reads = (page: Page, say: Say, key: string) =>
  shown(
    about(page).getByText(
      say(`settings.about.${key}`, { product: say("product"), version: isolated(NEXT) }),
    ),
  );
const line = (page: Page) => page.locator("[data-part=update-line]");
const closeSettings = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("settings.close"), exact: true }).click();

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language}, a person finds, downloads and installs a newer version, and hears of each failure`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`app-update-${language}`);
      const { site, heard, started, cues, close } = await updateSite(folder);
      after(close);
      // The person turned the app's own look off, so only their press asks.
      const app = await startApp(folder, { language, appearance, toolVersions: false }, cues);
      const { page } = app;
      const picture = (name: string) =>
        page.screenshot({ path: join(shots, `${language}-${name}.png`) });
      try {
        await openSettings(page, "about");
        await reads(page, say, "idle");
        assert.deepEqual(heard, []);
        await press(page, say, "check");
        await reads(page, say, "unanswered");
        site.version = "0.0.1";
        await press(page, say, "checkAgain");
        await reads(page, say, "newest");
        await picture("newest");
        site.version = NEXT;
        await press(page, say, "checkAgain");
        await reads(page, say, "out");
        await picture("out");
        await closeSettings(page, say);
        await shown(line(page).getByText(say("frame.update.out")));
        await picture("line");
        await line(page).click();
        site.broken = true;
        await press(page, say, "download");
        await reads(page, say, "downloadFailed");
        await picture("failed");
        site.broken = false;
        await press(page, say, "again");
        await reads(page, say, "ready");
        await picture("ready");
        await press(page, say, "whatsNew");
        const opened = await until("the release's page", () =>
          existsSync(join(folder, "opened-links"))
            ? readFileSync(join(folder, "opened-links"), "utf8")
            : undefined,
        );
        assert.equal(opened, `https://github.com/ApplyCalm/applycalm/releases/tag/v${NEXT}\n`);
        await press(page, say, "restart");
        await app.quits();
      } finally {
        await app.close();
      }
      assert.equal(await until("the new version", () => readStarted(started)), "true\n");
      assert.equal(existsSync(join(folder, "app-update")), true);
      // Every installation sends the same number, and none its version.
      const told = new Set(heard.map((headers) => headers["x-user-staging-id"]));
      assert.deepEqual([...told], ["00000000-0000-4000-8000-000000000000"]);
      assert.doesNotMatch(JSON.stringify(heard), /applycalm/iu);
      const again = await startApp(folder, { language, appearance, toolVersions: false }, cues);
      try {
        await saysNotInstalled(again, folder, say);
      } finally {
        await again.close();
      }
    },
  );
}

const readStarted = (file: string) => (existsSync(file) && readFileSync(file, "utf8")) || undefined;

/** The made-up new version starts no app, so the next start is this one again and says so, once. */
async function saysNotInstalled({ page }: RunningApp, folder: string, say: Say) {
  await shown(line(page).getByText(say("frame.update.installFailed")));
  await openSettings(page, "about");
  await reads(page, say, "installFailed");
  assert.equal(existsSync(join(folder, "app-update")), false);
}

void test(
  "the app finds a newer version by itself, and asks before a restart closes a filled form",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("app-update-form");
    const { started, cues, close } = await updateSite(folder, NEXT);
    after(close);
    const form = forms.pageUrl("greenhouse");
    const fill = {
      calls: [read, type("First name *", "Rana"), handoff("ready_to_submit", "Read it.")],
    };
    const turns = turnsIn("en", form, [fill]);
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(folder, { language: "en", appearance: "light" }, cues);
    const { page } = app;
    try {
      await shown(line(page).getByText(say("frame.update.out")));
      await toFill(page, say, form);
      await untilEnded(page, "ended");
      await openSettings(page, "about");
      await press(page, say, "download");
      await reads(page, say, "ready");
      await press(page, say, "restart");
      const title = say("updating.title", { product: say("product") });
      await pressInBox(folder, title, 0);
      await reads(page, say, "ready");
      assert.equal(existsSync(started), false);
      await press(page, say, "restart");
      await pressInBox(folder, title, 1);
      await app.quits();
    } finally {
      await app.close();
    }
    assert.equal(await until("the new version", () => readStarted(started)), "true\n");
    assert.equal(boxSays(folder), undefined);
  },
);

void test("a site that goes quiet is given up, and can be asked again", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("app-update-quiet");
  const { site, left, cues, close } = await updateSite(folder, NEXT);
  after(close);
  const settings = { language: "en", appearance: "light", toolVersions: false } as const;
  const { page, close: ends } = await startApp(folder, settings, cues);
  try {
    await openSettings(page, "about");
    site.quiet = "version";
    await press(page, say, "check");
    await reads(page, say, "unanswered");
    site.quiet = "file";
    await press(page, say, "checkAgain");
    await reads(page, say, "out");
    await press(page, say, "download");
    await reads(page, say, "downloadFailed");
    await closeSettings(page, say);
    await shown(line(page).getByText(say("frame.update.downloadFailed")));
    await line(page).click();
    // An answer that comes after all would write into the file of the next download.
    site.quiet = "start";
    await press(page, say, "again");
    await reads(page, say, "downloading");
    await reads(page, say, "downloadFailed");
    assert.equal(
      await until("three requests given up", () => left.length === 3 || undefined),
      true,
    );
    site.quiet = undefined;
    await press(page, say, "again");
    await reads(page, say, "ready");
  } finally {
    await ends();
  }
});

void test("a copy of no installer looks for no newer version", LIMIT, async () => {
  const folder = freshFolder("app-update-none");
  const app = await startApp(folder, {
    language: "en",
    appearance: "light",
  });
  try {
    await openSettings(app.page, "about");
    await reads(app.page, messagesOf("en"), "nobody");
    // Its one button leads to the page with the installers.
    const button = about(app.page).getByRole("button");
    assert.equal(await button.count(), 1);
    await button.click();
    const opened = await until("the page of the releases", () => linksOf(folder)[0]?.href);
    assert.equal(opened, "https://github.com/ApplyCalm/applycalm/releases");
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
