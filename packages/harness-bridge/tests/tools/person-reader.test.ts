// What the reader of the questions answers, and that the app keeps working while it reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Schema } from "effect";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import {
  editSavedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
} from "@applycalm/core/saved-answers";
import { packTurn } from "../../src/tools/job-task.ts";
import { askRead, refusalOf, savedForAgent, stillSaved } from "../../src/tools/person-reader.ts";
import { call, Found, kinds, looked, saved, slowTest, store, withRun } from "./fill-run.ts";
import { PAST_READS, parted } from "./person-shapes.ts";

const msOf = ({ user, system }: NodeJS.CpuUsage) => (user + system) / 1000;

/** Which comes first: the reader's answer, or the app's next turn of work. */
async function firstOf(reading: Promise<unknown>): Promise<string> {
  const turn = new Promise<string>((resolve) => {
    setImmediate(() => resolve("turn"));
  });
  return Promise.race([reading.then(() => "read"), turn]);
}

/**
 * Holds the reader with four reads of about 0.9 s each, which the returned function stops once a
 * test's changes are made, so a read queued behind them waits for those changes.
 */
function holding(mark: string): () => Promise<void> {
  const stop = new AbortController();
  const reads = ["1", "2", "3", "4"].map((n) =>
    refusalOf({ question: parted(`${mark}${n}`) }, stop.signal),
  );
  return async () => {
    stop.abort();
    const [last] = (await Promise.allSettled(reads)).slice(-1);
    // A last read that ended before the stop let a read behind the hold go on before the changes.
    assert.equal(last?.status, "rejected");
  };
}

void slowTest("the app takes its next turn while a long question is read", async () => {
  const reading = refusalOf({ question: parted("a") });
  assert.equal(await firstOf(reading), "turn");
  assert.equal(await reading, undefined);
});

void slowTest("the app takes its next turn while saved questions are read", async () => {
  const answers = [{ question: parted("b"), answer: "Kept the books." }];
  const reading = savedForAgent(answers);
  assert.equal(await firstOf(reading), "turn");
  assert.deepEqual(await reading, answers);
});

void test("a read the reader cannot finish fails with every read it owes, and the next read starts a new reader", async () => {
  // Past the 1,000 characters ac_ask_user takes, which the reader refuses to read.
  const failed = refusalOf({ question: "Notice period ".repeat(80) });
  const owed = refusalOf({ question: "Notice period" });
  await Promise.all([assert.rejects(failed), assert.rejects(owed)]);
  assert.equal(await refusalOf({ question: "Notice period" }), undefined);
});

void test("reads their caller stops end the reader, so the next read waits for none of them", async () => {
  const stopping = new AbortController();
  // A reader left reading works about 1 s on each on the owner's computer before the next.
  const stopped = [0, 1, 2].map(() => refusalOf(PAST_READS, stopping.signal));
  stopping.abort();
  await Promise.all(stopped.map((read) => assert.rejects(read)));
  const since = process.cpuUsage();
  assert.equal(await refusalOf({ question: "Notice period" }), undefined);
  assert.ok(msOf(process.cpuUsage(since)) < 1_000, `${msOf(process.cpuUsage(since))} ms`);
});

void test("a read its caller stops fails alone, and a new reader reads the reads behind it", async () => {
  const stopping = new AbortController();
  const stopped = refusalOf(PAST_READS, stopping.signal);
  const asked = refusalOf({ question: "Notice period" });
  const answers = [
    { question: "What is your passport number?", answer: "K0000000" },
    { question: "Notice period", answer: "4 weeks" },
  ];
  const handed = savedForAgent(answers);
  stopping.abort();
  await assert.rejects(stopped);
  assert.equal(await asked, undefined);
  assert.deepEqual(await handed, [answers[1]]);
});

void test("a read of no saved answers answers at once, waits for no read before it, and fails as any read once its caller stopped", async () => {
  const before = refusalOf({ question: parted("f") });
  const first = await Promise.race([
    savedForAgent([]).then(() => "none"),
    before.then(() => "before"),
  ]);
  assert.equal(first, "none");
  assert.equal(await before, undefined);
  const stopping = new AbortController();
  stopping.abort();
  await assert.rejects(savedForAgent([], stopping.signal));
});

void test("a read moved to a new reader fails when its caller stops it there, so the next read waits for none of it", async () => {
  const [first, second] = [new AbortController(), new AbortController()];
  const stopped = refusalOf(PAST_READS, first.signal);
  const moved = refusalOf(PAST_READS, second.signal);
  first.abort();
  await assert.rejects(stopped);
  second.abort();
  await assert.rejects(moved);
  const since = process.cpuUsage();
  assert.equal(await refusalOf({ question: "Notice period" }), undefined);
  assert.ok(msOf(process.cpuUsage(since)) < 1_000, `${msOf(process.cpuUsage(since))} ms`);
});

