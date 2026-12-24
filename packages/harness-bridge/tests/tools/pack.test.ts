// ac_pack_prepare and ac_email_draft over MCP (ARCHITECTURE §3.6, PRD Journey C):
// neither tool server exposes any browser tool.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, applicationFolder, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { addEntry } from "@applycalm/core/profile";
import { endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import { emailTurn, packTurn, type ToldAfterSite } from "../../src/tools/job-task.ts";
import { refusalOf } from "../../src/tools/person-reader.ts";
import { startEmailTools, startPackTools } from "../../src/tools/server.ts";
import { slowTest } from "./fill-run.ts";
import { statusWithout } from "./mcp.ts";
import { parted } from "./person-shapes.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");
const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Cedar Loom",
  role: "Frontend Engineer",
  description: "Apply by email to careers@cedarloom.example or via the job board.",
  language: "en",
};
/** A saved answer in English. */
const savedIn = (question: string, answer: string) => ({ question, answer, language: "en" });
const ENTRY = {
  type: "role" as const,
  org: "Harbor Grid",
  title: "Frontend Engineer",
  startDate: "2022-01",
  endDate: null,
  bullets: ["Built accessible design systems for web apps"],
  skills: ["TypeScript", "React"],
  useInCvs: true,
  roleId: null,
};

const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });
const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
});

