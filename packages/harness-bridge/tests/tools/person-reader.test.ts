// What the reader of the questions answers, and that the app keeps working while it reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { refusalOf, savedForAgent } from "../../src/tools/person-reader.ts";
import { call, kinds, slowTest, withRun } from "./fill-run.ts";
import { parted, UNBRACKETED } from "./person-shapes.ts";

const msOf = ({ user, system }: NodeJS.CpuUsage) => (user + system) / 1000;

/** Which comes first: the reader's answer, or the app's next turn of work. */
async function firstOf(reading: Promise<unknown>): Promise<string> {
  const turn = new Promise<string>((resolve) => {
    setImmediate(() => resolve("turn"));
  });
  return Promise.race([reading.then(() => "read"), turn]);
}

void slowTest("the app takes its next turn while a long question is read", async () => {
  const reading = refusalOf({ question: parted("a") });
  assert.equal(await firstOf(reading), "turn");
  assert.equal(await reading, undefined);
});

void slowTest("the app takes its next turn while saved questions are read", async () => {
  const saved = [{ question: parted("b"), answer: "Kept the books." }];
  const reading = savedForAgent(saved);
  assert.equal(await firstOf(reading), "turn");
  assert.deepEqual(await reading, saved);
});

void test("a read the reader cannot finish fails, and the next read starts a new reader", async () => {
  // Past the 1,000 characters ac_ask_user takes, which the reader refuses to read.
  await assert.rejects(refusalOf({ question: "Notice period ".repeat(80) }));
  assert.equal(await refusalOf({ question: "Notice period" }), undefined);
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
  const saved = [
    { question: "What is your passport number?", answer: "K0000000" },
    { question: "Notice period", answer: "4 weeks" },
  ];
  assert.deepEqual(await savedForAgent(saved), [saved[1]]);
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
  "a draft whose brackets hold names read before, inside a line that takes long to unbracket, is refused in words of its own",
  () =>
    withRun("person-reader", async ({ server, folder, application, asked }) => {
      const result = await call(server, "ac_ask_user", UNBRACKETED);
      assert.match(
        result?.content[0]?.text ?? "",
        /ApplyCalm reads no question or draft with so many parts/,
      );
      assert.deepEqual(await kinds(folder, application), []);
      assert.equal(asked(), 0);
    }),
);
