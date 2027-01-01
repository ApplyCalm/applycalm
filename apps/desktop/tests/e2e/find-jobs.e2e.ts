// Find jobs, the whole way in the real app (ARCHITECTURE §6.6): the person writes what they look
// for, opens a list, says yes to its site, answers one question, ticks two jobs and says one yes
// to both, and each becomes an application of that search in the line. The AI is a scripted
// stand-in, and every site is a made-up page of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-jobs
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownAt,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  applicationTurn,
  drawnFor,
  findHere,
  jobRow,
  jobsOf,
  judgedTurn,
  type Language,
  listedTurn,
  openList,
  personOf,
  listCard,
  pressAndAgree,
  savePerson,
  scriptTurns,
  SITE,
} from "./find-jobs-steps.ts";
import { tabsAt, TAILOR_TURN } from "./fill-steps.ts";
import { attachmentShot, FIT_TURN, importCvs, importTurn } from "./fit-steps.ts";
import { siteCard, toldTasks, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { opens } from "./profile-steps.ts";
import { told, untilTold } from "./notice-steps.ts";
import { goTo, pageRow, signIs, working } from "./sign-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/find-jobs");
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const listAt = (page: Parameters<typeof forms.pageUrl>[0]) =>
  forms.pageUrl(page).replace("127.0.0.1", SITE);
startedSites.push(new URL(listAt("jobs-en")).origin);
const WINDOW = { width: 1280, height: 760 };
const main = (page: Page) => page.locator("main");
const groupOf = (page: Page, name: string) => main(page).getByRole("region", { name });
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });

interface Way {
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly picture: (name: string) => Promise<unknown>;
}

/** Where a person looks for a job first, a link leads to Find jobs. */
async function leadsThere({ page, say, picture }: Way) {
  for (const at of ["applications", "workspace/new"]) {
    await goTo(page, `#${at}`);
    const link = main(page).getByRole("link", { name: say("findJobs.title"), exact: true });
    await shown(link);
    assert.equal(await link.getAttribute("href"), "#find");
    await picture(at.replace("/", "-"));
  }
}

