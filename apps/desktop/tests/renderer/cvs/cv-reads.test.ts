// When the CVs page reads its CVs, beside a template being chosen and a file being given.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readsAround } from "../../../src/renderer/cvs/cv-reads.ts";
import { latestReads } from "../../../src/renderer/latest.ts";

/** Lets what is under way go as far as it can. */
const settles = () => new Promise(setImmediate);

/** A page that shows `saved` as each read ends, which the test lets it do in `answers`. */
function page() {
  const kept = { saved: "Classic" };
  const [shown, answers, asked]: [string[], (() => void)[], string[]] = [["Classic"], [], []];
  const latest = latestReads<(on: string) => string>((next) =>
    shown.push(next(shown.at(-1) ?? "")),
  );
  const reads = (by: string) => () => {
    const { saved } = kept;
    asked.push(by);
    return latest.read(() => new Promise((resolve) => answers.push(() => resolve(() => saved))));
  };
  const around = readsAround({
    drop: () => void latest.read(() => Promise.resolve((on) => on)),
    read: reads("behind"),
    again: reads("again"),
  });
  const choose = (template: string, saved: Promise<void>) =>
    around.during(async () => {
      shown.push(template);
      await saved;
      kept.saved = template;
    });
  return { ...around, choose, shown, answers, asked };
}

void test("a read begun before a choice takes nothing off the page", async () => {
  const { behind, choose, shown, answers } = page();
  const older = behind();
  const save = Promise.withResolvers<void>();
  const choice = choose("Modern", save.promise);
  answers[0]?.();
  await older;
  assert.equal(shown.at(-1), "Modern");
  await behind();
  assert.equal(answers.length, 1, "no read begins while a choice is on its way");
  save.resolve();
  await settles();
  assert.equal(answers.length, 2, "one read follows the choice");
  answers[1]?.();
  await choice;
});

void test("a read begun after one choice waits for the next, and one follows the last", async () => {
  const { choose, shown, answers } = page();
  const first = choose("Compact", Promise.resolve());
  await settles();
  const save = Promise.withResolvers<void>();
  const next = choose("Modern", save.promise);
  answers[0]?.();
  await first;
  assert.equal(shown.at(-1), "Modern");
  save.resolve();
  await settles();
  answers[1]?.();
  await next;
  assert.equal(shown.at(-1), "Modern");
  assert.equal(answers.length, 2);
});

void test("two choices at a time are read once, after the slower one", async () => {
  const { choose, shown, answers } = page();
  const [slow, quick] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const choices = [choose("Compact", slow.promise), choose("Modern", quick.promise)];
  quick.resolve();
  await settles();
  assert.equal(answers.length, 0, "no read begins while the slower choice is on its way");
  slow.resolve();
  await settles();
  assert.equal(answers.length, 1);
  answers[0]?.();
  await Promise.all(choices);
  assert.equal(shown.at(-1), "Compact");
});

void test("a file given while a template is saved waits for it, and is then read as asked", async () => {
  const { choose, during, shown, answers, asked } = page();
  const save = Promise.withResolvers<void>();
  const choice = choose("Modern", save.promise);
  assert.equal(await during(() => Promise.resolve("added"), true), "added");
  assert.deepEqual(asked, [], "a read now would show the template from before");
  assert.equal(shown.at(-1), "Modern");
  save.resolve();
  await settles();
  assert.deepEqual(asked, ["again"], "the page says when it cannot show the new file");
  answers[0]?.();
  await choice;
  const failed = during(() => Promise.reject(new Error("no disk")), true);
  await settles();
  assert.deepEqual(asked, ["again", "behind"], "a file that was not kept changed nothing");
  answers[1]?.();
  await assert.rejects(failed);
});
