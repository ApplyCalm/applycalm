// Presses around followed employers and listed pages whose answer comes late, or is a no, in the real
// app (ARCHITECTURE §6.4 and §6.6). The answers are held or cued, and every list is made up
// (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-late
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { ensureFollowedLook } from "@applycalm/core/followed-looks";
import { addLook, beginRead, endLook, keepRead } from "@applycalm/core/job-looks";
import { endRead } from "@applycalm/core/look-more";
import { beginSearch, keepPages } from "@applycalm/core/look-pages";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { FIND_CHANNELS, WISH_MAX } from "../../src/shared/find-jobs.ts";
import { SCOUT_CHANNELS } from "../../src/shared/scout.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { followedBefore, standIn, WORDS } from "./find-followed-steps.ts";
import { jobRow, type Language, savePerson, SITE } from "./find-jobs-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import { until } from "./until.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/find-late");
mkdirSync(shots, { recursive: true });
const EXACT = { exact: true } as const;
const NEAR = "Berlin map jobs";
const FAR = "Leeds map jobs";
const OPEN = "Map openings";
const SENT = "Map Archivist";

/**
 * A list of followed employers with one read page, a search with two pages nobody read, one whose
 * read stopped, and an application that was sent to an employer who can be followed.
 */
function readBefore(userData: string, language: Language, origin: string) {
  const { painter, millpond } = WORDS[language];
  const address = `${origin}/jobs.ashbyhq.com/millpond/m-1`;
  const job = { ...painter, address, company: millpond, pay: "", words: "", wishes: {}, facts: [] };
  const reading = Effect.gen(function* () {
    const theirs = yield* ensureFollowedLook("Maps", []);
    yield* beginRead(theirs, { address: `${origin}/board`, title: "Map board", profile: "work" });
    const counts = { total: null, unlinked: 0, onPage: 1, leftOnPage: 0 };
    yield* keepRead(theirs, { ...counts, jobs: [job], questions: [] });
    yield* endRead(theirs, "end");
    yield* endLook(theirs, { stage: "done" });
    const web = yield* addLook("Map makers", ["Map makers"]);
    yield* beginSearch(web);
    const pages = [NEAR, FAR].map((title, at) => ({ address: `${origin}/${at}`, title, why: "" }));
    yield* keepPages(web, pages);
    yield* endLook(web, { stage: "done" });
    const cut = yield* addLook(OPEN, [OPEN]);
    yield* beginRead(cut, { address: `${origin}/openings`, title: OPEN, profile: "work" });
    yield* endLook(cut, { stage: "stopped" });
    const sent = { company: millpond, location: null, status: "applied" } as const;
    yield* addApplication({ ...sent, roleTitle: SENT, sourceUrl: address.replace("m-1", "m-2") });
    return { theirs: `#find/${String(theirs)}`, web: `#find/${String(web)}` };
  });
  return Effect.runPromise(Effect.provide(reading, storageLayer(join(userData, "workspace"))));
}

interface Way {
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly userData: string;
  readonly button: (name: string) => Locator;
  readonly picture: (name: string) => Promise<unknown>;
}

/** A title as the texts hold it, apart from the direction of the words around it. */
const named = (title: string) => ({ title: `\u2068${title}\u2069` });
const says = (page: Page, words: string) => page.evaluate((said) => console.log(said), words);
const holdsFocus = (element: Element) => element === document.activeElement;

/** Ends once the page has each answer the main process gave before. */
async function answered({ page, userData }: Pick<Way, "page" | "userData">) {
  // It hears the page's words in their order, and its answers come in theirs.
  await holdsAnswer(page, userData, "find-late:none");
  await page.evaluate(() => window.applycalm.listLooks());
}

