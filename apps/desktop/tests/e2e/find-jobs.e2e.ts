// Find jobs, the whole way in the real app (ARCHITECTURE §6.6): the person writes what they look
// for, opens a list, says yes to its site, answers one question, ticks two jobs and says one yes
// to both, and each becomes an application of that search in the line. The AI is a scripted
// stand-in, and every site is a made-up page of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-jobs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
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
import { TAILOR_TURN } from "./fill-steps.ts";
import { attachmentShot, FIT_TURN, importCvs, importTurn } from "./fit-steps.ts";
import { siteCard, toldTasks, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/find-jobs");
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const listAt = (page: Parameters<typeof forms.pageUrl>[0]) =>
  forms.pageUrl(page).replace("127.0.0.1", SITE);
startedSites.push(new URL(listAt("jobs-en")).origin);
const main = (page: Page) => page.locator("main");
const groupOf = (page: Page, name: string) => main(page).getByRole("region", { name });
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });

interface Way {
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly picture: (name: string) => Promise<unknown>;
}

/** The start: the profile's chips, what the person adds, and the browser beside the steps. */
async function begins({ page, say, language, picture }: Way) {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.find"), exact: true })
    .click();
  const chips = main(page).getByRole("list", { name: say("findJobs.yours") });
  await shown(chips.getByText(personOf(language).roles[0] ?? "", { exact: true }));
  // The role, the places, the pay, and Add.
  assert.equal(await chips.getByRole("listitem").count(), 4);
  await picture("start");
  // One wish the person doesn't want today goes.
  await chips.getByRole("button").nth(2).click();
  await button(page, say("findJobs.next")).click();
  await shown(main(page).getByRole("heading", { name: say("findJobs.state.newTitle") }));
  assert.match(new URL(page.url()).hash, /^#find\/\d+$/);
  assert.ok(await findHere(page, say).isDisabled());
  await picture("steps");
}

/** The site's card comes before anything is read. Not now reads nothing, and a yes reads once. */
async function agrees({ page, say, picture }: Way, userData: string, address: string) {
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
  await shown(groupOf(page, say("findJobs.look.good")), { timeout: STEP_MS });
  assert.equal(toldFor(userData).length, 2);
}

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
  const answer = main(page).getByRole("button", {
    name: say("findJobs.look.onlyPlus"),
    exact: true,
  });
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

/** One CV stands for both jobs in English, to adjust. In Arabic each has its own, to go as it is. */
async function choosesCv(dialog: Locator, { page, say, language, picture }: Way) {
  const changes = dialog.locator("[data-part=start-cv]");
  assert.ok(await dialog.getByRole("checkbox").isChecked());
  if (language === "en") {
    await shown(dialog.getByText("Maps", { exact: true }));
    await shown(dialog.getByText(say("findJobs.start.bestBoth"), { exact: true }));
    assert.equal(await changes.count(), 1);
    await picture("yes");
    return;
  }
  assert.equal(await changes.count(), 2);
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
  assert.equal(await page.getByRole("button", { name: say("fit.tailor") }).count(), 0);
  await untilKind(page, adjusted ? "tailor" : "tailorApproved");
  await picture("cv");
}

/** Nothing is ticked beforehand. Two ticks and one yes make two applications of this search. */
async function startsTwo({ page, say, language, picture }: Way) {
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
  for (const id of ids)
    await shown(page.locator(`[data-part=sidebar] a[href$="${id.slice(1)}"]`).first(), {
      timeout: STEP_MS,
    });
  await picture("in-line");
  // Each still asks about its employer's address before anything is typed.
  for (const [at, id] of ids.entries()) {
    await page
      .locator(`[data-part=sidebar] a[href$="${id.slice(1)}"]`)
      .first()
      .click();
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
  await openList(page, say, address);
  // The person let the agent read lists on this site before.
  await findHere(page, say).click();
  await shown(jobRow(page, "Office Manager").getByText("You run our office in Vienna."), {
    timeout: STEP_MS,
  });
  await picture("other-list");
}

/** The jobs of the page a script draws, as the stand-in hands them back. */
const drawn = [
  ["Frontend Engineer, Maps", "Berlin", "React and TypeScript, 5 years."],
  ["Map Tiles Engineer", "Remote", "Rust, and map tiles."],
  ["Office Manager", "Vienna", "You run our office in Vienna."],
].map(([title = "", place = "", quote = ""]) => ({
  title,
  place,
  company: "Kestrel Maps",
  verdict: "look" as const,
  fits: { text: quote, quote },
  gap: null,
}));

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
        listedTurn(jobs, ["yes", "yes"], [asks], total),
        judgedTurn(jobs, language === "en" ? [1, 1] : [1, 2]),
        applicationTurn(FORM, first),
        applicationTurn(FORM, second),
        FIT_TURN,
        // The CV that goes as it is needs no turn, so the fill comes next.
        language === "en" ? TAILOR_TURN : { calls: [] },
        // A new search starts with the profile's three wishes.
        listedTurn(drawn, ["yes", "unknown", "unknown"]),
        judgedTurn(drawn),
      ]);
      const app = await startApp(userData, { language, appearance }, { siteHere: SITE });
      const { page } = app;
      const picture = (name: string) =>
        attachmentShot(page, join(shots, `${language}-${appearance}-${name}.png`));
      const way: Way = { page, say: messagesOf(language), language, picture };
      try {
        await setPageSize(page, { width: 1280, height: 760 });
        await importCvs(page);
        await savePerson(page, language);
        await begins(way);
        await agrees(way, userData, listAt(list));
        toldApart(userData, language);
        await answers(way, userData);
        await startsTwo(way);
        await inTheLine(way);
        await goesOn(way);
        await readsInItsTab(way, listAt("jobs-drawn"));
      } finally {
        await app.close();
      }
    },
  );
}

