// Find on page, as a person uses it over the browser's tab: the shortcut in the browser pane,
// More's Find on page, the count, both steps and what closes the bar. It never
// takes the tab from the agent. In English and Arabic, against the local form server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-page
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
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar, read, toFill, turnsIn, type } from "./fill-steps.ts";
import { fieldOf } from "./find-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { endings } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { menuOf } from "./more-steps.ts";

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

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const form = forms.pageUrl("greenhouse");
  void test(
    `find on page leaves the tab with the agent, and goes when another job takes it (${language})`,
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
        // Another job starts from elsewhere and takes the tab before it opens a page there.
        await page.evaluate(
          (link) => window.applycalm.startJob(link, { provider: "codex", model: null }),
          `${form}?other`,
        );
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

void test("the app never came to the front while the tests ran", neverInFront);
