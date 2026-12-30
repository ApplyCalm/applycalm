// Two applications on two websites side by side (T3_FEATURES §2): each agent fills its own form in
// its own tab, Take control and Stop reach one of them alone, and a restart goes on with both. With
// every place taken, Start next puts one first in the line and stops nobody, and one more place in
// Settings starts it at once.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts side-by-side
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar, read, SUMMARY, tabPage, TAILOR_TURN, type, untilEnded } from "./fill-steps.ts";
import { attachmentShot, FIT_TURN, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import {
  endings,
  firstTurnCalls,
  JOB,
  runsShown,
  send,
  shownId,
  toldTasks,
  untilKind,
} from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/side-by-side");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8). Each name is a website of its own, and all are this computer.
const HERE = { siteHere: "*.example" };
const formOn = (name: string) =>
  forms.pageUrl("greenhouse").replace("127.0.0.1", `jobs.${name}.example`);
startedSites.push(
  ...["kestrel", "birch", "cedar", "dune"].map((name) => new URL(formOn(name)).origin),
);
const shortOf = (name: string) => formOn(name).replace("http://", "");
const JOBS = new Map([
  ["kestrel", { company: "Kestrel Maps", role: "Map Designer" }],
  ["birch", { company: "Birch Bakery", role: "Shift Planner" }],
]);
const sent = () => forms.requests.filter((request) => request.submit).length;

const looks = [
  ["en", "light"],
  ["ar", "dark"],
] as const;

const workingOn = (page: Page, say: Say) =>
  page.getByRole("navigation", { name: say("frame.workingOn") });
const lineOf = (page: Page) => page.locator("[data-part=waiting-line]");
const running = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.getLine()).running.toSorted());

/** Waits until the agent works on `ids` and on no other. */
const untilRunning = (page: Page, ids: readonly string[]) =>
  until(`${ids.join(" and ")} at work`, async () =>
    (await running(page)).join() === ids.toSorted().join() ? true : undefined,
  );

/** Opens the page of a new application. */
async function startNew(page: Page, say: Say) {
  await workingOn(page, say)
    .getByRole("button", { name: say("start.newApplication"), exact: true })
    .click();
  await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
}

const openJob = (page: Page, say: Say, id: string) =>
  workingOn(page, say).locator(`a[href$="workspace/${id}"]`).click();

/** Goes from the link on `name` to its fill, and gives the application's id. */
async function fills(page: Page, say: Say, name: string): Promise<string> {
  const form = formOn(name);
  const fit = await toFitCard(page, say, { link: form, form });
  await fit.getByRole("button", { name: say("fit.tailor") }).click();
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  await page.getByRole("button", { name: say("workspace.approveCv") }).click();
  await untilKind(page, "filled");
  return shownId(page);
}

/** What the form on `name` has as first and last name, in the tab of its own application. */
const namesOn = (app: RunningApp, name: string) => {
  const tab = tabPage(app, formOn(name));
  return Promise.all(
    ["First name", "Last name"].map((label) => tab.getByLabel(label).first().inputValue()),
  );
};
const untilNames = (app: RunningApp, name: string, names: readonly string[]) =>
  until(`${names.join(" ")} on ${name}`, async () =>
    (await namesOn(app, name)).join() === names.join() ? true : undefined,
  );

