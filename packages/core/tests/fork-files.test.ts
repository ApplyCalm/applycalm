// What a fork that can't be made leaves of the files it began (T3_FEATURES row 42): it takes back
// what it wrote, and nothing else in the person's folder. Made-up data only.
import assert from "node:assert/strict";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, Exit } from "effect";
import { SqlClient } from "effect/sql";
import { answerWithFiles } from "../src/attachments.ts";
import { forkApplication } from "../src/forks.ts";
import { askQuestion } from "../src/questions.ts";
import { endRun, startRun } from "../src/runs.ts";
import { atTime, NOW, tailored } from "./family.ts";
import { inFolder } from "./folder.ts";

const OUTSIDE = "A file outside the person's answers.";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** An application whose person answered two questions with a picture, and the folder of all files. */
async function withPictures(folder: string) {
  const id = await tailored(folder);
  const run = await atTime(folder, NOW, startRun(id, "codex"));
  for (const number of [1, 2]) {
    await atTime(folder, NOW, askQuestion(run, { question: `Which garden is ${String(number)}?` }));
    const answer = { number, text: "This one.", save: false };
    const picture = { name: "map.png", bytes: PNG };
    await atTime(folder, NOW, answerWithFiles(folder, id, answer, [picture]));
  }
  await atTime(folder, NOW, endRun(run, "ended"));
  return { id, all: join(folder, "attachments") };
}

/** Why a fork of `id` fails in a store that refuses the second file's row, with the first copied. */
const failing = (folder: string, id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      CREATE TEMP TRIGGER refuse BEFORE INSERT ON answer_files
      WHEN (SELECT count(*) FROM answer_files) = 3
      BEGIN SELECT RAISE(ABORT, 'no second file'); END
    `;
    return inspect(yield* Effect.flip(forkApplication(folder, id)), { depth: 9 });
  });

/** The files of the answers of `application`, with the question of each, by the rows that name them. */
const rowsOf = (folder: string, application: number) =>
  atTime(
    folder,
    NOW,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql<{ file: string; question: number }>`
        SELECT id || '.png' AS file, question FROM answer_files
        WHERE application_id = ${application} ORDER BY id
      `;
    }),
  );

void test("a fork gets each file of the answers, byte for byte", () =>
  inFolder(async (folder) => {
    const { id, all } = await withPictures(folder);
    const made = await atTime(folder, NOW, forkApplication(folder, id));
    const copies = (await rowsOf(folder, made)).map(({ file }) => file);
    assert.equal(copies.length, 2);
    assert.deepEqual(readdirSync(join(all, String(made))).toSorted(), copies.toSorted());
    for (const name of copies)
      assert.deepEqual(new Uint8Array(readFileSync(join(all, String(made), name))), PNG);
  }));

const REPLACED: Readonly<Record<string, (file: string, outside: string) => void>> = {
  "a link": (file, outside) => symlinkSync(outside, file),
  "a link that leads nowhere": (file, outside) => symlinkSync(`${outside}.gone`, file),
  "a hard link": (file, outside) => linkSync(outside, file),
  "a folder": (file) => mkdirSync(file),
  nothing: () => undefined,
};

for (const [what, replace] of Object.entries(REPLACED))
  void test(`with ${what} in a file's place, a fork keeps that file's row and copies the others`, () =>
    inFolder(async (folder) => {
      const { id, all } = await withPictures(folder);
      const outside = join(folder, "outside.png");
      writeFileSync(outside, OUTSIDE);
      const [first] = await rowsOf(folder, id);
      const gone = join(all, String(id), first?.file ?? assert.fail());
      rmSync(gone);
      replace(gone, outside);
      const made = await atTime(folder, NOW, forkApplication(folder, id));
      const rows = await rowsOf(folder, made);
      assert.deepEqual(
        rows.map(({ question }) => question),
        [1, 2],
      );
      assert.deepEqual(readdirSync(join(all, String(made))), [rows[1]?.file]);
      assert.equal(readFileSync(outside, "utf8"), OUTSIDE);
    }));

void test("a fork that fails leaves a folder that was there before it, with its files", () =>
  inFolder(async (folder) => {
    const { id, all } = await withPictures(folder);
    mkdirSync(join(all, "2"));
    writeFileSync(join(all, "2", "kept.txt"), "The person's own.");
    assert.match(await atTime(folder, NOW, failing(folder, id)), /no second file/);
    assert.deepEqual(readdirSync(join(all, "2")), ["kept.txt"]);
  }));

void test("a fork that fails on a linked folder removes nothing where the link leads", () =>
  inFolder(async (folder) => {
    const { id, all } = await withPictures(folder);
    const elsewhere = join(folder, "elsewhere");
    renameSync(all, elsewhere);
    symlinkSync(elsewhere, all);
    mkdirSync(join(elsewhere, "2"));
    writeFileSync(join(elsewhere, "2", "kept.txt"), "The person's own.");
    assert.ok(Exit.isFailure(await atTime(folder, NOW, Effect.exit(forkApplication(folder, id)))));
    assert.equal(readFileSync(join(elsewhere, "2", "kept.txt"), "utf8"), "The person's own.");
  }));

void test("a fork that meets a file in the place of its copy leaves that file and takes back its own", () =>
  inFolder(async (folder) => {
    const { id, all } = await withPictures(folder);
    const last = Math.max(...readdirSync(join(all, "1")).map((name) => Number.parseInt(name, 10)));
    // The first copy goes beside it, the second one in its place.
    const taken = `${String(last + 2)}.png`;
    mkdirSync(join(all, "2"));
    writeFileSync(join(all, "2", taken), "Another file.");
    assert.ok(Exit.isFailure(await atTime(folder, NOW, Effect.exit(forkApplication(folder, id)))));
    assert.deepEqual(readdirSync(join(all, "2")), [taken]);
    assert.equal(readFileSync(join(all, "2", taken), "utf8"), "Another file.");
    assert.equal(readdirSync(join(folder, "applications")).length, 1);
  }));

void test("a fork that fails after a file was copied takes it back with its folders", () =>
  inFolder(async (folder) => {
    const { id, all } = await withPictures(folder);
    assert.match(await atTime(folder, NOW, failing(folder, id)), /no second file/);
    assert.equal(existsSync(join(all, "2")), false);
    assert.equal(readdirSync(join(folder, "applications")).length, 1);
    assert.equal(readdirSync(join(all, "1")).length, 2);
  }));
