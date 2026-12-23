// How long the person was active in an application, in the real app (ROADMAP, Phase 1 exit test):
// their moves in the Workspace count, and the record says how long quietly under Activity.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addActiveTime } from "@applycalm/core/active-time";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import {
  append,
  askSite,
  answerSite,
  endRun,
  proposeRoute,
  startRun,
  waitingAsk,
} from "@applycalm/core/runs";
import { appliedByItself, lastMoveOf } from "@applycalm/core/sent-forms";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { minutesLong } from "../../src/renderer/format.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/active-time", import.meta.url));
mkdirSync(shots, { recursive: true });

/** A made-up application in the app's own workspace in `folder`, after `more` on it. */
async function seed(
  folder: string,
  more: (id: number, workspace: string) => Effect.Effect<void, unknown, SqlClient.SqlClient>,
) {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const adding = addApplication({
    company: "Orchard Lane",
    roleTitle: "Support Engineer",
    location: "Leeds",
    sourceUrl: "http://127.0.0.1:1/orchard-lane/support-engineer",
    status: "in_progress",
  }).pipe(Effect.tap((id) => more(id, workspace)));
  return Effect.runPromise(Effect.provide(adding, storageLayer(workspace)));
}

const SITE = "jobs.orchardlane.example";
const DAY_MS = 24 * 60 * 60_000;

/** What application `id`, saved three days ago, keeps once its site said that it arrived. */
const sentByItself = (id: number, workspace: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(Date.now() - 3 * DAY_MS).toISOString();
    yield* sql`UPDATE applications SET created_at = ${at} WHERE id = ${id}`;
    yield* recordJob(workspace, id, {
      company: "Orchard Lane",
      role: "Support Engineer",
      description:
        "Orchard Lane makes stock software for fruit growers.\n\nYou answer growers by phone and email, and tell the engineers what breaks.",
      language: "en",
    });
    const cv = yield* addCv({
      name: "Support",
      language: "en",
      title: "Support Engineer",
      summary: "Six years of support for shop software.",
      entryIds: [],
      template: "clean-classic",
    });
    const run = yield* startRun(id, "codex");
    const url = `https://${SITE}/support-engineer/apply`;
    yield* proposeRoute(run, { kind: "employer_site", url, evidence: "The employer's own form." });
    yield* askSite(run, SITE);
    const asked = (yield* waitingAsk(id))?.ask.at ?? "";
    yield* answerSite(id, { domain: SITE, asked, confirmed: true });
    yield* sql.withTransaction(
      append(run, [
        { kind: "tailor", cv, patches: [], at },
        { kind: "tailorApproved", kept: [], file: "resume.pdf", at },
      ]),
    );
    yield* endRun(run, "ended");
    yield* addActiveTime(id, 14 * 60_000 + 9000);
    assert.equal(yield* appliedByItself(id, SITE, yield* lastMoveOf(id)), "applied");
  });

void test(
  "the person's moves in an application's Workspace count as its active time",
  LIMIT,
  async () => {
    const folder = freshFolder("active-time");
    const id = await seed(folder, () => Effect.void);
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      const activeMs = () =>
        page.evaluate(async (of) => (await window.applycalm.getRecord(of)).activeMs, String(id));
      const move = async () => {
        for (const at of [300, 340, 380]) await page.mouse.move(at, at);
      };
      await move();
      assert.equal(await activeMs(), 0, "no application was open");
      await page.locator(`[data-part=sidebar] a[href="#workspace/${id}"]`).click();
      await shown(page.getByRole("heading", { name: "Support Engineer" }), { timeout: STEP_MS });
      await move();
      assert.ok((await activeMs()) > 0, "the record has the time not yet written");
      await page.evaluate(() => {
        location.hash = "#applications";
      });
      await shown(page.locator('[data-part="list"]'), {
        timeout: STEP_MS,
      });
      await move();
      const counted = await activeMs();
      assert.ok(counted > 0, "the moves in the Workspace counted");
      await move();
      assert.equal(await activeMs(), counted, "the list counts for no application");
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(
      `the record says how long the person was active in ${language} ${appearance}`,
      LIMIT,
      async () => {
        const folder = freshFolder(`active-record-${language}-${appearance}`);
        const id = await seed(folder, sentByItself);
        const app = await startApp(folder, { language, appearance });
        try {
          const { page } = app;
          await setPageSize(page, { width: 1280, height: 800 });
          await page.evaluate((of) => {
            location.hash = `#applications/${of}`;
          }, String(id));
          const time = minutesLong(14, language);
          const say = messagesOf(language);
          await shown(page.getByText(say("record.active", { time })), { timeout: STEP_MS });
          await shown(page.getByText(say("record.appliedByItself", { site: SITE })));
          await page.screenshot({ path: join(shots, `record-${language}-${appearance}.png`) });
        } finally {
          await app.close();
        }
      },
    );

void test("the app never came to the front while the tests ran", neverInFront);
