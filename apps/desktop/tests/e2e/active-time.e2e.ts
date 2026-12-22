// How long the person was active in an application, in the real app (ROADMAP, Phase 1 exit test):
// their moves in the Workspace count, and the record says how long quietly under Activity.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addActiveTime } from "@applycalm/core/active-time";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { moveApplication } from "@applycalm/core/tracking";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { minutesLong } from "../../src/renderer/format.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/active-time", import.meta.url));
mkdirSync(shots, { recursive: true });

/** A made-up application in the app's own workspace in `folder`, after `more` on it. */
async function seed(
  folder: string,
  more: (id: number) => Effect.Effect<void, unknown, SqlClient.SqlClient>,
) {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const adding = addApplication({
    company: "Orchard Lane",
    roleTitle: "Support Engineer",
    location: "Leeds",
    sourceUrl: "http://127.0.0.1:1/orchard-lane/support-engineer",
    status: "in_progress",
  }).pipe(Effect.tap(more));
  return Effect.runPromise(Effect.provide(adding, storageLayer(workspace)));
}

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
        const id = await seed(folder, (added) =>
          Effect.andThen(
            moveApplication(added, "applied"),
            addActiveTime(added, 14 * 60_000 + 9000),
          ),
        );
        const app = await startApp(folder, { language, appearance });
        try {
          const { page } = app;
          await setPageSize(page, { width: 1280, height: 800 });
          await page.evaluate((of) => {
            location.hash = `#applications/${of}`;
          }, String(id));
          const time = minutesLong(14, language);
          await shown(page.getByText(messagesOf(language)("record.active", { time })), {
            timeout: STEP_MS,
          });
          await page.screenshot({ path: join(shots, `record-${language}-${appearance}.png`) });
        } finally {
          await app.close();
        }
      },
    );

void test("the app never came to the front while the tests ran", neverInFront);
