// A look again at the lists of a search, on one press
// (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { listLooks } from "@applycalm/core/job-looks";
import { forgetSite } from "@applycalm/core/look-sites";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { lists, NOTHING, ORCHARD, SAFFRON, searched, turn } from "./find-again-setup.ts";
import { CODEX, gives, judged, LIST, pageOf, SITE, started } from "./find-flow-setup.ts";

void test("a look again stops at the jobs from before, and says how many are new", async () => {
  const { flow, look, workspace, seen, shows, again, search } = await searched(
    { [LIST]: [1, 2] },
    { turns: [turn(gives(2)), turn(judged(2))] },
  );
  // The newest stand first.
  shows[LIST] = [4, 3, 1, 2];
  assert.equal(started(await flow.here(again)), search);
  const found = await look(search);
  assert.deepEqual(
    [found.stage, found.problem, found.found, found.goesOn, found.jobs.length],
    ["done", null, 2, "seen", 4],
  );
  assert.deepEqual([found.againAt, found.againOf], [1, 1]);
  // Nothing more of the list was shown, and nobody holds its page.
  assert.deepEqual([seen.shown, seen.follows, seen.watches - seen.followed], [0, 0, 0]);
  assert.deepEqual(seen.told, ["1 found 2"]);
  assert.deepEqual(seen.opened, [LIST]);
  assert.equal((await workspace(listLooks))[0]?.fresh, 4);
});

void test("a look again with nothing new says so", async () => {
  const { flow, look, again, seen, search } = await searched(
    { [LIST]: [1, 2] },
    { turns: [NOTHING] },
  );
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.problem, found.found], ["done", "nothingNew", 0]);
  assert.deepEqual(seen.told, ["1 none 0"]);
});

void test("a look again goes on while the last job of the page is new", async () => {
  const { flow, look, again, shows, seen, search } = await searched(
    { [LIST]: [1, 2] },
    {
      turns: [turn(gives(1, 2)), turn(gives(1)), turn(judged(2))],
      shows: ({ had }) => pageOf([4, 1], { address: `${LIST}&page=2`, had }),
    },
  );
  // A job from before that the site puts on top says nothing of those under it.
  shows[LIST] = [2, 3];
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.found, found.goesOn, found.pagesRead, seen.shown], [2, "seen", 2, 1]);
});

void test("the lists of a search are looked at one after another, and their jobs compared once", async () => {
  const { flow, look, again, shows, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
    {
      behind: { ...lists({ [SAFFRON]: [3, 2, 1] }), [ORCHARD]: "notOpened" },
      turns: [turn(gives(1)), turn(gives(2)), turn(judged(3))],
    },
  );
  shows[LIST] = [2, 1];
  const { turns } = seen;
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.found, found.againAt, found.againOf], ["done", 3, 3, 3]);
  assert.equal(seen.turns - turns, 3);
  assert.deepEqual(seen.opened, [LIST, ORCHARD, SAFFRON]);
  // The tab that shows the last list stays.
  assert.deepEqual([seen.closed, seen.held, seen.watches - seen.followed], [[], 0, 0]);
  assert.deepEqual(
    found.pages.map(({ trouble }) => trouble),
    [null, "notOpened", null],
  );
  assert.ok(found.jobs.every(({ verdict }) => verdict !== null));
  assert.deepEqual(seen.told, ["1 found 3"]);
});

void test("the tab of a list closes as the next one opens", async () => {
  const { flow, look, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
    { behind: lists({ [ORCHARD]: [1], [SAFFRON]: [1] }), turns: [NOTHING, NOTHING, NOTHING] },
  );
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.problem, seen.closed], ["nothingNew", [ORCHARD]]);
  // Each comes in the place of the one before it, the first of which was on show.
  assert.deepEqual(seen.after, [7, 2]);
});

void test("a site with no yes shows its card, and a yes reads its list and then the others", async () => {
  const { flow, look, workspace, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { behind: lists({ [ORCHARD]: [1] }), turns: [NOTHING, NOTHING] },
  );
  await workspace(forgetSite(SITE));
  const asked = await flow.here(again);
  assert.ok(asked.kind === "ask");
  assert.deepEqual([asked.site, asked.page], [SITE, "1"]);
  assert.ok(flow.holds({ search: String(search), page: "1" }));
  // The yes reads the page that is open, and goes on with the others.
  const agreed = { site: SITE, to: CODEX };
  await flow.here({ ...again, page: asked.page, agreed });
  assert.equal((await look(search)).againOf, 2);
  assert.deepEqual(seen.opened, [LIST, ORCHARD]);
});

void test("a no to the card of the first list leaves the others to look at", async () => {
  const { flow, look, workspace, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { turns: [NOTHING] },
  );
  await workspace(forgetSite(SITE));
  await flow.here({ ...again, skip: ["1"] });
  const found = await look(search);
  assert.deepEqual(seen.opened, [ORCHARD]);
  assert.deepEqual([found.againAt, found.againOf, found.problem], [2, 2, "nothingNew"]);
  assert.deepEqual(
    found.pages.map(({ trouble, inLook }) => [trouble, inLook]),
    [
      ["needsYes", true],
      [null, true],
    ],
  );
});

void test("a yes counts for the page of its card alone, and the next list still opens", async () => {
  const { flow, look, workspace, again, other, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { turns: [NOTHING] },
  );
  await workspace(forgetSite(SITE));
  const asked = await flow.here(again);
  assert.ok(asked.kind === "ask");
  // The first page can't be read once it is agreed to. The second one then opens as any other does.
  other.read = () => ({ refused: "unreadable" });
  await flow.here({ ...again, page: asked.page, agreed: { site: SITE, to: CODEX } });
  assert.deepEqual(seen.opened, [LIST, ORCHARD]);
  assert.equal((await look(search)).pages[0]?.trouble, "unreadable");
});

