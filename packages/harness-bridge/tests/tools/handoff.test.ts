// ac_handoff over MCP, as Codex calls it, on a real workspace folder (ARCHITECTURE §3.6 and §4.3):
// the fill turn's agent gives the tab to the person, and ApplyCalm answers at once. Claude chose
// these while the owner was away (PROGRESS, Questions 14).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import { fillTools, serveTools, type ToolServer } from "../../src/tools/server.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

// Made-up data only (AGENTS.md, rule 8).
const KESTREL = {
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  location: "Leeds",
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress" as const,
};
const READY = {
  reason: "ready_to_submit",
  message: "Every field is filled and your CV is attached. Read the form, then press Submit.",
};

interface Run {
  readonly server: ToolServer;
  readonly folder: string;
  readonly application: number;
  readonly run: number;
  /** How many times the server told the run it handed the tab over. */
  readonly handed: () => number;
}

/** A workspace with two applications, and the fill turn's tools of a run of the second one. */
async function withRun(body: (run: Run) => Promise<void>) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "handoff-"));
  await store(folder, addApplication(KESTREL));
  const application = await store(folder, addApplication(KESTREL));
  const run = await store(folder, startRun(application, "codex"));
  let handed = 0;
  const server = await serveTools(
    fillTools({ folder, application, run }, () => {
      handed += 1;
    }),
  );
  try {
    await body({ server, folder, application, run, handed: () => handed });
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
});
const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });

/** The tool's answer, or undefined when its input broke the schema and MCP refused it. */
async function call(server: ToolServer, name: string, args: object) {
  const reply = await (await connect(server)).call("tools/call", { name, arguments: args });
  return reply.result === undefined
    ? undefined
    : Schema.decodeUnknownSync(CallResult)(reply.result);
}

const statuses = async (folder: string) =>
  (await store(folder, listApplications)).map((row) => row.status);
const kinds = async (folder: string, application: number) =>
  (await store(folder, runsOf(application))).flatMap((run) =>
    run.events.map((event) => event.kind),
  );

void test("the fill turn's workspace tools are the profile's and ac_handoff, and nothing else", () =>
  withRun(async ({ server }) => {
    const reply = await (await connect(server)).call("tools/list", {});
    const names = Schema.decodeUnknownSync(ToolList)(reply.result).tools.map((tool) => tool.name);
    assert.deepEqual(names, ["ac_profile_get", "ac_experience_search", "ac_handoff"]);
  }));

void test("ac_handoff gives the tab to the person, answers at once and makes the application ready", () =>
  withRun(async ({ server, folder, application, handed }) => {
    const result = await call(server, "ac_handoff", READY);
    assert.equal(result?.isError, false);
    // The app learns it at once, while the agent's turn may still be ending.
    assert.equal(handed(), 1);
    assert.deepEqual(result?.structuredContent, { handedOver: true });
    assert.deepEqual(await statuses(folder), ["ready", "in_progress"]);
    const [last] = (await store(folder, runsOf(application))).flatMap((run) => run.events);
    assert.deepEqual(last?.kind === "handoff" ? [last.reason, last.message] : [], [
      READY.reason,
      READY.message,
    ]);
  }));

void test("a handoff for another reason makes the application wait on the person", () =>
  withRun(async ({ server, folder }) => {
    const next = { reason: "button_needs_human", message: "Press Next to see the last questions." };
    assert.equal((await call(server, "ac_handoff", next))?.isError, false);
    assert.deepEqual(await statuses(folder), ["needs_you", "in_progress"]);
  }));

void test("a handoff with a reason outside the list, or no words for the person, is refused", () =>
  withRun(async ({ server, folder, application, handed }) => {
    for (const wrong of [
      { ...READY, reason: "submitted" },
      { ...READY, message: "" },
      { ...READY, message: "x".repeat(1001) },
      { reason: READY.reason },
    ]) {
      const result = await call(server, "ac_handoff", wrong);
      assert.ok(result === undefined || result.isError, JSON.stringify(wrong).slice(0, 80));
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.deepEqual(await statuses(folder), ["in_progress", "in_progress"]);
    assert.equal(handed(), 0);
  }));

void test("a handoff after the run ended keeps nothing", () =>
  withRun(async ({ server, folder, application, run, handed }) => {
    await store(folder, endRun(run, "ended", { kind: "ended", reason: "byPerson" }));
    const late = await call(server, "ac_handoff", READY);
    assert.ok(late === undefined || late.isError);
    assert.deepEqual(await kinds(folder, application), ["ended"]);
    assert.deepEqual(await statuses(folder), ["in_progress", "in_progress"]);
    assert.equal(handed(), 0);
  }));
