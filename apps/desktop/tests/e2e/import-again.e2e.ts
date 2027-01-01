// Every way to go on from a CV import that went wrong (ARCHITECTURE §7, step 1): other files after
// the app itself failed, a run that found nothing, a Stop, a field Save cannot take, a second review
// from the same files, a Save that failed, Try again when the page could not read the import, and
// the file no CV was made from, named before and after Save. A file that ends a job before its start
// waits for the person's word. The AI is the scripted stand-in, which calls no provider.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts import-again
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { count, isolated, localeOf } from "../../src/renderer/format.ts";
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
import { dropFiles } from "./cv-drop.ts";
import { button, comeBack, FILE, found, leave, PROPOSE, read, status } from "./import-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/import-again", import.meta.url));
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const SCAN = "scan.pdf";
const JOB = { role: "Bookseller" };

/** Runs `work` between two changes to the workspace's database, the second of which undoes the first. */
async function between(
  folder: string,
  [change, undo]: readonly [string, string],
  work: () => Promise<void>,
): Promise<void> {
  const db = new DatabaseSync(join(folder, "workspace", DATABASE_FILE), { timeout: STEP_MS });
  try {
    db.exec(change);
    const errors: unknown[] = [];
    await work().catch((error: unknown) => errors.push(error));
    try {
      db.exec(undo);
    } catch (error) {
      errors.push(error);
    }
    if (errors.length > 0) throw new AggregateError(errors, errors.map(String).join("\n"));
  } finally {
    db.close();
  }
}

/** The app cannot read the entries of My profile. */
const UNREADABLE = [
  "ALTER TABLE experience_items RENAME TO held_back",
  "ALTER TABLE held_back RENAME TO experience_items",
] as const;
/** The app reads the entries of My profile and can add none. */
const FULL = [
  "CREATE TRIGGER full BEFORE INSERT ON experience_items BEGIN SELECT RAISE(ABORT, 'full'); END",
  "DROP TRIGGER full",
] as const;

/** The app itself fails as it reads the CV, and Remove all files brings back the file chooser. */
async function removesAllAfterFailure(
  page: Page,
  say: Say,
  folder: string,
  picture: string,
): Promise<void> {
  await between(folder, UNREADABLE, async () => {
    await read(page, say);
    await shown(page.getByText(say("import.failedTitle"), { exact: true }), { timeout: STEP_MS });
    await page.screenshot({ path: picture });
  });
  await button(page, say("import.removeAll")).click();
  await shown(button(page, say("import.choose")), { timeout: STEP_MS });
  assert.equal(await page.getByText(say("import.failedTitle")).count(), 0);
}

/** The first run on a CV and a scan finds nothing, and its card reads the same files again. */
async function readsAfterNothing(page: Page, say: Say, picture: string): Promise<void> {
  await dropFiles(page, [FILE, SCAN], [SCAN]);
  await shown(page.getByText(say("import.pictures"), { exact: true }), { timeout: STEP_MS });
  await button(page, say("import.find")).click();
  await shown(page.getByText(say("import.nothing"), { exact: true }), { timeout: STEP_MS });
  await page.screenshot({ path: picture });
  await button(page, say("import.findAgain")).click();
}

/** Stop says that it stops until the AI's program has ended, and Read my CVs then runs again. */
async function stops(page: Page, say: Say, ends: string, picture: string): Promise<void> {
  const stop = button(page, say("import.stop"));
  await shown(stop, { timeout: STEP_MS });
  await stop.click();
  await shown(page.getByText(say("import.stopping"), { exact: true }));
  assert.equal(await button(page, say("import.find")).count(), 0);
  await page.screenshot({ path: picture });
  writeFileSync(ends, "");
  await shown(page.getByText(say("import.stopped"), { exact: true }), { timeout: STEP_MS });
}

/** Read my CVs on the CV and the scan, during which neither can be removed. */
async function readBoth(page: Page, say: Say, cue: string): Promise<void> {
  const removes = [FILE, SCAN].map((file) => button(page, say("import.removeFile", { file })));
  for (const remove of removes) await shown(remove);
  await button(page, say("import.find")).click();
  await shown(button(page, say("import.stop")), { timeout: STEP_MS });
  for (const remove of removes) assert.equal(await remove.count(), 0);
  writeFileSync(cue, "");
  await found(page, say);
}

const required = (page: Page, say: Say) => page.getByText(say("form.required"), { exact: true });

/** Save finds a CV with no name, and Start over goes back to the files the review came from. */
async function startsOverAfterError(page: Page, say: Say): Promise<void> {
  const name = page.getByLabel(say("import.cvName")).first();
  await name.fill("");
  await button(page, say("import.save")).click();
  await shown(required(page, say));
  assert.equal(await name.evaluate((field) => field === document.activeElement), true);
  await button(page, say("import.startOver")).click();
  const dialog = page.getByRole("alertdialog", { name: say("import.startOverTitle") });
  await dialog.getByRole("button", { name: say("import.startOver"), exact: true }).click();
  await shown(page.getByText(say("import.read"), { exact: true }), { timeout: STEP_MS });
}

