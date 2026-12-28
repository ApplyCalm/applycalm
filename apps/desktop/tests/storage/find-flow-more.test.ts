// A look for jobs on a list that goes on over more pages: what is read after the first page, and how
// the reading ends (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { lookOf } from "@applycalm/core/job-looks";
import { addEntry } from "@applycalm/core/profile";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Settings } from "../../src/shared/settings.ts";
import {
  ENTRY,
  flowOn,
  type Given,
  gives,
  HERE,
  judged,
  LIST,
  longPage,
  pageOf,
  PROVIDER,
  SITE,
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
const more = (search: number) => {
  const ask = { ...HERE, wishes: [], agreed: null, more: true };
  return { ...ask, search: String(search) };
};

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
  // Before the check, as a turn that waits on would keep a failed run open.
  goes.resolve();
  assert.deepEqual([now.stage, now.goesOn, now.jobs.length], ["reading", "taken", 0]);
  const found = await look(search);
  assert.deepEqual([found.stage, found.goesOn, found.jobs.length], ["done", "taken", 2]);
});

/** A turn that asks about its provider first. */
const asks: NonNullable<Given["turns"]>[number] = (confirmed) =>
  confirmed?.address === PROVIDER.address
    ? fakeHarness([gives(2)])
    : fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) });

void test("a question about the provider keeps the hold on the list until it is settled", async () => {
  const given: Given = {
    turns: [turn(gives(2)), asks, asks, turn(judged(4))],
    shows: ({ had }, times) =>
      times === 1 ? pageOf(upTo(4, 3), { address: second, had }) : { ends: "end" },
  };
  const { found, flow, seen, look, search } = await reads(upTo(2), given);
  assert.deepEqual([found.stage, seen.follows], ["stopped", 1]);
  assert.equal(started(await flow.confirm(String(search))), search);
  const next = await look(search);
  assert.deepEqual([next.stage, next.jobs.length, next.goesOn], ["done", 4, "end"]);
  // The same hold, so a press of the person's meanwhile counts.
  assert.deepEqual([seen.followed, seen.follows], [1, 0]);
  const removed = await reads(upTo(2), given);
  assert.equal(removed.seen.follows, 1);
  await removed.flow.remove(String(removed.search));
  assert.equal(removed.seen.follows, 0);
  const left = await reads(upTo(2), given);
  await left.flow.quit();
  assert.equal(left.seen.follows, 0);
});

void test("a press to read on has a turn read what the person showed there themselves", async () => {
  let shown = 40;
  const { flow, look, search, seen } = await reads(upTo(40), {
    page: {
      read: (had) => Promise.resolve(pageOf(upTo(shown), { had })),
    },
    turns: [turn(gives(40)), turn(judged(40)), turn(gives(2, 41)), turn(judged(2))],
    after: "more",
  });
  // The same address with two jobs more.
  shown = 42;
  await flow.here(more(search));
  const next = await look(search);
  assert.deepEqual([next.jobs.length, next.found, next.goesOn], [42, 2, "end"]);
  assert.deepEqual([seen.turns, seen.shown], [4, 1]);
});

/** The answer that gives one `job`, and asks about its facts `labels`. */
const asking = (job: number, labels: readonly string[]) => {
  const { name, arguments: said } = gives(1, job);
  const facts = labels.map((label) => ({ label, kind: "must", quote: `Editor ${String(job)}` }));
  const jobs = said.jobs.map((one) => ({ ...one, facts }));
  return { name, arguments: { ...said, jobs, questions: labels } };
};

void test("the pages of one press ask three questions in all", async () => {
  const names = ["German", "French", "Dutch", "Danish"];
  const { found } = await reads([1], {
    turns: [turn(asking(1, names.slice(0, 2))), turn(asking(2, names.slice(1))), turn(judged(2))],
    shows: ({ had }, times) => (times === 1 ? pageOf(upTo(2), { had }) : { ends: "end" }),
  });
  assert.deepEqual(
    found.filters.map(({ label }) => label),
    names.slice(0, 3),
  );
});

void test("a next page nobody read yet is read by the next press, and not passed", async () => {
  let onSecond = false;
  const { flow, look, search, found } = await reads(upTo(2), {
    page: {
      read: (had) =>
        Promise.resolve(
          onSecond ? pageOf(upTo(4, 3), { address: second, had }) : pageOf(upTo(2), { had }),
        ),
    },
    turns: [
      turn(gives(2)),
      // The AI ended there without an answer.
      () => fakeHarness([]),
      turn(judged(2)),
      turn(gives(2)),
      turn(judged(2)),
    ],
    shows: ({ had }, times) => {
      if (times > 1) return { ends: "end" };
      onSecond = true;
      return pageOf(upTo(4, 3), { address: second, had });
    },
  });
  assert.deepEqual([found.stage, found.pageUrl, found.jobs.length], ["failed", second, 2]);
  await flow.judge(String(search));
  await look(search);
  await flow.here(more(search));
  const next = await look(search);
  assert.deepEqual([next.jobs.length, next.found, next.goesOn], [4, 2, "end"]);
});

/** Reads a list again that begins with two of the 30 jobs the search has and goes on in `parts`. */
const readAgain = async (parts: number) => {
  let again = false;
  const { flow, look, search } = await reads(upTo(30), {
    turns: [turn(gives(30)), turn(judged(30)), turn(gives(0))],
    page: { read: (had) => Promise.resolve(pageOf(upTo(again ? 2 : 30), { had })) },
    shows: ({ had }, times) =>
      again && times - 1 <= parts ? pageOf(upTo(times * 2), { had }) : { ends: "end" },
  });
  again = true;
  started(await flow.here({ ...HERE, search: String(search), wishes: [] }));
  return look(search);
};

