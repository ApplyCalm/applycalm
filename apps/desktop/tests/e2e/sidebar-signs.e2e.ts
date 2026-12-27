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
import { until } from "./held-tools.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { hasTool } from "./setup-steps.ts";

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

/** Workspace's mark turns while the agent works, and stands still under reduced motion. */
async function markTurns(page: Page, say: Say, picture: string) {
  await signIs(page, say, "workspace", say("frame.signs.agentWorks"));
  const mark = pageRow(page, say, "workspace").locator("[data-sign] svg");
  const moves = () => mark.evaluate((icon) => getComputedStyle(icon).animationName);
  assert.equal(await moves(), "spin");
  await page.screenshot({ path: picture });
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await moves(), "none");
}

for (const [language, appearance] of LOOKS) {
  const name = `${language}-${appearance}`;
  void test(`the sidebar says what needs the person and what works in ${name}`, LIMIT, async () => {
    const say = messagesOf(language);
    const folder = freshFolder(`sidebar-signs-${name}`);
    await seed(folder);
    hasTool(folder, "claude", false);
    const ends = join(folder, "turn-ends");
    const turns = [{ calls: [], endsWhen: ends, says: "I opened the posting." }];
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
      await markTurns(page, say, join(shots, `${name}-works.png`));
      assert.notEqual(shownId(page), "");
      writeFileSync(ends, "");
      await until("the working mark goes", async () => (await signs(page, say, "workspace")) === 0);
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
