// Helper agent MCP tools (ac_send_to_user, ac_delegate, ac_task_status) and read-only helper
// tool server scope (ARCHITECTURE §3.6-3.7).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication } from "@applycalm/core/applications";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import {
  type DelegateInput,
  type HelperRunner,
  helperTools,
  MAX_USER_NOTES_PER_RUN,
  startHelperSessionTools,
} from "../../src/tools/helpers.ts";
import { serveTools, type ToolServer } from "../../src/tools/server.ts";
import { statusWithout } from "./mcp.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });
const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
});

async function callTool(server: ToolServer, name: string, args: unknown) {
  const client = await connect(server);
  const reply = await client.call("tools/call", { name, arguments: args });
  return Schema.decodeUnknownSync(CallResult)(reply.result);
}

async function withHelperServer(
  body: (ctx: {
    server: ToolServer;
    folder: string;
    application: number;
    run: number;
    delegated: DelegateInput[];
    notified: () => number;
  }) => Promise<void>,
) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "helper-tools-"));
  const application = await store(
    folder,
    addApplication({
      company: "Harbor Grid",
      roleTitle: "Staff UI Engineer",
      location: null,
      sourceUrl: "https://jobs.example.com/harbor-grid/staff-ui",
      status: "in_progress",
    }),
  );
  const run = await store(folder, startRun(application, "codex"));
  const delegated: DelegateInput[] = [];
  const runner: HelperRunner = {
    delegate: async (input) => {
      delegated.push(input);
      if (input.harness === "claude") return { ok: true, taskId: 78, status: "waitingForPerson" };
      if (input.harness !== undefined && input.harness !== "codex") {
        return { ok: false, message: `Harness ${input.harness} is not configured.` };
      }
      return { ok: true, taskId: 77, status: "working" };
    },
    status: async (taskId) =>
      taskId === 77
        ? { ok: true, taskId: 77, status: "ended", result: "Looks accurate." }
        : { ok: false, message: "No helper task with that id belongs to this run." },
  };
  let count = 0;
  const server = await serveTools(
    helperTools({ folder, application, run }, runner, () => {
      count += 1;
    }),
  );
  try {
    await body({ server, folder, application, run, delegated, notified: () => count });
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("startHelperSessionTools exposes only read-only profile tools and refuses unauthenticated requests", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "helper-ro-"));
  const server = await startHelperSessionTools(folder);
  try {
    assert.equal(await statusWithout(server, ""), 401);
    const client = await connect(server);
    const listed = await client.call("tools/list", {});
    const names = Schema.decodeUnknownSync(ToolList)(listed.result)
      .tools.map((tool) => tool.name)
      .toSorted();
    assert.deepEqual(names, ["ac_experience_search", "ac_profile_get"]);
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("ac_send_to_user records agent text, notifies UI, and refuses ended runs", () =>
  withHelperServer(async ({ server, folder, application, run, notified }) => {
    const sent = await callTool(server, "ac_send_to_user", {
      message: "Draft cover note ready for your review.",
    });
    assert.equal(sent.isError, false);
    assert.ok(notified() >= 1);
    const savedRuns = await store(folder, runsOf(application));
    assert.ok(
      savedRuns[0]?.events.some(
        (event) => event.kind === "agent" && event.text.includes("Draft cover note"),
      ),
    );

    await store(folder, endRun(run, "ended"));
    const afterEnd = await callTool(server, "ac_send_to_user", { message: "Too late." });
    assert.equal(afterEnd.isError, true);
  }));

void test("ac_send_to_user refuses notes past MAX_USER_NOTES_PER_RUN", () =>
  withHelperServer(async ({ server }) => {
    for (let i = 0; i < MAX_USER_NOTES_PER_RUN; i++) {
      const ok = await callTool(server, "ac_send_to_user", { message: `Note ${i}` });
      assert.equal(ok.isError, false);
    }
    const over = await callTool(server, "ac_send_to_user", { message: "One too many" });
    assert.equal(over.isError, true);
  }));

void test("ac_delegate and ac_task_status enforce schemas, runner replies, and parent scope", () =>
  withHelperServer(async ({ server, delegated }) => {
    const delOk = await callTool(server, "ac_delegate", {
      task: "Double-check CV gaps.",
      harness: "codex",
      model: "gpt-5.4-mini",
    });
    assert.equal(delOk.isError, false);
    assert.deepEqual(delOk.structuredContent, { taskId: 77, status: "working" });
    assert.equal(delegated.length, 1);

    // A provider the person has not agreed to yet starts nothing, and the agent hears so.
    const asked = { task: "Compare the roles.", harness: "claude", model: "opus", effort: "high" };
    const waits = await callTool(server, "ac_delegate", asked);
    assert.deepEqual(waits.structuredContent, { taskId: 78, status: "waitingForPerson" });
    assert.deepEqual(delegated.at(-1), asked);

    const delBad = await callTool(server, "ac_delegate", {
      task: "Check with unknown harness",
      harness: "unknown-ai",
    });
    assert.equal(delBad.isError, true);

    const statusOk = await callTool(server, "ac_task_status", { taskId: 77 });
    assert.equal(statusOk.isError, false);
    assert.deepEqual(statusOk.structuredContent, {
      taskId: 77,
      status: "ended",
      result: "Looks accurate.",
    });

    const statusMissing = await callTool(server, "ac_task_status", { taskId: 999 });
    assert.equal(statusMissing.isError, true);
  }));
