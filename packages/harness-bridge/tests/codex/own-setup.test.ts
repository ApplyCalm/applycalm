// Codex own-setup override (ARCHITECTURE §3.3): when the user explicitly opts out of the lockdown,
// ApplyCalm keeps telemetry off, keeps the isolated run folder, provider/server checks, and
// ApplyCalm's MCP server, while leaving the user's own tools, skills, MCP servers, and base prompt
// intact.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import {
  launchArguments,
  lockedThreadStart,
  ownSetupLaunchArguments,
  ownSetupThreadStart,
  ProviderNotConfirmed,
  ServerNameTaken,
} from "../../src/codex/lockdown.ts";
import { ConfigUnread } from "../../src/codex/provider.ts";
import { startOwnSetupThread, type ThreadRequest } from "../../src/codex/session.ts";
import { type Asked, stubClient } from "./stub-client.ts";

const SERVER = {
  url: "http://127.0.0.1:43123/mcp",
  authorization: "Bearer test-token",
  toolTimeoutSec: 120,
};

const SETUP = {
  servers: ["github", "postgres"],
  skills: ["my-skill"],
  metadata: [],
  tables: {},
  provider: { name: null, address: null },
};

const REQUEST: ThreadRequest = {
  cwd: "/tmp/run-1",
  model: "gpt-5.4-mini",
  prompt: "ApplyCalm task brief",
  compactPrompt: "Keep summary",
  server: SERVER,
};

void test("ownSetupLaunchArguments keeps telemetry off without catalog or plugin lockdown", () => {
  const locked = launchArguments("/tmp/catalog.json");
  assert.ok(locked.some((arg) => arg.includes("model_catalog_json")));
  assert.ok(locked.some((arg) => arg.includes("features.plugins=false")));

  const own = ownSetupLaunchArguments();
  assert.equal(own[0], "app-server");
  assert.ok(!own.some((arg) => arg.includes("model_catalog_json")));
  assert.ok(!own.some((arg) => arg.includes("features.plugins")));
  assert.ok(own.some((arg) => arg.includes("analytics.enabled=false")));
  assert.ok(own.some((arg) => arg.includes('otel.exporter="none"')));
});

void test("ownSetupThreadStart keeps isolated cwd and ApplyCalm MCP server without disabling user setup", () => {
  const locked = lockedThreadStart({ ...REQUEST, setup: SETUP });
  assert.equal(locked.sandbox, "read-only");
  assert.deepEqual(locked.config["mcp_servers"], {
    github: { enabled: false },
    postgres: { enabled: false },
    applycalm: {
      url: SERVER.url,
      http_headers: { Authorization: SERVER.authorization },
      tool_timeout_sec: SERVER.toolTimeoutSec,
      omit_tools_from: ["code_mode", "deferred"],
    },
  });
  assert.equal(locked.baseInstructions, "ApplyCalm task brief");

  const own = ownSetupThreadStart(REQUEST);
  assert.equal(own.cwd, "/tmp/run-1");
  assert.equal(own.model, "gpt-5.4-mini");
  assert.equal(own.ephemeral, true);
  assert.equal(own.developerInstructions, "ApplyCalm task brief");
  assert.equal("baseInstructions" in own, false);
  assert.equal("sandbox" in own, false);
  assert.equal("approvalPolicy" in own, false);
  assert.deepEqual(own.config, {
    compact_prompt: "Keep summary",
    "mcp_servers.applycalm": {
      url: SERVER.url,
      http_headers: { Authorization: SERVER.authorization },
      tool_timeout_sec: SERVER.toolTimeoutSec,
      omit_tools_from: ["code_mode", "deferred"],
    },
  });
});

void test("startOwnSetupThread enforces provider confirmation and server name checks before thread/start", async () => {
  const unconfirmedCalls: Asked[] = [];
  const providerErr = await Effect.runPromise(
    Effect.flip(
      startOwnSetupThread(
        stubClient({ openai_base_url: "https://proxy.example/v1" }, unconfirmedCalls),
        REQUEST,
      ),
    ),
  );
  assert.equal(providerErr instanceof ProviderNotConfirmed, true);
  assert.equal(
    unconfirmedCalls.some((call) => call.method === "thread/start"),
    false,
  );

  // A setting ApplyCalm cannot read says nothing of where the runs go.
  const unreadCalls: Asked[] = [];
  const unread = await Effect.runPromise(
    Effect.flip(startOwnSetupThread(stubClient({ model_providers: "x" }, unreadCalls), REQUEST)),
  );
  assert.ok(unread instanceof ConfigUnread, String(unread));
  assert.equal(
    unreadCalls.some((call) => call.method === "thread/start"),
    false,
  );

  const takenCalls: Asked[] = [];
  const serverErr = await Effect.runPromise(
    Effect.flip(
      startOwnSetupThread(stubClient({ mcp_servers: { applycalm: {} } }, takenCalls), REQUEST),
    ),
  );
  assert.equal(serverErr instanceof ServerNameTaken, true);
  assert.equal(
    takenCalls.some((call) => call.method === "thread/start"),
    false,
  );

  const okCalls: Asked[] = [];
  const threadId = await Effect.runPromise(
    startOwnSetupThread(stubClient({ mcp_servers: { github: {} } }, okCalls), REQUEST),
  );
  assert.equal(threadId, "own-thread-1");
  assert.deepEqual(
    okCalls.map((call) => call.method),
    ["initialize", "config/read", "account/read", "thread/start"],
  );
});