void test("packTurn reads its saved questions in a thread of its own, so the app takes its next turn meanwhile", async () => {
  const reading = packTurn({
    job: { company: "Cedar Loom", role: "Frontend Engineer", description: "Apply on the board." },
    cv: "resume.pdf",
    savedAnswers: [{ question: parted("o"), answer: "Kept the books." }],
    kept: null,
    messages: [],
    newMessages: [],
    appLanguage: "en",
    pictures: [],
  });
  assert.equal(await firstOf(reading), "turn");
  assert.match((await reading).task, /Kept the books/);
});

void slowTest(
  "ac_qa_lookup reads its saved questions in a thread of its own, so the app's own thread is free meanwhile",
  () =>
    withRun("person-reader", async ({ server, folder, other }) => {
      await saved(folder, other, parted("n"), "Kept the books.");
      const [thread, whole] = [process.threadCpuUsage(), process.cpuUsage()];
      assert.equal((await looked(server, "")).length, 1);
      const [own, all] = [msOf(process.threadCpuUsage(thread)), msOf(process.cpuUsage(whole))];
      assert.ok(own < all / 4, `${own} ms of the app's own thread, ${all} ms in all`);
    }),
);

void slowTest(
  "ac_qa_lookup hands on no answer the person removed or changed while the reader read its question",
  () =>
    withRun("person-reader", async ({ server, folder, other }) => {
      await saved(folder, other, parted("r"), "Kept the books.");
      await saved(folder, other, "Notice period", "4 weeks");
      await saved(folder, other, "Earliest start date", "From 1 March");
      const before = refusalOf({ question: parted("s") });
      const release = holding("h");
      const looking = looked(server, "");
      // The lookup reads the store as its call comes, and its read waits behind the held ones.
      assert.equal(await before, undefined);
      // In one opening of the store, so the read ends after every change, not between two.
      await store(
        folder,
        Effect.gen(function* () {
          for (const { id, answer } of yield* listSavedAnswers) {
            if (answer === "Kept the books.") yield* removeSavedAnswer(id);
            if (answer === "4 weeks") yield* editSavedAnswer(id, "6 weeks");
          }
        }),
      );
      await release();
      assert.deepEqual(await looking, [["Earliest start date", "From 1 March"]]);
    }),
);

void slowTest("ac_qa_lookup hands on the answer as it is saved now, with the id it has now", () =>
  withRun("person-reader", async ({ server, folder, application, other }) => {
    await saved(folder, other, parted("q"), "Kept the books.");
    await saved(folder, other, "Notice period", "4 weeks");
    const before = refusalOf({ question: parted("s") });
    const release = holding("k");
    const looking = call(server, "ac_qa_lookup", { question: "" });
    // The lookup reads the store as its call comes, and its read waits behind the held ones.
    assert.equal(await before, undefined);
    // Saved again on another application's card, as the first one already asked it, in one
    // opening of the store, so the read ends after the answer is back, not while it is gone.
    await store(
      folder,
      Effect.gen(function* () {
        const kept = (yield* listSavedAnswers).find(({ answer }) => answer === "Kept the books.");
        if (kept === undefined) throw new Error("No answer to save again.");
        yield* removeSavedAnswer(kept.id);
        const run = yield* startRun(application, "codex");
        const number = yield* askQuestion(run, { question: parted("q") });
        yield* endRun(run, "ended");
        yield* answerQuestion(application, { number, text: "Kept the books.", save: true });
      }),
    );
    await release();
    const now = await store(folder, listSavedAnswers);
    const result = await looking;
    const { answers } = Schema.decodeUnknownSync(Found)(result?.structuredContent);
    const idOf = new Map(now.map(({ id, question }) => [question, id]));
    assert.equal(answers.length, now.length);
    for (const { id, question } of answers) assert.equal(id, idOf.get(question));
  }),
);

void slowTest(
  "a stopped tool server ends the reads of its calls, so a later read waits for none of them",
  () =>
    withRun("person-reader", async ({ server }) => {
      const calls = Promise.allSettled(
        [0, 1, 2, 3, 4].map(() => call(server, "ac_ask_user", PAST_READS)),
      );
      // The reader reads this one first, while the calls' reads reach it.
      assert.equal(await refusalOf({ question: parted("p") }), undefined);
      // Each of the five takes about 1 s of the reader's work when read to its end.
      const since = process.cpuUsage();
      await server.stop();
      await calls;
      assert.equal(await refusalOf({ question: "Notice period" }), undefined);
      assert.ok(msOf(process.cpuUsage(since)) < 1_000, `${msOf(process.cpuUsage(since))} ms`);
    }),
);