/** The start: the profile's chips, what the person adds, and the browser beside the steps. */
async function begins({ page, say, language, picture }: Way) {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.find"), exact: true })
    .click();
  const chips = main(page).getByRole("list", { name: say("findJobs.yours") });
  await shown(chips.getByText(personOf(language).roles[0] ?? "", { exact: true }));
  // The one agent menu of the app stands in the box.
  await shown(main(page).locator("[data-part=agent-picker]"));
  // The role, the places, the pay, and Add.
  assert.equal(await chips.getByRole("listitem").count(), 4);
  await picture("start");
  // One wish the person doesn't want today goes.
  await chips.getByRole("button").nth(2).click();
  await button(page, say("findJobs.siteOpen")).click();
  await shown(main(page).getByRole("heading", { name: say("findJobs.state.newTitle") }));
  assert.match(new URL(page.url()).hash, /^#find\/\d+$/);
  assert.ok(await findHere(page, say).isDisabled());
  // The last step has the same button, and the first one's field has the cursor.
  const steps = main(page).getByRole("group", { name: say("findJobs.look.list") });
  assert.ok(await steps.getByRole("button", { name: say("findJobs.here.press") }).isDisabled());
  const field = page.getByRole("textbox", { name: say("browser.address") });
  await until("the cursor in the address field", async () =>
    (await field.evaluate((input) => input === document.activeElement)) ? true : undefined,
  );
  await picture("steps");
  if (language === "en") return;
  await setPageSize(page, { width: 900, height: 700 });
  await picture("steps-narrow");
  await setPageSize(page, WINDOW);
}

/** The site's card comes before anything is read. Not now reads nothing, and a yes reads once. */
async function agrees({ page, say, picture }: Way, address: string) {
  await openList(page, say, address);
  await findHere(page, say).click();
  const card = listCard(page);
  await shown(card.getByRole("heading", { name: new RegExp(SITE, "u") }), { timeout: STEP_MS });
  // The page they say yes to is named, and stays in view beside the card.
  await shown(card.getByText(address, { exact: true }));
  await shown(page.locator("[data-part=page]"));
  await picture("site");
  await card.getByRole("button", { name: say("findJobs.site.no") }).click();
  await shown(card, { state: "detached" });
  await shown(main(page).getByRole("heading", { name: say("findJobs.state.newTitle") }));
  await pressAndAgree(page, say);
}

/** The person leaves while the list is read. The sidebar says so, and a notification its end. */
async function leavesIt({ page, say, language, picture }: Way, userData: string) {
  const list = new URL(page.url()).hash;
  // A turning mark's box grows and shrinks, so its place is measured while it stands still.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await shown(main(page).getByText(say("findJobs.look.whileReading"), { exact: true }), {
    timeout: STEP_MS,
  });
  await signIs(page, say, "find", say("findJobs.atWork"));
  // Rows in the shape of the list stand where the jobs come.
  await shown(main(page).locator("[data-part=waiting-rows]"));
  const press = page.locator("[data-part=find-here]");
  assert.ok(await press.isDisabled());
  assert.equal(await press.getAttribute("aria-label"), say("findJobs.here.reading"));
  // The search's folder leads to its list too.
  const folder = page.locator("[data-part=folder]");
  await shown(folder.getByRole("link", { name: say("findJobs.atWork"), exact: true }));
  await picture("reading");
  await goTo(page, "#answers");
  await signIs(page, say, "find", say("findJobs.atWork"));
  writeFileSync(join(userData, READ), "");
  await until("the turn that compares", () => (toldFor(userData).length === 2 ? true : undefined));
  // The mark leads to the list at work, where the jobs stand with no verdict yet.
  await pageRow(page, say, "find").click();
  await shownAt(page, new RegExp(`${list}$`, "u"));
  await shown(groupOf(page, say("findJobs.look.open")), { timeout: STEP_MS });
  await picture("comparing");
  await page.emulateMedia({ reducedMotion: null });
  await goTo(page, "#answers");
  writeFileSync(join(userData, JUDGED), "");
  await untilTold(userData, 1);
  const { length } = jobsOf(language);
  const n = new Intl.NumberFormat(language).format(length);
  const found = say(`notice.look.found_${new Intl.PluralRules(language).select(length)}`, { n });
  // The English page has a "Next page" that does nothing, so its list was not read to the end.
  const ends = language === "en" ? say("notice.look.early", { what: found }) : found;
  const [notice] = told(userData);
  assert.ok(JSON.stringify(notice).includes(ends), JSON.stringify(notice));
  await signIs(page, say, "find", ends);
  await picture("found-elsewhere");
  await pageRow(page, say, "find").click();
  await shown(groupOf(page, say("findJobs.look.good")), { timeout: STEP_MS });
  // The person has seen the list now.
  await shown(pageRow(page, say, "find").locator("[data-sign]"), { state: "detached" });
  assert.equal(toldFor(userData).length, 2);
}

/** The files whose making ends the turn that reads the list and the one that compares its jobs. */
const READ = "list-read";
const JUDGED = "jobs-judged";

/** What the turns after the import of the CVs were told. */
const toldFor = (userData: string) => toldTasks(userData).slice(1);

/** What each turn was told: the first nothing of the person's work, the second no address. */
function toldApart(userData: string, language: Language) {
  const [reading = "", judging = ""] = toldFor(userData);
  const { did, name } = personOf(language);
  assert.ok(reading.includes(jobsOf(language)[0]?.title ?? "?"));
  for (const kept of [did, name, "rana@example.com", "employer?", "Omar"])
    assert.ok(!reading.includes(kept), `The reading turn was told ${kept}`);
  assert.ok(judging.includes(did));
  for (const kept of [name, "rana@example.com", "employer?"])
    assert.ok(!judging.includes(kept), `The judging turn was told ${kept}`);
}

/** The one question sorts the list by saved facts, and its chip puts the jobs back. */
async function answers({ page, say, language, picture }: Way, userData: string) {
  const german = jobsOf(language).filter(({ facts = [] }) => facts[0]?.kind === "must");
  const first = german[0]?.title ?? "";
  await shown(groupOf(page, say("findJobs.look.worth")).getByText(first, { exact: true }));
  await picture("list");
  await main(page).locator("[data-part=list-filter]").click();
  // Each says what it hides, as the number beside it counts those jobs.
  for (const hides of ["findJobs.look.hideMust", "findJobs.look.hideAll"] as const)
    await shown(
      page
        .getByRole("option")
        .filter({ hasText: say(hides, { label: "" }) })
        .first(),
    );
  await picture("filter");
  await page.keyboard.press("Escape");
  await shown(page.getByRole("listbox"), { state: "detached" });
  const form = new Intl.PluralRules(language).select(german.length);
  const n = new Intl.NumberFormat(language).format(german.length);
  const answer = button(page, say(`findJobs.look.leaveOutMust_${form}`, { n }));
  await answer.click();
  await shown(answer, { state: "detached" });
  const left = main(page).getByRole("button", {
    name: new RegExp(`^${say("findJobs.look.leftOut")}`, "u"),
  });
  await left.click();
  await shown(groupOf(page, say("findJobs.look.leftOut")).getByText(first, { exact: true }));
  await picture("left-out");
  await left.click();
  // No turn ran for it.
  assert.equal(toldFor(userData).length, 2);
}

