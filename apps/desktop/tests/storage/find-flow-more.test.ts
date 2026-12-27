// A look for jobs on a list that goes on over more pages: what is read after the first page, and how
// the reading ends (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { lookOf } from "@applycalm/core/job-looks";
import { addEntry } from "@applycalm/core/profile";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import {
  ENTRY,
  flowOn,
  type Given,
  gives,
  HERE,
  judged,
  LIST,
  pageOf,
  started,
} from "./find-flow-setup.ts";

const upTo = (last: number, first = 1) =>
  Array.from({ length: last - first + 1 }, (_none, at) => first + at);
const second = `${LIST}&page=2`;
const third = `${LIST}&page=3`;
const turn = (call: Parameters<typeof fakeHarness>[0][number]) => () => fakeHarness([call]);

/** Reads a list whose first page shows `first`, and says how that ended. */
async function reads(first: readonly number[], given: Given) {
  const made = await flowOn({
    page: { read: (had) => Promise.resolve(pageOf(first, { had })) },
    ...given,
  });
  await made.workspace(addEntry(ENTRY));
  const search = started(await made.flow.here(HERE));
  return { ...made, search, found: await made.look(search) };
}
const more = (search: number) => ({
  search: String(search),
  page: null,
  wishes: [],
  agreed: null,
  more: true,
});

void test("a list is read page after page, and its jobs are compared once at the end", async () => {
  const asked: number[][] = [];
  const { found, seen } = await reads(upTo(2), {
    turns: [turn(gives(2)), turn(gives(3)), turn(gives(1, 4)), turn(judged(6))],
    shows: ({ had, most }, times) => {
      asked.push([had.size, most]);
      if (times === 1) return pageOf(upTo(5, 3), { address: second, had });
      // The same page with one job more, as "Load more" leaves it.
      return times === 2 ? pageOf(upTo(6, 3), { address: second, had }) : { ends: "end" };
    },
  });
  assert.deepEqual(asked, [
    [2, 40],
    [5, 39],
    [6, 38],
  ]);
  assert.deepEqual(
    [found.stage, found.problem, found.found, found.pagesRead, found.goesOn, found.pageUrl],
    ["done", null, 6, 2, "end", second],
  );
  assert.ok(found.jobs.every(({ verdict }) => verdict === "look"));
  assert.deepEqual([seen.turns, seen.follows, seen.told], [4, 0, ["1 found 6"]]);
});

void test("a look takes forty jobs, says that there may be more and goes on after a press", async () => {
  const shown = (had: ReadonlySet<string>) => pageOf(upTo(50, 26), { address: second, had });
  // The browser stands on the page the reading came to.
  let first = true;
  const { found, flow, seen, look, search } = await reads(upTo(25), {
    turns: [
      turn(gives(25)),
      turn(gives(25)),
      turn(judged(40)),
      turn(gives(10, 16)),
      turn(judged(10)),
    ],
    shows: ({ had }, times) => (times === 1 ? shown(had) : { ends: "end" }),
    page: { read: (had) => Promise.resolve(first ? pageOf(upTo(25), { had }) : shown(had)) },
  });
  const ends = (now: typeof found) => [now.jobs.length, now.found, now.leftOnPage, now.goesOn];
  assert.deepEqual(ends(found), [40, 40, 10, "more"]);
  assert.equal(seen.shown, 1);
  first = false;
  seen.address = second;
  assert.equal(started(await flow.here(more(search))), search);
  assert.deepEqual(ends(await look(search)), [50, 10, 0, "end"]);
});

void test("a look with forty jobs at the end of its list says that it ends there", async () => {
  for (const after of ["end", "more"] as const) {
    const { found, seen } = await reads(upTo(40), {
      turns: [turn(gives(40)), turn(judged(40))],
      after,
    });
    assert.deepEqual([found.jobs.length, found.goesOn, seen.shown], [40, after, 0]);
  }
});

void test("a press to read on shows more at once when the page has no job left", async () => {
  const { found, flow, seen, look, search } = await reads(upTo(40), {
    turns: [turn(gives(40)), turn(judged(40)), turn(gives(2, 41)), turn(judged(2))],
    after: "more",
    shows: ({ had }, times) =>
      times === 1 ? pageOf(upTo(42), { address: LIST, had }) : { ends: "end" },
  });
  assert.equal(found.goesOn, "more");
  assert.equal(started(await flow.here(more(search))), search);
  const next = await look(search);
  assert.deepEqual([next.jobs.length, next.found, next.goesOn], [42, 2, "end"]);
  // No turn read the page the search had already.
  assert.equal(seen.turns, 4);
});