/** The app of `name` with the scripted `turns`, and how to start it again on the same data. */
function appOf(name: string, settings: Parameters<typeof startApp>[1], turns: readonly object[]) {
  const userData = freshFolder(name);
  const script = (next: readonly object[]) =>
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: next })}\n`);
  script(turns);
  return { userData, script, start: () => startApp(userData, settings, HERE) };
}

/** The first turn on the job at `site`, which each website has of its own. */
const firstTurn = (site: string) => {
  const job = JOBS.get(site) ?? JOB;
  return firstTurnCalls(formOn(site)).map((call) =>
    call.name === "ac_job_record" ? { ...call, arguments: { ...JOB, ...job } } : call,
  );
};

/** The turns of `application`, whose fill types the last name on the cue `both` forms wait for. */
const turnsOf = (
  application: number,
  site: string,
  [first, last]: readonly [string, string],
  { both, more }: { readonly both: string; readonly more: string },
) => {
  const calls = [
    read,
    type("First name *", first),
    { ...type("Last name *", last), when: both },
    { ...type("First name *", `${first} B.`), when: more },
  ];
  const before = [{ calls: firstTurn(site) }, FIT_TURN, TAILOR_TURN];
  return [...before, { calls, waits: true }].map((turn) => ({ ...turn, application }));
};

for (const [language, appearance] of looks)
  void test(
    `in ${language}, two agents fill two forms at once, and Take control and Stop reach one alone`,
    LIMIT,
    async () => {
      const [both, more] = ["both", "more"].map((file) => join(freshFolder(`side-${file}`), file));
      const cues = { both: both ?? "", more: more ?? "" };
      const { userData, start } = appOf(`side-fill-${language}`, { language, appearance }, [
        importTurn(language),
        ...turnsOf(1, "kestrel", ["Rana", "Example"], cues),
        ...turnsOf(2, "birch", ["Rania", "Sample"], cues),
      ]);
      const app = await start();
      const { page } = app;
      const say = messagesOf(language);
      const before = sent();
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await importCvs(page);
        const kestrel = await fills(page, say, "kestrel");
        await startNew(page, say);
        const birch = await fills(page, say, "birch");
        await untilRunning(page, [kestrel, birch]);
        writeFileSync(cues.both, "");
        // Both type at once, and no word lands in the other's form.
        await untilNames(app, "kestrel", ["Rana", "Example"]);
        await untilNames(app, "birch", ["Rania", "Sample"]);
        assert.equal(await lineOf(page).count(), 0);
        const bar = browserBar(page);
        const take = bar.getByRole("button", { name: say("browser.takeControl") });
        await shown(take);
        await attachmentShot(page, join(shots, `both-${language}-${appearance}.png`));
        await openJob(page, say, kestrel);
        await shown(take);
        await take.click();
        await shown(bar.getByRole("button", { name: say("browser.handBack") }), {
          timeout: STEP_MS,
        });
        await untilEnded(page, "ended: tookControl");
        await untilRunning(page, [birch]);
        await tabPage(app, formOn("kestrel")).getByLabel("Last name").first().fill("Own words");
        // The other agent types on, and the person's tab keeps what they wrote.
        writeFileSync(cues.more, "");
        await untilNames(app, "birch", ["Rania B.", "Sample"]);
        assert.deepEqual(await namesOn(app, "kestrel"), ["Rana", "Own words"]);
        await openJob(page, say, birch);
        await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
        await untilEnded(page, "ended: byPerson");
        assert.deepEqual(await running(page), []);
        assert.equal(toldTasks(userData).length, 9);
        assert.equal(sent(), before);
      } finally {
        await app.close();
      }
    },
  );

/** Sends `names` as applications of their own, and gives their ids. */
async function sendAll(page: Page, say: Say, names: readonly string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    if (ids.length > 0) await startNew(page, say);
    await send(page, say, formOn(name));
    ids.push(await until("new application", () => shownId(page) || undefined));
  }
  return ids;
}

/** Waits until the line's rows are the links on `names`, in their order. */
const untilLine = (page: Page, names: readonly string[]) =>
  until(`line of ${names.join(", ")}`, async () => {
    const rows = await lineOf(page).locator("li a [data-role]").allInnerTexts();
    return rows.join("\n") === names.map(shortOf).join("\n") ? true : undefined;
  });

/** Allows `agents` at work at once, on the page of Settings. */
async function allow(page: Page, say: Say, agents: string, shot: string) {
  await page.evaluate(() => {
    location.hash = "#settings/general";
  });
  const group = page.getByRole("radiogroup", { name: say("settings.atOnce.label") });
  await group.getByRole("radio", { name: agents, exact: true }).click();
  await shown(group);
  await attachmentShot(page, join(shots, shot));
  await page.keyboard.press("Escape");
}

for (const [language, appearance] of looks)
  void test(
    `in ${language}, Start next stops nobody, and one more place in Settings starts it`,
    LIMIT,
    async () => {
      const { start } = appOf(`side-next-${language}`, { language, appearance }, [
        { calls: firstTurn("kestrel").slice(0, 3), waits: true },
        { calls: firstTurn("birch").slice(0, 3), waits: true },
      ]);
      const app = await start();
      const { page } = app;
      const say = messagesOf(language);
      const digits = new Intl.NumberFormat(language);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        const ids = await sendAll(page, say, ["kestrel", "birch", "cedar", "dune"]);
        const [kestrel = "", birch = "", cedar = "", dune = ""] = ids;
        await untilLine(page, ["cedar", "dune"]);
        const notice = page.locator("[data-part=waits-in-line]");
        const next = notice.getByRole("button", { name: say("line.startNext"), exact: true });
        await shown(next, { timeout: STEP_MS });
        await shown(lineOf(page));
        await attachmentShot(page, join(shots, `line-${language}-${appearance}.png`));
        await next.click();
        await untilLine(page, ["dune", "cedar"]);
        // The first in the line starts by itself, so its page offers no press any more.
        await shown(next, { state: "detached" });
        await untilRunning(page, [kestrel, birch]);
        await attachmentShot(page, join(shots, `first-${language}-${appearance}.png`));
        await allow(page, say, digits.format(3), `places-${language}-${appearance}.png`);
        await untilRunning(page, [kestrel, birch, dune]);
        await untilLine(page, ["cedar"]);
        // Fewer places stop nobody either: the line waits until enough of them are free.
        await allow(page, say, digits.format(1), `one-${language}-${appearance}.png`);
        for (const id of [kestrel, birch])
          await page.evaluate((one) => window.applycalm.stopJob(one), id);
        await untilRunning(page, [dune]);
        await untilLine(page, ["cedar"]);
        await page.evaluate((one) => window.applycalm.stopJob(one), dune);
        await untilRunning(page, [cedar]);
      } finally {
        await app.close();
      }
    },
  );

void test("a restart goes on with both that were at work", LIMIT, async () => {
  const calls = firstTurn("kestrel").slice(0, 3);
  const { userData, script, start } = appOf(
    "side-restart",
    { language: "en", appearance: "light" },
    [{ calls, waits: true }],
  );
  const say = messagesOf("en");
  const app = await start();
  let ids: string[];
  try {
    ids = await sendAll(app.page, say, ["kestrel", "birch"]);
    await untilRunning(app.page, ids);
    // Each has read its job, so the next start of the app goes on from there.
    await until("both jobs read", async () => {
      const rows = workingOn(app.page, say).getByRole("link", { name: /Map Designer/ });
      return (await rows.count()) === 2 ? true : undefined;
    });
  } finally {
    await app.close();
  }
  script([{ calls: [read], waits: true }]);
  const again = await start();
  try {
    await untilRunning(again.page, ids);
    await until("both told", () => (toldTasks(userData).length === 4 ? true : undefined));
    for (const id of ids) {
      await openJob(again.page, say, id);
      await until("its own page", () => (shownId(again.page) === id ? true : undefined));
      const runs = await runsShown(again.page);
      assert.equal(runs.length, 2);
      assert.equal((await endings(again.page)).at(-1), "working");
    }
  } finally {
    await again.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
