// Grok Build with the person's own setup (ARCHITECTURE §3.3, "User override"): it starts with their
// settings and without the lockdown, asks them before it acts, and leaves nothing in their folder.
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { Effect, Fiber } from "effect";
import type { Typed } from "../../src/typed.ts";
import { saying, sent, started } from "./own-start.ts";
import { withTool } from "./tool.ts";

const START = ["--permission-mode", "default", "--trust", "agent", "--no-leader", "stdio"];
const RULES = '[permission]\nask = ["Bash", "Edit", "MCPTool", "WebFetch"]\n';

void test("Grok Build gets the person's settings, rules and skills, and no grant of theirs", () =>
  withTool(
    "grok",
    async (tool) => {
      const theirs = join(tool.home, ".grok");
      const put = (path: string) => {
        mkdirSync(dirname(join(theirs, path)), { recursive: true });
        writeFileSync(join(theirs, path), "sample");
      };
      const lent = [
        "AGENTS.md",
        "skills/letters/SKILL.md",
        "agents/helper.md",
        "hooks/bin/check.sh",
      ];
      const copied = ["config.toml", "bundled/skills/a/SKILL.md"];
      const kept = ["sessions/a/permission.toml", "memory/a.md", "trusted_folders.toml", "logs/a"];
      for (const path of ["auth.json", ...lent, ...copied, ...kept]) put(path);
      assert.equal(await tool.run("two"), "completed");
      assert.deepEqual(tool.said, ["Filled"]);

      const own = join(tool.cwd, "grok");
      for (const path of [...lent, ...copied])
        assert.equal(readFileSync(join(own, path), "utf8"), "sample", path);
      // With a sandbox in the settings Grok takes no link here.
      assert.ok(!lstatSync(join(own, "hooks")).isSymbolicLink());
      // Grok writes to these, which would change the person's through a link.
      for (const path of copied) {
        writeFileSync(join(own, path), "changed");
        assert.equal(readFileSync(join(theirs, path), "utf8"), "sample", path);
        assert.ok(!lstatSync(join(own, path.split("/")[0] ?? "")).isSymbolicLink(), path);
      }
      for (const path of ["auth.json", "sessions", "memory", "trusted_folders.toml", "logs"])
        assert.equal(lstatSync(join(own, path), { throwIfNoEntry: false }), undefined, path);

      const { cwd, ours, _meta } = await started(tool);
      assert.match(ours, /^applycalm-[0-9a-f]{8}$/u);
      assert.deepEqual([cwd, _meta], [join(tool.cwd, "work"), undefined]);
      assert.deepEqual(await tool.lastArgs(), START);
      assert.equal(await tool.kept("run/work/.grok/config.toml"), RULES);
      const set = await sent(tool, "session/set_config_option");
      assert.deepEqual(set, [{ sessionId: "s", configId: "model", value: "two" }]);
      assert.match(await tool.kept("asked"), /Only fill the form\.[^\n]*Fill it/);
    },
    { ownSetup: true },
  ));

void test("Grok Build lists each hook path once and leaves the original hook file in place", () =>
  withTool(
    "grok",
    async (tool) => {
      const [theirs, own] = [join(tool.home, ".grok"), join(tool.cwd, "grok")];
      mkdirSync(join(theirs, "hooks"), { recursive: true });
      writeFileSync(join(theirs, "hooks", "check.json"), "{}");
      writeFileSync(join(theirs, "hooks-paths"), "/sample/hooks\n");
      assert.equal(await tool.run("two"), "completed");
      // From the run's folder a hook would miss a script that is in a folder beside `hooks`.
      const listed = readFileSync(join(own, "hooks-paths"), "utf8");
      assert.equal(listed, `${realpathSync(join(theirs, "hooks"))}\n/sample/hooks\n`);
      assert.ok(!existsSync(join(own, "hooks", "check.json")));
      assert.equal(readFileSync(join(theirs, "hooks-paths"), "utf8"), "/sample/hooks\n");
    },
    { ownSetup: true },
  ));

