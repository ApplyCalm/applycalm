// ac_resume_list and ac_resume_propose over MCP, as Codex calls them, on a real workspace folder
// (ARCHITECTURE §3.6 and §7, step 2). The server is one run's, so a proposal is that run's.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, listApplications, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { skipFit } from "@applycalm/core/fit";
import { addEntry, type Entry, updateEntry } from "@applycalm/core/profile";
import { answerSite, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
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
const BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };
const FORM = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
const ON_SITE = { kind: "employer_site" as const, url: FORM, evidence: "Its careers page." };

interface Run {
  readonly server: ToolServer;
  readonly folder: string;
  readonly application: number;
  readonly other: number;
  /** A CV that shows the job, then an entry the person keeps out of CVs. */
  readonly cv: number;
  readonly role: number;
  readonly run: number;
}

/** A workspace with two applications, a CV, and the tool server of a run of the second one. */
async function withRun(body: (run: Run) => Promise<void>) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "resume-"));
  const other = await store(folder, addApplication(UNREAD));
  const application = await store(folder, addApplication(UNREAD));
  const role = await store(folder, addEntry(ROLE));
  const night = await store(folder, addEntry({ ...KEPT_OUT, useInCvs: true }));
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
  // No CV may be saved with an entry kept out of CVs, so the entry is kept out after its CV is
  // saved, as `updateEntry` alone still lets a caller do. The readers leave such an entry out.
  await store(folder, updateEntry(night, KEPT_OUT));
  const run = await store(folder, startRun(application, "codex"));
  const server = await serveTools(workspaceTools({ folder, application, run }));
  try {
    await body({ server, folder, application, other, cv, role, run });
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
  withRun(async ({ server, folder, application, other, cv, run }) => {
    await store(folder, recordJob(folder, application, JOB));
    await store(folder, proposeRoute(run, BOARD));
    const result = await call(server, "ac_resume_propose", { cv, reasons: REASONS });
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { asked: true });
    assert.deepEqual(await eventsOf(folder, application), ["agent", "fit"]);
    assert.deepEqual(await statuses(folder), [
      [application, "needs_you"],
      [other, "in_progress"],
    ]);
  }));

void test("a proposal before the route, or before the person's yes on its site, says why", () =>
  withRun(async ({ server, folder, application, cv, run }) => {
    await store(folder, recordJob(folder, application, JOB));
    const proposal = { cv, reasons: REASONS };
    const unrouted = await call(server, "ac_resume_propose", proposal);
    assert.equal(unrouted?.isError, true);
    assert.match(unrouted?.content[0]?.text ?? "", /ac_route_propose/);
    await store(folder, proposeRoute(run, ON_SITE));
    const unconfirmed = await call(server, "ac_resume_propose", proposal);
    assert.equal(unconfirmed?.isError, true);
    assert.match(unconfirmed?.content[0]?.text ?? "", /ac_site_confirm/);
    await call(server, "ac_site_confirm", { domain: new URL(FORM).hostname });
    const asked = await call(server, "ac_resume_propose", proposal);
    assert.match(asked?.content[0]?.text ?? "", /End your turn/);
    const domain = new URL(FORM).hostname;
    await store(folder, answerSite(application, { domain, confirmed: true }));
    assert.equal((await call(server, "ac_resume_propose", proposal))?.isError, false);
  }));

void test("a proposal before the job, of another CV, or while a card waits says why", () =>
  withRun(async ({ server, folder, application, cv, run }) => {
    const early = await call(server, "ac_resume_propose", { cv, reasons: REASONS });
    assert.equal(early?.isError, true);
    assert.match(early?.content[0]?.text ?? "", /ac_job_record/);
    await store(folder, recordJob(folder, application, JOB));
    await store(folder, proposeRoute(run, BOARD));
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
    assert.deepEqual(await eventsOf(folder, application), ["agent", "fit"]);
  }));

void test("a proposal after the person answered the card says so, and the card keeps the answer", () =>
  withRun(async ({ server, folder, application, cv, run }) => {
    await store(folder, recordJob(folder, application, JOB));
    await store(folder, proposeRoute(run, BOARD));
    await call(server, "ac_resume_propose", { cv, reasons: REASONS });
    await store(folder, skipFit(application));
    const late = await call(server, "ac_resume_propose", { cv, reasons: REASONS });
    assert.equal(late?.isError, true);
    assert.match(late?.content[0]?.text ?? "", /already answered.*End your turn/);
    assert.deepEqual(await eventsOf(folder, application), ["agent", "fit", "skip"]);
    const status = (await statuses(folder)).find(([id]) => id === application);
    assert.deepEqual(status, [application, "archived"]);
  }));
