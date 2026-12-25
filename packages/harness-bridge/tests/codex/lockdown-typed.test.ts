// What the lockdown leaves to a person who typed launch arguments of their own in Settings
// (ARCHITECTURE §3.3). typed.test.ts reads the arguments themselves.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import {
  launchArguments,
  lockedCatalog,
  lockedThreadStart,
  ownSetupLaunchArguments,
  ownSetupThreadStart,
  probeLaunchArguments,
  searchThreadStart,
  taskWith,
} from "../../src/codex/lockdown.ts";

const SERVER = { url: "http://127.0.0.1:1/mcp", authorization: "made-up", toolTimeoutSec: 60 };
const OURS = {
  url: SERVER.url,
  http_headers: { Authorization: SERVER.authorization },
  tool_timeout_sec: SERVER.toolTimeoutSec,
  omit_tools_from: ["code_mode", "deferred"],
};
const THREAD = {
  cwd: "/run",
  model: "made-up-model",
  prompt: "made-up prompt",
  compactPrompt: "made-up compact prompt",
  setup: {
    servers: ["theirs", "typed"],
    skills: ["made-up-skill"],
    metadata: ["team"],
    tables: {},
    provider: { name: null, address: null },
  },
};
const probeStart = (_: undefined, args: readonly string[]) => probeLaunchArguments(args);
const ownSetupStart = (_: undefined, args: readonly string[]) => ownSetupLaunchArguments(args);
const locked = (...args: readonly string[]) =>
  lockedThreadStart({ ...THREAD, server: SERVER, args });
const search = (...args: readonly string[]) => searchThreadStart({ ...THREAD, args });

void test("every start of Codex ends with the person's arguments, as they typed them", () => {
  const typed = ["-c", "features.plugins=true", "--made-up", "x"];
  for (const start of [
    launchArguments("/run/catalog.json", typed),
    probeLaunchArguments(typed),
    ownSetupLaunchArguments(typed),
  ]) {
    assert.equal(start[0], "app-server");
    assert.deepEqual(start.slice(-typed.length), typed);
  }
});

// Codex listens where these say, or prints and ends, and ApplyCalm would wait for its answer.
void test("how ApplyCalm speaks to Codex stays when the person types another way", () => {
  const ways = [
    ["--listen", "ws://127.0.0.1:9000"],
    ["--listen=off"],
    ["--ws-auth", "capability-token", "--ws-token-file=/made-up"],
    ["--print-startup-config"],
    ["--startup-oauth"],
    ["--version"],
    ["--help"],
  ];
  for (const way of ways)
    for (const start of [launchArguments, probeStart, ownSetupStart])
      assert.deepEqual(
        start(undefined, [...way, "--strict-config"]),
        start(undefined, ["--strict-config"]),
        way.join(" "),
      );
});

void test("arguments that touch no setting of the lockdown leave the whole of it", () => {
  for (const args of [[], ["-c", 'model="mine"'], ["--made-up"]]) {
    assert.deepEqual(locked(...args), lockedThreadStart({ ...THREAD, server: SERVER }));
    assert.deepEqual(search(...args), searchThreadStart(THREAD));
  }
});

void test("a tool the person switches on is neither off in the thread nor in the catalog", async () => {
  const args = ["--enable", "shell_tool", "-c", "web_search=live"];
  for (const { config } of [locked(...args), search(...args)]) {
    assert.equal("features.shell_tool" in config, false);
    assert.equal("web_search" in config, false);
    assert.equal(config["features.apps"], false);
  }
  const bundled = { models: [{ slug: "made-up-model", shell_type: "local", tool_mode: "x" }] };
  const { models } = await Effect.runPromise(lockedCatalog(bundled, "made-up-model", args));
  assert.deepEqual(models, [
    {
      slug: "made-up-model",
      shell_type: "local",
      tool_mode: null,
      multi_agent_version: null,
      experimental_supported_tools: [],
      supports_search_tool: false,
    },
  ]);
});

