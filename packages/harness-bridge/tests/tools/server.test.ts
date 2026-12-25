// Tool server scopes over MCP, as Codex calls them (ARCHITECTURE §3.6, Next 46).
import assert from "node:assert/strict";
import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { Agent, type IncomingMessage, request } from "node:http";
import { Socket } from "node:net";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { addEntry, type Entry } from "@applycalm/core/profile";
import { proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Layer, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import type { HelperRunner } from "../../src/tools/helpers.ts";
import {
  serveTools,
  startFillTools,
  startFitTools,
  type ToolServer,
  workspaceTools,
} from "../../src/tools/server.ts";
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
  language: "en",
};
const FIT = { strengths: ["Five years of map front ends"], gaps: ["No Vue 3"] };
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
const LongTools = Schema.Struct({
  tools: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      _meta: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
    }),
  ),
});
const CallResult = Schema.Struct({ isError: Schema.Boolean });

interface FitRun {
  readonly server: ToolServer;
  readonly folder: string;
  readonly application: number;
  readonly run: number;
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
    await body({ server, folder, application, run, cv, answered });
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

// The first turn opens pages the person has not confirmed, so it holds nothing of theirs.
// A helper reads the profile and answers the turn that started it, so this turn starts none.
void test("the first turn's workspace tools keep the job, its route and its site, show a note and give the person the tab, and read no profile, no CV and start no helper", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "run-server-"));
  const application = await store(folder, addApplication(UNREAD));
  const run = await store(folder, startRun(application, "codex"));
  const server = await serveTools(workspaceTools({ folder, application, run }));
  try {
    const reply = await (await connect(server)).call("tools/list", {});
    const names = Schema.decodeUnknownSync(ToolList)(reply.result)
      .tools.map((tool) => tool.name)
      .toSorted();
    assert.deepEqual(names, [
      "ac_handoff",
      "ac_job_record",
      "ac_route_propose",
      "ac_send_to_user",
      "ac_site_confirm",
    ]);
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
});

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

const unused = () => Promise.reject(new Error("No page is read in this test."));

// Claude Code saves a longer answer outside the run, where the agent cannot read it.
void test("the tools that read a page, the profile or saved answers ask Claude Code for the whole of it", () =>
  withFitRun(async ({ folder, application, run }) => {
    const browser = { snapshot: unused, navigate: unused, act: unused, handsOver: false };
    const calls = { handedOver: () => undefined, asked: () => undefined };
    const server = await startFillTools({ folder, application, run }, browser, calls, []);
    try {
      const reply = await (await connect(server)).call("tools/list", {});
      const long = Schema.decodeUnknownSync(LongTools)(reply.result)
        .tools.filter(({ _meta }) => _meta?.["anthropic/maxResultSizeChars"] === 500_000)
        .map((tool) => tool.name)
        .toSorted();
      assert.deepEqual(long, [
        "ac_browser_snapshot",
        "ac_experience_search",
        "ac_profile_get",
        "ac_qa_lookup",
      ]);
    } finally {
      await server.stop();
    }
  }));

// The host's runner of helper sessions, which starts none here and knows no task.
const NO_HELPER: HelperRunner = {
  delegate: async () => ({ ok: false, message: "No helper starts in this test." }),
  status: async () => ({ ok: false, message: "No helper task with that id belongs to this run." }),
};

// The fit turn opens no page, so what a helper reads of the profile stays off every page.
void test("startFitTools with a helper runner adds the helper tools, and no note, browser, job or route tool", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "fit-helpers-"));
  const application = await store(folder, addApplication(UNREAD));
  const run = await store(folder, startRun(application, "codex"));
  const server = await startFitTools({ folder, run }, () => undefined, NO_HELPER);
  try {
    const client = await connect(server);
    const reply = await client.call("tools/list", {});
    const names = Schema.decodeUnknownSync(ToolList)(reply.result)
      .tools.map((tool) => tool.name)
      .toSorted();
    assert.deepEqual(names, [
      "ac_delegate",
      "ac_experience_search",
      "ac_profile_get",
      "ac_resume_list",
      "ac_resume_propose",
      "ac_task_status",
    ]);
    const status = await client.call("tools/call", {
      name: "ac_task_status",
      arguments: { taskId: 7 },
    });
    assert.equal(Schema.decodeUnknownSync(CallResult)(status.result).isError, true);
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
});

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
      arguments: { cv, reasons: ["Leads with map rendering."], fit: FIT },
    });
    assert.equal(reply.error, undefined);
    assert.equal(Schema.decodeUnknownSync(CallResult)(reply.result).isError, false);
    assert.ok(answered.length > before);
    const events = (await store(folder, runsOf(application))).flatMap((one) =>
      one.events.map((event) => event.kind),
    );
    assert.deepEqual(events, ["agent", "fit"]);
  }));

