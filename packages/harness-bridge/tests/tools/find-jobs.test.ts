// The two tools of a search for jobs (ARCHITECTURE §6.6). Each takes words from an agent that read
// an untrusted page, so nothing it says is kept unless the page says it too. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import type { JudgedJob, ReadPage } from "@applycalm/core/job-looks";
import { Schema } from "effect";
import { connect } from "../../src/mcp-client.ts";
import type { JobsListed } from "../../src/tools/find-jobs.ts";
import { startJudgeTools, startListTools, type ToolServer } from "../../src/tools/server.ts";

const says = (holds: "yes" | "no" | "unknown", quote = "") => ({ holds, quote });
const REMOTE = "Berlin or remote";
const PAY = "From €70,000 a year";
const at = (path: string) => `https://jobs.example.com${path}`;
const TREE = [
  "- main [ref=e1]:",
  "  - listitem [ref=e2]:",
  '    - link "Frontend Engineer" [ref=e3]',
  "    - text: Kestrel Maps, Berlin, €72,000, German C1 needed",
  "  - listitem [ref=e4]:",
  '    - link "مهندس واجهات" [ref=e5]',
  "    - text: دار الخرائط، القاهرة",
  "  - listitem [ref=e6]:",
  '    - link "Frontend Engineer again" [ref=e7]',
].join("\n");
const PAGE = listedPage(
  { address: at("/list"), tree: TREE },
  new Map([
    ["e3", at("/job/1")],
    ["e5", at("/job/2")],
    ["e7", at("/job/1")],
  ]),
);

type Listed = JobsListed["jobs"][number];
const job = (link: number, given: Partial<Listed> = {}): Listed => ({
  link,
  title: "Frontend Engineer",
  company: "Kestrel Maps",
  place: "Berlin",
  pay: "€72,000",
  wishes: [says("yes"), says("unknown")],
  facts: [],
  ...given,
});
const ARABIC = job(2, { title: "مهندس واجهات", company: "دار الخرائط", place: "القاهرة", pay: "" });
const listed = (jobs: readonly Listed[], given: Partial<JobsListed> = {}): JobsListed => ({
  jobs,
  questions: [],
  total: null,
  unlinked: 0,
  ...given,
});

const Reply = Schema.Struct({
  isError: Schema.Boolean,
  content: Schema.Array(Schema.Struct({ text: Schema.String })),
});

/** What the tool `name` of `server` answers, and whether it refused. */
async function called(server: ToolServer, name: string, given: object) {
  const reply = await (await connect(server)).call("tools/call", { name, arguments: given });
  if (reply.error !== undefined) return { refused: true, text: reply.error.message };
  const { isError, content } = Schema.decodeUnknownSync(Reply)(reply.result);
  return { refused: isError, text: content[0]?.text ?? "" };
}

const Tools = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });
async function offered(server: ToolServer): Promise<readonly string[]> {
  const reply = await (await connect(server)).call("tools/list", {});
  return Schema.decodeUnknownSync(Tools)(reply.result).tools.map(({ name }) => name);
}

/** Calls the listing tool with each of `calls`, and gives what was kept and answered. */
async function list(...calls: readonly object[]) {
  const kept: ReadPage[] = [];
  const server = await startListTools({
    page: PAGE,
    wishes: [REMOTE, PAY],
    keep: (read) => void kept.push(read),
  });
  try {
    const answers = [];
    for (const call of calls) answers.push(await called(server, "ac_jobs_listed", call));
    return { kept, answers, tools: await offered(server) };
  } finally {
    await server.stop();
  }
}

void test("the reading turn has its one tool, with no browser, profile or application", async () => {
  assert.deepEqual((await list()).tools, ["ac_jobs_listed"]);
});

