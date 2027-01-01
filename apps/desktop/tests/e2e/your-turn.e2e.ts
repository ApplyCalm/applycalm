// Your turn in the real app (the owner's choice on 2026-12-27): everything that waits for the
// person on one page, by kind. They tick two addresses and confirm both at once, look at a doubtful
// one apart, hear that one changed before their yes, and go from kind to kind until nothing waits.
// The AI is the scripted stand-in, the employers are made up and one form is the local server's.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts your-turn
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { HOLD_MS } from "../../src/renderer/workspace/more-menu.ts";
import { startFormServer } from "../forms/server.ts";
import {
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  shownWhen,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { handoff, read, tabPage, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo, listed, signOf, signs } from "./sign-steps.ts";
import {
  addressOf,
  asksElsewhere,
  counts,
  HARBOUR,
  type Job,
  jobShown,
  LUMEN,
  LUMEN_LATER,
  MAPS,
  ORCHARD,
  QUARRY,
  QUESTIONS,
  said,
  SEAGULL,
  type Seeded,
  seedWaiting,
  SUMMARY,
  TALLBIRD,
  turnPage,
} from "./turn-steps.ts";
import { until } from "./until.ts";
import { awayAfter, PAGE_THERE } from "./waits.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/your-turn");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
/** An employer whose page the test opens beside the list. Its path has the employer's name. */
const LOCAL: Job = { company: "Lever", role: "Support Engineer", form: forms.pageUrl("lever") };
const FORM = `${forms.pageUrl("person-sends")}#script=/sent/json`;
const DONE = "The form is filled. Read it, then press Submit application yourself.";
const FILL = { calls: [read, type("Full name", "Rana Example"), handoff("ready_to_submit", DONE)] };
const NARROW = { width: 960, height: 640 };
const USUAL = { width: 1280, height: 800 };

/** One look of the app, with the person's words and where its pictures go. */
interface Way {
  readonly app: RunningApp & { readonly userData: string };
  readonly page: Page;
  readonly say: Say;
  readonly language: "en" | "ar";
  readonly ids: Seeded;
  /** How many forms the server got before this test. */
  readonly sent: number;
  readonly shot: (name: string) => Promise<unknown>;
}

const submits = () => forms.requests.filter(({ submit }) => submit).length;
const button = (page: Page, name: string) =>
  turnPage(page).getByRole("button", { name, exact: true });
const isolated = (text: string) => `\u2068${text}\u2069`;

/** What the page's one button says for `many` ticked addresses, in the language's own form. */
function confirmWords({ say, language }: Way, many: number): string {
  if (many === 0) return say("turn.confirmNone");
  const n = new Intl.NumberFormat(language).format(many);
  return say(`turn.confirm_${new Intl.PluralRules(language).select(many)}`, { n });
}

const addressIs = (page: Page, hash: string) =>
  shownWhen(page, ({ to }) => location.hash === to, { to: hash });

async function countsAre(page: Page, expected: Awaited<ReturnType<typeof counts>>) {
  const words = JSON.stringify(expected);
  await until(words, async () => JSON.stringify(await counts(page)) === words || undefined);
}

/** From the sidebar's count and from the list, both ways lead to the page of all that waits. */
async function waysIn({ page, say, language, shot }: Way) {
  await goTo(page, "#applications");
  const see = page.locator("main").getByRole("link", { name: say("turn.see"), exact: true });
  await shown(see, { timeout: STEP_MS });
  assert.equal(await see.count(), 1);
  assert.equal(await see.getAttribute("href"), "#applications/turn");
  await shot("applications");
  await signOf(page, say, "applications").click();
  const head = say(`turn.heads.addresses_${new Intl.PluralRules(language).select(5)}`);
  await shown(turnPage(page).getByRole("heading", { name: head }), { timeout: STEP_MS });
  // The ready form comes from the agent's own run, and the rest were there before.
  await countsAre(page, { addresses: 5, changes: 1, questions: 2, ready: 1, rest: 1 });
}