/** An employer that stops being followed after the person closed its line takes no focus. */
async function lateUndo({ page, say, language, userData }: Way) {
  const { painter, millpond } = WORDS[language];
  const employer = { name: `\u2068${millpond}\u2069` };
  const follow = jobRow(page, painter.title).getByRole("button", {
    name: say("findFollowed.follow", employer),
  });
  await follow.click();
  const line = page.locator("[data-part=just-followed]");
  await shown(line);
  await holdsAnswer(page, userData, SCOUT_CHANNELS.stop);
  await line.getByRole("button", { name: say("findFollowed.undoNamed", employer) }).click();
  await line.getByRole("button", { name: say("findJobs.here.dismiss"), ...EXACT }).click();
  await shown(line, { state: "detached" });
  const filter = page.locator("main [data-part=list-filter]");
  await filter.focus();
  await givesAnswer(page, SCOUT_CHANNELS.stop);
  await shown(follow);
  assert.ok(await filter.evaluate(holdsFocus));
}

/** An Undo that can't be saved stays to be pressed again, and one that is gives the keys to the job. */
async function undoOfNo(way: Way) {
  const { page, say, language, userData } = way;
  const { painter } = WORDS[language];
  const job = jobRow(page, painter.title);
  await job.getByRole("button", { name: say("findAgain.no", named(painter.title)) }).click();
  const line = page.locator("[data-part=just-refused]");
  const undo = line.getByRole("button", { name: say("findAgain.undoNamed", named(painter.title)) });
  await shown(line);
  await says(page, `${FAILS}${FIND_CHANNELS.sayNo}`);
  await undo.click();
  await shown(page.getByText(say("findJobs.look.saveFailed")));
  assert.ok(await undo.evaluate(holdsFocus));
  await holdsAnswer(page, userData, FIND_CHANNELS.sayNo);
  await undo.click();
  await givesAnswer(page, FIND_CHANNELS.sayNo);
  await shown(line, { state: "detached" });
  const back = job.getByRole("checkbox");
  await until("the keys on the job", async () => (await back.evaluate(holdsFocus)) || undefined);
  // Said no to on the phone since, also after a no here that the phone took back, the job says
  // nothing here of an Undo.
  const search = page.url().split("#find/").at(-1) ?? "";
  const id = (await job.getAttribute("data-job")) ?? assert.fail("The row names its job");
  const saysNo = (no: boolean) =>
    page.evaluate((said) => window.applycalm.sayNo(said), { search, job: id, no });
  const quietNo = async () => {
    await saysNo(true);
    await shown(back, { state: "detached" });
    await answered(way);
    assert.equal(await line.count(), 0);
    await saysNo(false);
    await shown(back);
  };
  await quietNo();
  await job.getByRole("button", { name: say("findAgain.no", named(painter.title)) }).click();
  await shown(line);
  await saysNo(false);
  await shown(line, { state: "detached" });
  await quietNo();
}

/** An Undo whose line the person closed takes the keys from nothing they went on to. */
async function lateUndoOfNo({ page, say, language, userData }: Way) {
  const title = named(WORDS[language].painter.title);
  const job = jobRow(page, WORDS[language].painter.title);
  const line = page.locator("[data-part=just-refused]");
  await job.getByRole("button", { name: say("findAgain.no", title) }).click();
  await shown(line);
  await holdsAnswer(page, userData, FIND_CHANNELS.sayNo);
  await line.getByRole("button", { name: say("findAgain.undoNamed", title) }).click();
  await line.getByRole("button", { name: say("findJobs.here.dismiss"), ...EXACT }).click();
  const filter = page.locator("main [data-part=list-filter]");
  await filter.focus();
  await givesAnswer(page, FIND_CHANNELS.sayNo);
  await shown(job.getByRole("checkbox"));
  assert.ok(await filter.evaluate(holdsFocus));
}

/** Words that are too long say so in place of being cut. */
async function longFilter({ page, say, language, picture }: Way) {
  await page.locator("main [data-part=list-filter]").click();
  const picker = page.locator("[data-part=picker]");
  const words = picker.getByRole("combobox");
  const adds = picker.getByRole("option", { name: say("findJobs.look.addFilterWhy") });
  await words.fill("m".repeat(WISH_MAX));
  await shown(adds);
  await words.fill("m".repeat(WISH_MAX + 1));
  const max = new Intl.NumberFormat(language).format(WISH_MAX);
  await shown(picker.getByText(say("findJobs.look.addFilterLong", { max }), EXACT));
  assert.equal(await adds.count(), 0);
  await picture("long");
  await page.keyboard.press("Escape");
  await shown(picker, { state: "detached" });
}