/** Each job has a line with its CV. In English both go adjusted, and in Arabic as they are. */
async function choosesCv(dialog: Locator, { page, say, language, picture }: Way) {
  const changes = dialog.locator("[data-part=start-cv]");
  assert.ok(await dialog.getByRole("checkbox").isChecked());
  assert.equal(await changes.count(), 2);
  // A CV can be named anything, such as Support, so its line says what the name is.
  assert.equal(await dialog.getByText(say("findJobs.start.cv", { cv: "" })).count(), 2);
  if (language === "en") {
    const best = dialog.getByText(say("findJobs.start.bestOne", { cv: "" }));
    assert.equal(await best.count(), 2);
    await picture("yes");
    return;
  }
  await picture("yes");
  await changes.nth(1).click();
  await page.getByRole("option", { name: "Maps" }).click();
  await shown(page.getByRole("listbox"), { state: "detached" });
  await dialog.getByRole("radio", { name: say("findJobs.start.asIs") }).click();
  await picture("yes-as-it-is");
}

/** The CV chosen in the list is not asked for again once the person confirms the address. */
async function goesOn({ page, say, language, picture }: Way) {
  const site = await siteCard(page, say, FORM);
  await site.getByRole("button", { name: say("site.confirm") }).click();
  const adjusted = language === "en";
  const answer = adjusted ? say("fit.chosenAhead") : say("fit.chosenAsIs");
  await shown(page.locator("article").getByText(answer, { exact: true }), { timeout: STEP_MS });
  // The second job goes with Maps in both: it fits best, or the person picked it over Support.
  const cv = page.locator("article").filter({ hasText: answer }).locator("[data-cv]");
  assert.equal(await cv.innerText(), "Maps");
  assert.equal(await page.getByRole("button", { name: say("fit.tailor") }).count(), 0);
  await untilKind(page, adjusted ? "tailor" : "tailorApproved");
  await picture("cv");
}

/** The file whose making ends the first application's turn. */
const ASKED = "first-asked";

/** Nothing is ticked beforehand. Two ticks and one yes make two applications of this search. */
async function startsTwo({ page, say, language, picture }: Way, userData: string) {
  const chosen = jobsOf(language).slice(0, 2);
  const boxes = main(page).locator("[data-part=found-job]").getByRole("checkbox");
  assert.equal(await boxes.and(page.locator("[data-checked]")).count(), 0);
  assert.ok(await button(page, say("findJobs.look.prepareNone")).isDisabled());
  for (const { title } of chosen) await jobRow(page, title).getByRole("checkbox").click();
  await picture("chosen");
  await main(page).locator("footer").getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await shown(dialog.getByText(chosen[1]?.company ?? ""));
  await choosesCv(dialog, { page, say, language, picture });
  await dialog.getByRole("button", { name: say("findJobs.start.yes"), exact: true }).click();
  await shown(page.locator("[data-part=begun]"), { timeout: STEP_MS });
  // One made this way shows in the sidebar that the agent works on it, as any other does.
  const row = page.locator("[data-part=sidebar] li").filter({ hasText: chosen[0]?.title ?? "" });
  await shown(row.locator("[data-agent=works]").first(), { timeout: STEP_MS });
  // The rows say it as the sidebar does, and what the yes made stands in view under them.
  const [one = "", two = ""] = chosen.map(({ title }) => title);
  await shown(jobRow(page, one).locator("[data-agent=works]"), { timeout: STEP_MS });
  await shown(jobRow(page, two).locator("[data-agent=waits]"), { timeout: STEP_MS });
  await picture("begun");
  writeFileSync(join(userData, ASKED), "");
  for (const { title } of chosen) {
    await shown(jobRow(page, title).getByRole("link"), { timeout: STEP_MS });
    assert.equal(await jobRow(page, title).getByRole("checkbox").count(), 0);
  }
}

