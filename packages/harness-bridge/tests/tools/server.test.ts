// Tool server scopes over MCP, as Codex calls them (ARCHITECTURE §3.6, Next 46).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { addEntry, type Entry } from "@applycalm/core/profile";
import { proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import { startFitTools, type ToolServer } from "../../src/tools/server.ts";
import { statusWithout } from "./mcp.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

// Made-up data only (AGENTS.md, rule 8).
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
const BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };

const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });
const CallResult = Schema.Struct({ isError: Schema.Boolean });

interface FitRun {
  readonly server: ToolServer;
  readonly folder: string;
  readonly application: number;
  readonly cv: number;
  readonly answered: number[];
}

async function withFitRun(body: (run: FitRun) => Promise<void>) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "fit-server-"));
  const application = await store(folder, addApplication(UNREAD));
  const role = await store(folder, addEntry(ROLE));
  const cv = await store(
    folder,
    addCv({
      name: "Maps",
      language: "en",
      title: "Frontend engineer",
      summary: "Frontend engineer who draws maps.",
      entryIds: [role],
      template: "clean-classic",
    }),
  );
  const run = await store(folder, startRun(application, "codex"));
  await store(folder, recordJob(folder, application, JOB));
  await store(folder, proposeRoute(run, BOARD));
  const answered: number[] = [];
  const server = await startFitTools({ folder, run }, () => answered.push(1));
  try {
    await body({ server, folder, application, cv, answered });
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("startFitTools exposes only the profile and CV tools, and refuses unauthenticated requests", () =>
  withFitRun(async ({ server }) => {
    assert.equal(await statusWithout(server, ""), 401);
    assert.equal(await statusWithout(server, "Bearer wrong"), 401);
    const reply = await (await connect(server)).call("tools/list", {});
    const names = Schema.decodeUnknownSync(ToolList)(reply.result)
      .tools.map((tool) => tool.name)
      .toSorted();
    assert.deepEqual(names, [
      "ac_experience_search",
      "ac_profile_get",
      "ac_resume_list",
      "ac_resume_propose",
    ]);
  }));

void test("startFitTools rejects browser, job and route calls while answering CV calls and notifying", () =>
  withFitRun(async ({ server, folder, application, cv, answered }) => {
    const client = await connect(server);
    for (const forbidden of [
      { name: "ac_browser_act", arguments: { action: { kind: "type", ref: "e1", text: "hi" } } },
      { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
      { name: "ac_job_record", arguments: JOB },
      { name: "ac_route_propose", arguments: BOARD },
    ]) {
      const reply = await client.call("tools/call", forbidden);
      assert.notEqual(reply.error, undefined, `${forbidden.name} should fail as unregistered`);
      assert.equal(reply.result, undefined, `${forbidden.name} should return no tool result`);
    }
    const before = answered.length;
    const reply = await client.call("tools/call", {
      name: "ac_resume_propose",
      arguments: { cv, reasons: ["Leads with map rendering."] },
    });
    assert.equal(reply.error, undefined);
    assert.equal(Schema.decodeUnknownSync(CallResult)(reply.result).isError, false);
    assert.ok(answered.length > before);
    const events = (await store(folder, runsOf(application))).flatMap((one) =>
      one.events.map((event) => event.kind),
    );
    assert.deepEqual(events, ["agent", "fit"]);
  }));
