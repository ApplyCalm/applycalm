// A page that could not read what it shows says so with Try again, which reads it once more
// (Next 891). The tests take the table a page reads away from the running app, and put it back.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts read-failed
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Locator } from "playwright-core";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/read-failed", import.meta.url));
mkdirSync(shots, { recursive: true });

/** Each page, the table it can't do without, what it says without it, and once it was read. */
const PAGES: readonly (readonly [route: string, table: string, words: string, read: string])[] = [
  ["applications", "thread_state", "applications.readFailed", "applications.none"],
  ["applications/employers", "followed_employers", "employers.readFailed", "employers.none"],
  ["profile", "candidate_profile", "profile.readFailed", "profile.noContact"],
  ["cv", "cvs", "cvs.readFailed", "cvs.none"],
  ["answers", "qa_memory", "answers.readFailed", "answers.none"],
  ["settings/browser", "confirmed_sites", "settings.sites.loadFailed", "settings.sites.none"],
  ["settings/usage", "usage_counts", "usage.readFailed", "usage.empty"],
];

/** Takes `table` away from the app on `userData`, and gives what puts it back. */
function without(userData: string, table: string): () => void {
  const change = (from: string, to: string) => {
    const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
    try {
      db.exec(`PRAGMA busy_timeout = 5000; PRAGMA legacy_alter_table = ON;`);
      db.exec(`ALTER TABLE "${from}" RENAME TO "${to}"`);
    } finally {
      db.close();
    }
  };
  change(table, `${table}_away`);
  return () => change(`${table}_away`, table);
}

/** Waits for the read that the next press on `button` starts to end, with the table still away. */
const readsOnce = (button: Locator) =>
  button.evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        const watch = new MutationObserver(() => {
          if (element.getAttribute("aria-busy") !== "false") return;
          watch.disconnect();
          resolve();
        });
        watch.observe(element, { attributes: true, attributeFilter: ["aria-busy"] });
      }),
  );

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, every page that could not be read has Try again, which reads it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`read-failed-${language}`);
      const app = await startApp(userData, { language, appearance });
      const { page } = app;
      const say = messagesOf(language);
      try {
        for (const [route, table, words, read] of PAGES) {
          const back = without(userData, table);
          await page.evaluate((to) => {
            location.hash = `#${to}`;
          }, route);
          const failed = page.locator("[data-part=read-failed]");
          await shown(failed.getByText(say(words), { exact: true }), { timeout: STEP_MS });
          await failed.scrollIntoViewIfNeeded();
          await page.screenshot({
            path: join(shots, `${language}-${appearance}-${route.replace("/", "-")}.png`),
          });
          // A read that fails again says so, and leaves the button where it was, with the keys.
          const again = failed.getByRole("button", { name: say("run.tryAgain") });
          const tried = readsOnce(again);
          await again.click();
          await tried;
          const twice = say("run.failedAgain", { words: say(words) });
          await shown(failed.getByText(twice, { exact: true }));
          assert.equal(await again.evaluate((button) => button === document.activeElement), true);
          await page.screenshot({
            path: join(shots, `${language}-${appearance}-${route.replace("/", "-")}-twice.png`),
          });
          back();
          await again.click();
          await shown(failed, { state: "detached", timeout: STEP_MS });
          await shown(page.getByText(say(read), { exact: true }));
        }
        // As the app opens on it, the sidebar has nothing to show either, and one press reads both.
        const back = without(userData, "thread_state");
        await page.evaluate(() => {
          location.hash = "#applications";
        });
        await page.reload();
        const failed = page.locator("[data-part=read-failed]");
        await shown(failed, { timeout: STEP_MS });
        const list = page.locator("[data-part=sidebar]");
        await shown(list.getByText(say("frame.readFailed"), { exact: true }));
        await page.screenshot({ path: join(shots, `${language}-${appearance}-sidebar.png`) });
        back();
        await failed.getByRole("button", { name: say("run.tryAgain") }).click();
        await shown(list.getByText(say("frame.nothingInProgress"), { exact: true }), {
          timeout: STEP_MS,
        });
      } finally {
        await app.close();
      }
    },
  );

void test("the app stayed in the background", neverInFront);
