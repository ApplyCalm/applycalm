// An application at work with the thread tools, and the person's others beside it (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { addApplication } from "@applycalm/core/applications";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { Effect, Schema } from "effect";
import { fitTools, serveTools, type ToolServer } from "../../src/tools/server.ts";
import type {
  Copied,
  CopyAction,
  Proposal,
  Queued,
  ThreadCalls,
  ThreadWork,
} from "../../src/tools/threads.ts";
import { call, store, toolNames } from "./fill-run.ts";
import { testFolder } from "./test-folder.ts";

export const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");

// Made-up data only (AGENTS.md, rule 8).
export const job = (company: string | null, roleTitle: string | null) => ({
  company,
  roleTitle,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel?token=k1",
  status: "in_progress" as const,
});

export const Answers = Schema.Struct({
  notice: Schema.String,
  application: Schema.Struct({ threadId: Schema.Int, company: Schema.NullOr(Schema.String) }),
  answers: Schema.Array(
    Schema.Struct({
      question: Schema.String,
      answer: Schema.String,
      cut: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  leftOut: Schema.Int,
  more: Schema.Int,
});
export const Waited = Schema.Struct({
  notice: Schema.String,
  application: Schema.Struct({
    threadId: Schema.Int,
    company: Schema.NullOr(Schema.String),
    state: Schema.String,
  }),
  work: Schema.String,
  timedOut: Schema.Boolean,
});
export const Rows = Schema.Struct({
  notice: Schema.String,
  applications: Schema.Array(
    Schema.Struct({
      threadId: Schema.Int,
      company: Schema.NullOr(Schema.String),
      role: Schema.NullOr(Schema.String),
      state: Schema.String,
      cut: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  more: Schema.Int,
  unsearched: Schema.optionalKey(Schema.Int),
});

interface Scene {
  readonly server: ToolServer;
  readonly folder: string;
  readonly own: number;
  readonly run: number;
  /** What the person switched, and what happens as the switch is asked about and an answer is told. */
  readonly settings: { on: boolean; asked: () => Promise<void>; told: () => void };
  readonly proposed: unknown[];
  /** What the agent wrote for other applications, and what comes of it. */
  readonly queued: unknown[];
  readonly sending: { came: Queued };
  /** What the agent suggested of copies, and what comes of it. */
  readonly copying: { came: Copied; readonly asked: CopyAction[] };
  /** What a wait finds, and the applications waited for with the time each call gave. */
  readonly waits: { found: () => Promise<ThreadWork>; readonly asked: (readonly number[])[] };
  readonly read: <S extends Schema.Decoder<unknown>>(
    tool: string,
    args: object,
    as: S,
  ) => Promise<S["Type"]>;
  /** The words a refused call gave the agent. */
  readonly refused: (tool: string, args: object) => Promise<string>;
}

const IDLE: ThreadWork = { work: "idle", timedOut: false };

/** An application at work with its thread tools, in a workspace of its own. */
export async function scene(body: (scene: Scene) => Promise<void>, proposal?: Proposal) {
  const folder = testFolder("threads");
  const own = await store(folder, addApplication(job("Lumen Press", "Designer")));
  const run = await store(folder, startRun(own, "codex"));
  const settings = { on: true, asked: async () => {}, told: () => {} };
  const asked: Pick<Scene, "proposed" | "queued" | "sending" | "copying" | "waits"> = {
    proposed: [],
    queued: [],
    sending: { came: { status: "waitsForYes" } },
    copying: { came: { status: "waitsForYes" }, asked: [] },
    waits: { found: async () => IDLE, asked: [] },
  };
  let looks = 0;
  const threads: ThreadCalls = {
    application: own,
    allowed: async () => {
      await settings.asked();
      return settings.on;
    },
    looked: () => {
      settings.told();
      looks += 1;
      return looks === 1;
    },
    propose: async (wanted) => {
      asked.proposed.push(wanted);
      return proposal ?? { status: "waitsForYes" };
    },
    queue: async (message) => {
      asked.queued.push(message);
      return asked.sending.came;
    },
    copy: async (action) => {
      asked.copying.asked.push(action);
      return asked.copying.came;
    },
    wait: async (application, ms) => {
      asked.waits.asked.push([application, ms]);
      return asked.waits.found();
    },
  };
  const server = await serveTools(fitTools({ folder, run, threads }));
  const read: Scene["read"] = async (tool, args, as) => {
    const reply = await call(server, tool, args);
    assert.equal(reply?.isError, false, JSON.stringify(reply));
    return Schema.decodeUnknownSync(as)(reply.structuredContent);
  };
  const refused: Scene["refused"] = async (tool, args) => {
    const reply = await call(server, tool, args);
    assert.equal(reply?.isError, true, JSON.stringify(reply));
    return JSON.stringify(reply);
  };
  try {
    // The server opens the file while it starts. A test that writes before it has could hold it up
    // for 5 s, after which it answers no call.
    await toolNames(server);
    await body({ server, folder, own, run, settings, ...asked, read, refused });
  } finally {
    await server.stop();
  }
}

/** Another application, whose questions the person answered on their cards. */
export const other = (
  folder: string,
  company: string | null,
  answers: readonly (readonly [question: string, answer: string])[] = [],
) =>
  store(
    folder,
    Effect.gen(function* () {
      const id = yield* addApplication(job(company, "Product Designer"));
      const run = yield* startRun(id, "codex");
      for (const [question, text] of answers) {
        const number = yield* askQuestion(run, { question });
        yield* answerQuestion(id, { number, text, save: false });
      }
      yield* endRun(run, "ended");
      return id;
    }),
  );

export const lookEvents = async (folder: string, application: number) =>
  (await store(folder, runsOf(application)))
    .flatMap(({ events }) => events)
    .filter((event) => event.kind === "lookedAt")
    .map(({ how, applications, asksSteps }) => ({ how, applications, asksSteps }));