void test("a list that shows a page again, or no job the look has not, ends there", async () => {
  const round = await reads(upTo(2), {
    turns: [turn(gives(2)), turn(gives(2)), turn(judged(4))],
    shows: ({ had }, times) =>
      times === 1
        ? pageOf(upTo(4, 3), { address: second, had })
        : pageOf(upTo(2), { address: LIST, had }),
  });
  assert.deepEqual([round.found.goesOn, round.found.jobs.length], ["end", 4]);
  assert.equal(round.seen.turns, 3, "no turn read the page it came back to");
  const same = await reads(upTo(2), {
    turns: [turn(gives(2)), turn(gives(0)), turn(judged(2))],
    shows: ({ had }) => pageOf(upTo(2), { address: second, had }),
  });
  assert.deepEqual([same.found.goesOn, same.seen.shown, same.seen.turns], ["end", 1, 3]);
  assert.equal(same.found.problem, null);
});

void test("pages whose jobs the list has from before are passed on the way to new ones", async () => {
  const pages = [LIST, second, third];
  const { flow, look, search } = await reads(upTo(2), {
    turns: [
      turn(gives(2)),
      turn(gives(2)),
      turn(judged(4)),
      turn(gives(0)),
      turn(gives(0)),
      turn(gives(2)),
      turn(judged(2)),
    ],
    shows: ({ had }, times) => {
      // The person took the page after its second part, and began again at the first.
      const at = [1, undefined, 1, 2, undefined][times - 1];
      if (at === undefined) return { ends: times === 2 ? "taken" : "end" };
      return pageOf(upTo(at * 2 + 2, at * 2 + 1), { address: pages[at] ?? "", had });
    },
  });
  const again = started(await flow.here({ ...HERE, search: String(search), wishes: [] }));
  const next = await look(again);
  assert.deepEqual([next.jobs.length, next.found, next.goesOn], [6, 2, "end"]);
});

void test("the jobs read stay and are compared, whatever ends the reading", async () => {
  for (const ends of ["taken", "away", "signIn", "byHand"] as const) {
    const { found } = await reads(upTo(2), {
      turns: [turn(gives(2)), turn(judged(2))],
      shows: () => ({ ends }),
    });
    assert.deepEqual([found.stage, found.problem, found.goesOn], ["done", null, ends]);
    assert.ok(found.jobs.every(({ verdict }) => verdict === "look"));
  }
});

void test("the person's press is told while the AI still sorts what was read", async () => {
  const at = Promise.withResolvers<void>();
  const goes = Promise.withResolvers<void>();
  const { flow, workspace, seen, look } = await flowOn({
    page: { read: (had) => Promise.resolve(pageOf(upTo(2), { had })) },
    turns: [
      () =>
        fakeHarness([gives(2)], {}, async () => {
          at.resolve();
          await goes.promise;
        }),
      turn(judged(2)),
    ],
    shows: () => ({ ends: "taken" }),
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.here(HERE));
  await at.promise;
  seen.leaves?.("taken");
  const now = await workspace(lookOf(search));
  assert.deepEqual([now.stage, now.goesOn, now.jobs.length], ["reading", "taken", 0]);
  goes.resolve();
  const found = await look(search);
  assert.deepEqual([found.stage, found.goesOn, found.jobs.length], ["done", "taken", 2]);
});

void test("Stop while more is shown keeps the jobs read, and there may be more", async () => {
  const { found, seen } = await reads(upTo(2), {
    turns: [turn(gives(2))],
    shows: (_ask, _times, now) => {
      void now.stop?.();
      return { ends: "more" };
    },
  });
  assert.deepEqual([found.stage, found.jobs.length, found.goesOn], ["stopped", 2, "more"]);
  assert.deepEqual([seen.turns, seen.follows], [1, 0]);
});

void test("a list that does not open beside the search is read on by the person's press", async () => {
  const { found, seen } = await reads(upTo(2), {
    turns: [turn(gives(2)), turn(judged(2))],
    staysFails: true,
  });
  assert.deepEqual([found.stage, found.goesOn, seen.shown], ["done", "byHand", 0]);
});
