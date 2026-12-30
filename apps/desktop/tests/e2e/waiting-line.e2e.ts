// One application after another, as their website is the same or the person chose one at a time: the
// next one waits in the line, says for which, and starts by itself once the one at work is over
// (T3_FEATURES §2). A filled form keeps its tab and its text
// meanwhile, and after a restart nothing in the line starts until the person asks.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts waiting-line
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
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar, handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { endings, firstTurnCalls, JOB, send, shownId, siteCard, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/waiting-line");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const FORM = forms.pageUrl("greenhouse");
const OTHER_FORM = `${FORM}?other`;
const linkOf = (name: string) => `${forms.pageUrl("employer")}?${name}`;
/** A link as the line shows it until the agent reads the job. */
const shortOf = (name: string) => linkOf(name).replace("http://", "");
/** A link on a website of its own, which is this computer, so that only the one place is taken. */
const apart = (name: string) => linkOf(name).replace("127.0.0.1", `jobs.${name}.example`);
const APART = ["orchard", "birch", "cedar", "dune"];
startedSites.push(...APART.map((name) => new URL(apart(name)).origin));
const shortApart = (name: string) => apart(name).replace("http://", "");
const HERE = { siteHere: "*.example" };
const sent = () => forms.requests.filter((request) => request.submit).length;

/** The first turn of a job at `company`, which ends as it asks about the site of the form. */
const firstTurn = (company: string, role: string) => ({
  calls: firstTurnCalls(OTHER_FORM).map((call) =>
    call.name === "ac_job_record" ? { ...call, arguments: { ...JOB, company, role } } : call,
  ),
});
/** A first turn that has read its job and works until it is stopped. */
const AT_WORK = { calls: firstTurnCalls(OTHER_FORM).slice(0, 3), waits: true };

const lineOf = (page: Page) => page.locator("[data-part=waiting-line]");
const notice = (page: Page) => page.locator("[data-part=waits-in-line]");
/** Text as a person reads it, without the marks that keep a name's own direction. */
const plain = (text: string) => text.replaceAll(/\p{Cf}/gu, "");

/** Sends `link` as a new application and gives its id. */
async function sendNew(page: Page, say: Say, link: string): Promise<string> {
  await page
    .getByRole("navigation", { name: say("frame.workingOn") })
    .getByRole("button", { name: say("start.newApplication"), exact: true })
    .click();
  await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
  await send(page, say, link);
  return until("new application", () => shownId(page) || undefined);
}

/** Opens the application `id` from its one row in the sidebar, of Working on or of the line. */
const openFrom = (page: Page, say: Say, id: string) =>
  page
    .getByRole("navigation", { name: say("frame.workingOn") })
    .or(lineOf(page))
    .locator(`a[href$="workspace/${id}"]`)
    .click();

/** The pane of an application that waits: no page, no driving mark and no Take control. */
async function emptyPane(page: Page, say: Say) {
  const bar = browserBar(page);
  await shown(bar.getByText(say("browser.opensOnTurn")), { timeout: STEP_MS });
  await shown(bar.getByText(say("browser.noPage")));
  assert.equal(await bar.getByRole("status").count(), 0);
  assert.equal(await bar.getByRole("button", { name: say("browser.takeControl") }).count(), 0);
}

/** Waits until the line's rows are `roles`, in their order. */
const untilLine = (page: Page, roles: readonly string[]) =>
  until(`line of ${roles.join(", ")}`, async () => {
    const rows = await lineOf(page).locator("li a [data-role]").allInnerTexts();
    return rows.join("\n") === roles.join("\n") ? true : undefined;
  });

const reasons = async (page: Page) =>
  (await lineOf(page).locator("li a [data-reason]").allInnerTexts()).map(plain);

/** The application `id` waits, says for which, and has its row in the line and none in Working on. */
async function waitsBehind(page: Page, say: Say, id: string) {
  await shown(notice(page), { timeout: STEP_MS });
  await untilLine(page, [shortOf("maps")]);
  // Both links are on one website, whose sign-in two agents would share.
  const waits = say("line.waitsForSite", { name: JOB.company });
  assert.deepEqual(await reasons(page), [waits]);
  const why = say("line.siteWhy", { name: JOB.company });
  assert.equal(plain(await notice(page).getByRole("status").innerText()), why);
  // It starts by itself, so the one way out of the line is all the strip offers.
  const buttons = await notice(page).getByRole("button").allInnerTexts();
  assert.deepEqual(buttons, [say("line.remove")]);
  await emptyPane(page, say);
  const listed = page.getByRole("navigation", { name: say("frame.workingOn") });
  assert.equal(await listed.locator(`a[href$="workspace/${id}"]`).count(), 0);
}

/** Presses the button of the line named `name` with the keyboard. */
async function pressIn(page: Page, name: string) {
  const button = lineOf(page).getByRole("button", { name, exact: true });
  await button.press("Enter");
  return button;
}

/** Moves the last of three up to the first place, by keyboard. */
async function toTheFront(page: Page, say: Say, name: string) {
  const up = await pressIn(page, say("line.moveUp", { role: shortApart("dune") }));
  await untilLine(page, ["birch", "dune", "cedar"].map(shortApart));
  // The button keeps the keyboard, so the next press moves the same application on.
  await up.press("Enter");
  await untilLine(page, ["dune", "birch", "cedar"].map(shortApart));
  assert.equal(await up.evaluate((button) => button === document.activeElement), true);
  assert.equal(await up.getAttribute("aria-disabled"), "true");
  const place = say("line.place", {
    role: shortApart("dune"),
    place: "1",
    total: "3",
  });
  assert.equal(await lineOf(page).getByRole("status").innerText(), place);
  await shown(lineOf(page));
  await attachmentShot(page, join(shots, `line-${name}.png`));
}

const looks = [
  ["en", "light"],
  ["ar", "dark"],
] as const;

void test(
  "in ar, the next application starts once the form before it is filled, which keeps its text",
  LIMIT,
  async () => {
    const over = join(freshFolder("line-over-ar"), "over");
    const calls = [read, type("First name *", "Rana")];
    const turns = [
      ...turnsIn("ar", FORM, [{ calls, endsWhen: over }]),
      firstTurn("Larch Maps", "Map Designer"),
    ];
    const app = await appWith("line-next-ar", "ar", turns, "dark");
    const { page } = app;
    const say = messagesOf("ar");
    const before = sent();
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await toFill(page, say, FORM);
      const first = shownId(page);
      const tasks = toldTasks(app.userData).length;
      const next = await sendNew(page, say, linkOf("maps"));
      await waitsBehind(page, say, next);
      assert.equal(toldTasks(app.userData).length, tasks);
      await attachmentShot(page, join(shots, "waits-ar-dark.png"));
      // The person looks at the form as its turn ends, and the next one works in a tab of its own.
      const form = tabPage(app, FORM);
      await openFrom(page, say, first);
      writeFileSync(over, "");
      await until("the next one's turn", () => toldTasks(app.userData).length > tasks || undefined);
      const beside = await until("its site question", async () => {
        const { application } = await page.evaluate((id) => window.applycalm.getJob(id), next);
        return application.status === "needsYou" ? tabPage(app, linkOf("maps")) : undefined;
      });
      const [wide, across] = await Promise.all(
        [beside, form].map((one) => one.evaluate(() => innerWidth)),
      );
      assert.equal(wide, across, "a page not on show yet is as wide as the pane, as reads need");
      await openFrom(page, say, next);
      await siteCard(page, say, OTHER_FORM);
      assert.equal(await lineOf(page).count(), 0);
      assert.equal(await notice(page).count(), 0);
      await shown(page.getByRole("heading", { name: "Map Designer" }), { timeout: STEP_MS });
      await form.getByLabel("Last name").first().fill("Example");
      // The filled form stands as it was, in its own tab, which its application shows.
      assert.equal(await form.getByLabel("First name").first().inputValue(), "Rana");
      await openFrom(page, say, first);
      await shown(page.getByRole("button", { name: say("browser.handBack") }), {
        timeout: STEP_MS,
      });
      const shows = await page.evaluate((id) => window.applycalm.reviewForm(id), first);
      assert.equal(shows, true);
      assert.equal(await form.getByLabel("Last name").first().inputValue(), "Example");
      assert.equal(sent(), before);
    } finally {
      writeFileSync(over, "");
      await app.close();
    }
  },
);