void test("a tool server tells of each call by its name and whether it did what was asked, before the answer goes out", () =>
  withFitRun(async ({ server, cv }) => {
    const heard: [string, boolean][] = [];
    server.onCall(async (tool, done) => void heard.push([tool, done]));
    const client = await connect(server);
    const calls = [
      { name: "ac_experience_search", arguments: { query: "maps" } },
      {
        name: "ac_resume_propose",
        arguments: { cv, reasons: ["Leads with map rendering."], fit: FIT },
      },
      // No CV has this number, and the last call leaves out what the tool needs.
      { name: "ac_resume_propose", arguments: { cv: cv + 1, reasons: ["Leads."], fit: FIT } },
      { name: "ac_resume_propose", arguments: {} },
    ];
    const lengths: number[] = [];
    for (const call of calls) {
      await client.call("tools/call", call);
      lengths.push(heard.length);
    }
    assert.deepEqual(heard, [
      ["ac_experience_search", true],
      ["ac_resume_propose", true],
      ["ac_resume_propose", false],
      ["ac_resume_propose", false],
    ]);
    assert.deepEqual(lengths, [1, 2, 3, 4]);
  }));

/** Sends the first message of a harness to `server` over the connection `agent` keeps. */
async function greet(server: ToolServer, agent: Agent) {
  const call = request(server.url, {
    agent,
    method: "POST",
    headers: {
      authorization: server.authorization,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
  });
  const params = {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "made-up", version: "1" },
  };
  call.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params }));
  const [answer]: IncomingMessage[] = await once(call, "response");
  assert.ok(answer);
  const kept = answer.socket;
  const said = (await answer.setEncoding("utf8").toArray()).join("");
  // An error of the protocol comes with a status of 200 too.
  const greeted = answer.statusCode === 200 && said.includes('"serverInfo"');
  return { greeted, again: call.reusedSocket, kept };
}

void test("a call goes through on the connection of the one before, however long the agent took between them, and a stop closes it", async () => {
  const ends = new Set<Socket>();
  const seen = (message: unknown) => {
    if (typeof message !== "object" || message === null || !("socket" in message)) return;
    if (message.socket instanceof Socket) ends.add(message.socket);
  };
  subscribe("http.server.request.start", seen);
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  const server = await serveTools(Layer.empty);
  try {
    const first = await greet(server, agent);
    assert.deepEqual([first.greeted, first.again], [true, false]);
    const [end] = ends;
    assert.ok(end);
    // A limit the server set for a quiet connection passes at once here. None, which is 0, stays.
    end.setTimeout(Math.min(end.timeout ?? 0, 1));
    const passed = performance.now() + 5;
    while (performance.now() < passed);
    const second = await greet(server, agent);
    assert.deepEqual([second.greeted, second.again, ends.size], [true, true, 1]);
    const closed = once(second.kept, "close");
    await server.stop();
    await closed;
  } finally {
    await server.stop();
    agent.destroy();
    unsubscribe("http.server.request.start", seen);
  }
});

void test("a request without the token is refused and its connection closed at once", async () => {
  const server = await serveTools(Layer.empty);
  const agent = new Agent({ keepAlive: true });
  try {
    const call = request(server.url, { agent, method: "POST" }).end();
    const [answer]: IncomingMessage[] = await once(call, "response");
    assert.ok(answer);
    assert.deepEqual([answer.statusCode, answer.headers.connection], [401, "close"]);
    answer.resume();
  } finally {
    await server.stop();
    agent.destroy();
  }
});
