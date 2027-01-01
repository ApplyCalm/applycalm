// What the fill turn's tool tests share: a real workspace folder with two applications, the fill
// turn's workspace tools of a run of the second one, and MCP calls as Codex makes them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import type { Entry } from "@applycalm/core/profile";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import type { Playbook } from "../../src/playbooks.ts";
import { fillTools, serveTools, type ToolServer } from "../../src/tools/server.ts";
import { testFolder } from "./test-folder.ts";

/**
 * A test that reads many questions, or long ones, with 120 s, as CI's computers read a question
 * about three times slower than a laptop (the owner, 2026-12-13).
 */
export const slowTest = (name: string, body: () => Promise<void> | void) =>
  test(name, { timeout: 120_000 }, body);

export const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

// Made-up data only (AGENTS.md, rule 8).
export const UNREAD = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress" as const,
};

// Made-up data only (AGENTS.md, rule 8).
export const JOB = {
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  description: "Kestrel Maps draws the delivery maps couriers read on their phones.",
  language: "en",
};
export const FIT = { strengths: ["Five years of map front ends"], gaps: ["No Vue 3"] };
export const ROLE: Entry = {
  type: "role",
  org: "Lumen Atlas",
  title: "Frontend Engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Built the map renderer couriers use in 12 cities"],
  skills: ["TypeScript", "WebGL"],
  useInCvs: true,
  roleId: null,
};
export const BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };

const KESTREL = {
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  location: "Leeds",
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress" as const,
};

/** A made-up playbook of the fill turn's server, matched on Greenhouse's boards. */
export const PLAYBOOK: Playbook = {
  id: "greenhouse",
  sha256: "0".repeat(64),
  name: "Greenhouse",
  version: 1,
  status: "draft",
  url_patterns: ["boards.greenhouse.io/*"],
  tier: "primary",
  requires_login: false,
  form_shape: "single_page",
  allowed_buttons: ["Apply for this job"],
  submit_request_patterns: [],
  posting_closed: [],
  guidance: "## Form quirks\n\nChoose the city from the suggestions the location box shows.",
};

export interface FillRun {
  readonly server: ToolServer;
  readonly folder: string;
  /** The first application, which has no run. */
  readonly other: number;
  readonly application: number;
  readonly run: number;
  /** How many times the server told the run it handed the tab over. */
  readonly handed: () => number;
  /** How many times the server told the run it asked the person a question. */
  readonly asked: () => number;
}

/** A workspace with two applications in English, and the fill turn's tools of a run of the second one. */
export async function withRun(name: string, body: (run: FillRun) => Promise<void>) {
  const folder = testFolder(name);
  const [other, application, run] = await store(
    folder,
    Effect.gen(function* () {
      const first = yield* addApplication(KESTREL);
      const second = yield* addApplication(KESTREL);
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE applications SET language = 'en'`;
      const started = yield* startRun(second, "codex");
      return [first, second, started] as const;
    }),
  );
  const told = { handedOver: 0, asked: 0 };
  const server = await serveTools(
    fillTools(
      { folder, application, run },
      {
        handedOver: () => {
          told.handedOver += 1;
        },
        asked: () => {
          told.asked += 1;
        },
      },
      [PLAYBOOK],
    ),
  );
  try {
    const counts = { handed: () => told.handedOver, asked: () => told.asked };
    await body({ server, folder, other, application, run, ...counts });
  } finally {
    await server.stop();
  }
}

const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
  content: Schema.Array(
    Schema.Struct({ type: Schema.String, text: Schema.optionalKey(Schema.String) }),
  ),
});
const ToolList = Schema.Struct({
  tools: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.String })),
});

/** The tool's answer, or undefined when its input broke the schema and MCP refused it. */
export async function call(server: ToolServer, name: string, args: object) {
  const reply = await (await connect(server)).call("tools/call", { name, arguments: args });
  return reply.result === undefined
    ? undefined
    : Schema.decodeUnknownSync(CallResult)(reply.result);
}

async function listed(server: ToolServer) {
  const reply = await (await connect(server)).call("tools/list", {});
  return Schema.decodeUnknownSync(ToolList)(reply.result).tools;
}

/** The names of the server's tools, in the order it lists them. */
export const toolNames = async (server: ToolServer) =>
  (await listed(server)).map((tool) => tool.name);

/** The words the agent reads for tool `name`. */
export const wordsOf = async (server: ToolServer, name: string) =>
  (await listed(server)).find((tool) => tool.name === name)?.description ?? "";

export const statuses = async (folder: string) =>
  (await store(folder, listApplications)).map((row) => row.status);
export const kinds = async (folder: string, application: number) =>
  (await store(folder, runsOf(application))).flatMap((run) =>
    run.events.map((event) => event.kind),
  );

export const Found = Schema.Struct({
  answers: Schema.Array(
    Schema.Struct({
      id: Schema.Int,
      question: Schema.String,
      answer: Schema.String,
      language: Schema.String,
    }),
  ),
});

const saveOne = (other: number, question: string, answer: string) =>
  Effect.gen(function* () {
    const run = yield* startRun(other, "codex");
    const number = yield* askQuestion(run, { question });
    yield* endRun(run, "ended");
    yield* answerQuestion(other, { number, text: answer, save: true });
  });

/** Saves `answer` to `question`, as the person does on a card of the first application. */
export function saved(folder: string, other: number, question: string, answer: string) {
  return store(folder, saveOne(other, question, answer));
}

/** Saves several answers in one database connection, each as its own ended run. */
export function saveMany(
  folder: string,
  other: number,
  entries: readonly (readonly [question: string, answer: string])[],
) {
  return store(
    folder,
    Effect.forEach(entries, ([question, answer]) => saveOne(other, question, answer)),
  );
}

/** The questions of the answers ac_qa_lookup finds for `question`, and their answers. */
export async function looked(server: ToolServer, question: string) {
  const result = await call(server, "ac_qa_lookup", { question });
  assert.equal(result?.isError, false);
  return Schema.decodeUnknownSync(Found)(result?.structuredContent).answers.map(
    ({ question: asked, answer }) => [asked, answer],
  );
}