for (const [language, appearance] of looks) {
  const name = `${language}-${appearance}`;
  void test(
    `the line is reordered and shortened by keyboard, and one is put next in ${name}`,
    LIMIT,
    async () => {
      const turns = [AT_WORK, firstTurn("Birch Co", "Baker"), firstTurn("Dune Tours", "Guide")];
      const userData = freshFolder(`line-order-${name}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance, agentsAtOnce: 1 }, HERE);
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await send(page, say, apart("orchard"));
        await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
        const first = shownId(page);
        await sendNew(page, say, apart("birch"));
        const removed = await sendNew(page, say, apart("cedar"));
        const dune = await sendNew(page, say, apart("dune"));
        await untilLine(page, ["birch", "cedar", "dune"].map(shortApart));
        assert.deepEqual(await reasons(page), [
          say("line.startsAfter", { name: JOB.company }),
          say("line.placeOf", { place: "2", total: "3" }),
          say("line.placeOf", { place: "3", total: "3" }),
        ]);
        await toTheFront(page, say, name);
        await pressIn(page, say("line.removeRole", { role: shortApart("cedar") }));
        await untilLine(page, ["dune", "birch"].map(shortApart));
        const left = await page.evaluate((id) => window.applycalm.getJob(id), removed);
        assert.equal(left.application.status, "needsYou");
        // Start next puts one before the others, and the one at work goes on.
        await pressIn(page, say("line.startRoleNext", { role: shortApart("birch") }));
        await untilLine(page, ["birch", "dune"].map(shortApart));
        const { running } = await page.evaluate(() => window.applycalm.getLine());
        assert.deepEqual([running, toldTasks(userData).length], [[first], 1]);
        assert.equal(shownId(page), dune);
        await page.evaluate((id) => window.applycalm.stopJob(id), first);
        await siteCard(page, say, OTHER_FORM);
        await shown(page.getByRole("heading", { name: "Guide" }), { timeout: STEP_MS });
        await until("end of the line", async () =>
          (await lineOf(page).count()) === 0 ? true : undefined,
        );
        await until("start of the last", () =>
          toldTasks(userData).length === 3 ? true : undefined,
        );
        const stopped = await page.evaluate((id) => window.applycalm.getJob(id), first);
        assert.deepEqual(
          stopped.runs
            .map((run) => run.events.at(-1))
            .map((end) => end?.kind === "ended" && end.reason),
          ["byPerson"],
        );
      } finally {
        await app.close();
      }
    },
  );
}

for (const [language, appearance] of looks)
  void test(
    `in ${language}, a restart keeps the line and starts nothing of it until the person goes on`,
    LIMIT,
    async () => {
      const userData = freshFolder(`line-restart-${language}`);
      const say = messagesOf(language);
      const script = (turns: readonly object[]) =>
        writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const start = () => startApp(userData, { language, appearance });
      script([AT_WORK]);
      const app = await start();
      let [first, second] = ["", ""];
      try {
        await send(app.page, say, linkOf("orchard"));
        await shown(app.page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
        first = shownId(app.page);
        second = await sendNew(app.page, say, linkOf("birch"));
        await sendNew(app.page, say, linkOf("cedar"));
        await untilLine(app.page, ["birch", "cedar"].map(shortOf));
      } finally {
        await app.close();
      }
      // The turn the app closed on goes on, as before the line, and is over once it asks.
      script([
        { calls: firstTurnCalls(OTHER_FORM).slice(3) },
        firstTurn("Birch Co", "Baker"),
        firstTurn("Cedar Ltd", "Carver"),
      ]);
      const again = await start();
      const { page } = again;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await page.evaluate((id) => {
          location.hash = `#workspace/${id}`;
        }, first);
        await siteCard(page, say, OTHER_FORM);
        await until("end of the first", async () =>
          (await page.evaluate(() => window.applycalm.getLine())).running.length === 0
            ? true
            : undefined,
        );
        await untilLine(page, ["birch", "cedar"].map(shortOf));
        assert.deepEqual(await reasons(page), Array(2).fill(say("line.notStarted")));
        assert.equal(toldTasks(userData).length, 2);
        assert.equal((await endings(page)).length, 2);
        await shown(lineOf(page).getByText(say("line.afterRestart")));
        await openFrom(page, say, second);
        await shown(notice(page).getByText(say("line.startsWhenPressed")));
        await attachmentShot(page, join(shots, `restart-${language}-${appearance}.png`));
        await lineOf(page)
          .getByRole("button", { name: say("line.goOn"), exact: true })
          .click();
        await until("start of both", () => (toldTasks(userData).length === 4 ? true : undefined));
        await until("end of the line", async () =>
          (await lineOf(page).count()) === 0 ? true : undefined,
        );
      } finally {
        await again.close();
      }
    },
  );

