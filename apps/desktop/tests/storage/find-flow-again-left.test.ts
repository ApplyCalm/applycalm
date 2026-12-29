// A page of a look again that left its list: the person took it, its site sent it to a sign-in, or
// its search is gone (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { forgetSite } from "@applycalm/core/look-sites";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { lists, NOTHING, ORCHARD, SAFFRON, searched, turn } from "./find-again-setup.ts";
import { CODEX, gives, HERE, judged, LIST, SITE, started } from "./find-flow-setup.ts";

const THREE = { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] };
const LOGIN = `https://${SITE}/login`;
const yes = () => Promise.resolve(true);

void test("a later page that sends itself to a sign-in says so, and the look goes on", async () => {
  const { flow, look, again, seen, search } = await searched(THREE, {
    behind: {
      ...lists({ [SAFFRON]: [1] }),
      [ORCHARD]: { wentOn: true, asksSignIn: yes },
    },
    turns: [NOTHING],
  });
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual(seen.opened, [LIST, ORCHARD, SAFFRON]);
  assert.deepEqual([found.stage, found.problem], ["done", "nothingNew"]);
  assert.deepEqual(
    found.pages.map(({ signIn, trouble }) => [signIn, trouble]),
    [
      [false, null],
      [true, null],
      [false, null],
    ],
  );
});

void test("a later page that sends itself anywhere else could not be read, and the look goes on", async () => {
  const { flow, look, again, seen, search } = await searched(THREE, {
    behind: { ...lists({ [SAFFRON]: [1] }), [ORCHARD]: { wentOn: true } },
    turns: [NOTHING],
  });
  await flow.here(again);
  assert.equal((await look(search)).pages[1]?.trouble, "unreadable");
  assert.deepEqual(seen.opened, [LIST, ORCHARD, SAFFRON]);
});

void test("the first page that sends itself to a sign-in says so, and the next one is read", async () => {
  const { flow, look, again, other, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { page: { asksSignIn: yes }, turns: [NOTHING] },
  );
  other.read = () => {
    seen.address = LOGIN;
    return { refused: "unreadable" };
  };
  assert.equal(started(await flow.here(again)), search);
  const found = await look(search);
  assert.deepEqual(seen.opened, [LIST, ORCHARD]);
  assert.deepEqual(
    found.pages.map(({ signIn }) => signIn),
    [true, false],
  );
});

void test("the person's move to another tab while the first page is read ends the look", async () => {
  const { flow, again, other, seen } = await searched({ [LIST]: [1], [ORCHARD]: [1] });
  other.read = () => {
    seen.address = "https://news.example.com/";
    seen.tab = {};
    return { refused: "unreadable" };
  };
  assert.deepEqual(await flow.here(again), { kind: "refused", why: "away" });
  assert.deepEqual(seen.opened, [LIST]);
});

void test("a list whose own next page leads off its site leaves the others to look at", async () => {
  const { flow, look, again, shows, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    {
      behind: lists({ [ORCHARD]: [1] }),
      shows: () => ({ ends: "away" }),
      turns: [turn(gives(1)), NOTHING, turn(judged(1))],
    },
  );
  // No job from before stands on it, so it shows more.
  shows[LIST] = [2];
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual(seen.opened, [LIST, ORCHARD]);
  assert.deepEqual(
    found.pages.map(({ goesOn }) => goesOn),
    ["away", "seen"],
  );
});

void test("a press in the first page while it opens ends the look there, and one before a yes does not", async () => {
  const first = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { used: "taken", turns: [NOTHING] },
  );
  const { turns } = first.seen;
  assert.equal(started(await first.flow.here(first.again)), first.search);
  const found = await first.look(first.search);
  assert.deepEqual([first.seen.opened, found.goesOn], [[LIST], "taken"]);
  // Nothing of it goes to the AI, and both pages are left.
  assert.equal(first.seen.turns, turns);
  assert.deepEqual([found.stage, found.found, found.againOf], ["done", 0, 2]);
  assert.equal(first.seen.watches - first.seen.followed, 0);
  const second = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { used: "taken", behind: lists({ [ORCHARD]: [1] }), turns: [NOTHING] },
  );
  await second.workspace(forgetSite(SITE));
  const asked = await second.flow.here(second.again);
  assert.ok(asked.kind === "ask");
  const agreed = { site: SITE, to: CODEX };
  await second.flow.here({ ...second.again, page: asked.page, agreed });
  await second.look(second.search);
  assert.deepEqual(second.seen.opened, [LIST, ORCHARD]);
});

