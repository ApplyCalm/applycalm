// Settings' Usage page (T3_FEATURES §11): what a scripted agent said it used is counted for its
// application, priced where the person pays by the token, and deleted when they say so. Then the
// page on ninety made-up days, in each look and at the smallest window. No real AI runs.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts usage
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { storageLayer } from "@applycalm/core/storage";
import { startUsage, usageFrom } from "@applycalm/core/usage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { compact, daysLong, dollars, localeOf, percent } from "../../src/renderer/format.ts";
import type { Appearance, Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openScreen,
  openSettings,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { whenOf } from "./limit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/usage");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const FORM = forms.pageUrl("greenhouse");
const MODEL = "made-up-large";
const TOKENS = { input: 12_000, cacheRead: 30_000, cacheWrite: 0, output: 4000, reasoning: 1000 };
/** At 2 dollars for a million tokens read, from the cache too, and 10 for a million written. */
const COST = (42_000 * 2 + 4000 * 10) / 1_000_000;
const TURN = {
  calls: firstTurnCalls(FORM),
  usage: [{ model: MODEL, tokens: TOKENS, ownKey: true }],
  limits: [{ minutes: 300, usedPercent: 40 }],
};

const summary = (page: Page) => page.locator("[data-part=usage-summary]");
const rowOf = (page: Page, name: string) =>
  page.locator("[data-part=usage-breakdown] tbody tr").filter({ hasText: name });
const choose = (page: Page, name: string) =>
  page.locator("[data-section=usage]").getByRole("radio", { name, exact: true }).click();
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

/** The page prices the model at what the person types, once they gave a price at all. */
async function prices(page: Page, say: Say, language: Language): Promise<void> {
  await choose(page, say("usage.cost"));
  await shown(summary(page).getByText(say("usage.noPrice"), { exact: true }));
  await press(page, say("usage.prices.set"));
  const dialog = page.getByRole("dialog", { name: MODEL });
  await shown(dialog);
  await dialog.getByRole("textbox", { name: say("usage.price.input"), exact: true }).fill("2");
  await dialog.getByRole("button", { name: say("usage.price.save"), exact: true }).click();
  await shown(dialog.getByText(say("usage.price.wrong"), { exact: true }));
  await dialog.getByRole("textbox", { name: say("usage.price.output"), exact: true }).fill("10");
  await dialog.getByRole("button", { name: say("usage.price.save"), exact: true }).click();
  await shown(dialog, { state: "hidden" });
  await shown(summary(page).getByText(dollars(COST, language), { exact: true }));
}

/** The days the workspace keeps the counts for, as the app itself says. */
const keptDays = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.getUsage(Date.now())).keptDays);

/** The choice of a time, also while the question over it hides the page from a screen reader. */
const keeping = (page: Page, say: Say) =>
  page.getByRole("radiogroup", {
    name: say("usage.keeping.label"),
    exact: true,
    includeHidden: true,
  });

/** The question before a shorter time deletes counts, which says which ones go. */
async function asksToShorten(page: Page, say: Say, time: string) {
  const question = page.getByRole("alertdialog", {
    name: say("usage.keeping.shorterAsk", { time }),
  });
  await shown(question.getByText(say("usage.keeping.shorterWhat", { time }), { exact: true }));
  return question;
}

/** The turns whose counts the workspace of `userData` still holds, whatever the page shows. */
const turnsKept = (userData: string) =>
  Effect.runPromise(
    usageFrom(new Date(0).toISOString()).pipe(
      Effect.map((counts) => counts.map(({ turn }) => turn)),
      Effect.provide(storageLayer(join(userData, "workspace"))),
    ),
  );

const OLD = "turn-of-sixty-days-ago";
/** Adds the counts of a turn past the month that `keepsLess` picks. */
const keepsOld = (userData: string) =>
  Effect.runPromise(
    startUsage(
      {
        turn: OLD,
        at: new Date(Date.now() - 60 * 86_400_000).toISOString(),
        provider: "codex",
        account: null,
      },
      MODEL,
    ).pipe(Effect.provide(storageLayer(join(userData, "workspace")))),
  );