/** With employers that can't be read, the press still asks, and names the pages alone. */
async function unreadEmployers({ page, say, button, picture }: Way, theirs: string) {
  await says(page, `${FAILS}${SCOUT_CHANNELS.list}`);
  await goTo(page, theirs);
  await button(say("findAgain.press")).click();
  const dialog = page.getByRole("dialog");
  await shown(dialog.getByText(say("employers.readFailed")));
  await shown(dialog.getByRole("button", { name: say("findFollowed.lookAlone"), ...EXACT }));
  await picture("unread");
}

/** While one page opens, no other one can, and the search can't start again under it. */
async function oneAtATime({ page, say, userData, button, picture }: Way) {
  const other = button(say("findPages.openNamed", named(FAR)));
  await shown(other);
  assert.ok(await other.isEnabled());
  await button(say("findPages.change")).click();
  const words = page.locator("main").getByRole("textbox", { name: say("findJobs.ask") });
  const send = page.locator("main form").getByRole("button", { name: say("findPages.again") });
  await words.fill("Map makers\nLeeds");
  assert.ok(await send.isEnabled());
  const refused = { kind: "refused", why: "otherPage" };
  await holdsAnswer(page, userData, FIND_CHANNELS.here, refused);
  await button(say("findPages.lookAt", named(NEAR))).click();
  await shown(page.getByText(say("findPages.opening"), EXACT));
  assert.ok(await other.isDisabled());
  assert.ok(await send.isDisabled());
  await picture("opening");
  await givesAnswer(page, FIND_CHANNELS.here);
}

async function goesAway({ page }: Way) {
  await goTo(page, "#profile");
  await shown(page.locator('[data-screen="profile"]'));
}

/** A page that does not open says so, and Try again opens that page, and reads nothing. */
async function pageStaysShut(way: Way, web: string) {
  const { page, say, userData, button, picture } = way;
  const trouble = page.locator("[data-part=find-here-trouble]");
  const opens = trouble.getByRole("button", { name: say("findJobs.look.page"), ...EXACT });
  await shown(opens);
  await says(page, ANSWERS + JSON.stringify({ channel: FIND_CHANNELS.open, answer: false }));
  await says(page, `${FAILS}${FIND_CHANNELS.here}`);
  await opens.click();
  const shut = trouble.getByText(say("findJobs.look.openFailed"));
  await shown(shut);
  await picture("shut");
  const again = trouble.getByRole("button", { name: say("findJobs.tryAgain"), ...EXACT });
  // It opens the page once more, as only that says so again.
  await holdsAnswer(page, userData, FIND_CHANNELS.open, false);
  await again.click();
  await shown(shut, { state: "detached" });
  await givesAnswer(page, FIND_CHANNELS.open);
  await shown(shut);
  // A no that comes after the person left the search and came back says nothing.
  await holdsAnswer(page, userData, FIND_CHANNELS.open, false);
  await again.click();
  await goesAway(way);
  await goTo(page, web);
  await shown(button(say("findPages.openNamed", named(FAR))));
  await givesAnswer(page, FIND_CHANNELS.open);
  await answered(way);
  assert.equal(await trouble.count(), 0);
  assert.ok(await button(say("findPages.openNamed", named(FAR))).isEnabled());
}