void test("a press in a first page that could not be read opens no other", async () => {
  for (const refused of ["unreadable", "signIn"] as const) {
    const { flow, look, again, other, seen, search } = await searched(
      { [LIST]: [1], [ORCHARD]: [1] },
      { used: "taken", behind: lists({ [ORCHARD]: [1] }), turns: [NOTHING] },
    );
    other.read = () => ({ refused });
    assert.equal(started(await flow.here(again)), search);
    const { stage, goesOn, pages } = await look(search);
    assert.deepEqual([seen.opened, stage, goesOn], [[LIST], "done", "taken"]);
    const [first] = pages;
    assert.deepEqual(
      [first?.signIn, first?.trouble],
      refused === "signIn" ? [true, null] : [false, "unreadable"],
    );
  }
});

void test("a press in the last page that could not be read leaves no page out", async () => {
  const { flow, look, again, other, search } = await searched({ [LIST]: [1] }, { used: "taken" });
  other.read = () => ({ refused: "signIn" });
  assert.equal(started(await flow.here(again)), search);
  const { goesOn, pages } = await look(search);
  assert.deepEqual([goesOn, pages[0]?.signIn], [null, true]);
});

void test("a press in the list read last while the next one opens ends the look", async () => {
  const { flow, look, again, seen, search } = await searched(THREE, {
    atBehind: (now) => void (now.used = "taken"),
    turns: [NOTHING],
  });
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.goesOn], ["done", "taken"]);
  assert.deepEqual([seen.opened, seen.closed, seen.held], [[LIST, ORCHARD], [ORCHARD], 0]);
});

void test("a list read by hand after its sign-in is the later page that asked for it", async () => {
  const tab = {};
  const { flow, look, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    {
      behind: { [ORCHARD]: { tab, read: () => Promise.resolve({ refused: "signIn" }) } },
      turns: [NOTHING],
    },
  );
  await flow.here(again);
  assert.equal((await look(search)).pages[1]?.signIn, true);
  // The site leads to an address of its own once they signed in there.
  seen.tab = tab;
  seen.onShow = ORCHARD;
  seen.address = `${new URL(ORCHARD).origin}/home`;
  await flow.here({ ...HERE, agreed: null, search: String(search) });
  const { pages } = await look(search);
  assert.deepEqual(
    pages.map(({ signIn }) => signIn),
    [false, false],
  );
});

void test("a press on a search the person removed is refused", async () => {
  const { flow, again, search } = await searched({ [LIST]: [1] });
  await flow.remove(String(search));
  assert.deepEqual(await flow.here(again), { kind: "refused", why: "cancelled" });
});

void test("a no to the card of the only list is told to its page", async () => {
  const { flow, workspace, again, seen } = await searched({ [LIST]: [1] });
  await workspace(forgetSite(SITE));
  await flow.here(again);
  const { changes } = seen;
  await flow.here({ ...again, skip: ["1"] });
  assert.ok(seen.changes > changes);
});

void test("a later page whose read cannot be kept is watched no more", async () => {
  const { flow, look, workspace, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { behind: lists({ [ORCHARD]: [1] }), turns: [NOTHING] },
  );
  await workspace(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`CREATE TRIGGER full BEFORE UPDATE OF led_to ON look_pages WHEN OLD.id = 2
        BEGIN SELECT RAISE(ABORT, 'the disk is full'); END`;
    }),
  );
  await flow.here(again);
  await look(search);
  assert.deepEqual(seen.opened, [LIST, ORCHARD]);
  assert.equal(seen.watches - seen.followed, 0);
});