// A page the agent handed over waits for the person as a filled form does, and is quicker to get to.
const TABS = ["alder", "birch", "cedar", "dune", "elm", "fir"];

/** Why there is no room while `pages` pages wait. */
const noRoom = (language: "en" | "ar", say: Say, pages: number) =>
  say(language === "en" ? "line.noRoom_other" : "line.noRoom_few", { pages: String(pages) });

/** Waits until `count` turns began and the agent works on `running`, or on none. */
const untilAt = (
  { page, userData }: Awaited<ReturnType<typeof appWith>>,
  count: number,
  running?: string,
) =>
  until(`${count} turns`, async () => {
    const line = await page.evaluate(() => window.applycalm.getLine());
    return line.running[0] === running && toldTasks(userData).length === count ? true : undefined;
  });

/** Why the open application has no room, over its message box, or in the sidebar beside `other`. */
async function roomSaid(page: Page, say: Say, other: string, name: string) {
  const six = noRoom(name.startsWith("ar") ? "ar" : "en", say, 6);
  await shown(notice(page).getByText(six));
  assert.equal(await lineOf(page).getByText(six).count(), 0);
  // Each application that holds a page is named there, with a link to it.
  const holders = notice(page).locator("[data-part=room-holders]").getByRole("link");
  assert.deepEqual((await holders.allTextContents()).toSorted(), TABS.map(shortOf));
  const start = notice(page).getByRole("button", { name: say("line.start") });
  assert.equal(await start.isDisabled(), true);
  await attachmentShot(page, join(shots, `room-${name}.png`));
  const open = shownId(page);
  await openFrom(page, say, other);
  await shown(lineOf(page).getByText(six));
  const others = lineOf(page).locator("[data-part=room-holders]").getByRole("link");
  assert.deepEqual((await others.allTextContents()).toSorted(), TABS.map(shortOf));
  await attachmentShot(page, join(shots, `room-other-${name}.png`));
  await openFrom(page, say, open);
}