/** Nothing is ticked, the doubtful one stands apart with its reasons, and no word calls one safe. */
async function standsApart({ page, say, ids }: Way) {
  const reached = turnPage(page).locator("[data-part=reached]");
  const closely = turnPage(page).locator("[data-part=check-closely]");
  assert.equal(await reached.getByRole("checkbox").count(), 3);
  assert.equal(await reached.getByRole("checkbox", { checked: true }).count(), 0);
  assert.ok(await button(page, say("turn.confirmNone")).isDisabled());
  assert.equal(await closely.locator("[data-part=address]").count(), 2);
  const doubtful = closely.locator(`[data-application="${ids.tallbird}"]`);
  await shown(doubtful.getByText(say("turn.doubts.refused"), { exact: true }));
  await shown(doubtful.getByText(say("turn.doubts.notLinked"), { exact: true }));
  const name = say("turn.doubts.noName", { company: isolated(TALLBIRD.company) });
  await shown(doubtful.getByText(name, { exact: true }));
  assert.equal(await doubtful.getByRole("checkbox").count(), 0);
  const seagull = say("turn.doubts.notCompared", { company: isolated(SEAGULL.company) });
  await shown(addressOf(page, ids.seagull).getByText(seagull, { exact: true }));
  for (const row of await turnPage(page).locator("[data-part=address]").all())
    assert.equal(await row.getByRole("button", { name: say("site.open") }).count(), 1);
}

/** The address of one changes after the page showed it. The yes counts for neither address. */
async function changesMeanwhile(way: Way) {
  const { app, page, say, ids, shot } = way;
  const row = addressOf(page, ids.lumen);
  await row.getByRole("checkbox").press("Space");
  const press = button(page, confirmWords(way, 1));
  await shown(press);
  await asksElsewhere(app.userData, ids.lumen, LUMEN_LATER);
  await press.click();
  const changed = say("turn.said.changed", { name: isolated(LUMEN.company) });
  await shown(said(page).getByText(changed, { exact: true }), { timeout: STEP_MS });
  await shown(row.getByText(new URL(LUMEN_LATER).hostname, { exact: true }), { timeout: STEP_MS });
  await shown(row.getByText(say("turn.changed"), { exact: true }));
  assert.equal(await row.getByRole("checkbox", { checked: true }).count(), 0);
  assert.ok(await button(page, say("turn.confirmNone")).isDisabled());
  await shot("addresses-changed");
  assert.deepEqual(await answersOf(page, ids.lumen), [false], "no address of it was confirmed");
}

/** An address opens inside ApplyCalm beside the list, which stays with its ticks. */
async function opensBeside({ app, page, say, ids, shot }: Way) {
  await addressOf(page, ids.local).getByRole("checkbox").click();
  const open = addressOf(page, ids.local).getByRole("button", { name: say("site.open") });
  await open.click();
  await addressIs(page, `#applications/turn/addresses/${ids.local}`);
  await until("the page of the address", () => tabAt(app, LOCAL.form) || undefined);
  const tabs = page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");
  await shown(tabs.locator("[aria-current]").first(), { timeout: STEP_MS });
  const box = addressOf(page, ids.local).getByRole("checkbox");
  assert.equal(await box.getAttribute("aria-checked"), "true");
  assert.equal(await turnPage(page).locator("[aria-current=true][data-part=address]").count(), 1);
  await shot("addresses-page");
  await page.getByRole("button", { name: say("turn.closePage"), exact: true }).click();
  await shown(page.locator("[data-part=browser]"), { state: "detached" });
}

const tabAt = (app: RunningApp, address: string): boolean =>
  app.page
    .context()
    .browser()
    ?.contexts()
    .some((each) => each.pages().some((tab) => tab.url() === address)) === true;

const answersOf = async (page: Page, id: number) => {
  const view = await page.evaluate((of) => window.applycalm.getJob(of), String(id));
  return view.runs.flatMap(({ events }) =>
    events.flatMap((event) => (event.kind === "siteAnswer" ? [event.confirmed] : [])),
  );
};

