// Where the reading of each list ends in a look again, with several lists or a look cut short before
// it (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { dropPage } from "@applycalm/core/look-pages";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobOn, lists, NOTHING, ORCHARD, SAFFRON, searched, turn } from "./find-again-setup.ts";
import {
  type Given,
  gives,
  judged,
  LIST,
  longPage,
  pageOf,
  PROVIDER,
  SITE,
} from "./find-flow-setup.ts";

const range = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_none, at) => first + at);

/** Another list of the same site. */
const SECOND = `https://${SITE}/new`;

void test("a list that shares a part with one read before it in the same press is read on", async () => {
  const { flow, look, again, shows, search } = await searched(
    { [LIST]: [1], [SECOND]: [2] },
    {
      behind: lists({ [SECOND]: [5] }),
      // The first list gives 4 and 3, and the second one 5. Then it shows those two, and 6 below them.
      turns: [turn(gives(2)), turn(gives(1)), NOTHING, turn(gives(1)), turn(judged(4))],
      shows: ({ had }, times) =>
        pageOf(times === 1 ? [4, 3] : [6, 2], {
          address: `${SECOND}?page=${String(times + 1)}`,
          had,
        }),
    },
  );
  shows[LIST] = [4, 3, 1];
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.found, found.goesOn, found.jobs.length], [4, "seen", 6]);
});

/** A turn that asks about its provider first. */
const asks: NonNullable<Given["turns"]>[number] = (confirmed) =>
  confirmed?.address === PROVIDER.address
    ? fakeHarness([gives(0)])
    : fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) });

void test("a page taken off while the look waits for a yes to the provider never opens", async () => {
  const { flow, look, workspace, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
    { behind: lists({ [ORCHARD]: [1], [SAFFRON]: [1] }), turns: [asks, asks, NOTHING] },
  );
  await flow.here(again);
  assert.equal((await look(search)).stage, "stopped");
  await workspace(dropPage(search, 2));
  await flow.confirm(String(search));
  const found = await look(search);
  assert.deepEqual(seen.opened, [LIST, SAFFRON]);
  assert.deepEqual(
    found.pages.map(({ address }) => address),
    [LIST, SAFFRON],
  );
  // The two that are left are the whole look.
  assert.deepEqual([found.againAt, found.againOf, found.problem], [2, 2, "nothingNew"]);
});

const ABOUT = "Kestrel Maps, Berlin";
/** The agent's answer with `jobs`, the links of its page from `first` on, with company and place. */
const named = (jobs: readonly number[], first = 1) => {
  const { name, arguments: said } = gives(jobs.length, first);
  const about = { company: "Kestrel Maps", place: "Berlin" };
  const each = said.jobs.map((job, at) => ({ ...job, ...about, title: `Editor ${jobs[at]}` }));
  return turn({ name, arguments: { ...said, jobs: each } });
};

void test("new jobs cut off for want of room keep the list open, as those taken were on it already", async () => {
  const first = range(2, 35);
  // Six of its ten are on the first list too, and there is room for six.
  const ten = range(30, 39);
  const at = jobOn(ORCHARD);
  const read = (had: ReadonlySet<string>) =>
    Promise.resolve(pageOf([...ten, 1], { address: ORCHARD, had, at, about: ABOUT }));
  const { flow, look, again, other, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    {
      behind: { [ORCHARD]: { read } },
      turns: [named(first), named(ten), turn(judged(34)), NOTHING, named(ten.slice(6), 7), NOTHING],
    },
  );
  other.read = (had) => pageOf([...first, 1], { had, about: ABOUT });
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.found, found.goesOn], [34, "more"]);
  // The next press reads the four that had no room.
  await flow.here(again);
  assert.equal((await look(search)).jobs.length, 2 + 34 + 4);
});

void test("a page longer than one turn is given is not said to be seen with jobs in the rest of it", async () => {
  const { flow, look, again, other, search } = await searched(
    { [LIST]: [1] },
    { turns: [NOTHING], shows: () => ({ ends: "end" }) },
  );
  // The agent finds none in the first part, and a known job stands last.
  other.read = (had) => longPage([2, 1], { had });
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.problem, found.goesOn], ["done", null, "more"]);
});

/** A job of another kind of address from its third on. */
const odd = (job: number) => `https://${SITE}/${job > 2 ? "view/a/b/" : "job/"}${String(job)}`;

void test("a job of another shape from a look cut short, under a known one on top, is read on from", async () => {
  let isCut = true;
  const { flow, look, again, other, search } = await searched(
    { [LIST]: [1] },
    {
      turns: [turn(gives(1)), NOTHING, turn(gives(1)), turn(judged(2))],
      shows: ({ had }, _times, { stop }) => {
        if (isCut) void stop?.();
        isCut = false;
        return pageOf([4, 1], { address: `${LIST}&page=2`, had, at: odd });
      },
    },
  );
  other.read = (had) => pageOf([3], { had, at: odd });
  await flow.here(again);
  assert.equal((await look(search)).stage, "stopped");
  // The site put the known job on top.
  other.read = (had) => pageOf([1, 3], { had, at: odd });
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.found, found.jobs.length], [1, 3]);
});