for (const [language, appearance] of looks)
  void test(
    `in ${language}, the line says what makes room once six pages wait, and goes on once one is done with`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const waits = {
        calls: [...firstTurnCalls(OTHER_FORM).slice(0, 2), handoff("login_required", "Sign in.")],
      };
      // One of them works again in its own tab.
      const again = { calls: [], waits: true };
      const turns = [...TABS.map(() => waits), again, firstTurn("Gorse Tea", "Buyer")];
      const app = await appWith(`line-room-${language}`, language, turns, appearance);
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await send(page, say, linkOf("alder"));
        await untilAt(app, 1);
        const first = shownId(page);
        for (const [at, tab] of TABS.entries()) {
          if (at === 0) continue;
          await sendNew(page, say, linkOf(tab));
          await untilAt(app, at + 1);
        }
        await sendNew(page, say, linkOf("gorse"));
        await untilLine(page, [shortOf("gorse")]);
        assert.deepEqual(await reasons(page), [say("line.waitsForRoom")]);
        await roomSaid(page, say, first, name);
        assert.equal(toldTasks(app.userData).length, TABS.length);
        await page.evaluate((id) => window.applycalm.handBack(id), first);
        await untilAt(app, TABS.length + 1, first);
        // The pages beside the one at work leave room, so it waits only for that one's website.
        const site = say("line.waitsForSite", { name: shortOf("alder") });
        await until("the reason", async () =>
          (await reasons(page)).join() === site ? true : undefined,
        );
        assert.equal(await page.locator("[data-part=room-holders]").count(), 0);
        await emptyPane(page, say);
        await attachmentShot(page, join(shots, `room-beside-${name}.png`));
        // A deleted one's page is emptied before the next takes its tab.
        await page.evaluate(
          async ({ application, deletes }) => {
            if (deletes) await window.applycalm.deleteApplication(application);
            else await window.applycalm.moveApplication({ application, status: "applied" });
          },
          { application: first, deletes: language === "ar" },
        );
        await siteCard(page, say, OTHER_FORM);
        assert.ok(tabPage(app, linkOf("gorse")));
        assert.equal(await lineOf(page).count(), 0);
        assert.equal(toldTasks(app.userData).length, TABS.length + 2);
      } finally {
        await app.close();
      }
    },
  );

void test(
  "one archived while it waits offers Continue once undone, and waits again",
  LIMIT,
  async () => {
    const app = await appWith("line-undo", "en", [AT_WORK], "light");
    const { page } = app;
    const say = messagesOf("en");
    try {
      await send(page, say, linkOf("orchard"));
      await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
      const birch = await sendNew(page, say, linkOf("birch"));
      await untilLine(page, [shortOf("birch")]);
      await page.evaluate(
        (application) => window.applycalm.moveApplication({ application, status: "archived" }),
        birch,
      );
      await until("end of the line", async () =>
        (await lineOf(page).count()) === 0 ? true : undefined,
      );
      assert.equal(await page.evaluate((id) => window.applycalm.undoArchive(id), birch), true);
      await page.getByRole("button", { name: say("run.continue"), exact: true }).click();
      await untilLine(page, [shortOf("birch")]);
      assert.equal(toldTasks(app.userData).length, 1);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
