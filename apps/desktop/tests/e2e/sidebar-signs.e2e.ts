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
import type { NewRunEvent } from "@applycalm/core/run-events";
import { append, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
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
const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
  ["en", "dark"],
  ["ar", "light"],
] as const;
const PLAIN = ["profile", "cv", "answers"] as const;

/** The three applications the test starts with, and how the run of each ended. */
const ENDS = [
  ["Orchard Lane", "Garden Planner", { kind: "ended", reason: "stopped" }],
  ["Kestrel Maps", "Map Designer", { kind: "noCv" }],
  ["Tallbird", "Bird Keeper", { kind: "ended", reason: "byPerson" }],
] as const;

async function seed(folder: string): Promise<void> {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const jobs = ENDS.map(([company, roleTitle, end]) =>
    Effect.gen(function* () {
      const id = yield* addApplication({
        company,
        roleTitle,
        location: null,
        sourceUrl: `http://127.0.0.1:1/${company.replace(" ", "-")}`,
        status: "in_progress",
      });
      const run = yield* startRun(id, "claude");
      const event: NewRunEvent = { ...end, at: new Date().toISOString() };
      yield* append(run, [event]);
      yield* endRun(run, "failed");
    }),
  );
  await Effect.runPromise(Effect.provide(Effect.all(jobs), storageLayer(workspace)));
}

const pageRow = (page: Page, say: Say, id: string) =>
  page
    .getByRole("navigation", { name: say("frame.navigation"), exact: true })
    .getByRole("link", { name: say(`frame.${id}`), exact: true });

/** The sign of one page's row, which a pointer names and a screen reader hears after the name. */
async function signIs(page: Page, say: Say, id: string, words: string) {
  const row = pageRow(page, say, id);
  await shown(row.locator("[data-sign]"), { timeout: STEP_MS });
  assert.equal(await row.getAttribute("title"), words);
  const described = await row.evaluate(
    (link) => document.getElementById(link.getAttribute("aria-describedby") ?? "")?.textContent,
  );
  assert.equal(described, words);
}

const signs = (page: Page, say: Say, id: string) =>
  pageRow(page, say, id).locator("[data-sign]").count();

const goTo = (page: Page, address: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, address);

/** Opens an application and reads the status its header says. */
async function headerSays(page: Page, role: string, status: string) {
  const working = page.locator("[data-part=sidebar] nav[aria-labelledby]");
  await working.getByRole("link", { name: role }).click();
  const header = page.locator("[data-part=agent] header");
  await shown(header.getByText(role, { exact: true }).first(), { timeout: STEP_MS });
  await shown(header.getByText(status, { exact: true }), { timeout: STEP_MS });
}

/** The rows of the sidebar and of the list say what each application needs, under Needs you. */
async function rowsSay(page: Page, say: Say) {
  const working = page.locator("[data-part=sidebar] nav[aria-labelledby]");
  const list = page.locator("main");
  for (const [role, key] of [
    ["Garden Planner", "stopped"],
    ["Map Designer", "noCv"],
  ] as const) {
    const row = working.getByRole("link", { name: role });
    await shown(row.getByText(say(`waiting.short.${key}`), { exact: true }));
    assert.equal(await row.locator("[data-next]").getAttribute("title"), say(`waiting.${key}`));
    const listed = list.getByRole("link", { name: role });
    await shown(listed.getByText(say(`waiting.${key}`), { exact: true }));
  }
  // The person stopped this one, so it asks them for nothing.
  const keeper = working.getByRole("link", { name: "Bird Keeper" });
  assert.equal(await keeper.locator("[data-next]").count(), 0);
  const heading = page.getByRole("heading", { name: say("status.needsYou") });
  const group = list.locator("section").filter({ has: heading });
  assert.equal(await group.getByRole("link").count(), 2);
}

const rowsOf = (page: Page) => page.locator("[data-part=sidebar] nav[aria-labelledby] li a");
const heights = (page: Page) =>
  rowsOf(page).evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));