/** Both applications stand in the app, and each asks about its own employer's address. */
async function inTheLine({ page, say, language, picture }: Way) {
  const ids = await main(page)
    .locator('[data-part=found-job] a[href^="#workspace/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  assert.equal(new Set(ids).size, 2);
  // The sidebar's Workspace row leads to the application at work, which changes meanwhile.
  const row = (id: string) => working(page).locator(`a[href$="${id.slice(1)}"]`);
  for (const id of ids) await shown(row(id), { timeout: STEP_MS });
  // The search's page leads to both on one page, as each waits for its yes.
  const waits = main(page).locator("[data-part=search-waits]");
  const all = waits.getByRole("link", { name: say("turn.see"), exact: true });
  await shown(all, { timeout: STEP_MS });
  assert.equal(await all.getAttribute("href"), "#applications/turn");
  await picture("in-line");
  // Each still asks about its employer's address before anything is typed.
  for (const [at, id] of ids.entries()) {
    // The keys open the row in hand, also right after the other one took its place.
    await row(id).press("Enter");
    await shown(page.locator("article").filter({ hasText: say("site.question") }), {
      timeout: STEP_MS,
    });
    await shown(page.getByRole("heading", { name: jobsOf(language)[at]?.title ?? "" }));
  }
  assert.equal(forms.requests.filter(({ submit }) => submit).length, 0);
}

/** A list the person opens in the tab of an application is read, though its turn read there. */
async function readsInItsTab({ page, say, picture }: Way, address: string) {
  assert.match(new URL(page.url()).hash, /^#workspace/);
  await opens(page, say, address);
  await until("the list in the application's tab", () => tabsAt(page, address) === 1 || undefined);
  const press = page.locator("[data-part=find-here]:not(:disabled)");
  await shown(press, { state: "attached", timeout: STEP_MS });
  // The bar beside an application has no room for it, so it stands in the More menu.
  assert.ok(!(await press.isVisible()));
  await page.getByRole("combobox", { name: say("browser.more"), exact: true }).click();
  const choice = page.getByRole("option", { name: say("findJobs.here.press"), exact: true });
  await shown(choice, { timeout: STEP_MS });
  await picture("more-menu");
  // The person let the agent read lists on this site before.
  await choice.click();
  await shown(jobRow(page, "Map Tiles Engineer").getByText("Asks for Rust"), {
    timeout: STEP_MS,
  });
  await picture("other-list");
}

for (const { language, list, appearance } of [
  { language: "en", list: "jobs-en", appearance: "light" },
  { language: "ar", list: "jobs-ar", appearance: "dark" },
] as const) {
  void test(
    `in ${language}, a person finds jobs on a page, answers, ticks two and gets two applications`,
    LIMIT,
    async () => {
      const userData = freshFolder(`find-jobs-${language}`);
      const jobs = jobsOf(language);
      const asks = jobs.flatMap(({ facts = [] }) => facts.map(({ label }) => label))[0] ?? "";
      const [first, second] = jobs;
      assert.ok(first && second);
      const total = language === "en" ? 310 : 120;
      scriptTurns(userData, [
        importTurn(language),
        {
          ...listedTurn(jobs, ["yes", "yes"], [asks], total),
          endsWhen: join(userData, READ),
        },
        {
          ...judgedTurn(jobs, language === "en" ? [1, 1] : [1, 2]),
          endsWhen: join(userData, JUDGED),
        },
        { ...applicationTurn(FORM, first), endsWhen: join(userData, ASKED) },
        applicationTurn(FORM, second),
        FIT_TURN,
        // The CV that goes as it is needs no turn, so the fill comes next.
        language === "en" ? TAILOR_TURN : { calls: [] },
        // A new search starts with the profile's three wishes.
        listedTurn(drawnFor(language), ["unknown", "unknown", "unknown"]),
        judgedTurn(drawnFor(language)),
      ]);
      const app = await startApp(userData, { language, appearance }, { siteHere: SITE });
      const { page } = app;
      const picture = (name: string) =>
        attachmentShot(page, join(shots, `${language}-${appearance}-${name}.png`));
      const way: Way = { page, say: messagesOf(language), language, picture };
      try {
        await setPageSize(page, WINDOW);
        await importCvs(page);
        await savePerson(page, language);
        await leadsThere(way);
        await begins(way);
        await agrees(way, listAt(list));
        await leavesIt(way, userData);
        toldApart(userData, language);
        await answers(way, userData);
        await startsTwo(way, userData);
        await inTheLine(way);
        await goesOn(way);
        await readsInItsTab(way, listAt("jobs-drawn"));
      } finally {
        await app.close();
      }
    },
  );
}

after(() => {
  neverInFront();
});
