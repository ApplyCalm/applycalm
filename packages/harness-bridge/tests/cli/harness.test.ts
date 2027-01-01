// The four providers ApplyCalm starts by their own command line tool, on stand-ins for the tools.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Fiber, Result } from "effect";
import { cliHarness } from "../../src/cli/harness.ts";
import { withTool } from "./tool.ts";

const picture = { kind: "png" as const, bytes: new Uint8Array([1]) };

void test("Claude Code gets the task, ApplyCalm's tools alone and no token on its command line", () =>
  withTool("claude", async (tool) => {
    assert.equal(await tool.run("opus", [picture]), "completed");
    assert.deepEqual(tool.said, ["First\u2028words", "https://jobs.example/role"]);
    assert.equal(tool.starts(), 1);
    const calls = await tool.kept("calls");
    assert.match(calls, /"--tools","","--allowedTools","mcp__applycalm"/);
    assert.ok(!calls.includes("sample-token"));
    assert.ok(!(await tool.kept("run/mcp.json")).includes("sample-token"));
    assert.match(await tool.kept("run/prompt.md"), /Only fill the form\.[^]*Keep the answers\./);
    assert.match(await tool.kept("input"), /ApplyCalm task:\\nFill it.*"media_type":"image\/png"/);
    const env = await tool.kept("env");
    assert.ok(env.includes("Bearer sample-token"));
    assert.ok(!env.includes("OPENAI_API_KEY"));
  }));

void test("a search turn of Claude Code says its last words and the addresses its search listed", () =>
  withTool("claude", async (tool) => {
    assert.equal(await tool.search("opus"), "completed");
    assert.deepEqual(tool.said, ["https://jobs.example/role"]);
    assert.deepEqual(tool.found, ["https://jobs.example/role"]);
  }));

void test("Claude Code with a tool beyond ApplyCalm's, an error or a cut-off answer fails the turn", async () => {
  for (const [model, step] of [
    ["shell", "lockdown"],
    ["unlisted", "lockdown"],
    ["error", "prompt"],
    ["cut", "closed"],
  ] as const)
    await withTool("claude", async (tool) => {
      assert.equal(await tool.run(model), step);
      assert.equal(tool.starts(), step === "lockdown" ? 0 : 1);
    });
});

void test("a stopped turn ends the tool at once and passes on no more words", (t) =>
  withTool("claude", async (tool) => {
    const signal = AbortSignal.any([t.signal, AbortSignal.timeout(10_000)]);
    const running = Effect.runFork(tool.turn("waits"), { signal });
    const first = await Promise.race([tool.secondReply, Effect.runPromise(Fiber.await(running))]);
    const before = performance.now();
    await Effect.runPromise(Fiber.interrupt(running));
    assert.equal(first, undefined, "the turn ended before its second reply");
    assert.ok(performance.now() - before < 5000);
    assert.deepEqual(tool.said, ["First\u2028words", "https://jobs.example/role"]);
  }));

void test("Grok Build starts with its own tools refused and takes no picture", async () => {
  await withTool("grok", async (tool) => {
    assert.equal(await tool.run("grok-one"), "completed");
    assert.deepEqual(tool.said, ["Filled"]);
    const calls = await tool.kept("calls");
    for (const refused of ["Bash", "Read", "Edit", "Write", "Grep", "WebFetch", "WebSearch"])
      assert.ok(calls.includes(`"--deny","${refused}"`), refused);
    assert.ok(!calls.includes("sample-token"));
    assert.ok(!(await tool.kept("run/.grok/config.toml")).includes("sample-token"));
    // The person's servers, hooks and plugins, for Grok and for other agents, are in these folders.
    const env = await tool.kept("env");
    assert.match(env, /"HOME":"[^"]*\/run\/home"/);
    assert.match(env, /"GROK_HOME":"[^"]*\/run\/grok"/);
    assert.match(env, /"GROK_AUTH_PATH":"[^"]*(?<!\/run)\/\.grok\/auth\.json"/);
  });
  await withTool("grok", async (tool) =>
    assert.equal(await tool.run("grok-one", [picture]), "pictures"),
  );
});

void test("Grok Build sends no account of a turn beside the turn itself", () =>
  withTool("grok", async (tool) => {
    assert.equal(await tool.run("grok-one"), "completed");
    const env = await tool.kept("env");
    for (const set of [
      '"DISABLE_TELEMETRY":"1"',
      '"GROK_TELEMETRY_ENABLED":"false"',
      '"GROK_TELEMETRY_TRACE_UPLOAD":"false"',
      '"GROK_STORAGE_MODE":"local"',
    ])
      assert.ok(env.includes(set), set);
  }));

void test("Grok Build stops on use of its own tools, another server or a file", async () => {
  for (const model of ["shell", "read", "server", "file"])
    await withTool("grok", async (tool) => {
      assert.equal(await tool.run(model), "lockdown", model);
      // It is killed, not asked to wind down.
      await assert.rejects(tool.kept("wound-down"), { code: "ENOENT" }, model);
    });
});