/** Workspace's mark and the row at work turn, and stand still under reduced motion. */
async function marksTurn(page: Page, say: Say, picture: string) {
  await signIs(page, say, "workspace", say("frame.signs.agentWorks"));
  // The one row the agent works on says so, and no other does.
  const row = rowsOf(page).and(page.locator(`[href$="workspace/${shownId(page)}"]`));
  await shown(row.getByText(say("waiting.working"), { exact: true }));
  assert.equal(await page.locator("[data-part=sidebar] [data-agent]").count(), 1);
  const marks = page.locator("[data-part=sidebar] :is([data-sign=works], [data-agent=works]) svg");
  const moves = () =>
    marks.evaluateAll((icons) => icons.map((icon) => getComputedStyle(icon).animationName));
  assert.deepEqual(await moves(), ["spin", "spin"]);
  await page.screenshot({ path: picture });
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.deepEqual(await moves(), ["none", "none"]);
}

/** Sends a second application, which waits its turn, and reads both rows of the list. */
async function listSays(page: Page, say: Say, picture: string): Promise<string> {
  const atWork = shownId(page);
  await goTo(page, "#workspace/new");
  await send(page, say, `${LINK}?next`);
  const next = await until("the second application", () => {
    const id = shownId(page);
    return id === "" || id === atWork ? undefined : id;
  });
  await goTo(page, "#applications");
  const listed = (id: string) => page.locator(`main a[href$="workspace/${id}"]`);
  await shown(listed(atWork).getByText(say("waiting.working"), { exact: true }));
  await shown(listed(next).getByText(say("line.waits"), { exact: true }));
  // The two that wait on the person keep what they ask.
  assert.equal(await page.locator("main [data-next]").count(), 2);
  await page.screenshot({ path: picture });
  return next;
}

for (const [language, appearance] of LOOKS) {
  const name = `${language}-${appearance}`;
  void test(`the sidebar says what needs the person and what works in ${name}`, LIMIT, async () => {
    const say = messagesOf(language);
    const folder = freshFolder(`sidebar-signs-${name}`);
    await seed(folder);
    hasTool(folder, "claude", false);
    const ends = join(folder, "turn-ends");
    const turn = { calls: [], endsWhen: ends, says: "I opened the posting." };
    const turns = [turn, turn];
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(folder, { language, appearance, ...ON_CLAUDE });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await goTo(page, "#applications");
      const count = pageRow(page, say, "applications").locator("[data-sign]");
      await shown(count, { timeout: STEP_MS });
      const two = await count.innerText();
      assert.equal(two, new Intl.NumberFormat(language).format(2));
      const needYou = `frame.signs.needYou_${language === "en" ? "other" : "two"}`;
      await signIs(page, say, "applications", say(needYou, { applications: two }));
      // Nothing works, and nobody asked Claude Code for its sign-in yet.
      for (const id of ["workspace", "settings", ...PLAIN])
        assert.equal(await signs(page, say, id), 0, id);
      await rowsSay(page, say);
      await page.screenshot({ path: join(shots, `${name}-needs-you.png`) });
      await headerSays(page, "Garden Planner", say("status.needsYou"));
      await page.screenshot({ path: join(shots, `${name}-stopped.png`) });
      await headerSays(page, "Map Designer", say("status.needsYou"));
      await page.screenshot({ path: join(shots, `${name}-no-cv.png`) });

      // Opening Settings has Claude Code say that nobody is signed in, and the row keeps it.
      await openSettings(page, "providers");
      await shown(page.getByText(say("settings.providers.checkedNow")), { timeout: STEP_MS });
      await goTo(page, "#workspace/new");
      const claude = say("settings.providers.names.claude");
      await signIs(page, say, "settings", say("frame.signs.signedOut", { name: claude }));

      await send(page, say, LINK);
      await until("the new application", () => shownId(page) || undefined);
      await marksTurn(page, say, join(shots, `${name}-works.png`));
      const before = await heights(page);
      const next = await listSays(page, say, join(shots, `${name}-works-list.png`));
      writeFileSync(ends, "");
      const ended = (id: string) =>
        page.evaluate(async (job) => {
          const { runs } = await window.applycalm.getJob(job);
          return runs.at(-1)?.state === "ended" || undefined;
        }, id);
      await until("the second application's end", () => ended(next));
      const marked = async () =>
        (await signs(page, say, "workspace")) + (await page.locator("[data-agent]").count());
      await until("rows with no mark", async () => (await marked()) === 0 || undefined);
      // The mark left with no row growing or shrinking, also the new ones, which have no company.
      assert.deepEqual(new Set(await heights(page)), new Set(before));
      for (const id of PLAIN) assert.equal(await signs(page, say, id), 0, id);
    } finally {
      await app.close();
    }
  });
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