void test("a no to the card of the only list reads nothing and says nothing more", async () => {
  const { flow, look, workspace, again, seen, search } = await searched({ [LIST]: [1] });
  await workspace(forgetSite(SITE));
  await flow.here(again);
  const { reads } = seen;
  assert.deepEqual(await flow.here({ ...again, skip: ["1"] }), {
    kind: "refused",
    why: "cancelled",
  });
  assert.equal(seen.reads, reads);
  assert.equal((await look(search)).pages[0]?.trouble, "needsYes");
});

void test("a later list with no yes, a password or no jobs is left, with why on its row", async () => {
  const { flow, look, workspace, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
    {
      behind: {
        ...lists({ [ORCHARD]: [1] }),
        [SAFFRON]: { read: () => Promise.resolve({ refused: "signIn" }) },
      },
      turns: [NOTHING],
    },
  );
  // With no yes it is not even opened, as its site would see the person come.
  await workspace(forgetSite(new URL(ORCHARD).host));
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.problem], ["done", "nothingNew"]);
  assert.deepEqual(seen.opened, [LIST, SAFFRON]);
  assert.deepEqual(
    found.pages.map(({ trouble, signIn }) => [trouble, signIn]),
    [
      [null, false],
      ["needsYes", false],
      [null, true],
    ],
  );
});

void test("the only list that shows no jobs any more says so, and one of two ends nothing", async () => {
  const only = await searched({ [LIST]: [1] }, { turns: [NOTHING] });
  only.shows[LIST] = [];
  await only.flow.here(only.again);
  const alone = await only.look(only.search);
  assert.deepEqual([alone.stage, alone.problem], ["done", null]);
  assert.equal(alone.pages[0]?.trouble, "noList");
  const { flow, look, again, shows, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { behind: lists({ [ORCHARD]: [2, 1] }), turns: [NOTHING, turn(gives(1)), turn(judged(1))] },
  );
  shows[LIST] = [];
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.found], ["done", 1]);
  assert.equal(found.pages[0]?.trouble, "noList");
});

void test("the person's press in a list leaves the ones after it", async () => {
  const { flow, look, again, shows, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { shows: () => ({ ends: "taken" }), turns: [turn(gives(1)), turn(judged(1))] },
  );
  shows[LIST] = [2];
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.goesOn, found.found], ["done", "taken", 1]);
  assert.deepEqual([found.againAt, found.againOf, seen.opened], [1, 2, [LIST]]);
});

void test("a Stop while the next list opens ends the look, and keeps what was found", async () => {
  const { flow, look, again, shows, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { atBehind: ({ stop }) => void stop?.(), turns: [turn(gives(1))] },
  );
  shows[LIST] = [2, 1];
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.found, found.jobs.length], ["stopped", 1, 3]);
  assert.deepEqual([seen.held, seen.watches - seen.followed], [0, 0]);
});

void test("one press takes forty new jobs from all its lists together", async () => {
  const many = Array.from({ length: 30 }, (_none, at) => at + 10);
  const { flow, look, again, shows, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
    {
      behind: lists({ [ORCHARD]: [...many, 1] }),
      turns: [turn(gives(30)), turn(gives(30)), turn(judged(40))],
    },
  );
  shows[LIST] = [...many, 1];
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.found, found.goesOn, found.againAt], [40, "more", 2]);
  assert.deepEqual(seen.opened, [LIST, ORCHARD]);
});

void test("a press in the page while the agent reads its last jobs leaves the other lists too", async () => {
  let leaves: (() => void) | undefined;
  const { flow, look, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    {
      turns: [
        () => {
          leaves?.();
          return fakeHarness([gives(0)]);
        },
      ],
    },
  );
  leaves = () => seen.leaves?.("taken");
  const { opened } = seen;
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.goesOn, found.againAt, opened], ["taken", 1, [LIST]]);
});

void test("a look again opens no list on a site an organisation keeps the agent off, first or later", async (t) => {
  t.after(() => keepOffSites([]));
  for (const [off, opened, troubles] of [
    [LIST, [ORCHARD], ["keptOff", null]],
    [ORCHARD, [LIST], [null, "keptOff"]],
  ] as const) {
    keepOffSites([]);
    const { flow, look, again, seen, search } = await searched(
      { [LIST]: [1], [ORCHARD]: [1] },
      { behind: lists({ [ORCHARD]: [1] }), turns: [NOTHING, NOTHING] },
    );
    keepOffSites([new URL(off).hostname]);
    await flow.here(again);
    const { pages } = await look(search);
    assert.deepEqual(seen.opened, opened);
    assert.deepEqual(
      pages.map(({ trouble }) => trouble),
      troubles,
    );
  }
});

void test("a list that goes on to a site an organisation keeps the agent off says so", async (t) => {
  t.after(() => keepOffSites([]));
  const portal = "https://portal.harbour-university.example/jobs";
  const { flow, look, again, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { behind: { [ORCHARD]: { address: portal, wentOn: true } }, turns: [NOTHING, NOTHING] },
  );
  keepOffSites([new URL(portal).hostname]);
  await flow.here(again);
  assert.deepEqual(
    (await look(search)).pages.map(({ trouble }) => trouble),
    [null, "keptOff"],
  );
});
