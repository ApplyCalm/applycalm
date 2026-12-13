// What the fill turn's tool tests share: a real workspace folder with two applications, the fill
// turn's workspace tools of a run of the second one, and MCP calls as Codex makes them.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import type { Playbook } from "../../src/playbooks.ts";
import { fillTools, serveTools, type ToolServer } from "../../src/tools/server.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");

/**
 * A test that reads many questions, or long ones, with 120 s, as CI's computers read a question
 * about three times slower than a laptop (the owner, 2026-12-13).
 */
export const slowTest = (name: string, body: () => Promise<void> | void) =>
  test(name, { timeout: 120_000 }, body);

export const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

// Made-up data only (AGENTS.md, rule 8).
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
  name: "Greenhouse",
  version: 1,
  status: "draft",
  url_patterns: ["boards.greenhouse.io/*"],
  tier: "primary",
  requires_login: false,
  form_shape: "single_page",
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

/** A workspace with two applications, and the fill turn's tools of a run of the second one. */
export async function withRun(name: string, body: (run: FillRun) => Promise<void>) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, `${name}-`));
  const other = await store(folder, addApplication(KESTREL));
  const application = await store(folder, addApplication(KESTREL));
  const run = await store(folder, startRun(application, "codex"));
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
    rmSync(folder, { recursive: true, force: true });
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

/** Saves `answer` to `question`, as the person does on a card of the first application. */
export async function saved(folder: string, other: number, question: string, answer: string) {
  const run = await store(folder, startRun(other, "codex"));
  const number = await store(folder, askQuestion(run, { question }));
  await store(folder, endRun(run, "ended"));
  await store(folder, answerQuestion(other, { number, text: answer, save: true }));
}

/** The questions of the answers ac_qa_lookup finds for `question`, and their answers. */
export async function looked(server: ToolServer, question: string) {
  const result = await call(server, "ac_qa_lookup", { question });
  assert.equal(result?.isError, false);
  return Schema.decodeUnknownSync(Found)(result?.structuredContent).answers.map(
    ({ question: asked, answer }) => [asked, answer],
  );
}
