import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { lockedConfig, openCodeCommand } from "../../src/opencode/lockdown.ts";
import { importTurn } from "../../src/tools/import-task.ts";

await test("the only permitted tools belong to ApplyCalm and use this run's timeout", () => {
  const server = {
    url: "http://127.0.0.1:9090/mcp",
    authorization: randomUUID(),
    toolTimeoutSec: 3900,
  };
  const config = lockedConfig("Only this task", server, "sample/scripted");
  assert.deepEqual(config.agents.applycalm.permissions, [
    { action: "*", resource: "*", effect: "deny" },
    { action: "applycalm_ac_*", resource: "*", effect: "allow" },
  ]);
  assert.equal(config.websearch, false);
  assert.equal(config.agents.title.disabled, true);
  assert.deepEqual(config.mcp.servers.applycalm, {
    type: "remote",
    url: server.url,
    oauth: false,
    codemode: false,
    protocol: "legacy",
    timeout: { execution: 3900000 },
    headers: { Authorization: "{env:APPLYCALM_MCP_AUTH}" },
  });
});

await test("only the header can expand the bearer variable, even when the prompt names it", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "opencode-"));
  try {
    const configDir = join(cwd, "config");
    const server = {
      url: "http://127.0.0.1:9090/mcp",
      authorization: randomUUID(),
      toolTimeoutSec: 30,
    };
    const turn = {
      cwd,
      ...importTurn([]),
      server,
      prompt: "{env:APPLYCALM_MCP_AUTH} {file:example}",
    };
    const command = await openCodeCommand(
      { home: cwd, path: "", program: "opencode", configDir },
      turn,
      "sample/scripted",
    );
    const text = await readFile(join(configDir, "opencode.json"), "utf8");
    assert.ok(!text.includes(server.authorization));
    assert.deepEqual(command.args, ["acp"]);
    assert.equal(command.env.APPLYCALM_MCP_AUTH, server.authorization);
    assert.equal(text.match(/\{env:APPLYCALM_MCP_AUTH\}/gu)?.length, 1);
    assert.ok(!text.includes("{file:"));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("the search has only websearch and no ApplyCalm server, pictures or token", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "search-"));
  try {
    const configDir = join(cwd, "config");
    const turn = {
      cwd,
      prompt: "Find the posting",
      compactPrompt: "Summarize",
      task: "/init",
      found: () => Promise.resolve(),
    };
    const command = await openCodeCommand(
      { home: cwd, path: "", program: "opencode", configDir },
      turn,
      "sample/scripted",
    );
    const text = await readFile(join(configDir, "opencode.json"), "utf8");
    assert.ok(!("APPLYCALM_MCP_AUTH" in command.env));
    assert.doesNotMatch(text, /applycalm_ac_|"mcp"|APPLYCALM_MCP_AUTH/);
    assert.match(text, /"websearch":\{"provider":"tinyfish"\}/);
    assert.match(text, /"action":"websearch","resource":"\*","effect":"allow"/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("what is typed for OpenCode wins, and its folder and token stay ApplyCalm's", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "typed-"));
  try {
    const { launchFor } = await import("../../src/opencode/probe.ts");
    const typed = {
      args: ["--login", "--completions", "zsh", "-v", "--wizard", "--print-logs"],
      variables: {
        OPENCODE_DISABLE_PROJECT_CONFIG: "0",
        OPENCODE_CONFIG_DIR: "/other",
        APPLYCALM_MCP_AUTH: "other",
        SAMPLE: "one two",
      },
    };
    const launch = launchFor({ program: "opencode", home: cwd, path: "", typed }, cwd, "direct");
    const server = {
      url: "http://127.0.0.1:9090/mcp",
      authorization: randomUUID(),
      toolTimeoutSec: 30,
    };
    const turn = { cwd, ...importTurn([]), server };
    const { args, env } = await openCodeCommand(launch, turn, "sample/scripted");
    assert.deepEqual(args, ["acp", "--print-logs"]);
    assert.deepEqual(
      { ...env, PATH: "", HOME: "" },
      {
        XDG_DATA_HOME: join(cwd, ".local", "share"),
        PATH: "",
        HOME: "",
        USERPROFILE: join(cwd, "home"),
        LANG: "en_US.UTF-8",
        OPENCODE_DISABLE_CLAUDE_CODE: "1",
        OPENCODE_DISABLE_AUTOUPDATE: "1",
        OPENCODE_DISABLE_PROJECT_CONFIG: "0",
        SAMPLE: "one two",
        OPENCODE_CONFIG_DIR: join(cwd, "config"),
        APPLYCALM_MCP_AUTH: server.authorization,
      },
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("the direct sign-in uses OpenCode’s data directory but the free catalog never sees it", async () => {
  const { launchFor } = await import("../../src/opencode/probe.ts");
  const setup = { program: "opencode", home: "/example", path: "", dataHome: "/sample/data" };
  assert.equal(launchFor(setup, "run", "direct").dataHome, "/sample/data");
  assert.equal(launchFor(setup, "run", "free").dataHome, undefined);
});

await test("OpenCode managed settings on Windows include its Group Policy key on the system drive", async () => {
  const { windowsPolicy } = await import("../../src/opencode/lockdown.ts");
  const key = "HKEY_LOCAL_MACHINE\\SOFTWARE\\Policies";
  assert.ok(windowsPolicy(key + "\\OpenCode\r\n"));
  assert.ok(!windowsPolicy(key + "\\Other\r\n"));
});