/** Two ticks and one press are two yeses, each kept by its own application. */
async function confirmsTwo(way: Way) {
  const { page, say, ids, shot, language } = way;
  await addressOf(page, ids.orchard).getByRole("checkbox").click();
  const press = button(page, confirmWords(way, 2));
  await shown(press);
  await shot("addresses");
  await setPageSize(page, NARROW);
  await shown(press);
  await shot("addresses-narrow");
  await setPageSize(page, USUAL);
  await press.click();
  // The agent goes on with the first, and the second waits for it.
  const n = new Intl.NumberFormat(language).format(1);
  for (const words of ["turn.said.yes_one", "turn.said.yesWaits_one"])
    await shown(said(page).getByText(say(words, { n }), { exact: true }), { timeout: STEP_MS });
  for (const id of [ids.orchard, ids.local]) {
    await shown(addressOf(page, id), { state: "detached", timeout: STEP_MS });
    assert.deepEqual(await answersOf(page, id), [true]);
  }
  await shot("addresses-said");
  await countsAre(page, { addresses: 3, changes: 1, questions: 2, ready: 1, rest: 1 });
}

const yesTo = (page: Page, say: Say, id: number) =>
  addressOf(page, id).getByRole("button", { name: say("site.confirm"), exact: true });

/** The doubtful ones take their own answers, the changed one a no, and the next kind comes by itself. */
async function endsAddresses(way: Way) {
  const { page, say, ids } = way;
  await yesTo(page, say, ids.tallbird).click();
  await shown(addressOf(page, ids.tallbird), { state: "detached", timeout: STEP_MS });
  const seagull = addressOf(page, ids.seagull);
  await seagull.getByRole("button", { name: say("site.reject"), exact: true }).click();
  await shown(seagull, { state: "detached", timeout: STEP_MS });
  assert.deepEqual(await answersOf(page, ids.seagull), [false]);
  const other = addressOf(page, ids.lumen);
  await other.getByRole("button", { name: say("site.reject"), exact: true }).click();
  const no = say("turn.said.no", { name: isolated(LUMEN.company) });
  await shown(said(page).getByText(no, { exact: true }), { timeout: STEP_MS });
}

async function approvesCv({ page, say, ids, shot }: Way) {
  const job = jobShown(page);
  await shown(job.getByText(SUMMARY), { timeout: STEP_MS });
  assert.equal(await job.getAttribute("data-application"), String(ids.maps));
  await countsAre(page, { addresses: 0, changes: 1, questions: 2, ready: 1, rest: 1 });
  await button(page, say("turn.said.dismiss")).click();
  await shot("changes");
  await job.getByRole("button", { name: say("workspace.approveCv"), exact: true }).click();
  const approved = say("turn.said.approved", { name: isolated(MAPS.company) });
  await shown(said(page).getByText(approved, { exact: true }), { timeout: STEP_MS });
}

/** Next leads to the second question, and after its answer the first one is there again. */
async function answersBoth({ page, say, shot }: Way) {
  const job = jobShown(page);
  const first = QUESTIONS[HARBOUR.company] ?? "";
  await shown(job.getByText(first), { timeout: STEP_MS });
  assert.ok(await button(page, say("turn.previous")).isDisabled());
  await button(page, say("turn.next")).click();
  await shown(job.getByText(QUESTIONS[QUARRY.company] ?? ""), { timeout: STEP_MS });
  await shot("questions");
  for (const [question, answer] of [
    [QUESTIONS[QUARRY.company] ?? "", "In four weeks."],
    [first, "I have tasted tea for three years."],
  ] as const) {
    await shown(job.getByText(question), { timeout: STEP_MS });
    await job.getByRole("textbox", { name: say("question.answer") }).fill(answer);
    await job.getByRole("button", { name: say("question.send"), exact: true }).click();
    await shown(job.getByText(question), { state: "detached", timeout: STEP_MS });
    const name = isolated(question === first ? HARBOUR.company : QUARRY.company);
    await shown(said(page).getByText(say("turn.said.answered", { name }), { exact: true }));
  }
}

