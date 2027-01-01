// The simple and the detailed view of what the agent did (T3_FEATURES, tool-call display modes):
// Settings changes it, the detailed one tells of each call and why one was refused, and neither
// shows a word the agent typed. In English and Arabic, against the local form server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts activity-view
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, openSettings, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { click, handoff, read, toFill, turnsIn, type, untilEnded, upload } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/activity-view");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8). The profile holds the name and email, not the phone.
const PHONE = "+44 20 7946 0000";
const READY = "I filled the form and attached your CV. Read it, then submit.";
const FILL = {
  calls: [
    read,
    { name: "ac_profile_get", arguments: {} },
    { name: "ac_playbook_get", arguments: { url: FORM } },
    type("First name *", "Rana"),
    type("Phone", PHONE),
    upload("Resume/CV *", "resume.pdf"),
    // The guard leaves Submit to the person.
    click("Submit application"),
    handoff("ready_to_submit", READY),
  ],
};
/** Every word the agent typed on the form, none of which either view shows. */
const TYPED = ["Rana", PHONE, "7946"];

/** The rows of the fill's run, opened when its line is folded. */
async function rowsOf(page: Page): Promise<string[]> {
  const run = page.locator("[data-part=run]").last();
  const fold = run.getByRole("button").first();
  await shown(fold);
  if ((await fold.getAttribute("aria-expanded")) === "false") await fold.click();
  await shown(run.locator("[data-part=step]").first());
  return run
    .locator("[data-part=step]")
    .evaluateAll((steps) =>
      steps.map((step) =>
        [...step.querySelectorAll(":scope > div > span:not(.w-4), :scope > div > bdi")]
          .map((part) => part.textContent ?? "")
          .join(": "),
      ),
    );
}

const SIMPLE = (say: Say) => [
  `${say("feed.filledFields")}: First name *, Phone`,
  `${say("feed.attachedCv")}: resume.pdf`,
];
const DETAILED = (say: Say) => [
  say("feed.did.readPage"),
  say("feed.did.readProfile"),
  say("feed.did.readPlaybook"),
  `${say("feed.did.type")}: First name *`,
  `${say("feed.did.type")}: Phone`,
  `${say("feed.attachedCv")}: resume.pdf`,
  `${say("feed.tried.pressButton")}: ${say("feed.came.personsButton")}`,
  say("feed.did.handOver"),
];

/** No step of the run holds a word the agent typed, in no title or hidden part either. */
async function hidesTyped(page: Page): Promise<void> {
  const steps = page.locator("[data-part=run]").last().locator("[data-part=step]");
  const marked = await steps.evaluateAll((all) => all.map((step) => step.outerHTML));
  for (const word of TYPED)
    assert.ok(!marked.some((step) => step.includes(word)), `a step holds ${word}`);
}

/** A reason for a refusal is on its row in full, with nothing to press for the rest of it. */
async function readsWhole(page: Page, reason: string): Promise<void> {
  const words = page.locator("[data-part=step] bdi").filter({ hasText: reason });
  await shown(words);
  assert.ok(await words.evaluate((line) => line.scrollWidth <= line.clientWidth), "it is cut");
  const step = page.locator("[data-part=step]").filter({ has: words });
  assert.equal(await step.getByRole("button").count(), 0);
}

/** Only the step that was refused has the mark, which a screen reader hears in words. */
async function marksRefused(page: Page, say: Say): Promise<void> {
  const marked = page.locator("[data-part=step]").filter({ hasText: say("feed.notDone") });
  assert.equal(await marked.count(), 1);
  await shown(marked.filter({ hasText: say("feed.came.personsButton") }).locator("svg"));
}

/** The time on a run's line starts where the times of its steps do. */
async function timesLineUp(page: Page): Promise<void> {
  const run = page.locator("[data-part=run]").last();
  const starts = await run.locator("time").evaluateAll((times) =>
    times.map((time) => {
      const words = document.createRange();
      words.selectNodeContents(time);
      const { left, right } = words.getBoundingClientRect();
      return Math.round(document.dir === "rtl" ? right : left);
    }),
  );
  assert.ok(starts.length > 1);
  assert.equal(new Set(starts).size, 1, starts.join(", "));
}