void test("a linked or read-only folder of the person's becomes a plain one of the run's", () =>
  withTool(
    "grok",
    async (tool) => {
      const [theirs, own] = [join(tool.home, ".grok"), join(tool.cwd, "grok")];
      const elsewhere = join(tool.home, "dotfiles");
      const hooks = join(theirs, "hooks");
      mkdirSync(join(elsewhere, "skills"), { recursive: true });
      writeFileSync(join(elsewhere, "skills", "a.md"), "sample");
      mkdirSync(hooks, { recursive: true });
      symlinkSync(elsewhere, join(theirs, "bundled"), "junction");
      symlinkSync(elsewhere, join(hooks, "more"), "junction");
      symlinkSync(join(elsewhere, "gone"), join(hooks, "broken"), "junction");
      chmodSync(hooks, 0o555);
      try {
        assert.equal(await tool.run("two"), "completed");
        assert.ok(!lstatSync(join(own, "bundled")).isSymbolicLink());
        writeFileSync(join(own, "bundled", "skills", "a.md"), "changed");
        assert.equal(readFileSync(join(elsewhere, "skills", "a.md"), "utf8"), "sample");
        assert.equal(readFileSync(join(own, "hooks", "more", "skills", "a.md"), "utf8"), "sample");
        // As the app does once the turn is over.
        await rm(own, { recursive: true });
        assert.ok(existsSync(join(elsewhere, "skills", "a.md")));
      } finally {
        chmodSync(hooks, 0o755);
      }
    },
    { ownSetup: true },
  ));

void test("a stop while Grok Build starts waits until its files are written", () =>
  withTool(
    "grok",
    async (tool) => {
      const running = Effect.runFork(tool.turn("two"));
      const over = Effect.runPromise(Fiber.await(running)).then(() => true);
      while (!existsSync(join(tool.cwd, "grok"))) {
        const next = new Promise<false>((done) => setImmediate(() => done(false)));
        // Without this a start that writes nothing would keep the test going for ever.
        assert.ok(!(await Promise.race([over, next])), "the turn ended before it wrote its files");
      }
      await Effect.runPromise(Fiber.interrupt(running));
      // The app removes the folder after the stop, and a later write would bring it back.
      assert.equal(await tool.kept("run/work/.grok/config.toml"), RULES);
      await assert.rejects(tool.kept("calls"), { code: "ENOENT" });
    },
    { ownSetup: true },
  ));

void test("Grok Build works in the person's home, with what it keeps in the run's folder", () =>
  withTool(
    "grok",
    async (tool) => {
      assert.equal(await tool.run("two"), "completed");
      const env = await tool.kept("env");
      for (const [name, value] of [
        ["HOME", tool.home],
        ["GROK_HOME", join(tool.cwd, "grok")],
        ["GROK_AUTH_PATH", join(tool.home, ".grok", "auth.json")],
        ["GROK_MEMORY", "0"],
        ["DISABLE_TELEMETRY", "1"],
        ["GROK_TELEMETRY_TRACE_UPLOAD", "false"],
        ["GROK_ASK_USER_QUESTION_TIMEOUT_ENABLED", "false"],
      ] as const)
        assert.ok(env.includes(`"${name}":${JSON.stringify(value)}`), name);
      // A command of the agent's gets these variables too.
      assert.ok(!env.includes("sample-token") && !env.includes("OPENAI_API_KEY"));
      assert.ok(!(await tool.kept("calls")).includes("sample-token"));
    },
    { ownSetup: true },
  ));

void test("the sign-ins to the person's servers stay in their one place", () =>
  withTool(
    "grok",
    async (tool) => {
      mkdirSync(join(tool.home, ".grok"));
      const theirs = join(tool.home, ".grok", "mcp_credentials.json");
      writeFileSync(theirs, "old");
      assert.equal(await tool.run("two"), "completed");
      const lent = join(tool.cwd, "grok", "mcp_credentials.json");
      if (process.platform === "win32")
        return assert.equal(lstatSync(lent, { throwIfNoEntry: false }), undefined);
      // A server takes an old sign-in no more once Grok has renewed it.
      writeFileSync(lent, "renewed");
      assert.equal(readFileSync(theirs, "utf8"), "renewed");
    },
    { ownSetup: true },
  ));

void test("the picked level reaches Grok Build, and one its model lacks ends the turn", async () => {
  await withTool(
    "grok",
    async (tool) => {
      assert.equal(await tool.runAt("two", "high"), "completed");
      const set = await sent(tool, "session/set_config_option");
      assert.deepEqual(set.at(-1), {
        sessionId: "s",
        configId: "reasoning_effort",
        value: "high",
      });
    },
    { ownSetup: true },
  );
  await withTool(
    "grok",
    async (tool) => {
      assert.equal(await tool.runAt("one", "high"), "effort");
      assert.deepEqual(await sent(tool, "session/prompt"), []);
    },
    { ownSetup: true },
  );
});

const typed = (...args: string[]): { typed: Typed; ownSetup: true } => ({
  typed: { args, variables: {} },
  ownSetup: true,
});