/** A shorter time deletes nothing until the person says so, also when the arrow keys pass it. */
async function keepsLess(
  page: Page,
  say: Say,
  language: Language,
  userData: string,
): Promise<void> {
  const before = await turnsKept(userData);
  assert.ok(before.includes(OLD) && before.length > 1);
  const month = daysLong(30, localeOf(language, "latn"));
  const choice = (name: string) =>
    keeping(page, say).getByRole("radio", { name, exact: true, includeHidden: true });
  await choice(say("usage.keeping.quarter", { n: "3" })).focus();
  await page.keyboard.press("ArrowUp");
  const question = await asksToShorten(page, say, month);
  assert.equal(
    await choice(say("usage.keeping.quarter", { n: "3" })).getAttribute("aria-checked"),
    "true",
  );
  assert.deepEqual(await turnsKept(userData), before);
  await page.keyboard.press("Escape");
  await shown(question, { state: "hidden" });
  assert.equal(await keptDays(page), 92);
  assert.deepEqual(await turnsKept(userData), before);
  await choice(month).click();
  await asksToShorten(page, say, month);
  await press(page, say("usage.keeping.shorterConfirm"));
  const left = before.filter((turn) => turn !== OLD);
  // Before the page is read, as each read of it drops old counts too.
  await until("the old counts gone", async () =>
    (await turnsKept(userData)).join() === left.join() ? true : undefined,
  );
  await until("30 days of counts", async () => (await keptDays(page)) === 30 || undefined);
  // A longer time deletes nothing, so it asks nothing.
  await choice(say("usage.keeping.year")).click();
  await until("a year of counts", async () => (await keptDays(page)) === 365 || undefined);
  assert.equal(await question.count(), 0);
}

/** The application's counts stay without its name once it is deleted, until the person clears them. */
async function clears(page: Page, say: Say, id: string): Promise<void> {
  await page.evaluate((job) => window.applycalm.deleteApplication(job), id);
  await shown(rowOf(page, say("usage.deletedApplications")), { timeout: STEP_MS });
  await press(page, say("usage.keeping.clear"));
  const question = page.getByRole("alertdialog", { name: say("usage.keeping.clearAsk") });
  await shown(question);
  await question
    .getByRole("button", { name: say("usage.keeping.clearConfirm"), exact: true })
    .click();
  await shown(page.getByText(say("usage.empty"), { exact: true }));
}

/** A limit an agent tells of with no count shows on the open page at once. */
async function hearsLimit(page: Page, say: Say, language: Language): Promise<void> {
  await choose(page, say("usage.limits.tab"));
  await shown(page.getByText(say("usage.limits.none"), { exact: true }));
  await page.evaluate(
    (job) => window.applycalm.startJob(job, { provider: "codex", model: null }),
    forms.pageUrl("employer"),
  );
  const share = percent(0.4, localeOf(language, "latn"));
  const told = page.locator("[data-part=usage-limit]").filter({ hasText: share });
  await shown(told, { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, what an agent used is counted for its application, priced and cleared`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`usage-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [TURN] })}\n`);
      const first = await startApp(userData, { language, appearance: "light" });
      let id = "";
      try {
        const { page } = first;
        await send(page, say, forms.pageUrl("employer"));
        await siteCard(page, say, FORM);
        id = shownId(page);
        await page.keyboard.press("ControlOrMeta+U");
        await shown(summary(page).getByText(compact(46_000, language), { exact: true }));
        await shown(rowOf(page, MODEL));
        await prices(page, say, language);
      } finally {
        await first.close();
      }
      await keepsOld(userData);
      const tells = { calls: [], limits: TURN.limits };
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [tells] })}\n`);
      const again = await startApp(userData);
      try {
        const { page } = again;
        await openSettings(page, "usage");
        // The counts, the price and the view outlast the app.
        await shown(summary(page).getByText(dollars(COST, language), { exact: true }));
        await choose(page, say("usage.by.application"));
        const words = say("usage.roleAt", { role: JOB.role, company: JOB.company });
        const link = page.getByRole("link", { name: words, exact: true });
        await shown(link);
        assert.equal(await link.getAttribute("href"), `#workspace/${id}`);
        await keepsLess(page, say, language, userData);
        await clears(page, say, id);
        await hearsLimit(page, say, language);
      } finally {
        await again.close();
      }
    },
  );

const SIZES = { wide: { width: 1280, height: 1000 }, small: { width: 960, height: 640 } } as const;

const THOUSANDS = { K: 1e3, M: 1e6, ألف: 1e3, مليون: 1e6 };

/** The tokens in words such as "1.23M", or none in "Not reported" and in a count of credits. */
function tokensOf(words: string): number {
  const [, number, unit] = /^([\d.]+)\s?(K|M|ألف|مليون)/u.exec(words) ?? [];
  const [, size] = Object.entries(THOUSANDS).find(([name]) => name === unit) ?? [];
  return size === undefined ? 0 : Number(number) * size;
}