void test("the person's own sandbox and approvals stand in for ApplyCalm's", () => {
  const start = locked("-c", "sandbox_mode=danger-full-access", "-c", "approval_policy=on-request");
  assert.equal("sandbox" in start, false);
  assert.equal("approvalPolicy" in start, false);
  assert.equal(start.approvalsReviewer, "user");
  assert.equal("approvalsReviewer" in locked("-c", "approvals_reviewer=x"), false);
  assert.equal("sandbox" in locked("-c", "permissions.mine.a=1"), false);
});

// Without ApplyCalm's own tool server no turn runs, so it stays whatever is typed.
void test("a server the person types stays on, the rest stay off and ApplyCalm's is there", () => {
  const args = ["-c", 'mcp_servers.typed.command="made-up"'];
  const { config } = locked(...args);
  assert.equal("mcp_servers" in config, false);
  assert.deepEqual(
    Object.entries(config).filter(([key]) => key.startsWith("mcp_servers.")),
    [
      ["mcp_servers.theirs", { enabled: false }],
      ["mcp_servers.applycalm", OURS],
    ],
  );
  const { config: searched } = search(...args);
  assert.deepEqual(
    Object.keys(searched).filter((key) => key.startsWith("mcp_servers")),
    ["mcp_servers.theirs"],
  );
});

// Codex reads a dot in a setting's name as a step into a table, so these go in a whole table, which
// takes the place of the person's own.
void test("a name with a dot is switched off beside what the person types, in every table", () => {
  const typed = { command: "made-up", env: { SAMPLE: "1" } };
  const setup = {
    ...THREAD.setup,
    servers: ["the.irs", "theirs", "typed"],
    metadata: ["team.name", "typed"],
    tables: {
      mcp_servers: { "the.irs": { url: "x" }, theirs: { url: "y" }, typed },
      responses_api_metadata: { "team.name": "Orchard", typed: "mine" },
    },
  };
  const args = [
    "-c",
    'mcp_servers.typed.command="made-up"',
    "-c",
    "responses_api_metadata.typed=mine",
  ];
  const { config } = lockedThreadStart({ ...THREAD, setup, server: SERVER, args });
  assert.deepEqual(config["mcp_servers"], {
    typed,
    "the.irs": { enabled: false },
    theirs: { enabled: false },
    applycalm: OURS,
  });
  assert.deepEqual(config["responses_api_metadata"], { typed: "mine", "team.name": "" });
  const { config: searched } = searchThreadStart({ ...THREAD, setup, args });
  assert.deepEqual(searched["mcp_servers"], {
    typed,
    "the.irs": { enabled: false },
    theirs: { enabled: false },
  });
});

void test("ApplyCalm's prompt goes where the person's arguments leave a place for it", () => {
  const base = "-cmodel_instructions_file=/mine.md";
  const developer = "-cdeveloper_instructions=mine";
  const prompts = (...args: readonly string[]) => {
    const { baseInstructions, developerInstructions } = locked(...args);
    return { baseInstructions, developerInstructions, task: taskWith(TURN, { args }) };
  };
  const TURN = { prompt: THREAD.prompt, task: "made-up task" };
  const none = undefined;
  assert.deepEqual(prompts(), {
    baseInstructions: THREAD.prompt,
    developerInstructions: "",
    task: TURN.task,
  });
  assert.deepEqual(prompts(base), {
    baseInstructions: none,
    developerInstructions: THREAD.prompt,
    task: TURN.task,
  });
  assert.deepEqual(prompts(developer), {
    baseInstructions: THREAD.prompt,
    developerInstructions: none,
    task: TURN.task,
  });
  assert.deepEqual(prompts(base, developer), {
    baseInstructions: none,
    developerInstructions: none,
    task: `${THREAD.prompt}\n\n${TURN.task}`,
  });
  const own = ownSetupThreadStart({ ...THREAD, server: SERVER, args: [developer] });
  assert.equal("developerInstructions" in own, false);
  assert.equal(
    taskWith(TURN, { args: [developer], ownSetup: true }),
    `${THREAD.prompt}\n\n${TURN.task}`,
  );
});