/** In the narrowest agent pane, no row runs past the pane's own width. */
async function fitsNarrow(page: Page): Promise<void> {
  await setPageSize(page, { width: 1100, height: 768 });
  const steps = page.locator("[data-part=run]").last().locator("[data-part=step]");
  await shown(steps.first());
  const wide = await steps.evaluateAll((rows) =>
    rows.filter((row) => row.scrollWidth > row.clientWidth).map((row) => row.textContent),
  );
  assert.deepEqual(wide, []);
}

/** Picks `choice` in Settings' Activity section, and leaves the application's page as it was. */
async function pick(page: Page, say: Say, choice: "simple" | "detailed", shot?: string) {
  const back = await page.evaluate(() => location.hash);
  await openSettings(page, "general");
  const row = page.getByRole("radiogroup", { name: say("settings.activity.label") });
  const name = say(choice === "simple" ? "settings.activity.simple" : "settings.activity.detailed");
  await row.getByRole("radio", { name }).click();
  await shown(row.getByRole("radio", { name, checked: true }));
  if (shot !== undefined) await attachmentShot(page, join(shots, `${shot}-settings.png`));
  await page.evaluate((hash) => {
    location.hash = hash;
  }, back);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  const say = messagesOf(language);
  const name = `${language}-${appearance}`;
  void test(
    `the detailed view adds each call and what came of it, and shows nothing the agent typed (${name})`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [FILL]);
      const app = await appWith(`activity-view-${name}`, language, turns, appearance);
      let route = "";
      try {
        const { page } = app;
        await toFill(page, say, FORM);
        await shown(page.getByText(READY), { timeout: STEP_MS });
        await untilEnded(page, "ended");
        // A person who chose nothing sees the steps alone.
        const simple = await rowsOf(page);
        assert.deepEqual(simple, SIMPLE(say));
        await hidesTyped(page);
        await attachmentShot(page, join(shots, `${name}-simple.png`));
        await pick(page, say, "detailed", name);
        await shown(page.getByText(READY));
        const detailed = await rowsOf(page);
        assert.deepEqual(detailed, DETAILED(say));
        await hidesTyped(page);
        await readsWhole(page, say("feed.came.personsButton"));
        await marksRefused(page, say);
        await timesLineUp(page);
        await attachmentShot(page, join(shots, `${name}-detailed.png`));
        await fitsNarrow(page);
        await attachmentShot(page, join(shots, `${name}-narrow.png`));
        route = await page.evaluate(() => location.hash);
      } finally {
        await app.close();
      }
      // The choice stays after a restart, and Simple brings the short view back.
      const again = await startApp(app.userData);
      try {
        const { page } = again;
        await page.evaluate((hash) => {
          location.hash = hash;
        }, route);
        await shown(page.getByText(READY), { timeout: STEP_MS });
        assert.deepEqual(await rowsOf(page), DETAILED(say));
        await pick(page, say, "simple");
        await shown(page.getByText(READY));
        assert.deepEqual(await rowsOf(page), SIMPLE(say));
      } finally {
        await again.close();
      }
    },
  );
}

void test("a refused call says so while the turn goes on, and does not spin", LIMIT, async () => {
  const say = messagesOf("en");
  // The page shows no such element, so the call is refused and the tab stays the agent's.
  const lost = {
    name: "ac_browser_act",
    arguments: { action: { kind: "click", ref: "e99999" } },
  };
  const fill = { calls: [read, type("First name *", "Rana"), lost], waits: true };
  const app = await appWith("activity-view-refused", "en", turnsIn("en", FORM, [fill]), "light");
  try {
    const { page } = app;
    await toFill(page, say, FORM);
    await pick(page, say, "detailed");
    const run = page.locator("[data-part=run]").last();
    const refused = run.locator("[data-part=step]").filter({ hasText: say("feed.came.readAgain") });
    await shown(refused, { timeout: STEP_MS });
    await shown(run.getByRole("button", { name: say("feed.working", { duration: "" }).trim() }));
    assert.equal(await refused.filter({ hasText: say("feed.notDone") }).count(), 1);
    assert.equal(await refused.locator("svg.animate-spin").count(), 0);
    await attachmentShot(page, join(shots, "en-light-refused-live.png"));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