/** The table for screen readers says of each of the last `days` what its column is drawn as. */
async function tableSaysTheChart(page: Page, days: number): Promise<void> {
  const chart = page.locator("[data-part=usage-chart]");
  const columns = chart.locator("[data-column]");
  assert.equal(await columns.count(), days);
  const [room, ...tall] = await columns.evaluateAll((all) => [
    all[0]?.getBoundingClientRect().height ?? 0,
    ...all.map((one) => one.firstElementChild?.getBoundingClientRect().height ?? 0),
  ]);
  const lines = await chart.locator("[aria-hidden=true] > div").first().innerText();
  const top = Math.max(...lines.split("\n").map((line) => tokensOf(line.trim())));
  const rows = await chart.locator("table tbody tr > td:first-of-type").allInnerTexts();
  const told = rows.map((words) => tokensOf(words.trim())).filter((tokens) => tokens > 0);
  const drawn = tall.filter((height) => height > 0);
  assert.ok(room !== undefined && top > 0 && told.length > 0);
  assert.equal(drawn.length, told.length);
  for (const [at, height] of drawn.entries()) {
    const due = ((told[at] ?? 0) / top) * room;
    // The words round to three digits, and a column of next to nothing is still two pixels tall.
    assert.ok(Math.abs(height - due) <= 2, `Column ${at} is ${height} px tall and not ${due}`);
  }
}

interface Made {
  readonly name: string;
  readonly language: Language;
  /** A moment before the page made its days up. */
  readonly since: number;
}

/** Where an account heard of its limits at different times, each limit says its own. */
async function eachLimitSaysWhen(page: Page, say: Say, { language, since }: Made): Promise<void> {
  const account = page.locator("[data-part=usage-limit]").filter({ hasText: "Codex" });
  await shown(account);
  const minutes = Math.ceil((Date.now() - since) / 60_000);
  // The made-up limits: one heard of 15 minutes before the page opened, and one 5 hours before.
  for (const [used, ago] of [
    [0.72, 15],
    [0.38, 5 * 60],
  ] as const) {
    const share = percent(used, localeOf(language, "latn"));
    const limit = account.getByRole("listitem").filter({ hasText: share });
    const said = await limit.locator("p").last().innerText();
    // The page opened within one of these minutes.
    const due = Array.from({ length: minutes + 1 }, (_, minute) => {
      const heard = new Date(since + (minute - ago) * 60_000);
      return say("limits.asOfEach", { point: whenOf(heard, language).point });
    });
    assert.ok(due.includes(said), `${share}: ${said} and not ${due.join(" ")}`);
  }
}

/** Each table fits its panel, however long its words are, so nothing scrolls sideways. */
async function tablesFit(page: Page, say: Say): Promise<void> {
  const table = page.locator("[data-part=usage-breakdown]");
  for (const measure of [say("usage.tokens"), say("usage.cost")]) {
    await choose(page, measure);
    const rows = [
      "usage.by.account",
      "usage.day",
      "usage.by.model",
      "usage.by.application",
    ] as const;
    for (const by of rows) {
      await choose(page, say(by));
      await shown(table.getByRole("columnheader", { name: say(by), exact: true }));
      const [wide, room] = await table.evaluate((one) => [
        one.getBoundingClientRect().width,
        one.parentElement?.clientWidth ?? 0,
      ]);
      assert.ok(wide <= room, `${measure} by ${say(by)}: ${wide} px in a panel of ${room} px`);
    }
  }
}

type Place = "start" | "end" | "chart";
type Take = (part: string, at?: Place) => Promise<void>;

/** Takes a picture of the page from its start, its end or its chart on. Nothing scrolls sideways. */
const taking =
  (page: Page, name: string): Take =>
  async (part, at = "start") => {
    const spill = await page.locator("[data-section=usage]").evaluate((box, to) => {
      let scrolls = box.parentElement;
      while (scrolls !== null && getComputedStyle(scrolls).overflowY !== "auto")
        scrolls = scrolls.parentElement;
      if (scrolls === null) throw new Error("Nothing scrolls the page.");
      scrolls.scrollTop = to === "end" ? scrolls.scrollHeight : 0;
      if (to === "chart") box.querySelector("[data-part=usage-chart]")?.scrollIntoView();
      return scrolls.scrollWidth - scrolls.clientWidth;
    }, at);
    assert.equal(spill, 0, `${name}-${part} scrolls ${spill} px sideways`);
    await page.screenshot({ path: join(shots, `${name}-${part}.png`) });
  };

/** The question before a shorter time, left with nothing deleted. */
async function asksInPicture(page: Page, say: Say, { name, language }: Made): Promise<void> {
  const month = daysLong(30, localeOf(language, "latn"));
  await keeping(page, say).getByRole("radio", { name: month, exact: true }).click();
  const asked = await asksToShorten(page, say, month);
  await page.screenshot({ path: join(shots, `${name}-question.png`) });
  await press(page, say("usage.keeping.cancel"));
  await shown(asked, { state: "hidden" });
}