/** With no CV nothing starts, and the ticks are there still when the person comes back. */
async function needsCv(page: Page, say: Say) {
  const list = new URL(page.url()).hash;
  await jobRow(page, "Office Manager").getByRole("checkbox").click();
  await main(page).locator("footer").getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await shown(dialog.getByText(say("findJobs.start.noCv")));
  assert.ok(await dialog.getByRole("button", { name: say("findJobs.start.yes") }).isDisabled());
  await attachmentShot(page, join(shots, "en-dark-no-cv.png"));
  await dialog.getByRole("link", { name: say("findJobs.state.addCv") }).click();
  await shownAt(page, /#cv\/import$/);
  await page.goto(`applycalm://app/index.html${list}`);
  await shown(jobRow(page, "Office Manager").getByRole("checkbox", { checked: true }));
}

/** Settings takes the yes to a site back, and the next press asks for it again. */
async function asksOnceMore(page: Page, say: Say) {
  const list = new URL(page.url()).hash;
  await page.goto("applycalm://app/index.html#settings/browser");
  const site = page.getByText(new RegExp(`^${SITE}:\\d+$`, "u"));
  await shown(site);
  await site.scrollIntoViewIfNeeded();
  await attachmentShot(page, join(shots, "en-dark-settings.png"));
  await page.getByRole("button", { name: say("settings.sites.revoke"), exact: true }).click();
  await shown(site, { state: "detached" });
  await page.goto(`applycalm://app/index.html${list}`);
  await shown(page.locator("[data-part=find-here]:not(:disabled)"), { timeout: STEP_MS });
  await findHere(page, say).click();
  await shown(listCard(page).getByRole("heading", { name: new RegExp(SITE, "u") }));
}

void test(
  "a list drawn by script is read, a private page is not, and a list stays after a restart",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("find-jobs-drawn");
    scriptTurns(userData, [listedTurn(drawn, []), judgedTurn(drawn)]);
    const settings = { language: "en", appearance: "dark" } as const;
    const app = await startApp(userData, settings, { siteHere: SITE });
    try {
      const { page } = app;
      await setPageSize(page, { width: 1280, height: 760 });
      await savePerson(page, "en");
      await page.goto("applycalm://app/index.html#find/new");
      await openList(page, say, listAt("account"));
      await findHere(page, say).click();
      await shown(page.getByRole("alert").filter({ hasText: say("findJobs.here.private") }));
      await attachmentShot(page, join(shots, "en-dark-private.png"));
      await openList(page, say, listAt("jobs-drawn"));
      await pressAndAgree(page, say);
      await shown(jobRow(page, "Office Manager").getByText("You run our office in Vienna."), {
        timeout: STEP_MS,
      });
      await attachmentShot(page, join(shots, "en-dark-drawn.png"));
      await needsCv(page, say);
    } finally {
      await app.close();
    }
    const again = await startApp(userData, undefined, { siteHere: SITE });
    try {
      const { page } = again;
      await page
        .locator("[data-part=sidebar]")
        .getByRole("link", { name: say("frame.find") })
        .click();
      await main(page)
        .getByRole("link", { name: /Openings at Kestrel Maps/u })
        .click();
      await shown(jobRow(page, "Map Tiles Engineer"), { timeout: STEP_MS });
      await button(page, say("findJobs.look.page")).click();
      const address = page.getByRole("textbox", { name: say("browser.address") });
      await shown(page.locator("[data-part=find-here]:not(:disabled)"), { timeout: STEP_MS });
      assert.equal(await address.inputValue(), listAt("jobs-drawn"));
      assert.equal(toldTasks(userData).length, 2);
      await asksOnceMore(page, say);
    } finally {
      await again.close();
    }
  },
);

void test("a look that ends early keeps what it found and offers a way on", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("find-jobs-ends");
  const limitAt = { said: "You've hit your usage limit. Try again later." };
  scriptTurns(userData, [
    listedTurn([], []),
    listedTurn(drawn, []),
    { calls: [], limitAt },
    judgedTurn(drawn),
  ]);
  const settings = { language: "en", appearance: "light" } as const;
  const app = await startApp(userData, settings, { siteHere: SITE });
  const { page } = app;
  const notice = (words: Parameters<Say>[0]) => main(page).getByText(say(words), { exact: true });
  const picture = (name: string) => attachmentShot(page, join(shots, `en-light-ends-${name}.png`));
  try {
    await setPageSize(page, { width: 1280, height: 760 });
    await page.goto("applycalm://app/index.html#find/new");
    await openList(page, say, listAt("jobs-drawn"));
    await pressAndAgree(page, say);
    await shown(notice("findJobs.state.noListTitle"), { timeout: STEP_MS });
    await picture("no-list");
    await button(page, say("findJobs.tryAgain")).click();
    // The list is kept while the profile has no work to compare it with.
    await shown(notice("findJobs.state.noProfileTitle"), { timeout: STEP_MS });
    await shown(jobRow(page, "Office Manager"));
    await shown(main(page).getByRole("link", { name: say("findJobs.state.addCv") }));
    await picture("no-profile");
    await savePerson(page, "en");
    await button(page, say("findJobs.state.compare")).click();
    await shown(notice("findJobs.state.limit"), { timeout: STEP_MS });
    await shown(jobRow(page, "Office Manager"));
    await picture("limit");
    await button(page, say("findJobs.tryAgain")).click();
    await shown(jobRow(page, "Office Manager").getByText("You run our office in Vienna."), {
      timeout: STEP_MS,
    });
    assert.equal(toldTasks(userData).length, 4);
  } finally {
    await app.close();
  }
});

after(() => {
  neverInFront();
});