void slowTest(
  "a stopped tool server ends the reads of its lookups, so a later read waits for none of them",
  () =>
    withRun("person-reader", async ({ server, folder, other }) => {
      for (const letter of ["u", "v", "w", "x", "y"])
        await saved(folder, other, parted(letter), "Kept the books.");
      const lookup = Promise.allSettled([call(server, "ac_qa_lookup", { question: "" })]);
      // The reader reads this one first, while the lookup's read reaches it.
      assert.equal(await refusalOf({ question: parted("t") }), undefined);
      // The lookup's five questions take about 3 s of the reader's work when read to their end.
      const since = process.cpuUsage();
      await server.stop();
      await lookup;
      assert.equal(await refusalOf({ question: "Notice period" }), undefined);
      assert.ok(msOf(process.cpuUsage(since)) < 1_000, `${msOf(process.cpuUsage(since))} ms`);
    }),
);

void test("stillSaved keeps each answer handed on that is saved now unchanged, in the order and with the id it has now", () => {
  const handed = [
    { id: 1, question: "Notice period", answer: "4 weeks" },
    { id: 2, question: "Earliest start date", answer: "From 1 March" },
    { id: 3, question: "Work permit", answer: "Yes" },
    { id: 4, question: "Salary expectation", answer: "Open" },
  ];
  // The work permit is saved again under a new id, the start date changed, the salary removed
  // and the visa status saved after the read, so the reader never read it.
  const now = [
    { id: 9, question: "Work permit", answer: "Yes" },
    { id: 5, question: "Visa status", answer: "Citizen" },
    { id: 2, question: "Earliest start date", answer: "From 2 March" },
    { id: 1, question: "Notice period", answer: "4 weeks" },
  ];
  assert.deepEqual(stillSaved(handed, now), [now[0], now[3]]);
});

void test("the reader refuses a question for the person only and keeps an ordinary one", async () => {
  assert.equal(await refusalOf({ question: "What is your passport number?" }), "question");
  assert.equal(
    await refusalOf({
      question: "Your details",
      draft: "Passport number: K0000000",
    }),
    "draft",
  );
  const answers = [
    { question: "What is your passport number?", answer: "K0000000" },
    { question: "Notice period", answer: "4 weeks" },
  ];
  assert.deepEqual(await savedForAgent(answers), [answers[1]]);
});

void test("the reader says that a question whether the person holds a passport takes only Yes or No, and refuses one whether they hold a bank account", async () => {
  const held = { question: "Do you have a valid UK passport?" };
  assert.deepEqual(await askRead(held), { refusal: undefined, yesNo: true });
  // Its words name a bank account (Question 83).
  const bank = { question: "Do you have a bank account in the UK?" };
  assert.deepEqual(await askRead(bank), { refusal: "question", yesNo: false });
  const notice = { question: "Notice period" };
  assert.deepEqual(await askRead(notice), { refusal: undefined, yesNo: false });
  const passport = { question: "What is your passport number?" };
  assert.deepEqual(await askRead(passport), { refusal: "question", yesNo: false });
});

void slowTest(
  "ac_ask_user reads a question in a thread of its own, so the app's own thread is free meanwhile",
  () =>
    withRun("person-reader", async ({ server, asked }) => {
      const [thread, whole] = [process.threadCpuUsage(), process.cpuUsage()];
      const result = await call(server, "ac_ask_user", { question: parted("m") });
      const [own, all] = [msOf(process.threadCpuUsage(thread)), msOf(process.cpuUsage(whole))];
      assert.equal(result?.isError, false);
      assert.ok(own < all / 4, `${own} ms of the app's own thread, ${all} ms in all`);
      assert.equal(asked(), 1);
    }),
);

void slowTest(
  "a draft whose short names take the reader past its 100,000 reads of the guard is refused in words of its own",
  () =>
    withRun("person-reader", async ({ server, folder, application, asked }) => {
      const since = process.cpuUsage();
      const result = await call(server, "ac_ask_user", PAST_READS);
      // The reader refuses it at its 100,000th read, in about 1 s of its work on the owner's computer.
      assert.ok(msOf(process.cpuUsage(since)) < 5_000, `${msOf(process.cpuUsage(since))} ms`);
      assert.equal(result?.isError, true);
      assert.match(
        result?.content[0]?.text ?? "",
        /ApplyCalm reads no question or draft with so many parts/,
      );
      assert.deepEqual(await kinds(folder, application), []);
      assert.equal(asked(), 0);
    }),
);