async function setupFolder(kind: "board_only" | "email", approved = true) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, `${kind}-tools-`));
  const application = await store(
    folder,
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.com/cedar-loom/frontend",
      status: "in_progress",
    }),
  );
  await store(folder, recordJob(folder, application, JOB));
  const entry = await store(folder, addEntry(ENTRY));
  const cv = await store(
    folder,
    addCv({
      name: "Frontend CV",
      language: "en",
      title: "Frontend engineer",
      summary: "Frontend engineer focused on accessible interfaces.",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  const firstRun = await store(folder, startRun(application, "codex"));
  await store(folder, proposeRoute(firstRun, { kind, evidence: "Found on the posting." }));
  await store(
    folder,
    proposeCv(firstRun, {
      cv,
      reasons: ["Fits the role"],
      fit: { strengths: ["Matches TypeScript work"], gaps: [] },
    }),
  );
  await store(folder, chooseCv(application, cv, "en"));
  await store(folder, keepTailoring(firstRun, []));
  if (approved) await store(folder, approveTailoring(application, [], "resume.pdf"));
  await store(folder, endRun(firstRun, "ended"));
  const run = await store(folder, startRun(application, "codex"));
  return { folder, application, run };
}

void test("startPackTools exposes only profile and ac_pack_prepare, requires auth, and records pack", async () => {
  const { folder, application, run } = await setupFolder("board_only");
  let notified = 0;
  const server = await startPackTools({ folder, run }, () => {
    notified += 1;
  });
  try {
    assert.equal(await statusWithout(server, ""), 401);
    const client = await connect(server);
    const list = Schema.decodeUnknownSync(ToolList)((await client.call("tools/list", {})).result);
    assert.deepEqual(list.tools.map((tool) => tool.name).toSorted(), [
      "ac_experience_search",
      "ac_pack_prepare",
      "ac_profile_get",
    ]);

    const reply = await client.call("tools/call", {
      name: "ac_pack_prepare",
      arguments: {
        answers: [{ question: "Why Cedar Loom?", answer: "Accessible interfaces at Harbor Grid." }],
        note: "Upload resume.pdf on the board.",
      },
    });
    assert.equal(reply.error, undefined);
    const result = Schema.decodeUnknownSync(CallResult)(reply.result);
    assert.equal(result.isError, false);
    assert.deepEqual(result.structuredContent, { prepared: true, file: "resume.pdf" });
    assert.ok(notified >= 1);
    const events = (await store(folder, runsOf(application))).flatMap((r) => r.events);
    assert.equal(
      events.some((event) => event.kind === "pack"),
      true,
    );
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("startEmailTools exposes only profile and ac_email_draft, rejects bad email, and records draft", async () => {
  const { folder, application, run } = await setupFolder("email");
  let notified = 0;
  const server = await startEmailTools({ folder, run }, () => {
    notified += 1;
  });
  try {
    const client = await connect(server);
    const list = Schema.decodeUnknownSync(ToolList)((await client.call("tools/list", {})).result);
    assert.deepEqual(list.tools.map((tool) => tool.name).toSorted(), [
      "ac_email_draft",
      "ac_experience_search",
      "ac_profile_get",
    ]);

    const bad = await client.call("tools/call", {
      name: "ac_email_draft",
      arguments: {
        to: "careers@cedarloom.example?bcc=evil@attacker.example",
        subject: "Application",
        body: "Hello",
      },
    });
    assert.ok(bad.error !== undefined || Schema.decodeUnknownSync(CallResult)(bad.result).isError);

    const good = await client.call("tools/call", {
      name: "ac_email_draft",
      arguments: {
        to: "careers@cedarloom.example",
        subject: "Application: Frontend Engineer",
        body: "Hello Cedar Loom team,\n\nPlease find my CV attached.",
      },
    });
    assert.equal(good.error, undefined);
    const result = Schema.decodeUnknownSync(CallResult)(good.result);
    assert.equal(result.isError, false);
    assert.deepEqual(result.structuredContent, { drafted: true, file: "resume.pdf" });
    assert.ok(notified >= 1);
    const events = (await store(folder, runsOf(application))).flatMap((r) => r.events);
    assert.equal(
      events.some((event) => event.kind === "emailDraft"),
      true,
    );
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
});

/** What a turn reads of a person who wrote nothing, in an app set to English. */
const WROTE_NOTHING: ToldAfterSite = {
  messages: [],
  newMessages: [],
  appLanguage: "en",
  pictures: [],
};
const PACK = { answers: [], note: "Upload resume.pdf on the board." };
const DRAFT = { to: "careers@cedarloom.example", subject: "Application", body: "Hello" };
const Answer = Schema.Struct({
  isError: Schema.Boolean,
  content: Schema.Array(Schema.Struct({ text: Schema.String })),
});
type Prepared = Awaited<ReturnType<typeof setupFolder>>;

/** Calls of one tool on a server for a `kind` run, `times` over, once `before` changed the workspace. */
interface Calls {
  readonly kind: "board_only" | "email";
  readonly tool: "ac_pack_prepare" | "ac_email_draft";
  readonly times: number;
  readonly approved?: boolean;
  readonly before?: (prepared: Prepared) => Promise<unknown>;
}

/** What the tool answered each of `calls`, the first first: "done" for work done, or its words. */
async function answersTo(calls: Calls): Promise<string[]> {
  const prepared = await setupFolder(calls.kind, calls.approved);
  await calls.before?.(prepared);
  const pack = calls.tool === "ac_pack_prepare";
  const args = pack ? PACK : DRAFT;
  const server = await (pack ? startPackTools : startEmailTools)(prepared);
  try {
    const client = await connect(server);
    const answers: string[] = [];
    for (let time = 0; time < calls.times; time += 1) {
      const reply = await client.call("tools/call", { name: calls.tool, arguments: args });
      const { isError, content } = Schema.decodeUnknownSync(Answer)(reply.result);
      answers.push(isError ? content.map(({ text }) => text).join("") : "done");
    }
    return answers;
  } finally {
    await server.stop();
    rmSync(prepared.folder, { recursive: true, force: true });
  }
}

const said = (message: string) => JSON.stringify({ message });
// What the MCP server says for a defect, which keeps the error from the agent.
const DIED = "Tool execution failed due to an internal server error.";

/** Plants a link where the tool would write `file`. */
const linkAt =
  (file: string) =>
  async ({ folder, application }: Prepared) => {
    const dir = await store(folder, applicationFolder(application));
    assert.ok(dir !== null);
    symlinkSync(join(folder, "elsewhere.json"), resolve(folder, dir, file));
  };
const ended = ({ folder, run }: Prepared) => store(folder, endRun(run, "ended"));

const TOOLS = [
  {
    tool: "ac_pack_prepare",
    kind: "board_only",
    other: "email",
    file: "pack.json",
    saved: "An application pack is already saved for this role.",
    route: "This application is routed as email, not board_only.",
    unapproved: "Approve the tailored CV before preparing the application pack.",
    unsafe: "Could not verify a safe folder for the application pack.",
  },
  {
    tool: "ac_email_draft",
    kind: "email",
    other: "board_only",
    file: "email.json",
    saved: "An email draft is already saved for this role.",
    route: "This application is routed as board_only, not email.",
    unapproved: "Approve the tailored CV before drafting the email.",
    unsafe: "Could not verify a safe folder for the email draft.",
  },
] as const;

for (const { tool, kind, other, file, ...words } of TOOLS)
  void test(`${tool} answers each refusal in its words, and a run that ended as a defect`, async () => {
    const once = { kind, tool, times: 1 };
    assert.deepEqual(await answersTo({ ...once, times: 2 }), ["done", said(words.saved)]);
    assert.deepEqual(await answersTo({ ...once, kind: other }), [said(words.route)]);
    assert.deepEqual(await answersTo({ ...once, approved: false }), [said(words.unapproved)]);
    assert.deepEqual(await answersTo({ ...once, before: linkAt(file) }), [said(words.unsafe)]);
    assert.deepEqual(await answersTo({ ...once, before: ended }), [DIED]);
  });

void test("packTurn and emailTurn pass structured JSON data and name their tool", async () => {
  const pack = await packTurn({
    job: JOB,
    cv: "resume.pdf",
    kept: null,
    savedAnswers: [savedIn("Notice period", "4 weeks")],
    ...WROTE_NOTHING,
  });
  assert.match(pack.prompt, /ac_pack_prepare/);
  assert.match(pack.task, /Cedar Loom/);

  const email = emailTurn({
    job: JOB,
    cv: "resume.pdf",
    kept: null,
    ...WROTE_NOTHING,
  });
  assert.match(email.prompt, /ac_email_draft/);
  assert.match(email.task, /careers@cedarloom\.example/);
});

const savedOf = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      savedAnswers: Schema.Array(
        Schema.Struct({ question: Schema.String, answer: Schema.String, language: Schema.String }),
      ),
    }),
  ),
);

void test("packTurn hands on no saved answer whose question asks for a field only the person fills, as one saved before ac_ask_user refused it", async () => {
  const notice = savedIn("Notice period", "4 weeks");
  const { task } = await packTurn({
    job: JOB,
    cv: "resume.pdf",
    kept: null,
    savedAnswers: [
      savedIn("What is your passport number?", "K0000000"),
      notice,
      savedIn("Passport details: Number", "K0000000"),
    ],
    ...WROTE_NOTHING,
  });
  assert.deepEqual(savedOf(task.slice(task.lastIndexOf("\n") + 1)).savedAnswers, [notice]);
});

void test("packTurn reads the saved answers again after its read, and tells only those it read that are still saved as read", async () => {
  const passport = savedIn("What is your passport number?", "K0000000");
  const notice = savedIn("Notice period", "4 weeks");
  const start = savedIn("Earliest start date", "From 1 March");
  let reads = 0;
  const { task } = await packTurn(
    {
      job: JOB,
      cv: "resume.pdf",
      kept: null,
      savedAnswers: [passport, notice, start],
      ...WROTE_NOTHING,
    },
    undefined,
    () => {
      reads += 1;
      // The notice was removed meanwhile, and an answer the reader never read was saved.
      const savedAnswers = [passport, start, savedIn("Visa status", "Citizen")];
      return Promise.resolve({ savedAnswers });
    },
  );
  assert.equal(reads, 1);
  assert.deepEqual(savedOf(task.slice(task.lastIndexOf("\n") + 1)).savedAnswers, [start]);
});

void slowTest(
  "packTurn stopped while its saved questions wait for the reader fails, and the read before them still answers",
  async () => {
    const stop = new AbortController();
    const before = refusalOf({ question: parted("f") });
    const packing = packTurn(
      {
        job: JOB,
        cv: "resume.pdf",
        kept: null,
        savedAnswers: ["a", "b", "c"].map((mark) => savedIn(parted(mark), "Kept the books.")),
        ...WROTE_NOTHING,
      },
      stop.signal,
    );
    stop.abort();
    await assert.rejects(packing);
    assert.equal(await before, undefined);
  },
);

void slowTest(
  "packTurn includes the short answer immediately and all safe answers across budgeted reads",
  async () => {
    const start = savedIn("Earliest start date", "From 1 March");
    const slow = ["p0", "p1", "p2"].map((mark) => savedIn(parted(mark), "Kept the books."));
    const sensitive = {
      question: `${parted("p3")}\nPassport number`,
      answer: "K0000000",
      language: "en",
    };
    const savedAnswers = [...slow, sensitive, start];
    const pack = { job: JOB, cv: "resume.pdf", kept: null, savedAnswers, ...WROTE_NOTHING };
    // Each call can finish one more question, including the longest, sensitive one.
    for (let call = 1; call <= savedAnswers.length; call += 1) {
      const { task } = await packTurn(pack);
      const handed = savedOf(task.slice(task.lastIndexOf("\n") + 1)).savedAnswers;
      assert.ok(handed.some(({ question }) => question === start.question));
      assert.ok(handed.every(({ answer }) => answer !== sensitive.answer));
      if (call === savedAnswers.length) assert.deepEqual(handed, [...slow, start]);
    }
  },
);

// Gap review of 2026-12-13, finding 1: a message after the pack or the draft starts its turn again.
const readKept = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      keptPack: Schema.optionalKey(Schema.Unknown),
      keptDraft: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);
/** The kept pack and draft in the data `task` ends with. */
const keptIn = (task: string) => readKept(task.slice(task.lastIndexOf("\n") + 1));

void test("a pack or email turn after its pack or draft was kept is told it, answers the new messages, and saves none", async () => {
  const told: ToldAfterSite = {
    messages: ["Shorten it."],
    newMessages: ["Shorten it."],
    appLanguage: "en",
    pictures: [],
  };
  const keptPack = { answers: [{ question: "Why us?", answer: "Maps." }], note: "Attach it." };
  const keptDraft = { to: "jobs@cedarloom.example", subject: "Application", body: "Hello." };
  const pack = await packTurn({
    job: JOB,
    cv: "resume.pdf",
    savedAnswers: [],
    kept: keptPack,
    ...told,
  });
  const email = emailTurn({ job: JOB, cv: "resume.pdf", kept: keptDraft, ...told });
  assert.equal(
    pack.task.split("\n")[0],
    "The pack for this job is already kept, as keptPack in the data, and ac_pack_prepare refuses another. Answer the person's new messages about it, then end your turn.",
  );
  assert.equal(
    email.task.split("\n")[0],
    "The email draft for this job is already kept, as keptDraft in the data, and ac_email_draft refuses another. Answer the person's new messages about it, then end your turn.",
  );
  assert.deepEqual(keptIn(pack.task).keptPack, keptPack);
  assert.deepEqual(keptIn(email.task).keptDraft, keptDraft);
  // The standing steps make no save the ask refuses.
  assert.doesNotMatch(pack.prompt, /^3\. Call ac_pack_prepare/m);
  assert.doesNotMatch(email.prompt, /^3\. Call ac_email_draft/m);
});
