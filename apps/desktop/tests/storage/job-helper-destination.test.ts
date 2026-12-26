// Where the person's Codex sends what a helper reads, which their yes names (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { test } from "node:test";
import { helpersOf } from "@applycalm/core/helpers";
import { startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Provider } from "@applycalm/harness-bridge/codex/provider";
import { codexRecipient } from "../../src/main/helper-targets.ts";
import { agentWith, runnerIn, withHelperWorkspace } from "./job-helpers-setup.ts";

const CLAUDE = agentWith({ cliModel: "claude/opus", model: "claude/opus" });
const CODEX = agentWith();
const HOUSE: Provider = { name: "house", address: "https://llm.made-up.example", hash: "house" };
const OTHER: Provider = { name: "other", address: "https://other.made-up.example", hash: "other" };

/** A runner of a Claude Code turn, whose helpers run on a Codex that sends its runs to `place.at`. */
function towards(at: Parameters<typeof runnerIn>[0], first: Provider | undefined) {
  const place = { at: first, confirmed: first };
  const ran: (Provider | undefined)[] = [];
  let changed = Promise.withResolvers<void>();
  const runner = runnerIn(at, {
    agent: CLAUDE,
    target: async () => CODEX,
    harness: (_agent, confirmed) => {
      ran.push(confirmed);
      return fakeHarness([], { says: "No gap." });
    },
    providers: {
      read: async () => place.confirmed,
      recipient: async (agent) => codexRecipient(agent, place.at),
    },
    patienceMs: 0,
    onChanged: () => {
      changed.resolve();
      changed = Promise.withResolvers();
    },
  });
  /** How each helper ended, once none is at work. */
  const ends = async () => {
    for (;;) {
      // Taken before the read, so a change that comes during it still ends the wait.
      const next = changed.promise;
      const found = await endsOf(at);
      if (!found.some(([state]) => state === "working")) return found;
      await next;
    }
  };
  const ask = () => runner.delegate({ task: "Check the gaps.", harness: "codex" });
  return { runner, place, ran, ask, ends };
}

const endsOf = async ({ workspace, app }: Parameters<typeof runnerIn>[0]) =>
  (await workspace(helpersOf(app))).map(({ state, why }) => [state, why]);

void test("a yes to a Codex holds for the place it sends to, and a new place asks again", () =>
  withHelperWorkspace("applycalm-destination-moves", async (at) => {
    for (const [first, then] of [
      [undefined, HOUSE],
      [HOUSE, OTHER],
      [OTHER, undefined],
    ]) {
      const parentRun = await at.workspace(startRun(at.app, "claude"));
      const { runner, place, ask } = towards({ ...at, parentRun }, first);
      const asked = await ask();
      assert.ok(asked.ok);
      assert.equal(asked.status, "waitingForPerson");
      await runner.answer(asked.taskId, true);
      const again = await ask();
      assert.ok(again.ok);
      assert.equal(again.status, "working");
      place.at = then;
      const moved = await ask();
      assert.ok(moved.ok);
      // OpenAI got its yes first.
      assert.equal(moved.status, then === undefined ? "working" : "waitingForPerson");
      await runner.stop();
    }
  }));

void test("what waits for a yes names the place a Codex sends to, and says when it is another one", () =>
  withHelperWorkspace("applycalm-destination-named", async (at) => {
    const { runner, place, ask } = towards(at, undefined);
    const sent = async () => (await at.workspace(helpersOf(at.app))).at(-1)?.sends;
    const openAi = await ask();
    assert.ok(openAi.ok);
    assert.deepEqual(await sent(), { place: null });
    await runner.answer(openAi.taskId, true);
    place.at = HOUSE;
    const house = await ask();
    assert.ok(house.ok);
    assert.deepEqual(await sent(), { place: HOUSE.address, moved: true });
    await runner.answer(house.taskId, true);
    // Another path of the same host reads the same, so only `moved` tells the two apart.
    place.at = { ...HOUSE, hash: "house, another path" };
    await ask();
    assert.deepEqual(await sent(), { place: HOUSE.address, moved: true });
    await runner.stop();
  }));

void test("a Codex that changes where it sends while a helper waits gets nothing at the yes", () =>
  withHelperWorkspace("applycalm-destination-waits", async (at) => {
    const { runner, place, ran, ask, ends } = towards(at, HOUSE);
    const asked = await ask();
    assert.ok(asked.ok);
    assert.equal(asked.status, "waitingForPerson");
    place.at = undefined;
    await runner.answer(asked.taskId, true);
    assert.deepEqual(await ends(), [["failed", "providerChanged"]]);
    assert.deepEqual(ran, []);
  }));

void test("a yes to OpenAI hands Codex no other place, though the person confirmed one for it", () =>
  withHelperWorkspace("applycalm-destination-confirmed", async (at) => {
    const { runner, place, ran, ask, ends } = towards(at, undefined);
    place.confirmed = HOUSE;
    const asked = await ask();
    assert.ok(asked.ok);
    await runner.answer(asked.taskId, true);
    assert.deepEqual(await ends(), [["finished", null]]);
    assert.deepEqual(ran, [undefined]);
  }));

void test("a tool that changes while its helper's task is read gets nothing", () =>
  withHelperWorkspace("applycalm-destination-reading", async (at) => {
    let to = "claude";
    let ran = 0;
    const ended = Promise.withResolvers<void>();
    const look = async () => {
      const ends = await endsOf(at);
      if (ends.some(([state]) => state === "failed" || state === "finished")) ended.resolve();
    };
    const runner = runnerIn(at, {
      agent: CODEX,
      target: async () => CLAUDE,
      harness: () => {
        ran += 1;
        return fakeHarness([], { says: "No gap." });
      },
      providers: {
        // Read once the yes was compared, and before the task is.
        read: async () => {
          to = "claude@another-address";
          return undefined;
        },
        recipient: async () => ({ to }),
      },
      onChanged: () => void look(),
    });
    const asked = await runner.delegate({ task: "Check the gaps.", harness: "claude" });
    assert.ok(asked.ok);
    assert.equal(asked.status, "waitingForPerson");
    await runner.answer(asked.taskId, true);
    await ended.promise;
    assert.deepEqual(await endsOf(at), [["failed", "providerChanged"]]);
    assert.equal(ran, 0);
  }));

void test("a Codex that does not say where it sends starts no helper", () =>
  withHelperWorkspace("applycalm-destination-unread", async (at) => {
    const runner = runnerIn(at, {
      agent: CLAUDE,
      target: async () => CODEX,
      providers: {
        read: async () => undefined,
        recipient: () => Promise.reject(new Error("Codex is gone")),
      },
    });
    const heard = await runner.delegate({ task: "Check the gaps.", harness: "codex" });
    assert.ok(!heard.ok);
    assert.match(heard.message, /codex is not ready/);
    assert.deepEqual(await endsOf(at), []);
  }));