/** A line Save cannot take, in an entry that is closed and out of sight, opens and says its limit. */
async function goesToLongLine(page: Page, say: Say, words: string, picture: string): Promise<void> {
  const edit = button(page, say("profile.editEntry", { entry: say("import.jobDetails", JOB) }));
  const text = page.getByLabel(say("entry.text"));
  await edit.click();
  await text.fill("a".repeat(1001));
  await button(page, say("import.done")).click();
  await button(page, say("import.save")).click();
  await shown(page.getByText(words, { exact: true }));
  assert.equal(await text.evaluate((field) => field === document.activeElement), true);
  await page.screenshot({ path: picture });
  await text.fill("Ran the children's corner.");
  await button(page, say("import.done")).click();
}

/** The app itself fails as it saves, and the review stays with a card over it. */
async function saveFails(page: Page, say: Say, folder: string, picture: string): Promise<void> {
  await between(folder, FULL, async () => {
    await button(page, say("import.save")).click();
    await shown(page.getByText(say("import.saveFailed"), { exact: true }), { timeout: STEP_MS });
    await page.screenshot({ path: picture });
  });
}

/** The import cannot be read as the person comes back to it, and Try again reads it. */
async function readsAgain(page: Page, say: Say, folder: string, picture: string): Promise<void> {
  await leave(page, say);
  await between(folder, UNREADABLE, async () => {
    await comeBack(page, say);
    await shown(page.getByText(say("import.unreadTitle"), { exact: true }), { timeout: STEP_MS });
    // A review stands behind it, which neither of these may end.
    assert.equal(await button(page, say("import.stop")).count(), 0);
    assert.equal(await button(page, say("import.startOver")).count(), 0);
    assert.equal(await button(page, say("import.removeAll")).count(), 0);
    await page.screenshot({ path: picture });
  });
  await button(page, say("run.tryAgain")).click();
  await found(page, say);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} and ${appearance}, each failure of an import has a way on`,
    LIMIT,
    async () => {
      const picture = (part: string) => join(shots, `${language}-${appearance}-${part}.png`);
      const say = messagesOf(language);
      const folder = freshFolder(`import-again-${language}`);
      const [first, second] = [join(folder, "first"), join(folder, "second")];
      const ends = join(folder, "ends");
      const turns = [
        { calls: [PROPOSE] },
        { calls: [] },
        { calls: [], waits: true, stopsWhen: ends },
        ...[first, second].map((when) => ({ calls: [{ ...PROPOSE, when }] })),
      ];
      writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
      const app = await startApp(folder, { language, appearance });
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await comeBack(page, say);
        await removesAllAfterFailure(page, say, folder, picture("failed"));

        await readsAfterNothing(page, say, picture("nothing"));
        await stops(page, say, ends, picture("stopping"));
        await readBoth(page, say, first);
        await shown(page.getByText(say("import.noCvFrom", { files: isolated(SCAN) })));
        await startsOverAfterError(page, say);
        await readBoth(page, say, second);
        assert.equal(await required(page, say).count(), 0);
        await page.getByLabel(say("import.cvName")).first().fill("");
        await button(page, say("import.save")).click();
        await shown(required(page, say));
        await page.getByLabel(say("import.cvName")).first().fill("Shop");
        const max = count(1000, localeOf(language, "latn"));
        const words = say("import.lineTooLong", { max });
        await goesToLongLine(page, say, words, picture("too-long"));
        await saveFails(page, say, folder, picture("save-failed"));
        await readsAgain(page, say, folder, picture("unread"));

        await button(page, say("import.save")).click();
        const note = page.locator("[data-part=added]");
        await shown(note, { timeout: STEP_MS });
        await page.screenshot({ path: picture("added") });
        const added = await note.innerText();
        assert.ok(added.includes("Shop") && added.includes(SCAN), added);
        assert.equal(await status(page), null);
      } finally {
        await app.close();
      }
    },
  );

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} and ${appearance}, a job a file ends before its start waits for its end`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`import-again-end-${language}`);
      const { cvs, entries } = PROPOSE.arguments;
      const early = entries.map((entry) => ({ ...entry, startDate: "2021", endDate: "2019" }));
      const calls = [{ ...PROPOSE, arguments: { cvs, entries: early } }];
      writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns: [{ calls }] }));
      const app = await startApp(folder, { language, appearance });
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await comeBack(page, say);
        await read(page, say);
        await found(page, say);
        await button(page, say("import.save")).click();
        const asked = page.locator("[data-part=end-asked]");
        // Until they answer, the job's heading gives its start alone, and no "to now".
        const start = new Intl.NumberFormat(language, { useGrouping: false }).format(2021);
        await shown(page.getByRole("heading", { level: 3 }).getByText(start, { exact: true }));
        await shown(asked.getByText(say("import.given.endNeeded")), { timeout: STEP_MS });
        await shown(asked.getByText(say("import.endAskEarly"), { exact: true }));
        const chosen = asked.getByRole("radio");
        assert.equal(await chosen.first().evaluate((one) => one === document.activeElement), true);
        await page.screenshot({ path: join(shots, `${language}-${appearance}-end-asked.png`) });

        await asked.getByRole("radio", { name: say("import.given.endOtherAlone") }).click();
        await asked.getByLabel(say("import.given.endYear")).fill("2023");
        await button(page, say("import.save")).click();
        await shown(page.locator("[data-part=added]"), { timeout: STEP_MS });
        const db = new DatabaseSync(join(folder, "workspace", DATABASE_FILE), { readOnly: true });
        try {
          const kept = db.prepare("SELECT start_date, end_date FROM experience_items").all();
          assert.deepEqual(kept.map(Object.values), [["2021", "2023"]]);
        } finally {
          db.close();
        }
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
