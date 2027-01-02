// A start on data the app cannot use (ARCHITECTURE §9): the app names whether it is damaged or from
// a newer build, and restores a copy the person picks, or starts with an empty workspace beside a
// damaged one. The hidden run writes each box to a file and picks the folder the test names in place
// of the system's chooser.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts start-data
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { backupDatabase, DATABASE_FILE, storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import type { Page } from "playwright-core";
import { damagedAside, moveDamagedAside } from "../../src/main/empty-start.ts";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import { appearIn } from "./appear.ts";
import {
  DEBUG_PORT,
  exitCodeOf,
  freshFolder,
  LIMIT,
  runSecondCopy,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxSays, heldIn, pressInBox } from "./box-file.ts";
import { pagesIn } from "./crash-steps.ts";
import { messagesOf } from "./messages.ts";
import { endAgain } from "./restarted.ts";
import { shownWhen } from "./shown.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "..", "..", "dist", "e2e", "start-data");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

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

void test(
  `in ar, a start on damaged data says so, and restores the copy the person picks`,
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const { userData, folder, copy } = await madeUp(`damaged-ar`);
    speaks(userData, "ar");
    const database = join(folder, DATABASE_FILE);
    const damaged = Buffer.alloc(8192, "damaged ");
    writeFileSync(database, damaged);
    const ended = exitCodeOf(userData);
    try {
      // A folder that is no copy changes nothing, and the person may pick another.
      writeFileSync(join(userData, "chosen-folder"), freshFolder(`start-data-empty-ar`));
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

const damagedIn = (userData: string) =>
  readdirSync(userData).filter((name) => /^workspace-damaged-\d{8}-\d{6}$/.test(name));

/** Everything in `folder`, by its path there. */
const namesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" }).toSorted();

/**
 * Shows a made-up place in the notice and the row while their picture is taken, as this computer's
 * own names the person at it (AGENTS.md, rule 8).
 */
async function pictured(page: Page, file: string): Promise<void> {
  const places = page.locator("[data-part^=kept-workspace] [dir=ltr]");
  const real: string[][] = [];
  for (const place of await places.all()) real.push(await place.locator("bdi").allTextContents());
  const sample = ["/Users/", "sample/", "Library/", "Application Support/", "ApplyCalm/"];
  const name = (to: readonly (readonly string[])[]) =>
    places.evaluateAll((all, words) => {
      for (const [at, place] of all.entries())
        for (const [part, each] of [...place.querySelectorAll("bdi")].entries())
          each.textContent = words[at]?.[part] ?? "";
    }, to);
  await name(real.map(() => sample));
  await page.screenshot({ path: join(shots, file) });
  await name(real);
}

/** Ends the app that started itself again, and keeps what the failed starts logged out of the next. */
async function endsQuietly(userData: string): Promise<void> {
  await endAgain(userData);
  renameSync(join(userData, "logs", "errors.log"), join(userData, "expected.log"));
}

void test(
  "a person with no copy starts empty, and the app says where the damaged work is",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const { userData, folder } = await madeUp("empty");
    speaks(userData, "en");
    const damaged = Buffer.alloc(8192, "damaged ");
    writeFileSync(join(folder, DATABASE_FILE), damaged);
    writeFileSync(join(folder, "held-notes.json"), "[]");
    const before = namesIn(folder);
    // The app starts again by itself, and Windows ends that one through this port (restarted.ts).
    const ended = exitCodeOf(userData, {}, DEBUG_PORT);
    try {
      // Return goes back from the question, and nothing has moved.
      await pressInBox(userData, say("errors.startDamaged"), 1);
      await pressInBox(userData, say("errors.startEmptyAsk"), "return");
      assert.deepEqual(damagedIn(userData), []);
      // The folder is out of reach as the person says yes, so the box says that nothing moved.
      await pressInBox(userData, say("errors.startDamaged"), 1);
      renameSync(folder, `${folder}-away`);
      await pressInBox(userData, say("errors.startEmptyAsk"), 0);
      // The box comes once the app has tried, and only then may the folder come back.
      await until("box of the failed move", () =>
        boxSays(userData) === say("errors.startNotMoved") ? true : undefined,
      );
      renameSync(`${folder}-away`, folder);
      await pressInBox(userData, say("errors.startNotMoved"), 0);
      assert.deepEqual(readFileSync(join(folder, DATABASE_FILE)), damaged);
      await pressInBox(userData, say("errors.startDamaged"), 1);
      await pressInBox(userData, say("errors.startEmptyAsk"), 0);
      await ended;
      await until("start with an empty workspace", () => heldIn(folder, DATABASE_FILE));
    } finally {
      await ended.catch(() => null);
      await endsQuietly(userData);
    }
    const [name = ""] = damagedIn(userData);
    const aside = join(userData, name);
    assert.deepEqual(readFileSync(join(aside, DATABASE_FILE)), damaged);
    assert.deepEqual(namesIn(aside), before);
    assert.deepEqual(await links(folder), []);
    // A start that fails for another reason before its notice still leaves the place in the log.
    const logged = readFileSync(join(userData, "expected.log"), "utf8");
    assert.ok(logged.includes(`The damaged workspace is kept in ${aside}`));
    await readsWhereItIs(userData, "en", aside);
    await findsItLater(userData, aside);
    assert.deepEqual(damagedIn(userData), [name]);
  },
);

void test("in ar, the notice and Your data say where the damaged work is", LIMIT, async () => {
  const { userData, folder } = await madeUp("notice-ar");
  writeFileSync(join(folder, DATABASE_FILE), Buffer.alloc(8192, "damaged "));
  const aside = damagedAside(userData, "20270102-090000");
  await moveDamagedAside(userData, aside, assert.ifError);
  await readsWhereItIs(userData, "ar", aside);
});

/** Opens Your data by the notice's own button, where the notice stays, without that button. */
async function readsInYourData(page: Page, language: "en" | "ar", kept: string): Promise<void> {
  const say = messagesOf(language);
  const notice = page.locator("[data-part=kept-workspace]");
  const openData = { name: say("errors.openData") };
  await notice.getByRole("link", openData).click();
  const settings = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
  const there = settings.locator("[data-part=kept-workspace]");
  await shown(there.getByText(say("keptWorkspace.title")));
  assert.equal(await there.locator("[dir=ltr] > span").textContent(), kept);
  assert.equal(await there.getByRole("link", openData).count(), 0);
  await shown(settings.getByRole("button", { name: say("settings.data.restore") }));
  await bothLooks(page, `${language}-data`);
  await there.getByRole("button", { name: say("errors.dismiss") }).click();
  await shownWhen(page, () => document.querySelector("[data-part=kept-workspace]") === null);
  // The folder is still found there, now and at each later start.
  const row = settings.locator("[data-part=kept-workspace-row]");
  await shown(row);
  assert.equal(await row.locator("[dir=ltr] > span").textContent(), kept);
  await bothLooks(page, `${language}-row`);
}

/** Pictures of the page in both looks, with a made-up place in the notice while it shows. */
async function bothLooks(page: Page, name: string): Promise<void> {
  for (const appearance of ["light", "dark"] as const) {
    await appearIn(page, appearance);
    await shown(page.locator("[data-part=sidebar]"));
    await pictured(page, `${name}-${appearance}.png`);
  }
}

/** The app opens with the notice, whose button shows the folder, and Your data shows it on. */
async function readsWhereItIs(userData: string, language: "en" | "ar", kept: string) {
  const say = messagesOf(language);
  const app = await startApp(userData, { language, appearance: "light" });
  try {
    const { page } = app;
    const notice = page.locator("[data-part=kept-workspace]");
    await shown(notice.getByText(say("keptWorkspace.title")), { timeout: STEP_MS });
    assert.equal(await notice.locator("[dir=ltr] > span").textContent(), kept);
    await bothLooks(page, language);
    await notice.getByRole("button", { name: say("keptWorkspace.show") }).click();
    assert.equal(await until("folder shown", () => heldIn(userData, "shown-files")), `${kept}\n`);
    await readsInYourData(page, language, kept);
  } finally {
    await app.close();
  }
}

/** The start after the person put the notice away has only the row, which shows the folder too. */
async function findsItLater(userData: string, kept: string): Promise<void> {
  const say = messagesOf("en");
  const app = await startApp(userData, { language: "en", appearance: "light" });
  try {
    const { page } = app;
    await page.evaluate(() => {
      location.hash = "settings/data";
    });
    const row = page.locator("[data-part=kept-workspace-row]");
    await shown(row.getByText(say("settings.data.keptDescription")), { timeout: STEP_MS });
    assert.equal(await page.locator("[data-part=kept-workspace]").count(), 0);
    await row.getByRole("button", { name: say("keptWorkspace.show") }).click();
    await until("folder shown again", () =>
      heldIn(userData, "shown-files") === `${kept}\n${kept}\n` ? true : undefined,
    );
  } finally {
    await app.close();
  }
}

void test("a second start while the box is open brings up no blank window", LIMIT, async () => {
  const { userData, folder } = await madeUp("again");
  speaks(userData, "en");
  writeFileSync(join(folder, DATABASE_FILE), Buffer.alloc(8192, "damaged "));
  const ended = exitCodeOf(userData, {}, DEBUG_PORT);
  await until("box", () => boxSays(userData));
  assert.equal(await runSecondCopy(userData), 0);
  assert.deepEqual(await pagesIn(userData), []);
  // The box outlives the window, and its Quit still ends the app as a start that failed.
  await pressInBox(userData, messagesOf("en")("errors.startDamaged"), 2);
  assert.equal(await ended, 1);
});

void test("the app never came to the front while the tests ran", neverInFront);