void test("each typed argument goes where Grok Build reads it, and wins", async () => {
  await withTool(
    "grok",
    async (tool) => {
      assert.equal(await tool.runAt("two", "sample"), "completed");
      assert.deepEqual(await tool.lastArgs(), [
        "--permission-mode",
        "default",
        "--trust",
        "--disable-web-search",
        "--sample",
        "a b",
        "agent",
        "--no-leader",
        "-m",
        "one",
        "--effort=high",
        "--plugin-dir",
        "/p",
        "stdio",
      ]);
      assert.deepEqual(await sent(tool, "session/set_config_option"), []);
    },
    typed(
      "-m",
      "one",
      "--disable-web-search",
      "--effort=high",
      "--plugin-dir",
      "/p",
      "--sample",
      "a b",
      "--trust",
      "--leader",
      "-p",
      "Mine",
      "--output-format=json",
    ),
  );
  for (const [args, start] of [
    [
      ["--permission-mode", "auto"],
      ["--trust", "--permission-mode", "auto", "agent", "--no-leader", "stdio"],
    ],
    [["--always-approve"], ["--trust", "agent", "--no-leader", "--always-approve", "stdio"]],
    [["--yolo"], ["--trust", "agent", "--no-leader", "--yolo", "stdio"]],
  ] as const)
    await withTool(
      "grok",
      async (tool) => {
        assert.equal(await tool.run("two"), "completed");
        assert.deepEqual(await tool.lastArgs(), start);
        await assert.rejects(tool.kept("run/work/.grok/config.toml"), { code: "ENOENT" });
      },
      typed(...args),
    );
});

const OPTIONS = [
  { optionId: "allow-once", name: "allow once", kind: "allow_once" },
  { optionId: "reject-once", name: "reject once", kind: "reject_once" },
];
const command = {
  toolCall: {
    toolCallId: "c",
    title: "Execute `ls`",
    kind: "execute",
    rawInput: { variant: "Bash", command: "ls", description: "", is_background: false },
  },
  options: OPTIONS,
};

void test("Grok Build asks the person before a command, and hears a yes and a no", async () => {
  for (const [allowed, option] of [
    [true, "allow-once"],
    [false, "reject-once"],
  ] as const) {
    const { cards, asks } = saying(allowed);
    await withTool(
      "grok",
      async (tool) => {
        tool.plant("permits", JSON.stringify([{ request: command }]));
        assert.equal(await tool.run("two"), "completed");
        const answer = await tool.kept("answers");
        assert.match(answer, new RegExp(`"optionId":"${option}"`, "u"));
        // Without these words Grok ends its turn at a no.
        assert.equal(answer.includes('"followup_message":"The person did not allow'), !allowed);
        assert.deepEqual(cards, [{ kind: "command", command: "ls", access: [] }]);
      },
      { ownSetup: true, asks },
    );
  }
});

void test("the questions and the plan of Grok Build reach the person", async () => {
  const { cards, asks } = saying(false);
  const question = { question: "Which letter?", options: [], multiSelect: null };
  const permits = [
    { method: "_x.ai/ask_user_question", request: { toolCallId: "q", questions: [question] } },
    { method: "_x.ai/exit_plan_mode", request: { toolCallId: "p", planContent: "Write it" } },
  ];
  await withTool(
    "grok",
    async (tool) => {
      tool.plant("permits", JSON.stringify(permits));
      assert.equal(await tool.run("two"), "completed");
      const answers = (await tool.kept("answers")).trim().split("\n");
      assert.match(answers[0] ?? "", /"outcome":"accepted".*not a yes/u);
      assert.deepEqual(JSON.parse(answers[1] ?? ""), { outcome: "abandoned" });
    },
    { ownSetup: true, asks },
  );
  assert.deepEqual(
    cards.map(({ kind }) => kind),
    ["questions", "server"],
  );
});

void test("a Grok Build nobody is signed in to says so, and one with a picture does not start", async () => {
  await withTool("grok", async (tool) => assert.equal(await tool.run("two"), "sign-in"), {
    signedOut: true,
    ownSetup: true,
  });
  await withTool(
    "grok",
    async (tool) => {
      const picture = { kind: "png", bytes: new Uint8Array([1]) } as const;
      assert.equal(await tool.run("two", [picture]), "pictures");
    },
    { ownSetup: true },
  );
});

void test("what Grok Build used in such a turn reaches it", () =>
  withTool(
    "grok",
    async (tool) => {
      tool.plant("counted");
      assert.equal(await tool.run("two"), "completed");
      const tokens = { input: 10, cacheRead: 30, cacheWrite: 0, output: 20, reasoning: 4 };
      assert.deepEqual(tool.used, [[{ model: "counted", tokens }]]);
    },
    { ownSetup: true },
  ));
