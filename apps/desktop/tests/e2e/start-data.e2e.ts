// A start on data the app cannot use (ARCHITECTURE §9): the app names whether it is damaged or from
// a newer build, and restores a copy the person picks. The hidden run writes each box to a file and
// picks the folder the test names in place of the system's chooser.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts start-data
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { backupDatabase, DATABASE_FILE, storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import { DEBUG_PORT, exitCodeOf, freshFolder, LIMIT, runSecondCopy, watchFront } from "./app.ts";
import { boxSays, pressInBox } from "./box-file.ts";
import { pagesIn } from "./crash-steps.ts";
import { messagesOf } from "./messages.ts";
import { endAgain } from "./restarted.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();

const inWorkspace = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder)), Effect.scoped));

const links = async (folder: string) =>
  (await inWorkspace(folder, listApplications)).map((each) => each.sourceUrl);

// Made-up data only (AGENTS.md, rule 8).
const JOB = "https://jobs.example.com/orchard-lane";

/** A data folder whose workspace has one job, and an export of it. */
async function madeUp(name: string) {
  const userData = freshFolder(`start-data-${name}`);
  const folder = join(userData, "workspace");
  mkdirSync(folder);
  const kept = { company: null, roleTitle: null, location: null, sourceUrl: JOB };
  await inWorkspace(folder, addApplication({ ...kept, status: "inbox" }));
  const copy = await exportWorkspace(folder, freshFolder(`start-data-copies-${name}`), {
    backupDb: (target) => inWorkspace(folder, backupDatabase(target)),
  });
  return { userData, folder, copy };
}

/** Has the app start in `language`, as a start before this one kept it. */
const speaks = (userData: string, language: "en" | "ar") =>
  writeFileSync(join(userData, "settings.json"), JSON.stringify({ language, appearance: "light" }));

const asideIn = (userData: string) =>
  readdirSync(userData).filter((name) => name.startsWith("workspace-before-restore-"));

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a start on damaged data says so, and restores the copy the person picks`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const { userData, folder, copy } = await madeUp(`damaged-${language}`);
      speaks(userData, language);
      const database = join(folder, DATABASE_FILE);
      const damaged = Buffer.alloc(8192, "damaged ");
      writeFileSync(database, damaged);
      const ended = exitCodeOf(userData);
      try {
        // A folder that is no copy changes nothing, and the person may pick another.
        writeFileSync(join(userData, "chosen-folder"), freshFolder(`start-data-empty-${language}`));
        await pressInBox(userData, say("errors.startDamaged"), "return");
        await pressInBox(userData, say("settings.data.restoreRefused.notWorkspace"), 0);
        assert.deepEqual(readFileSync(database), damaged);
        writeFileSync(join(userData, "chosen-folder"), copy);
        await pressInBox(userData, say("errors.startDamaged"), 0);
        await pressInBox(userData, say("settings.data.restoreAsk"), 0);
        await ended;
        // The start that works with the restored workspace takes the mark of the restore away.
        await until("start on the copy", () =>
          asideIn(userData).length === 1 && !existsSync(join(userData, "workspace-restore-tried"))
            ? true
            : undefined,
        );
      } finally {
        await ended.catch(() => null);
        await endAgain(userData);
      }
      assert.deepEqual(await links(folder), [JOB]);
      const [aside = ""] = asideIn(userData);
      assert.deepEqual(readFileSync(join(userData, aside, DATABASE_FILE)), damaged);
      assert.deepEqual(await links(copy), [JOB]);
    },
  );

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a start on data from a newer build says so, and changes nothing in it`,
    LIMIT,
    async () => {
      const { userData, folder } = await madeUp(`newer-${language}`);
      speaks(userData, language);
      const file = join(folder, DATABASE_FILE);
      const database = new DatabaseSync(file);
      database.exec(
        "INSERT INTO effect_sql_migrations (migration_id, name) VALUES (9000, 'later')",
      );
      database.close();
      const before = readFileSync(file);
      const ended = exitCodeOf(userData);
      // The box advises the newest version, so Return quits and opens no chooser.
      await pressInBox(userData, messagesOf(language)("errors.startNewer"), "return");
      assert.equal(await ended, 1);
      assert.deepEqual(readFileSync(file), before);
      assert.deepEqual(asideIn(userData), []);
    },
  );

void test("a second start while the box is open brings up no blank window", LIMIT, async () => {
  const { userData, folder } = await madeUp("again");
  speaks(userData, "en");
  writeFileSync(join(folder, DATABASE_FILE), Buffer.alloc(8192, "damaged "));
  const ended = exitCodeOf(userData, {}, DEBUG_PORT);
  await until("box", () => boxSays(userData));
  assert.equal(await runSecondCopy(userData), 0);
  assert.deepEqual(await pagesIn(userData), []);
  // The box outlives the window, and its Quit still ends the app as a start that failed.
  await pressInBox(userData, messagesOf("en")("errors.startDamaged"), 1);
  assert.equal(await ended, 1);
});

void test("the app never came to the front while the tests ran", neverInFront);
