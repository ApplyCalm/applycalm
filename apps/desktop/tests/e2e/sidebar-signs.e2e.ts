// The signs of the sidebar's own rows and of its applications, as the owner asked on 2026-12-27:
// how many applications need the person, whether the agent works, and an AI that can't run, with
// the row, the list and the header of a stopped application and of one that waits for a CV saying
// so (Next 881, 886 and 902). The AI is the scripted stand-in, and Claude Code's tool is made up.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts sidebar-signs
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import type { NewRunEvent } from "@applycalm/core/run-events";
import { append, endRun, startRun } from "@applycalm/core/runs";
import { addSearch } from "@applycalm/core/searches";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { hasTool } from "./setup-steps.ts";
import {
  choosesStatus,
  goTo,
  listed,
  pageRow,
  signIs,
  signOf,
  signs,
  waitsOf,
  working,
} from "./sign-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/sidebar-signs");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const ON_CLAUDE = { cliModel: "claude/opus" } as const;
/** The looks that only open the screens. The behaviour runs in English and light. */
const OTHER_LOOKS = [
  ["ar", "dark"],
  ["en", "dark"],
  ["ar", "light"],
] as const;
const PLAIN = ["profile", "cv", "answers"] as const;

/** The applications each look starts with, and how the run of each ended. */
const ENDS = [
  ["Orchard Lane", "Garden Planner", { kind: "ended", reason: "stopped" }],
  ["Kestrel Maps", "Map Designer", { kind: "noCv" }],
  ["Tallbird", "Bird Keeper", { kind: "ended", reason: "byPerson" }],
] as const;
const SEARCH = "Maps, remote";
const NARROW = { width: 960, height: 640 };
const USUAL = { width: 1280, height: 800 };

const inWorkspace = <A, E>(folder: string, work: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(work, storageLayer(join(folder, "workspace"))));

const job = (company: string, roleTitle: string, status: "in_progress" | "ready") =>
  addApplication({
    company,
    roleTitle,
    location: null,
    sourceUrl: `http://127.0.0.1:1/${company.replace(" ", "-")}`,
    status,
  });

async function seed(folder: string): Promise<void> {
  mkdirSync(join(folder, "workspace"));
  const ended = ENDS.map(([company, roleTitle, end]) =>
    Effect.gen(function* () {
      const run = yield* startRun(yield* job(company, roleTitle, "in_progress"), "claude");
      const event: NewRunEvent = { ...end, at: new Date().toISOString() };
      yield* append(run, [event]);
      yield* endRun(run, "failed");
    }),
  );
  await inWorkspace(folder, Effect.all([...ended, job("Lumen Works", "Lamp Maker", "ready")]));
}

/** One look of the app, with where its pictures go. */
interface Look {
  readonly page: Page;
  readonly say: Say;
  readonly shot: (name: string) => Promise<unknown>;
}

const lookOf = (page: Page, say: Say, name: string): Look => ({
  page,
  say,
  shot: (part) => page.screenshot({ path: join(shots, `${name}-${part}.png`) }),
});

/** The list, a stopped application and one that waits for a CV, each with its picture. */
async function opensWaiting({ page, say, shot }: Look) {
  await setPageSize(page, USUAL);
  await goTo(page, "#applications");
  await shown(signOf(page, say, "applications"), { timeout: STEP_MS });
  await shot("needs-you");
  for (const [role, picture] of [
    ["Garden Planner", "stopped"],
    ["Map Designer", "no-cv"],
  ] as const) {
    await working(page).getByRole("link", { name: role }).click();
    const header = page.locator("[data-part=agent] header");
    await shown(header.getByText(role, { exact: true }).first(), { timeout: STEP_MS });
    await shown(header.getByText(say("status.needsYou"), { exact: true }), { timeout: STEP_MS });
    await shot(picture);
  }
}

/** A small window, which hides the sidebar, where the button that shows it has the dot. */
async function opensNarrow({ page, shot }: Look) {
  await goTo(page, "#applications");
  await setPageSize(page, NARROW);
  await shown(page.locator("[data-part=sidebar-waits]"));
  await shot("narrow");
}

/** Has Claude Code say that nobody is signed in, then starts an application at `address`. */
async function opensWork({ page, say, shot }: Look, address: string): Promise<string> {
  await setPageSize(page, USUAL);
  await openSettings(page, "providers");
  await shown(page.getByText(say("settings.providers.checkedNow")), { timeout: STEP_MS });
  await goTo(page, address);
  await send(page, say, LINK);
  const id = await until("the new application", () => shownId(page) || undefined);
  await shown(signOf(page, say, "workspace"), { timeout: STEP_MS });
  await shot("works");
  return id;
}