void test("Antigravity and Kiro take the model, the tools and the prompt over their protocol", async () => {
  await withTool("antigravity", async (tool) => {
    assert.equal(await tool.run("two"), "completed");
    assert.deepEqual(tool.said, ["Filled"]);
    const asked = await tool.kept("asked");
    assert.match(asked, /"forceAllToolsEager":true/);
    const agent = await tool.kept("run/gemini/config/agents/applycalm.md");
    assert.match(
      agent,
      /\ntools: \[read_file\]\nexcludeDefaultComponents: true\n[^]*---\nOnly fill the form\./,
    );
    assert.match(await tool.kept("calls"), /"acp","--agent","applycalm"/);
    assert.match(asked, /"name":"Authorization","value":"Bearer sample-token"/);
    const settings = await tool.kept("run/gemini/antigravity-cli/settings.json");
    assert.match(settings, /"agentMode":"default"/);
    for (const refused of ["command(*)", "write_file(*)", "read_url(*)", "execute_url(*)"])
      assert.ok(settings.includes(refused), refused);
    const results = join(tool.cwd, "gemini", "antigravity-cli", "brain");
    const allow = JSON.stringify(["mcp(applycalm/*)", `read_file(${results})`]);
    assert.ok(settings.includes(`"allow":${allow}`), settings);
  });
  await withTool("kiro", async (tool) => {
    assert.equal(await tool.run("two"), "completed");
    const agent = await tool.kept("run/.kiro/agents/applycalm.json");
    assert.match(agent, /"prompt":"Only fill the form\.[^]*"tools":\["@applycalm"\]/);
    // Its own first agent could start the servers of the person's settings.
    const asked = await tool.kept("asked");
    assert.match(asked, /"method":"session\/new"[^\n]*"_meta":\{"kiro":\{"modeId":"applycalm"\}\}/);
    assert.match(asked, /"configId":"mode","value":"applycalm"/);
  });
});

void test("a tool beyond ApplyCalm's ends a turn of Antigravity and of Kiro", async () => {
  // The last two take the id of a call that was allowed.
  for (const provider of ["antigravity", "kiro"] as const)
    for (const [path, id] of [
      ["/sample.txt", "foreign"],
      ["/sample.txt", "own"],
      ["unnamed", "own"],
    ])
      await withTool(provider, async (tool) => {
        tool.stray(path, id);
        tool.saveOnceGone();
        assert.equal(await tool.run("two"), "lockdown", `${provider} ${path} ${id}`);
        assert.deepEqual(tool.said, ["Reading"], provider);
        // The tool is stopped before the words are kept, and not asked to close its session first.
        assert.ok(!(await tool.kept("asked")).includes("session/close"), provider);
      });
});

void test("a turn of Antigravity or of Kiro that ended stays ended when its session does not close", async () => {
  for (const provider of ["antigravity", "kiro"] as const)
    await withTool(provider, async (tool) => {
      tool.failClose();
      assert.equal(await tool.run("two"), "completed", provider);
      assert.deepEqual(tool.said, ["Filled"], provider);
    });
});

const read = (path: string) =>
  withTool("antigravity", async (tool) => {
    tool.stray(path.replace("<run>", tool.cwd));
    return tool.run("two");
  });

// Antigravity saves a long result to a file there and tells the agent to read it.
void test("Antigravity reads the results it saved in the run's own folder and no other file", async () => {
  const own = "<run>/gemini/antigravity-cli";
  assert.equal(await read(`${own}/brain/s/.system_generated/steps/4/output.txt`), "completed");
  for (const other of [
    `${own}/settings.json`,
    `${own}/brain/../settings.json`,
    `${own}/brains/a`,
    "a",
  ])
    assert.equal(await read(other), "lockdown", other);
});

void test("no provider runs a model its tool did not take", () =>
  withTool("antigravity", async (tool) => {
    assert.equal(await tool.run("stuck"), "selection");
    assert.equal(tool.starts(), 0);
  }));

void test("a signed-out tool says so before a turn, and Kiro is asked nothing that opens a browser", async () => {
  for (const provider of ["claude", "antigravity", "grok", "kiro"] as const)
    await withTool(
      provider,
      async (tool) => {
        assert.equal(await tool.run("one"), "sign-in", provider);
        const models = await tool.models();
        assert.equal(Result.isFailure(models) && models.failure.step, "sign-in", provider);
        const calls = await tool.kept("calls");
        if (provider === "kiro") assert.ok(!/"acp"|"chat"/.test(calls));
      },
      { signedOut: true },
    );
});

void test("only Claude Code searches the web, and an unknown or missing provider runs nothing", async () => {
  for (const provider of ["antigravity", "grok", "kiro"] as const)
    await withTool(provider, async (tool) => assert.equal(await tool.search("one"), "link"));
  assert.equal(
    cliHarness(() => undefined, "codex/one"),
    undefined,
  );
  assert.equal(
    cliHarness(() => undefined, "claude/"),
    undefined,
  );
});
