// ac_resume_list and ac_resume_propose over MCP, as Codex calls them, on a real workspace folder
// (ARCHITECTURE §3.6 and §7, step 2). The server is one run's, so a proposal is that run's.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, listApplications, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { addEntry, type Entry } from "@applycalm/core/profile";
import { runsOf, startRun } from "@applycalm/core/runs";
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
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress" as const,
};
const JOB = {
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  description: "Kestrel Maps draws the delivery maps couriers read on their phones.",
  fit: { strengths: ["Five years of map front ends"], gaps: ["No Vue 3"] },
};
const ROLE: Entry = {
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
const KEPT_OUT: Entry = { ...ROLE, title: "Night courier", useInCvs: false };
const REASONS = ["It leads with the map renderer, which this job owns", "It is in English"];

interface Run {
  readonly server: ToolServer;
  readonly folder: string;
  readonly application: number;
  readonly other: number;
  /** A CV that shows the job, then an entry the person keeps out of CVs. */
  readonly cv: number;
  readonly role: number;
}

/** A workspace with two applications, a CV, and the tool server of a run of the second one. */
async function withRun(body: (run: Run) => Promise<void>) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "resume-"));
  const other = await store(folder, addApplication(UNREAD));
  const application = await store(folder, addApplication(UNREAD));
  const role = await store(folder, addEntry(ROLE));
  const night = await store(folder, addEntry(KEPT_OUT));
  const cv = await store(
    folder,
    addCv({
      name: "Maps",
      language: "en",
      title: "Frontend engineer",
      summary: "Frontend engineer who draws maps.",
      entryIds: [role, night],
      template: "clean-classic",
    }),
  );
  const run = await store(folder, startRun(application, "codex"));
  const server = await serveTools(workspaceTools({ folder, application, run }));
  try {
    await body({ server, folder, application, other, cv, role });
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

/** The tool's answer, or undefined when its input broke the schema and MCP refused it. */
async function call(server: ToolServer, name: string, args: object) {
  const reply = await (await connect(server)).call("tools/call", { name, arguments: args });
  return reply.result === undefined
    ? undefined
    : Schema.decodeUnknownSync(CallResult)(reply.result);
}

const statuses = async (folder: string) =>
  (await store(folder, listApplications)).map((row) => [row.id, row.status]);
const eventsOf = async (folder: string, application: number) =>
  (await store(folder, runsOf(application))).flatMap((run) =>
    run.events.map((event) => event.kind),
  );

void test("ac_resume_list gives each CV with the entries it may show, and changes nothing", () =>
  withRun(async ({ server, folder, application, cv, role }) => {
    const result = await call(server, "ac_resume_list", {});
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, {
      cvs: [
        {
          id: cv,
          name: "Maps",
          language: "en",
          title: "Frontend engineer",
          summary: "Frontend engineer who draws maps.",
          entryIds: [role],
          lastUsedAt: null,
        },
      ],
    });
    assert.deepEqual(await eventsOf(folder, application), []);
  }));

void test("ac_resume_propose shows the run's application a fit card and answers at once", () =>
  withRun(async ({ server, folder, application, other, cv }) => {
    await store(folder, recordJob(folder, application, JOB));
    const result = await call(server, "ac_resume_propose", { cv, reasons: REASONS });
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { asked: true });
    assert.deepEqual(await eventsOf(folder, application), ["fit"]);
    assert.deepEqual(await statuses(folder), [
      [application, "needs_you"],
      [other, "in_progress"],
    ]);
  }));

void test("a proposal before the job, of another CV, or while a card waits says why", () =>
  withRun(async ({ server, folder, application, cv }) => {
    const early = await call(server, "ac_resume_propose", { cv, reasons: REASONS });
    assert.equal(early?.isError, true);
    assert.match(early?.content[0]?.text ?? "", /ac_job_record/);
    await store(folder, recordJob(folder, application, JOB));
    const unknown = await call(server, "ac_resume_propose", { cv: cv + 100, reasons: REASONS });
    assert.equal(unknown?.isError, true);
    assert.match(unknown?.content[0]?.text ?? "", /ac_resume_list/);
    for (const wrong of [
      { cv, reasons: [] },
      { cv: "Maps", reasons: REASONS },
    ]) {
      const result = await call(server, "ac_resume_propose", wrong);
      assert.ok(result === undefined || result.isError, JSON.stringify(wrong));
    }
    await call(server, "ac_resume_propose", { cv, reasons: REASONS });
    const again = await call(server, "ac_resume_propose", { cv, reasons: REASONS });
    assert.equal(again?.isError, true);
    assert.match(again?.content[0]?.text ?? "", /End your turn/);
    assert.deepEqual(await eventsOf(folder, application), ["fit"]);
  }));