/** The form opens beside its application, the person sends it there, and the next step follows. */
async function submitsForm({ app, page, say, shot, sent }: Way, ready: string) {
  // The notification about the form leads to its place, as another application waits too.
  await goTo(page, "#profile");
  writeFileSync(join(app.userData, "notice-press"), ready);
  await addressIs(page, `#applications/turn/ready/${ready}`);
  const review = jobShown(page).getByRole("button", { name: say("ready.review"), exact: true });
  await shown(review, { timeout: STEP_MS });
  await shot("ready");
  assert.equal(submits(), sent, "nothing was sent before the person's own press");
  const away = await awayAfter(page, () => review.click(), PAGE_THERE);
  assert.ok(away >= HOLD_MS - 1, `The form was under the pointer after ${away} ms`);
  await until("the application of the form", () => shownId(page) === ready || undefined);
  await tabPage(app, FORM).getByRole("button", { name: "Submit application" }).click();
  const next = page
    .locator("[data-part=sent-form]")
    .getByRole("link", { name: say("turn.seeNext"), exact: true });
  await shown(next, { timeout: STEP_MS });
  await next.scrollIntoViewIfNeeded();
  await shot("sent");
  await next.click();
}

/** The one that is left opens by itself, as one thing needs no page of all. */
async function endsWithNothing({ page, say, ids, shot }: Way) {
  await until("the last application", () => shownId(page) === String(ids.paper) || undefined);
  assert.equal(
    await signOf(page, say, "applications").getAttribute("href"),
    `#workspace/${ids.paper}`,
  );
  await goTo(page, "#applications/turn");
  const row = turnPage(page).locator(`li[data-application="${ids.paper}"]`);
  await shown(row, { timeout: STEP_MS });
  await shot("other-steps");
  await row.getByRole("link", { name: say("turn.openApplication"), exact: true }).click();
  await page.getByRole("button", { name: say("run.tryAgain"), exact: true }).click();
  await until("no count", async () => (await signs(page, say, "applications")) === 0 || undefined);
  await goTo(page, "#applications/turn");
  const empty = turnPage(page).locator("[data-part=nothing-waits]");
  await shown(empty.getByText(say("turn.empty.title"), { exact: true }), { timeout: STEP_MS });
  // It names the application at work, and both ways on lead somewhere.
  const works = empty.locator("[data-part=works]");
  await shown(works.getByText(ORCHARD.role, { exact: true }));
  const watch = works.getByRole("link", { name: say("turn.openApplication"), exact: true });
  assert.equal(await watch.getAttribute("href"), `#workspace/${ids.orchard}`);
  // The name stands under its sentence, on the side where the page's language starts.
  const starts = await works.locator("p").evaluateAll((lines) =>
    lines.map((line) => {
      const range = new Range();
      range.selectNodeContents(line);
      const { left, right } = range.getBoundingClientRect();
      return Math.round(getComputedStyle(line).direction === "rtl" ? right : left);
    }),
  );
  assert.ok(starts.length > 1);
  assert.equal(new Set(starts).size, 1, String(starts));
  await shot("nothing");
  const ways = empty.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  assert.deepEqual((await ways).slice(-2), ["#find", "#applications"]);
  await empty.getByRole("link", { name: say("turn.empty.applications"), exact: true }).click();
  await shown(listed(page, String(ids.orchard)), { timeout: STEP_MS });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} and ${appearance}, all that waits is done from one page, kind by kind`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const ends = join(shots, `${name}-turn-ends`);
      const works = { calls: [], endsWhen: ends, says: "I opened the form." };
      const turns = [...turnsIn(language, FORM, [FILL]), works];
      const app = await appWith(`your-turn-${name}`, language, turns, appearance);
      const { page, userData } = app;
      const sent = submits();
      const say = messagesOf(language);
      try {
        // The second of two sites confirmed at once waits for the first one's turn.
        await page.evaluate(() => window.applycalm.changeSettings({ agentsAtOnce: 1 }));
        await toFill(page, say, FORM, "handoff");
        await untilEnded(page, "ended");
        const ready = shownId(page);
        await goTo(page, "#applications");
        const ids = await seedWaiting(userData, LOCAL);
        // The app hears nothing of what another connection wrote, so its page reads anew.
        await page.reload();
        await setPageSize(page, USUAL);
        const shot = (part: string) => attachmentShot(page, join(shots, `${name}-${part}.png`));
        const way: Way = { app, page, say, language, ids, sent, shot };
        await waysIn(way);
        await standsApart(way);
        await changesMeanwhile(way);
        await opensBeside(way);
        await confirmsTwo(way);
        await endsAddresses(way);
        await approvesCv(way);
        await answersBoth(way);
        await submitsForm(way, ready);
        await endsWithNothing(way);
      } finally {
        writeFileSync(ends, "");
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