/** Sends a second application, which waits its turn, and opens the list. */
async function opensList({ page, say, shot }: Look, atWork: string): Promise<string> {
  await goTo(page, "#workspace/new");
  await send(page, say, `${LINK}?next`);
  const next = await until("the second application", () => {
    const id = shownId(page);
    return id === "" || id === atWork ? undefined : id;
  });
  await goTo(page, "#applications");
  await shown(listed(page, atWork).getByText(say("waiting.working"), { exact: true }));
  // It waits for the website too, and nothing starts before someone is signed in.
  const signIn = say("line.waitsForSignIn", { name: say("settings.providers.names.claude") });
  await shown(listed(page, next).getByText(signIn, { exact: true }));
  await shot("works-list");
  return next;
}

/** The rows of the sidebar and of the list say what each application needs, under Needs you. */
async function rowsSay(page: Page, say: Say) {
  const list = page.locator("main");
  for (const [role, key, short, hover] of [
    ["Garden Planner", "stopped", "short.stopped", "stoppedWhy"],
    ["Map Designer", "noCv", "noCv", "noCv"],
  ] as const) {
    const row = working(page).getByRole("link", { name: role });
    await shown(row.getByText(say(`waiting.${short}`), { exact: true }));
    assert.equal(await row.locator("[data-next]").getAttribute("title"), say(`waiting.${hover}`));
    const inList = list.getByRole("link", { name: role });
    await shown(inList.getByText(say(`waiting.${key}`), { exact: true }));
  }
  // The person stopped this one, so it asks them for nothing.
  const keeper = working(page).getByRole("link", { name: "Bird Keeper" });
  assert.equal(await keeper.locator("[data-next]").count(), 0);
  const heading = page.getByRole("heading", { name: say("status.needsYou") });
  const group = list.locator("section").filter({ has: heading });
  assert.equal(await group.getByRole("listitem").getByRole("link").count(), 2);
}

/** The height of each application's row, by its address. */
const heights = (page: Page) =>
  working(page)
    .locator("li a")
    .evaluateAll((rows) =>
      rows.map((row) => [row.getAttribute("href"), row.getBoundingClientRect().height] as const),
    );