void test("a job gets its address from the page and its words from its own row", async () => {
  const facts = [{ label: "German", kind: "must" as const, quote: "German C1 needed" }];
  const { kept, answers } = await list(
    listed([job(1, { facts }), ARABIC], { questions: ["German"], total: 310, unlinked: 2 }),
  );
  assert.equal(answers[0]?.refused, false);
  assert.deepEqual(kept, [
    {
      jobs: [
        {
          address: at("/job/1"),
          title: "Frontend Engineer",
          company: "Kestrel Maps",
          place: "Berlin",
          pay: "€72,000",
          words: "Frontend Engineer Kestrel Maps, Berlin, €72,000, German C1 needed",
          wishes: { [REMOTE]: "yes", [PAY]: "unknown" },
          facts,
        },
        {
          address: at("/job/2"),
          title: "مهندس واجهات",
          company: "دار الخرائط",
          place: "القاهرة",
          pay: "",
          words: "مهندس واجهات دار الخرائط، القاهرة",
          wishes: { [REMOTE]: "yes", [PAY]: "unknown" },
          facts: [],
        },
      ],
      questions: ["German"],
      total: 310,
      unlinked: 2,
      full: false,
    },
  ]);
});

void test("what a job's own row does not say is left empty, and the agent hears of it", async () => {
  const invented = job(1, {
    company: "Kestrel Bank",
    pay: "€95,000",
    facts: [{ label: "French", kind: "must", quote: "French is needed" }],
  });
  // The Arabic job's row says neither Berlin nor the pay of the row above it.
  const borrowed = { ...ARABIC, place: "Berlin", pay: "€72,000" };
  const { kept, answers } = await list(listed([invented, borrowed], { questions: ["French"] }));
  assert.deepEqual(
    kept[0]?.jobs.map(({ title, company, place, pay, facts }) => ({
      title,
      company,
      place,
      pay,
      facts,
    })),
    [
      { title: "Frontend Engineer", company: "", place: "Berlin", pay: "", facts: [] },
      { title: "مهندس واجهات", company: "دار الخرائط", place: "", pay: "", facts: [] },
    ],
  );
  // Nobody is asked about a fact no job is known to have.
  assert.deepEqual(kept[0]?.questions, []);
  assert.match(answers[0]?.text ?? "", /"unproven":5/);
});

void test("a job with no link of the page, or a title its row does not say, is not kept", async () => {
  const { kept } = await list(
    listed([job(9), job(2, { title: "Chief of Everything" }), job(1), job(3)]),
  );
  // Links 1 and 3 lead to the same job.
  assert.deepEqual(
    kept[0]?.jobs.map(({ address }) => address),
    [at("/job/1")],
  );
});

void test("jobs that all came to nothing are refused, and the agent may try again", async () => {
  const { kept, answers } = await list(listed([job(9)]), listed([job(1)]), listed([ARABIC]));
  assert.deepEqual(
    answers.map(({ refused }) => refused),
    [true, false, true],
  );
  assert.equal(kept.length, 1);
});

void test("a page with no list is an answer, not a failure", async () => {
  const { kept, answers } = await list(listed([], { unlinked: 3 }));
  assert.equal(answers[0]?.refused, false);
  assert.deepEqual(kept, [{ jobs: [], questions: [], total: null, unlinked: 3, full: false }]);
});

void test("forty jobs, three questions and one word for each wish are the most it takes", async () => {
  const over = [
    listed(Array.from({ length: 41 }, () => job(1))),
    listed([job(1)], { questions: ["a", "b", "c", "d"] }),
    listed([job(1, { wishes: [says("yes")] })]),
  ];
  const { kept, answers } = await list(...over);
  assert.deepEqual(kept, []);
  assert.ok(answers.every(({ refused }) => refused));
});

void test("a page whose forty jobs filled the call may have more", async () => {
  const { kept } = await list(listed(Array.from({ length: 40 }, () => job(1))));
  assert.deepEqual(
    kept.map(({ jobs, full }) => [jobs.length, full]),
    [[1, true]],
  );
});

