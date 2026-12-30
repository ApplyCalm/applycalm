// Several applications that begin to wait within a short time share one desktop notification.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerApproval, askApproval } from "@applycalm/core/approvals";
import { startHelperRun } from "@applycalm/core/helpers";
import { resting, setSettled } from "@applycalm/core/settle";
import { setSnoozed } from "@applycalm/core/threads";
import { testFolder } from "./folder.ts";
import { asksSite, type Desk, desksIn, HOST } from "./notice-desk.ts";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";

const desk = desksIn(testFolder("told-together"));

/** Applications whose site cards wait, each told to the desk in turn. */
async function asked(at: Desk, slugs: readonly string[]) {
  const ids: number[] = [];
  for (const slug of slugs) {
    const { application } = await asksSite(at, slug);
    await at.kept.changed(application);
    ids.push(application);
  }
  return ids;
}
const confirms = async (at: Desk, application: number) => {
  await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
  await at.kept.changed(application);
};
const named = ({ state }: Desk) => state.told.map(({ application }) => application);

void test("three that begin to wait within a short time share one notification, which opens Your turn", () =>
  desk("several", async (at) => {
    at.state.mode = "both";
    const [first = 0, second = 0, third = 0] = await asked(at, ["one", "two", "three"]);
    // The first is told of at once, and the others wait for whatever else comes.
    assert.deepEqual([named(at), at.state.severals], [[first], []]);
    await at.together();
    assert.deepEqual([named(at), at.state.severals], [[first], [[3, true]]]);
    assert.deepEqual(at.state.closed, [first], "the shared one takes the place of the first");
    for (const id of [first, second, third]) await at.kept.changed(id);
    await at.together();
    assert.deepEqual([at.state.told.length, at.state.severals.length], [1, 1]);
    at.press("several");
    assert.deepEqual(at.state.opened, [undefined]);
    assert.deepEqual(at.state.closed, [first, "several"]);
    assert.deepEqual(at.state.failures, []);
  }));

void test("a notification about several goes once the last of them is answered", () =>
  desk("several-over", async (at) => {
    const [first = 0, second = 0] = await asked(at, ["one", "two"]);
    await at.together();
    await confirms(at, first);
    assert.deepEqual(at.state.closed, [first]);
    await confirms(at, second);
    assert.deepEqual(at.state.closed, [first, "several"]);
  }));

void test("what is answered while it waits for others is never told of", () =>
  desk("several-answered", async (at) => {
    const [first = 0, second = 0, third = 0] = await asked(at, ["one", "two", "three"]);
    await confirms(at, first);
    await confirms(at, second);
    await at.together();
    assert.deepEqual([named(at), at.state.severals], [[first, third], []]);
    at.press(third);
    assert.deepEqual(at.state.opened, [third]);
  }));

void test("one that begins to wait later has a notification of its own", () =>
  desk("several-later", async (at) => {
    const ids = await asked(at, ["one"]);
    await at.together();
    ids.push(...(await asked(at, ["two"])));
    assert.deepEqual([named(at), at.state.severals, at.state.closed], [ids, [], []]);
    // The person answered what was told of, so the next one waits for nobody.
    await confirms(at, ids[1] ?? 0);
    ids.push(...(await asked(at, ["three"])));
    assert.deepEqual([named(at), at.state.severals], [ids, []]);
  }));

void test("what waits for others shows on the page once the app is in front, and is not told of", () =>
  desk("several-front", async (at) => {
    at.state.mode = "both";
    const [first] = await asked(at, ["one", "two"]);
    at.state.inFront = true;
    await at.together();
    at.state.inFront = false;
    await at.together();
    assert.deepEqual([named(at), at.state.severals, at.state.beeps], [[first], [], 0]);
  }));

void test("a shared notification that could not be drawn is drawn a moment later", () =>
  desk("several-broken", async (at) => {
    const [first] = await asked(at, ["one", "two", "three"]);
    at.state.broken = 1;
    await at.together();
    assert.deepEqual([named(at), at.state.severals], [[first], []]);
    await at.again();
    assert.deepEqual([named(at), at.state.severals], [[first], [[3, false]]]);
    assert.deepEqual(at.state.failures, []);
  }));

void test("a shared notification that keeps failing is reported, and the next one tells of its own", () =>
  desk("several-lost", async (at) => {
    const [first = 0, second = 0] = await asked(at, ["one", "two"]);
    // The first try, the look `together` ends with, and the second try.
    at.state.broken = 3;
    await at.together();
    await at.again();
    assert.equal(at.state.failures.length, 1);
    const [third = 0] = await asked(at, ["three"]);
    assert.deepEqual([named(at), at.state.severals], [[first], [[2, false]]]);
    at.state.closed.length = 0;
    for (const id of [second, third]) await confirms(at, id);
    assert.deepEqual(at.state.closed, ["several"]);
  }));