/** Workspace's mark and the row at work turn, and stand still under reduced motion. */
async function marksTurn(page: Page, say: Say, id: string) {
  await signIs(page, say, "workspace", say("frame.signs.agentWorks"));
  // The one row the agent works on says so, and no other does.
  const row = working(page).locator(`li a[href$="workspace/${id}"]`);
  await shown(row.getByText(say("waiting.working"), { exact: true }));
  assert.equal(await page.locator("[data-part=sidebar] [data-agent]").count(), 1);
  const marks = page.locator("[data-part=sidebar] :is([data-sign=works], [data-agent=works]) svg");
  const moves = () =>
    marks.evaluateAll((icons) => icons.map((icon) => getComputedStyle(icon).animationName));
  assert.deepEqual(await moves(), ["spin", "spin"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.deepEqual(await moves(), ["none", "none"]);
  // From any page, the sign leads to the application at work.
  await goTo(page, "#applications");
  await shown(listed(page, id));
  await pageRow(page, say, "workspace").click();
  await until("the application at work", () => shownId(page) === id || undefined);
}

/** A folded job search shows the turning mark while nothing in it waits on the person. */
async function foldedTurns({ page, shot }: Look) {
  const heading = page
    .locator("button[aria-expanded]")
    .and(page.getByTitle(SEARCH, { exact: true }));
  const folder = working(page).locator("[data-part=folder]").filter({ has: heading });
  await heading.click();
  // Under the pointer the folder's buttons take the mark's place.
  await page.mouse.move(700, 700);
  await shown(folder.locator("[data-agent=works]"));
  assert.equal(await folder.getByRole("link").count(), 0);
  await shot("folded");
  await heading.click();
}

/** After a restart with a CV added, the list and the sidebar say the same of each application. */
async function saysAfterRestart({ page, say, shot }: Look, next: string) {
  await setPageSize(page, USUAL);
  await goTo(page, "#applications");
  await shown(listed(page, next).getByText(say("line.notStarted"), { exact: true }));
  const inLine = page.locator(`[data-part=sidebar] a[href$="workspace/${next}"]`);
  await shown(inLine.getByText(say("line.notStarted"), { exact: true }));
  for (const place of [working(page), page.locator("main")]) {
    const row = place.getByRole("link", { name: "Map Designer" });
    await shown(row.getByText(say("waiting.tryAgain"), { exact: true }));
  }
  await signIs(page, say, "applications", waitsOf(say));
  await shot("restart");
}

/** Lets both applications end, after which no mark is left and no row has another height. */
async function marksGo(page: Page, say: Say, ends: string) {
  const before = await heights(page);
  assert.ok(before.length > ENDS.length, "the rows were measured");
  await page.getByRole("button", { name: say("line.goOn"), exact: true }).click();
  writeFileSync(ends, "");
  const marked = async () =>
    (await signs(page, say, "workspace")) + (await page.locator("[data-agent]").count());
  await until("rows with no mark", async () => (await marked()) === 0 || undefined);
  const later = new Map(await heights(page));
  for (const [id, height] of before) assert.equal(later.get(id), height, String(id));
  for (const id of PLAIN) assert.equal(await signs(page, say, id), 0, id);
}

/** A person whose Claude Code is signed out, with an agent whose turns end once `ends` is there. */
async function made(name: string): Promise<{ readonly folder: string; readonly ends: string }> {
  const folder = freshFolder(`sidebar-signs-${name}`);
  await seed(folder);
  hasTool(folder, "claude", false);
  const ends = join(folder, "turn-ends");
  const turn = { calls: [], endsWhen: ends, says: "I opened the posting." };
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns: [turn, turn] })}\n`);
  return { folder, ends };
}

const aCv = addCv({
  name: "Maps",
  language: "en",
  title: "Map designer",
  summary: "",
  entryIds: [],
  template: "clean-classic",
});

void test("the sidebar says what needs the person and what works", LIMIT, async () => {
  const say = messagesOf("en");
  const { folder, ends } = await made("en-light");
  const search = await inWorkspace(folder, addSearch(SEARCH));
  const start = () => startApp(folder, { language: "en", appearance: "light", ...ON_CLAUDE });
  let next = "";
  const app = await start();
  try {
    const { page } = app;
    const look = lookOf(page, say, "en-light");
    await goTo(page, "#applications");
    await signIs(page, say, "applications", waitsOf(say));
    const three = signOf(page, say, "applications");
    assert.equal(await three.innerText(), "3");
    // The row leads to every application, and its count to the page of all that waits.
    assert.equal(await three.getAttribute("href"), "#applications/turn");
    // The page of a new application asked Claude Code for its models, to name the one in use. So the
    // person knows that nobody is signed in before they send anything.
    const claude = say("settings.providers.names.claude");
    const signedOut = say("frame.signs.signedOut", { name: claude });
    await signIs(page, say, "settings", signedOut);
    // Nothing works.
    for (const id of ["workspace", ...PLAIN]) assert.equal(await signs(page, say, id), 0, id);
    await opensWaiting(look);
    await goTo(page, "#applications");
    await rowsSay(page, say);
    await opensNarrow(look);
    const show = say("frame.signs.show", { waits: waitsOf(say) });
    await shown(page.getByRole("button", { name: show, exact: true }));

    const atWork = await opensWork(look, `#workspace/new/${search}`);
    // The row keeps it, also once Settings was open.
    await signIs(page, say, "settings", signedOut);
    await marksTurn(page, say, atWork);
    next = await opensList(look, atWork);
    // Those that wait on the person keep what they ask, and the new ones go by their links.
    assert.equal(await page.locator("main [data-next]").count(), 3);
    for (const id of [atWork, next])
      await shown(listed(page, id).getByText(new URL(LINK).host).first());
    await foldedTurns(look);
  } finally {
    await app.close();
  }
  await inWorkspace(folder, aCv);
  const again = await start();
  try {
    const look = lookOf(again.page, say, "en-light");
    await saysAfterRestart(look, next);
    await choosesStatus(again.page, say, "Garden Planner");
    await look.shot("chosen");
    await marksGo(again.page, say, ends);
  } finally {
    await again.close();
  }
});

for (const [language, appearance] of OTHER_LOOKS) {
  const name = `${language}-${appearance}`;
  void test(
    `the signs and the rows that need the person look right in ${name}`,
    LIMIT,
    async () => {
      const { folder } = await made(name);
      const app = await startApp(folder, { language, appearance, ...ON_CLAUDE });
      try {
        const look = lookOf(app.page, messagesOf(language), name);
        await opensWaiting(look);
        await opensNarrow(look);
        await opensList(look, await opensWork(look, "#workspace/new"));
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const)
  void test(
    `a run Claude Code refused marks Settings with no check of it in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`sidebar-signs-refused-${language}`);
      hasTool(folder, "claude", false);
      const app = await startApp(
        folder,
        { language, appearance: "light", ...ON_CLAUDE },
        { APPLYCALM_FAKE_HARNESS: "" },
      );
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await send(page, say, LINK);
        const claude = say("settings.providers.names.claude");
        await signIs(page, say, "settings", say("frame.signs.signedOut", { name: claude }));
        const applications = new Intl.NumberFormat(language).format(1);
        await signIs(page, say, "applications", say("frame.signs.needYou_one", { applications }));
        await page.screenshot({ path: join(shots, `${language}-refused.png`) });
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