/** A page that opens after the person went on takes them nowhere, also once they came back. */
async function lateOpen(way: Way) {
  const { page, say, userData, button } = way;
  await goTo(page, "#find");
  await holdsAnswer(page, userData, FIND_CHANNELS.open, true);
  await button(say("findJobs.pageOf", { name: named(OPEN).title })).click();
  await goesAway(way);
  await goTo(page, "#find");
  await shown(button(say("findJobs.pageOf", { name: named(OPEN).title })));
  await givesAnswer(page, FIND_CHANNELS.open);
  await answered(way);
  assert.match(page.url(), /#find$/u);
}

/** A record whose employer can't be read says so, also after the person followed them. */
async function unreadState({ page, say, userData, picture }: Way) {
  await says(page, `${FAILS}${SCOUT_CHANNELS.followState}`);
  await goTo(page, "#applications");
  await page
    .locator("main")
    .getByRole("link", { name: new RegExp(SENT, "u") })
    .click();
  const record = page.locator("[data-part=record]");
  const press = (key: Parameters<Say>[0]) =>
    record.getByRole("button", { name: say(key), ...EXACT });
  await shown(record.getByText(say("employers.readFailed")));
  await picture("record");
  await says(page, `${FAILS}${SCOUT_CHANNELS.followState}`);
  await press("findJobs.tryAgain").click();
  await shown(record.getByText(say("run.failedAgain", { words: say("employers.readFailed") })));
  await holdsAnswer(page, userData, SCOUT_CHANNELS.followState);
  await press("findJobs.tryAgain").click();
  await shown(record.locator("button[aria-busy=true]"));
  await givesAnswer(page, SCOUT_CHANNELS.followState);
  await shown(press("employers.followThis"));
  await says(page, `${FAILS}${SCOUT_CHANNELS.followState}`);
  await press("employers.followThis").click();
  await shown(press("findJobs.tryAgain"));
  assert.equal(await press("employers.followThis").count(), 0);
}

/** A search can be removed though the sidebar could not read its own list of them. */
async function removesAlone({ page, say }: Way) {
  await says(page, `${FAILS}${CHANNELS.listSearches}`);
  await goTo(page, "#find");
  await page.reload();
  const row = say("findJobs.removeSearch", { name: named(OPEN).title });
  await page.locator("main").getByRole("button", { name: row }).click();
  const asks = page.getByRole("alertdialog");
  await shown(asks.getByText(OPEN, EXACT));
  await asks.getByRole("button", { name: say("searches.removeYes"), ...EXACT }).click();
  await shown(page.locator("main").getByRole("button", { name: row }), { state: "detached" });
}

/** A follow that is done after its dialog closed leaves the next one as the person has it. */
async function lateFollow({ page, say, userData, button }: Way) {
  await goTo(page, "#applications/employers");
  const dialog = page.getByRole("dialog");
  const address = dialog.getByRole("textbox", { name: say("employers.address") });
  const inDialog = (name: string) => dialog.getByRole("button", { name, ...EXACT });
  await button(say("employers.follow")).click();
  await address.fill("https://jobs.ashbyhq.com/harbour-tools");
  await holdsAnswer(page, userData, SCOUT_CHANNELS.follow);
  await inDialog(say("employers.followYes")).click();
  await inDialog(say("commands.cancel")).click();
  await shown(dialog, { state: "detached" });
  await button(say("employers.follow")).click();
  await address.fill("https://jobs.lever.co/tallbird");
  await givesAnswer(page, SCOUT_CHANNELS.follow);
  // The open dialog hides the page behind it from a screen reader.
  const behind = { name: "Harbour Tools", includeHidden: true };
  await shown(page.locator("main").getByRole("region", behind));
  assert.equal(await address.inputValue(), "https://jobs.lever.co/tallbird");
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, an answer that comes late or is a no leaves the person where they are`,
    LIMIT,
    async () => {
      const userData = freshFolder(`find-late-${language}`);
      const systems = await standIn(language);
      await followedBefore(userData, language);
      const { theirs, web } = await readBefore(userData, language, systems.origin);
      const main = join(import.meta.dirname, "limit-main.ts");
      const cues = { APPLYCALM_JOB_SYSTEMS: systems.origin, siteHere: SITE, main };
      const app = await startApp(userData, { language, appearance }, cues);
      const { page } = app;
      const picture = (name: string) =>
        attachmentShot(page, join(shots, `${language}-${appearance}-${name}.png`));
      const button = (name: string) => page.locator("main").getByRole("button", { name, ...EXACT });
      const way = { page, say: messagesOf(language), language, userData, button, picture };
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await savePerson(page, language);
        await goTo(page, theirs);
        await lateUndo(way);
        await undoOfNo(way);
        await lateUndoOfNo(way);
        await longFilter(way);
        await goTo(page, web);
        await oneAtATime(way);
        await pageStaysShut(way, web);
        await lateOpen(way);
        await unreadState(way);
        await lateFollow(way);
        await unreadEmployers(way, theirs);
        await page.keyboard.press("Escape");
        await removesAlone(way);
      } catch (error) {
        await picture("failed");
        throw error;
      } finally {
        await app.close();
        systems.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
