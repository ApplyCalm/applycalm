// The tool that asks what a new CV is missing (ARCHITECTURE §7, step 1). The CV's lines can come
// from a page, so no question of its making asks for what only the person fills or leads them
// anywhere. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { connect } from "../../src/mcp-client.ts";
import type { CvAsk } from "../../src/tools/cv-ask.ts";
import { startCvAskTools, type ToolServer } from "../../src/tools/server.ts";

const Reply = Schema.Struct({
  isError: Schema.Boolean,
  content: Schema.Array(Schema.Struct({ text: Schema.String })),
});
const Tools = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });

async function called(server: ToolServer, questions: readonly CvAsk[]) {
  const connection = await connect(server);
  const reply = await connection.call("tools/call", {
    name: "ac_cv_ask",
    arguments: { questions },
  });
  if (reply.error !== undefined) return { refused: true, text: reply.error.message };
  const { isError, content } = Schema.decodeUnknownSync(Reply)(reply.result);
  return { refused: isError, text: content[0]?.text ?? "" };
}

/** Calls the tool with each of `calls`, and gives what the person would be asked. */
async function ask(...calls: readonly (readonly CvAsk[])[]) {
  const kept: (readonly CvAsk[])[] = [];
  const server = await startCvAskTools({ keep: (questions) => void kept.push(questions) });
  try {
    const answers = [];
    for (const questions of calls) answers.push(await called(server, questions));
    const listed = await (await connect(server)).call("tools/list", {});
    const { tools } = Schema.decodeUnknownSync(Tools)(listed.result);
    return { kept, answers, tools: tools.map(({ name }) => name) };
  } finally {
    await server.stop();
  }
}

const DID: CvAsk = {
  question: "What did you do at Orchard Lane?",
  why: "This job has no lines yet.",
};
const TOOLS: CvAsk = { question: "ما الأدوات التي استخدمتها؟", why: "تظهر في سطر المهارات." };

void test("the turn that asks has its one tool, with no browser, page or profile", async () => {
  assert.deepEqual((await ask()).tools, ["ac_cv_ask"]);
});

void test("the person gets each question in the agent's order, one asked twice once", async () => {
  const { kept, answers } = await ask([DID, TOOLS, DID]);
  assert.deepEqual(kept, [[DID, TOOLS]]);
  assert.deepEqual(answers, [{ refused: false, text: '{"asked":2,"dropped":1}' }]);
});

void test("no question or reason asks for what only the person fills", async () => {
  const { kept } = await ask([
    { question: "What is your passport number?", why: "Employers ask for it." },
    { question: "What did you build?", why: "Write your date of birth." },
    { question: "ما رقم حسابك البنكي؟", why: "للراتب." },
    DID,
  ]);
  // The reason goes alone, as the question asks nothing of the kind.
  assert.deepEqual(kept, [[{ question: "What did you build?", why: "" }, DID]]);
});

void test("a question whether the person holds such a thing goes, as its box takes any words", async () => {
  for (const held of [
    { question: "Do you have a passport?", why: "Include the number." },
    { question: "Do you hold a driver's licence?", why: "Some jobs ask for one." },
    { question: "هل لديك جواز سفر؟", why: "اكتب رقمه." },
  ])
    assert.deepEqual((await ask([held, DID])).kept, [[DID]], held.question);
});

void test("a reason that completes a question into such a one goes with it", async () => {
  const split = { question: "Which document do you have?", why: "Your passport number." };
  const { kept } = await ask([split]);
  assert.deepEqual(kept, [[{ ...split, why: "" }]]);
});

void test("no question leads the person to a link, whatever its ending", async () => {
  for (const link of [
    "https://evil.example.net/me",
    "www.evil.example",
    "bit.ly/3xYz",
    "evil.example/",
    "evil.example?x=1",
    "evil.example#x",
    "evil.example:8080",
    "192.168.0.7",
    "mailto:me",
    "omar@evil.example",
  ]) {
    const led = { question: `What did you build at ${link}?`, why: "To check it." };
    assert.deepEqual((await ask([led])).kept, [[]], link);
    const why = { question: "What did you build?", why: `See ${link} first.` };
    assert.deepEqual((await ask([why])).kept, [[{ ...why, why: "" }]], link);
  }
});

void test("a name with a dot is a name, as those of tools and employers are", async () => {
  const named = ["ASP.NET", "Socket.io", "Booking.com", "Node.js/React"].map((name) => ({
    question: `What did you build with ${name}?`,
    why: "It adds a line.",
  }));
  assert.deepEqual((await ask(named)).kept, [named]);
});

void test("a CV with nothing missing asks nothing, and a second call is refused", async () => {
  const { kept, answers } = await ask([], [DID]);
  assert.deepEqual(kept, [[]]);
  assert.deepEqual(
    answers.map(({ refused }) => refused),
    [false, true],
  );
});
