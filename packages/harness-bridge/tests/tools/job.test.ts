// ac_job_record over MCP, as Codex calls it, on a real workspace folder (ARCHITECTURE §3.6). The
// server is one application's, so the record goes to that application and no other.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import { serveTools, type ToolServer, workspaceTools } from "../../src/tools/server.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

// Made-up data only (AGENTS.md, rule 8). The person pasted a link, so the job is not read yet.
const UNREAD = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress" as const,
};
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "# Support Engineer\n\nAnswer questions from community gardeners.",
  fit: { strengths: ["Two years of support by email and chat"], gaps: ["No SQL at work yet"] },
};

/** A workspace with two applications, and the tool server of a run of the second one. */
async function withServer(
  body: (server: ToolServer, folder: string, id: number, run: number) => Promise<void>,
) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "job-"));
  await store(folder, addApplication(UNREAD));
  const id = await store(folder, addApplication(UNREAD));
  const run = await store(folder, startRun(id, "codex"));
  const server = await serveTools(workspaceTools({ folder, application: id, run }));
  try {
    await body(server, folder, id, run);
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
});

async function record(server: ToolServer, args: object) {
  const reply = await (
    await connect(server)
  ).call("tools/call", { name: "ac_job_record", arguments: args });
  return reply.result === undefined
    ? undefined
    : Schema.decodeUnknownSync(CallResult)(reply.result);
}

const jobs = async (folder: string) =>
  (await store(folder, listApplications)).map((row) => [row.company, row.roleTitle]);

void test("ac_job_record keeps the job for the run's application, and no other", () =>
  withServer(async (server, folder, id) => {
    const result = await record(server, JOB);
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { saved: true });
    // The list shows the application changed last first: the run's, then the other.
    assert.deepEqual(await jobs(folder), [
      ["Orchard Lane", "Support Engineer"],
      [null, null],
    ]);
    const [dir] = readdirSync(join(folder, "applications"));
    assert.match(readFileSync(join(folder, "applications", dir ?? "", "job.md"), "utf8"), /Answer/);
    // The run's feed shows that the agent read the job.
    const [run] = await store(folder, runsOf(id));
    assert.deepEqual(
      run?.events.map((event) => (event.kind === "step" ? event.step : event.kind)),
      ["readJob"],
    );
  }));

void test("a record that arrives after its run ended is refused and kept nowhere", () =>
  withServer(async (server, folder, id, run) => {
    await store(folder, endRun(run, "ended", { kind: "ended", reason: "byPerson" }));
    const result = await record(server, JOB);
    assert.equal(result?.isError, true);
    assert.deepEqual(await jobs(folder), [
      [null, null],
      [null, null],
    ]);
    assert.equal(existsSync(join(folder, "applications")), false);
    const [kept] = await store(folder, runsOf(id));
    assert.deepEqual(
      kept?.events.map((event) => event.kind),
      ["ended"],
    );
  }));

void test("a record with no company, or with a thirteenth strength, is refused and kept nowhere", () =>
  withServer(async (server, folder) => {
    const strengths = Array.from({ length: 13 }, (_, index) => `Strength ${index + 1}`);
    for (const wrong of [
      { ...JOB, company: "" },
      { ...JOB, fit: { strengths, gaps: [] } },
      { ...JOB, fit: { strengths: [] } },
    ]) {
      const result = await record(server, wrong);
      assert.ok(result === undefined || result.isError, JSON.stringify(wrong).slice(0, 60));
    }
    assert.deepEqual(await jobs(folder), [
      [null, null],
      [null, null],
    ]);
    assert.equal(existsSync(join(folder, "applications")), false);
  }));
