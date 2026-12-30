// How the relay asks a child tab who it is, so Playwright hears once of each that stays open and
// of none that closed (relay.ts). The rest of the relay is in relay.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { Option, Schema } from "effect";
import { openRelay, type RelayTab } from "../src/relay.ts";
import { scriptedChildren, scriptedTab } from "./scripted-tab.ts";

type Children = ReturnType<typeof scriptedChildren>;

/** A child tab `name` whose first `fails` lookups fail though it stays open. */
function failingChild(name: string, fails: number) {
  let asked = 0;
  const child = scriptedTab({
    "Target.getTargetInfo": async () => {
      asked += 1;
      if (asked <= fails) throw new Error("The target moved");
      return { targetInfo: { targetId: name } };
    },
  });
  return { ...child, asked: () => asked };
}

const Announced = Schema.Struct({
  method: Schema.Literal("Target.attachedToTarget"),
  params: Schema.Struct({ targetInfo: Schema.Struct({ targetId: Schema.String }) }),
});

/** The tabs a relay tells of beside the main one, with `there` open first and `came` opened later. */
async function toldOf(there: readonly RelayTab[], came: readonly RelayTab[] = []) {
  const primary = scriptedTab();
  const group = scriptedChildren(there);
  const relay = await openRelay(primary.tab, group.children);
  const told: string[] = [];
  const onmessage = (message: unknown) => {
    const announced = Schema.decodeUnknownOption(Announced)(message);
    if (Option.isSome(announced)) told.push(announced.value.params.targetInfo.targetId);
  };
  Object.assign(relay, { onmessage, onclose: () => undefined });
  relay.send({ id: 1, method: "Target.setAutoAttach", params: { autoAttach: true } });
  await nextTurn();
  for (const child of came) group.open(child);
  for (let turn = 0; turn < 10; turn += 1) await nextTurn();
  assert.equal(primary.tab.isAttached(), true);
  relay.close();
  return told.slice(1).toSorted();
}

const both = () => [failingChild("SLOW", 1).tab, failingChild("SIBLING", 0).tab];

void test("a child tab that stays open is told of though a lookup of it failed, and so is its sibling", async () => {
  assert.deepEqual(await toldOf(both()), ["SIBLING", "SLOW"]);
  assert.deepEqual(await toldOf([], both()), ["SIBLING", "SLOW"]);
});

void test("a child tab whose every lookup fails is let go after three", async () => {
  const lost = failingChild("LOST", Infinity);
  assert.deepEqual(await toldOf([lost.tab]), []);
  assert.deepEqual([lost.asked(), lost.tab.isAttached()], [3, false]);
});

void test("a child tab that closed as a lookup failed is asked no more", async () => {
  const child = failingChild("CLOSED", Infinity);
  const group = scriptedChildren();
  const relay = await openRelay(scriptedTab().tab, group.children);
  group.open(child.tab);
  group.close(child.tab);
  for (let turn = 0; turn < 10; turn += 1) await nextTurn();
  assert.deepEqual([child.asked(), child.tab.isAttached()], [1, false]);
  relay.close();
});

void test("a child tab that closed while the relay asked the one before it is not asked at all", async () => {
  const { promise, resolve } = Promise.withResolvers<unknown>();
  const slow = scriptedTab({ "Target.getTargetInfo": () => promise });
  const [closed, reopened, open] = [0, 0, 0].map(() => failingChild("SIBLING", 0));
  assert.ok(closed && reopened && open);
  const group = scriptedChildren([slow.tab, closed.tab, reopened.tab, open.tab]);
  const opening = openRelay(scriptedTab().tab, group.children);
  await nextTurn();
  group.close(closed.tab);
  group.close(reopened.tab);
  group.open(reopened.tab);
  resolve({ targetInfo: { targetId: "SLOW" } });
  const relay = await opening;
  assert.deepEqual([closed.asked(), reopened.asked(), open.asked()], [0, 1, 1]);
  assert.equal(closed.tab.isAttached(), false);
  relay.close();
});

/** What comes of a child tab whose lookup first works at the try `good`, with `then` run as the try `at` ends. */
async function endingLookup(
  good: number,
  at: number,
  then: (group: Children, child: RelayTab) => void,
) {
  let asked = 0;
  const { tab } = scriptedTab({
    "Target.getTargetInfo": async () => {
      asked += 1;
      if (asked === at) queueMicrotask(() => then(group, tab));
      if (asked < good) throw new Error("The target moved");
      return { targetInfo: { targetId: "CHILD" } };
    },
  });
  const group = scriptedChildren();
  const relay = await openRelay(scriptedTab().tab, group.children);
  group.open(tab);
  for (let turn = 0; turn < 12; turn += 1) await nextTurn();
  const attached = tab.isAttached();
  relay.close();
  return { asked, attached };
}

void test("a child tab that closes just as the relay has its name is let go", async () => {
  for (const after of [0, 1, 2, 3, 4]) {
    const closes = (group: Children, child: RelayTab, left = after) => {
      if (left === 0) group.close(child);
      else queueMicrotask(() => closes(group, child, left - 1));
    };
    assert.deepEqual(
      await endingLookup(1, 1, closes),
      { asked: 1, attached: false },
      String(after),
    );
  }
});

const again = (group: Children, child: RelayTab) => {
  group.close(child);
  group.open(child);
};

void test("a child tab that opens again during its last try gets its tries anew", async () => {
  assert.deepEqual(await endingLookup(4, 3, again), { asked: 4, attached: true });
});

void test("a child tab whose second lookup never ends holds up no connection", async () => {
  let asked = 0;
  const { tab } = scriptedTab({
    "Target.getTargetInfo": () => {
      asked += 1;
      return asked === 1 ? Promise.reject(new Error("The target moved")) : new Promise(() => {});
    },
  });
  const relay = await openRelay(scriptedTab().tab, scriptedChildren([tab]).children);
  for (let turn = 0; turn < 4; turn += 1) await nextTurn();
  relay.close();
  assert.deepEqual([asked, tab.isAttached()], [2, false]);
});