const ASIDE = {
  asleep: (id: number) => setSnoozed(id, "2100-01-01T09:00:00.000Z"),
  settled: (id: number) => setSettled(id, true),
} as const;
for (const [name, rest] of Object.entries(ASIDE))
  void test(`one ${name} while it waits for others stays so, and is not told of`, () =>
    desk(`several-${name}`, async (at) => {
      const [first = 0, second = 0, third = 0] = await asked(at, ["one", "two", "three"]);
      await at.workspace(rest(second));
      await at.kept.changed(second);
      await at.together();
      assert.deepEqual([at.state.severals, at.state.woken], [[[2, false]], []]);
      assert.deepEqual([...(await at.workspace(resting))], [second]);
      // One told of already that the person puts aside is not counted with the next one.
      for (const id of [first, third]) await confirms(at, id);
      const later = await asked(at, ["four", "five"]);
      await at.workspace(rest(later[0] ?? 0));
      await at.together();
      assert.deepEqual([named(at), at.state.severals.length], [[first, ...later], 1]);
    }));

void test("what was answered is not counted, though the app could not read of it yet", () =>
  desk("several-unread", async (at) => {
    const [first = 0, second = 0, third = 0] = await asked(at, ["one", "two", "three"]);
    for (const id of [first, third])
      await at.workspace(answerCard(id, { domain: HOST, confirmed: true }));
    await at.together();
    assert.deepEqual([named(at), at.state.severals], [[first, second], []]);
    assert.deepEqual(at.state.closed, [first], "the one it takes the place of goes");
  }));

void test("a shared notification takes the place of an older one, also when one of that was put aside", () =>
  desk("several-replaced", async (at) => {
    const [first = 0] = await asked(at, ["one", "two"]);
    await at.together();
    at.state.closed.length = 0;
    await asked(at, ["three"]);
    await at.workspace(setSettled(first, true));
    await at.together();
    assert.deepEqual(at.state.severals, [
      [2, false],
      [2, false],
    ]);
    assert.deepEqual(at.state.closed, ["several"]);
  }));

void test("an older request that waits again is told of once, whether or not it was told before", () =>
  desk("several-older", async (at) => {
    const { application, run } = await asksSite(at, "one");
    const asks = { harness: "claude", task: "Check the gaps.", asks: "claude" };
    const helps = async () => {
      await at.workspace(startHelperRun(run, asks));
      await at.kept.changed(application);
    };
    const command = async (answered: () => Promise<void>) => {
      const number = await at.workspace(askApproval(run, { asks: "command" }));
      await at.kept.changed(application);
      await at.workspace(answerApproval(run, number, "allowed"));
      await answered();
    };
    await at.workspace(answerCard(application, { domain: HOST, confirmed: true }));
    const [first = 0] = await asked(at, ["two"]);
    await helps();
    await command(() => at.kept.changed(application));
    await at.together();
    assert.deepEqual([named(at), at.state.severals], [[first], [[2, false]]]);
    // The helper was told of now, so the next notification has nothing new of its application.
    await at.together();
    const [second = 0] = await asked(at, ["three"]);
    await command(() => confirms(at, second));
    await at.together();
    assert.deepEqual([named(at), at.state.severals.length], [[first, second], 1]);
  }));

void test("one that begins to wait while the app is in front for a moment takes no other along", () =>
  desk("several-glance", async (at) => {
    const [first] = await asked(at, ["one", "two"]);
    at.state.inFront = true;
    await asked(at, ["three"]);
    at.state.inFront = false;
    await at.together();
    assert.deepEqual([named(at), at.state.severals], [[first], [[2, false]]]);
  }));

void test("one told of before joins no later notification", () =>
  desk("several-apart", async (at) => {
    const [first = 0, second = 0] = await asked(at, ["one", "two"]);
    await at.workspace(answerCard(second, { domain: HOST, confirmed: true }));
    await at.together();
    const [third] = await asked(at, ["three"]);
    assert.deepEqual([named(at), at.state.severals], [[first, third], []]);
  }));

void test("a notification about several opens the one of them that is left", () =>
  desk("several-left", async (at) => {
    const [first = 0, second = 0] = await asked(at, ["one", "two"]);
    await at.together();
    await confirms(at, first);
    at.press("several");
    assert.deepEqual(at.state.opened, [second]);
  }));

void test("a later request takes its application's old notification away while it waits for others", () =>
  desk("several-newer", async (at) => {
    const first = await asksSite(at, "one");
    await at.kept.changed(first.application);
    const [second = 0] = await asked(at, ["two"]);
    await at.workspace(askApproval(first.run, { asks: "command" }));
    await at.kept.changed(first.application);
    assert.deepEqual(at.state.closed, [first.application]);
    await at.together();
    assert.deepEqual(at.state.severals, [[2, false]]);
    await confirms(at, second);
    assert.deepEqual(at.state.closed, [first.application], "the other one still waits");
  }));
