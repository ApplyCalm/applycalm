// Which AI gets the file a phone sends for a new CV (ARCHITECTURE §8): the one the phone named as the
// person pressed, and no other. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { providerStore } from "../../src/main/codex-provider.ts";
import { finds, LIMIT } from "./kept-import.ts";
import { phoneOn } from "./phone-import-setup.ts";

const ELSEWHERE = { name: "Elsewhere", address: "https://llm.example.com/v1" };

void test("the file goes to the AI the phone named alone", LIMIT, async () => {
  let runs = 0;
  const on = phoneOn(() => {
    runs += 1;
    return finds();
  });
  await on.sends();
  const before = await on.shownTo();
  await on.use((now) => ({ ...now, cliModel: "claude/opus" }));
  assert.equal(await on.phones.read(before, on.rana), "agentChanged");
  const { to } = await on.shownTo();
  assert.deepEqual([runs, to.provider, to.model], [0, "claude", "claude/opus"]);
  assert.equal(await on.reads(), "done");
  await on.reviewed();
  assert.equal(runs, 1);
});

void test(
  "a yes for one Codex account or its AI provider sends the file to no other",
  LIMIT,
  async () => {
    let runs = 0;
    const on = phoneOn(() => {
      runs += 1;
      return finds();
    });
    await on.sends();
    const own = await on.shownTo();
    const WORK = { id: "codex-11111111-3333-4333-8333-333333333333", name: "Work" };
    await on.use((now) => ({ ...now, codexAccounts: [WORK], codexAccount: WORK.id }));
    assert.equal(await on.phones.read(own, on.rana), "agentChanged");
    await on.use((settings) => {
      const { codexAccount: _, ...others } = settings;
      return others;
    });
    // The person says yes at the computer to another provider of the same Codex.
    await providerStore(on.agentOf().providerFile).write(ELSEWHERE);
    assert.equal(await on.phones.read(own, on.rana), "agentChanged");
    assert.equal(runs, 0);
    // A new name for the account changes nobody who gets the text.
    const now = await on.shownTo();
    await on.use((settings) => ({ ...settings, codexAccounts: [{ ...WORK, name: "Day job" }] }));
    assert.deepEqual(await on.shownTo(), now);
    assert.equal(await on.reads(), "done");
    await on.reviewed();
    assert.equal(runs, 1);
  },
);

void test("another model of Codex is another yes", LIMIT, async () => {
  const on = phoneOn();
  await on.sends();
  const before = await on.shownTo();
  await on.use((now) => ({ ...now, codexModel: "elsewhere-large" }));
  assert.equal(await on.phones.read(before, on.rana), "agentChanged");
  assert.equal(await on.reads(), "done");
});

void test(
  "what the person typed for an AI's own tool can send the file elsewhere",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.use((now) => ({ ...now, piModel: "openai/gpt-5.2" }));
    await on.sends();
    let before = await on.shownTo();
    assert.equal(before.to.own, undefined);
    const LINE = { name: "PI_LINE", sensitive: false, value: "elsewhere" };
    for (const [pi, own] of [
      [{ args: "--model anthropic/claude-opus" }, true],
      [{ args: "--model mistral/large" }, true],
      [{ variables: [LINE] }, true],
      // Another program or folder is another yes too, and names no provider.
      [{ path: "/opt/pi/bin/pi" }, undefined],
    ] as const) {
      await on.use((now) => ({ ...now, tools: { pi } }));
      assert.equal(await on.phones.read(before, on.rana), "agentChanged");
      before = await on.shownTo();
      assert.equal(before.to.own, own);
    }
    // What is typed for another AI changes nothing.
    await on.use((now) => ({ ...now, tools: { ...now.tools, claude: { args: "--model opus" } } }));
    assert.deepEqual(await on.shownTo(), before);
    assert.equal(await on.reads(), "done");
  },
);

/** An AI whose first program goes on after Stop until the test ends it, and the tasks it was given. */
function endsSlowly() {
  const [atWork, ends] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const tasks: string[] = [];
  const told = (task: string) => {
    tasks.push(task);
    atWork.resolve();
    return Promise.resolve();
  };
  const harness = () =>
    fakeHarness([], tasks.length > 0 ? {} : { waits: true, halted: () => ends.promise }, told);
  return { harness, atWork: atWork.promise, end: ends.resolve, tasks };
}

void test(
  "a press that waits for the run before it sends nothing once the text would go elsewhere",
  LIMIT,
  async () => {
    type On = ReturnType<typeof phoneOn>;
    const changes = [
      (on: On) => providerStore(on.agentOf().providerFile).write(ELSEWHERE),
      (on: On) =>
        on.use((now) => ({ ...now, tools: { codex: { args: "-c model_provider=elsewhere" } } })),
    ];
    for (const change of changes) {
      const { harness, atWork, end, tasks } = endsSlowly();
      const on = phoneOn(harness);
      await on.sends();
      await on.reads();
      await atWork;
      await on.phones.stop({ import: await on.keyNow() }, on.rana);
      assert.equal(await on.reads(), "done");
      await change(on);
      end();
      assert.deepEqual((await on.broughtNothing()).ended, { why: "agentChanged" });
      assert.equal(tasks.length, 1);
      // The next press names who gets it now.
      assert.equal(await on.reads(), "done");
      assert.deepEqual((await on.broughtNothing()).ended, { why: "nothing" });
      assert.equal(tasks.length, 2);
    }
  },
);
