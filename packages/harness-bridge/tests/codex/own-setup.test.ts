// Codex own-setup override (ARCHITECTURE §3.3): when the user explicitly opts out of the lockdown,
// ApplyCalm keeps the isolated run folder, provider/server checks, and ApplyCalm's MCP server,
// while leaving the user's own tools, skills, MCP servers, and base prompt intact.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  launchArguments,
  lockedThreadStart,
  ownSetupLaunchArguments,
  ownSetupThreadStart,
} from "../../src/codex/lockdown.ts";

const SERVER = {
  url: "http://127.0.0.1:43123/mcp",
  authorization: "Bearer test-token",
  toolTimeoutSec: 120,
};

const SETUP = {
  servers: ["github", "postgres"],
  skills: ["my-skill"],
  provider: { name: null, address: null },
};

void test("ownSetupLaunchArguments starts app-server without catalog or plugin lockdown", () => {
  const locked = launchArguments("/tmp/catalog.json");
  assert.ok(locked.some((arg) => arg.includes("model_catalog_json")));
  assert.ok(locked.some((arg) => arg.includes("features.plugins=false")));

  const own = ownSetupLaunchArguments();
  assert.deepEqual(own, ["app-server"]);
});

void test("ownSetupThreadStart keeps isolated cwd and ApplyCalm MCP server without disabling user setup", () => {
  const locked = lockedThreadStart({
    cwd: "/tmp/run-1",
    model: "gpt-5.4-mini",
    prompt: "ApplyCalm task brief",
    compactPrompt: "Keep summary",
    setup: SETUP,
    server: SERVER,
  });
  assert.equal(locked.sandbox, "read-only");
  assert.ok(
    Object.entries(locked.config).some(
      ([key, value]) => key === "mcp_servers.github.enabled" && value === false,
    ),
  );
  assert.equal(locked.baseInstructions, "ApplyCalm task brief");

  const own = ownSetupThreadStart({
    cwd: "/tmp/run-1",
    model: "gpt-5.4-mini",
    prompt: "ApplyCalm task brief",
    compactPrompt: "Keep summary",
    server: SERVER,
  });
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