void test("a wish the row says no to needs the row's words, or it counts as unknown", async () => {
  const wishes = [says("no", "Kestrel Maps, Berlin"), says("no", "€72,000")];
  const borrowed = { ...ARABIC, wishes: [says("no", "Berlin"), says("no")] };
  const { kept, answers } = await list(listed([job(1, { wishes }), borrowed]));
  assert.deepEqual(
    kept[0]?.jobs.map((each) => each.wishes),
    [
      { [REMOTE]: "no", [PAY]: "no" },
      { [REMOTE]: "unknown", [PAY]: "unknown" },
    ],
  );
  assert.match(answers[0]?.text ?? "", /"unproven":2/);
});

void test("an address the agent adds is never the job's", async () => {
  const added = { ...job(1), address: "https://elsewhere.example.net/job" };
  const { kept } = await list({ ...listed([]), jobs: [added] });
  assert.equal(kept[0]?.jobs[0]?.address, at("/job/1"));
});

const JOBS = [
  { id: 7, words: "Frontend Engineer Kestrel Maps TypeScript every day. Eight years needed." },
  { id: 8, words: "مهندس واجهات دار الخرائط" },
];
const FITS = { text: "You write TypeScript", quote: "TypeScript every day" };
const GAP = { text: "You have five years", quote: "Eight years needed" };

async function judge(...calls: readonly object[]) {
  const kept: ReadonlyMap<number, JudgedJob>[] = [];
  const server = await startJudgeTools({
    jobs: JOBS,
    cvs: [3, 4],
    keep: (judged) => void kept.push(judged),
  });
  try {
    const answers = [];
    for (const call of calls) answers.push(await called(server, "ac_jobs_judged", call));
    return { kept: kept.map((each) => [...each]), answers, tools: await offered(server) };
  } finally {
    await server.stop();
  }
}

void test("the judging turn has its one tool, with no browser and nothing of an application", async () => {
  assert.deepEqual((await judge()).tools, ["ac_jobs_judged"]);
});

void test("each job is judged with a line on what fits and what it lacks, in its own words", async () => {
  const { kept } = await judge({
    jobs: [{ job: 1, verdict: "look", fits: FITS, gap: GAP, cv: 4 }],
  });
  assert.deepEqual(kept, [[[7, { verdict: "look", fits: FITS, gap: GAP, cv: 4 }]]]);
});

void test("a line the posting does not say goes, and with it a verdict it carried", async () => {
  const made = { text: "Pays a million", quote: "€1,000,000" };
  const { kept, answers } = await judge({
    jobs: [
      { job: 1, verdict: "good", fits: made, gap: null, cv: 3 },
      // Left out needs its reason, and the words of another posting are none.
      { job: 2, verdict: "out", fits: null, gap: GAP, cv: null },
      { job: 5, verdict: "good", fits: FITS, gap: null, cv: 3 },
    ],
  });
  assert.deepEqual(kept, [
    [
      [7, { verdict: "look", fits: null, gap: null, cv: 3 }],
      [8, { verdict: "look", fits: null, gap: null, cv: null }],
    ],
  ]);
  assert.match(answers[0]?.text ?? "", /"unproven":2/);
});

const judgedAlone = (number: number) => ({
  jobs: [{ job: number, verdict: "look", fits: null, gap: null, cv: null }],
});

void test("jobs judged in several calls are each kept", async () => {
  const { kept, answers } = await judge(judgedAlone(1), judgedAlone(2), judgedAlone(3));
  assert.deepEqual(
    kept.map((each) => each.map(([id]) => id)),
    [[7], [8]],
  );
  assert.equal(answers[2]?.refused, true);
});

const best = (cv: unknown) => ({
  jobs: [{ job: 1, verdict: "good", fits: FITS, gap: null, cv }],
});

void test("a CV is one of those the person has, by its id, and nothing in words", async () => {
  const { kept, answers } = await judge(best(3), best(99), best("Engineer CV"));
  assert.deepEqual(
    kept.map(([first]) => first?.[1].cv),
    [3, null],
  );
  assert.equal(answers[2]?.refused, true);
});