void test("parts of one page whose jobs the list has are passed, five at most", async () => {
  assert.equal((await readAgain(5)).goesOn, "end");
  // The sixth with nothing new is the last, and says nothing of what comes after it.
  assert.equal((await readAgain(6)).goesOn, "more");
});

/** A list may have jobs of an employer's own site too, which look like none of the others. */
const elsewhere = (job: number) =>
  job > 40 ? `https://careers.example.org/o${String(job)}/apply` : `https://${SITE}/job/${job}`;

void test("jobs a turn gave beyond the forty are left on the page, wherever they are", async () => {
  const { found } = await reads(upTo(25), {
    turns: [turn(gives(25)), turn(gives(40)), turn(judged(40))],
    shows: ({ had }) => pageOf(upTo(65, 26), { address: second, had, at: elsewhere }),
  });
  assert.deepEqual([found.jobs.length, found.leftOnPage, found.goesOn], [40, 25, "more"]);
});

void test("a long page whose second part has no new job is gone on from", async () => {
  for (const address of [second, LIST]) {
    const shown: number[] = [];
    // The part that grew begins with the two jobs from before.
    const grown = address === LIST ? 3 : 1;
    const { found } = await reads(upTo(2), {
      turns: [
        turn(gives(2)),
        turn(gives(2, grown)),
        turn(gives(0)),
        turn(gives(1)),
        turn(judged(5)),
      ],
      shows: ({ had, most }, times) => {
        shown.push(most);
        const first = 4 - grown;
        if (times === 1) return longPage(upTo(6, first), { address, had });
        // The rest of that page, which the turn finds nothing in.
        if (times === 2) return pageOf(upTo(6, first), { address, had });
        return times === 3 ? pageOf([7], { address: third, had }) : { ends: "end" };
      },
    });
    // An ask with no press to it reads the page again.
    assert.deepEqual(shown, [40, 0, 39, 38]);
    assert.deepEqual([found.jobs.length, found.goesOn], [5, "end"]);
  }
});

void test("the whole list goes to the AI that was at work at the press", async () => {
  let settings: Settings = { language: "en", appearance: "system" };
  const picked: unknown[] = [];
  const by =
    (call: Parameters<typeof fakeHarness>[0][number]): NonNullable<Given["turns"]>[number] =>
    (_confirmed, setup) => {
      picked.push(setup.model ?? null);
      return fakeHarness([call]);
    };
  await reads(upTo(2), {
    agent: () => settings,
    turns: [by(gives(2)), by(gives(2)), by(judged(4))],
    shows: ({ had }, times) => {
      settings = { ...settings, codexModel: "another" };
      return times === 1 ? pageOf(upTo(4, 3), { address: second, had }) : { ends: "end" };
    },
  });
  assert.deepEqual(picked, [null, null, null]);
});

void test("a list opened again at its first page is read on after the jobs it gave", async () => {
  let again = false;
  const { flow, look, search } = await reads(upTo(40), {
    turns: [turn(gives(40)), turn(judged(40)), turn(gives(0)), turn(gives(6, 41)), turn(judged(6))],
    after: "more",
    page: { read: (had) => Promise.resolve(pageOf(upTo(again ? 20 : 40), { had })) },
    // Its "Load more" shows the other twenty jobs from before, and then the six new ones.
    shows: ({ had }, times) =>
      times > 2 ? { ends: "end" } : pageOf(upTo(times === 1 ? 40 : 46), { had }),
  });
  again = true;
  await flow.here(more(search));
  const { jobs, found, goesOn } = await look(search);
  assert.deepEqual([jobs.length, found, goesOn], [46, 6, "end"]);
});

void test("a next page with no job is said to show none, and not to end the list", async () => {
  const { found } = await reads(upTo(2), {
    turns: [turn(gives(2)), turn(gives(0)), turn(judged(2))],
    shows: () => pageOf([], { address: second }),
  });
  assert.deepEqual([found.stage, found.goesOn, found.problem], ["done", "empty", null]);
});

/** What a press on the list of a search says of its jobs, as its next part `ends` the reading. */
const problemAt = async (ends: "taken" | "end") => {
  const made = await reads(upTo(2), {
    turns: [turn(gives(2)), turn(judged(2)), turn(gives(2))],
    shows: () => ({ ends }),
  });
  await made.flow.here({ ...HERE, search: String(made.search), wishes: [] });
  return (await made.look(made.search)).problem;
};

void test("no new job is said only of a list that was read to its end", async () => {
  assert.equal(await problemAt("end"), "nothingNew");
  assert.equal(await problemAt("taken"), null);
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

void test("the hold on the page begins before it is read, and ends when there is no list", async () => {
  const held: number[] = [];
  const atRead: Given["atRead"] = ({ watches }) => held.push(watches);
  const pressed = async (given: Given) => {
    const { flow, seen } = await flowOn({ ...given, atRead });
    await flow.here(HERE);
    await flow.settled();
    return seen.watches;
  };
  assert.equal(await pressed({ read: { refused: "unreadable" } }), 0);
  assert.equal(await pressed({ read: { refused: "signIn" } }), 0);
  // The list that is followed has the hold from there on.
  assert.equal(await pressed({ turns: [turn(gives(2))] }), 1);
  assert.deepEqual(held, [1, 1, 1]);
});

void test("a list that does not open beside the search is read on by the person's press", async () => {
  const { found, seen } = await reads(upTo(2), {
    turns: [turn(gives(2)), turn(judged(2))],
    staysFails: true,
  });
  assert.deepEqual([found.stage, found.goesOn, seen.shown], ["done", "byHand", 0]);
});