/** What is known of one model, with the tokens its cost is for and what its tool left out. */
async function modelPicture(page: Page, say: Say, { name }: Made): Promise<void> {
  await choose(page, say("usage.tokens"));
  await choose(page, say("usage.by.model"));
  await press(page, "gpt-6.2-codex");
  const dialog = page.getByRole("dialog", { name: "gpt-6.2-codex" });
  await shown(
    dialog.getByText(say("usage.kinds.cacheHiddenBy", { name: "Codex" }), { exact: true }),
  );
  // Codex tells of no token it saved to the cache, and that is no nought and has no share.
  const saved = dialog.getByRole("row", { name: say("usage.kinds.cacheWrite") });
  assert.equal((await saved.innerText()).includes(say("usage.untold")), true);
  assert.equal((await saved.innerText()).includes("0"), false);
  assert.equal(await saved.locator("[aria-hidden=true]").count(), 0);
  await page.screenshot({ path: join(shots, `${name}-model.png`) });
  // Both Codex accounts have a price for it, so each is changed in a window of its own.
  const work = say("settings.providers.accountTitle", { provider: "Codex", name: "Work" });
  const its = dialog.getByRole("listitem").filter({ hasText: work });
  await its.getByRole("button", { name: say("usage.prices.change"), exact: true }).click();
  const input = dialog.getByRole("textbox", { name: say("usage.price.input"), exact: true });
  await shown(input);
  assert.equal(await input.inputValue(), "1");
  assert.equal(await dialog.getByRole("listitem").count(), 0);
  await page.screenshot({ path: join(shots, `${name}-model-account.png`) });
  await press(page, say("usage.close"));
  await shown(dialog, { state: "hidden" });
}

async function pictures(page: Page, say: Say, made: Made): Promise<void> {
  const section = page.locator("[data-section=usage]");
  const take = taking(page, made.name);
  // The page opens on what was looked at last, and the limits have no period.
  await choose(page, say("usage.cost"));
  // The page offers 30 days for how long to keep the counts as well.
  const periods = section.getByRole("radiogroup", { name: say("usage.period.label"), exact: true });
  const columns = page.locator("[data-part=usage-chart] [data-column]");
  // The page shows the period before until it has read the counts of the one just chosen.
  const last = async (period: string, days: number) => {
    await periods.getByRole("radio", { name: period, exact: true }).click();
    await until(`chart of ${days} days`, async () => (await columns.count()) === days || undefined);
  };
  const [month, quarter] = [
    say("usage.period.month", { n: "30" }),
    say("usage.period.quarter", { n: "90" }),
  ];
  await last(month, 30);
  await tablesFit(page, say);
  await take("cost");
  await take("cost-chart", "chart");
  await take("cost-end", "end");
  await choose(page, say("usage.tokens"));
  await shown(page.locator("[data-part=usage-chart]"));
  await last(quarter, 90);
  await tableSaysTheChart(page, 90);
  await take("quarter", "chart");
  // The last 24 hours touch 25 hours of the clock.
  await last(say("usage.period.day", { n: "24" }), 25);
  await take("day", "chart");
  await last(month, 30);
  await tableSaysTheChart(page, 30);
  await take("tokens");
  await take("tokens-end", "end");
  await page.locator("[data-column='20']").hover();
  await page.screenshot({ path: join(shots, `${made.name}-tip.png`) });
  await asksInPicture(page, say, made);
  await modelPicture(page, say, made);
  await choose(page, say("usage.limits.tab"));
  await eachLimitSaysWhen(page, say, made);
  await take("limits");
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const satisfies readonly Appearance[])
    void test(
      `ninety made-up days are drawn, told and fit the window (${language}, ${appearance})`,
      LIMIT,
      async () => {
        const say = messagesOf(language);
        const folder = freshFolder(`usage-days-${language}-${appearance}`);
        const app = await startApp(folder, { language, appearance });
        try {
          const { page } = app;
          for (const [size, box] of Object.entries(SIZES)) {
            await setPageSize(page, box);
            const since = Date.now();
            await openScreen(page, "settings/usage");
            const name = `${language}-${appearance}-${size}`;
            await pictures(page, say, { name, language, since });
          }
          await setPageSize(page, SIZES.wide);
          await openScreen(page, "first/settings/usage");
          await choose(page, say("usage.tokens"));
          await shown(page.getByText(say("usage.empty"), { exact: true }));
          await taking(page, `${language}-${appearance}`)("empty");
          await openScreen(page, "settings/usage/failed");
          await shown(page.getByText(say("usage.readFailed"), { exact: true }));
          await taking(page, `${language}-${appearance}`)("failed");
        } finally {
          await app.close();
        }
      },
    );

void test("the app never came to the front while the tests ran", neverInFront);
