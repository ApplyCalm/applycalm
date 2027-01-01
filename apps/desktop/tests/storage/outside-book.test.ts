// What the person's answer to a job from outside ApplyCalm leaves behind, also when it can't be
// kept (ARCHITECTURE §3.7), on a real workspace.
import assert from "node:assert/strict";
import { mkdirSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listApplications } from "@applycalm/core/applications";
import { waitsOrNext } from "@applycalm/core/next-step";
import { addProposed, type ProposedJob } from "@applycalm/core/other-applications";
import type { OutsideCame } from "@applycalm/harness-bridge/tools/outside";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { type BookOptions, HourOfCards, OutsideBook } from "../../src/main/outside-book.ts";
import {
  keepIn,
  type KeptProposal,
  keptIn,
  marksOf,
  newKept,
  OUTSIDE_FILE,
  type OutsideKept,
} from "../../src/main/outside-file.ts";
import { PhoneNeeds } from "../../src/main/phone-needs.ts";
import { waitsNow } from "../../src/main/waits-now.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { refusalOf } from "../outside-agent.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { agentOf, GRID, inOutside, LIMIT, LINK } from "./outside-setup.ts";

const OTHER_LINK = "https://harbor-grid.example/jobs/8";

/** A book on `workspace` that keeps what it holds through `save`. */
function bookOn(
  workspace: Workspace,
  kept: OutsideKept,
  save: BookOptions["save"] = async () => {},
  holdMs = 1,
) {
  const failed: unknown[] = [];
  let cards = 0;
  const book = new OutsideBook(kept, {
    workspace,
    hour: new HourOfCards(),
    now: () => 0,
    holdMs,
    nextCard: () => (cards += 1),
    save,
    turned: () => {},
    added: () => {},
    failed: (error) => failed.push(error),
  });
  const propose = (job: ProposedJob) => book.propose(job, new AbortController().signal);
  const answer = (allowed: boolean) => {
    assert.ok(book.job !== undefined, "a card waits");
    return book.answer({ card: book.job.card, allowed });
  };
  return { book, propose, answer, failed };
}

const waits = (came: OutsideCame) => {
  assert.ok("state" in came && came.state === "waitsForYes", JSON.stringify(came));
  return came.proposal;
};
const wordsOf = (came: OutsideCame) => ("no" in came ? came.no : JSON.stringify(came));

void test(
  "a yes that can't be kept adds nothing and says so, and the job can come again",
  LIMIT,
  () =>
    inOutside(async (outside) => {
      const { agents, data, workspace } = outside;
      await agents.turn(true);
      const agent = await agentOf(outside);
      const came = agent.propose(GRID);
      const { card } = await outside.card();
      // The card's own save has to be over before the next one is stopped.
      while ((await keptIn(data))?.proposals.length !== 1) await new Promise(setImmediate);
      const inTheWay = join(data, `${OUTSIDE_FILE}.next`);
      mkdirSync(inTheWay);
      assert.deepEqual(await agents.answer({ card, allowed: true }), { ended: "failed" });
      assert.match(await refusalOf(came), /could not add this job/);
      assert.deepEqual(await workspace(listApplications), []);
      rmdirSync(inTheWay);
      const again = agent.propose(GRID);
      const next = await outside.card();
      await agents.answer({ card: next.card, allowed: true });
      await again;
      assert.equal((await workspace(listApplications)).length, 1);
    }),
);

void test(
  "a job added while its answer could not be kept is not added again after a restart",
  LIMIT,
  () =>
    inWorkspace(async (workspace) => {
      let onDisk = newKept();
      const full = { is: false };
      const save = async (next: OutsideKept) => {
        if (full.is) throw new Error("The disk is full.");
        onDisk = next;
      };
      const filling: Workspace = async (work) => {
        const made = await workspace(work);
        full.is = true;
        return made;
      };
      const first = bookOn(filling, onDisk, save);
      const proposal = waits(await first.propose(GRID));
      assert.ok("added" in (await first.answer(true)));
      assert.equal(first.failed.length, 1);
      full.is = false;
      const later = bookOn(workspace, onDisk, save);
      assert.match(wordsOf(await later.propose(GRID)), /said yes to this job before/);
      assert.match(wordsOf(await later.book.stateOf(proposal)), /said yes to this job before/);
      assert.equal(later.book.job, undefined);
      assert.equal((await workspace(listApplications)).length, 1);
    }),
);

void test("a job whose adding fails half way is in no list, so it can come again", LIMIT, () =>
  inWorkspace(async (workspace) => {
    // A row that this version cannot read ends the read after the job is written.
    const newer = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const id = yield* addProposed({ company: "Quarry", role: "Mason" }, "outside");
      yield* sql`UPDATE applications SET language = x'00' WHERE id = ${id}`;
      return id;
    });
    const id = await workspace(newer);
    const { propose, answer, failed } = bookOn(workspace, newKept());
    waits(await propose(GRID));
    assert.deepEqual(await answer(true), { ended: "failed" });
    assert.equal(failed.length, 1);
    const count = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql`SELECT id FROM applications`;
    });
    assert.equal((await workspace(count)).length, 1);
    await workspace(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE applications SET language = NULL WHERE id = ${id}`,
      ),
    );
    waits(await propose(GRID));
    assert.ok("added" in (await answer(true)));
  }),
);

void test("the person and the agent hear an answer once it is kept", LIMIT, () =>
  inWorkspace(async (workspace) => {
    for (const allowed of [true, false]) {
      const order: string[] = [];
      const save = async ({ proposals }: OutsideKept) => {
        await new Promise(setImmediate);
        const last = proposals.at(-1);
        if (last?.refused === true || last?.added !== undefined) order.push("kept");
      };
      const { propose, answer } = bookOn(workspace, newKept(), save, 10_000);
      const came = propose({ ...GRID, role: `Role ${allowed}` }).then(() => order.push("agent"));
      await answer(allowed);
      order.push("person");
      await came;
      assert.equal(order[0], "kept", order.join());
      assert.equal(order.length, 3);
    }
  }),
);

void test("no agent can count its way to another one's proposal", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const { book, propose, answer } = bookOn(workspace, newKept());
    const first = waits(await propose(GRID));
    await answer(true);
    const second = waits(await propose({ ...GRID, role: "Engineer" }));
    assert.ok(Math.abs(second - first) > 1000, `${first} and ${second}`);
    for (const guess of [1, 2, second - 1, first + 1])
      assert.match(wordsOf(await book.stateOf(guess)), /knows no proposal/);
  }),
);

void test("a number stays with the posting it was given for", LIMIT, () =>
  inWorkspace(async (workspace) => {
    let onDisk = newKept();
    const save = async (kept: OutsideKept) => {
      onDisk = kept;
    };
    const given: number[] = [];
    for (const job of [{ ...GRID, link: LINK }, GRID, { ...GRID, link: OTHER_LINK }]) {
      const { book, propose } = bookOn(workspace, onDisk, save);
      given.push(waits(await propose(job)));
      await book.close();
    }
    assert.equal(new Set(given).size, 3, given.join());
    const { book, propose, answer } = bookOn(workspace, onDisk, save);
    const [first = 0, second = 0, third = 0] = given;
    assert.equal(waits(await propose({ ...GRID, link: OTHER_LINK })), third, "it comes again");
    await answer(true);
    for (const proposal of [first, second])
      assert.deepEqual(await book.stateOf(proposal), { proposal, state: "notAdded" });
    assert.deepEqual(await book.stateOf(third), { proposal: third, state: "needs_you" });
  }),
);

void test("a no that can't be saved says so, and holds while the app runs", LIMIT, () =>
  inWorkspace(async (workspace) => {
    let onDisk = newKept();
    const full = { is: false };
    const save = async (next: OutsideKept) => {
      if (full.is) throw new Error("The disk is full.");
      onDisk = next;
    };
    const { propose, answer, failed } = bookOn(workspace, onDisk, save);
    waits(await propose(GRID));
    full.is = true;
    assert.deepEqual(await answer(false), { ended: "refusedNotSaved" });
    assert.equal(failed.length, 1);
    assert.match(wordsOf(await propose(GRID)), /said no/);
    assert.ok(onDisk.proposals.every(({ refused }) => refused === undefined));
    full.is = false;
    waits(await propose({ ...GRID, role: "Engineer" }));
    assert.ok(
      onDisk.proposals.some(({ refused }) => refused === true),
      "it goes out with the next",
    );
    assert.deepEqual(await answer(false), { ended: "refused" });
  }),
);

/** Leaves a card of `job` unanswered, as Off does, then answers one of `next` with a no. */
async function refusedAfter(workspace: Workspace, job: ProposedJob, next: ProposedJob) {
  let onDisk = newKept();
  const save = async (kept: OutsideKept) => {
    onDisk = kept;
  };
  const before = bookOn(workspace, onDisk, save);
  const first = waits(await before.propose(job));
  await before.book.close();
  const later = bookOn(workspace, onDisk, save);
  assert.notEqual(waits(await later.propose(next)), first, "another posting");
  await later.answer(false);
  return later;
}

void test("a no to one link leaves another link of the same names open", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const { propose } = await refusedAfter(workspace, GRID, { ...GRID, link: LINK });
    assert.match(wordsOf(await propose({ ...GRID, link: LINK })), /said no/);
    waits(await propose({ ...GRID, link: OTHER_LINK }));
  }),
);

void test("a no to the names with no link holds for every link of them", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const { propose } = await refusedAfter(workspace, { ...GRID, link: LINK }, GRID);
    for (const link of [LINK, OTHER_LINK])
      assert.match(wordsOf(await propose({ ...GRID, link })), /said no/);
  }),
);

void test("a no holds after hundreds of newer proposals", LIMIT, () =>
  inOutside(
    async (outside) => {
      const { key } = newKept();
      const marks = (role: string) => marksOf(key, { ...GRID, role });
      const newer = Array.from({ length: 250 }, (_, at): KeptProposal => {
        return { proposal: 1000 + at, ...marks(`Role ${at}`) };
      });
      const refused: KeptProposal = { proposal: 999, ...marks(GRID.role), refused: true };
      await keepIn(outside.data, { key, proposals: [refused, ...newer] });
      await outside.agents.turn(true);
      const agent = await agentOf(outside);
      await agent.propose({ ...GRID, role: "One more" });
      assert.match(await refusalOf(agent.propose(GRID)), /still waits/);
      await outside.agents.answer({ card: (await outside.card()).card, allowed: false });
      assert.match(await refusalOf(agent.propose(GRID)), /said no/);
      const proposals = (await keptIn(outside.data))?.proposals ?? [];
      assert.ok(proposals.length <= 202, "the oldest that nobody answered are forgotten");
      assert.equal(proposals.filter((one) => one.refused === true).length, 2);
    },
    { holdMs: 1 },
  ),
);

void test("a book that was closed answers nothing and keeps nothing", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const kept: OutsideKept[] = [];
    const { book, propose } = bookOn(workspace, newKept(), async (next) => {
      kept.push(next);
    });
    const proposal = waits(await propose(GRID));
    const { job } = book;
    assert.ok(job !== undefined);
    await book.close();
    const before = kept.length;
    assert.deepEqual(await book.answer({ card: job.card, allowed: true }), { ended: "gone" });
    assert.match(wordsOf(await propose({ ...GRID, role: "Engineer" })), /ended with no answer/);
    assert.match(wordsOf(await book.stateOf(proposal)), /knows no proposal/);
    assert.equal(kept.length, before);
    assert.deepEqual(await workspace(listApplications), []);
  }),
);

const nothing = () => undefined;
const noLine = async () => undefined;

/** What a phone's list says while no turn works and no application waits in the line. */
const phoneList = (workspace: Workspace) => {
  const now = { busy: () => false, page: nothing, later: nothing, changed: nothing };
  return new PhoneNeeds({
    workspace,
    waits: waitsNow({ workspace, ...now }),
    line: noLine,
    tabLocked: () => false,
  }).look();
};

void test(
  "a phone lists a suggested job after the yes alone, and no notification tells of it",
  LIMIT,
  () =>
    inWorkspace(async (workspace) => {
      const { propose, answer } = bookOn(workspace, newKept());
      waits(await propose({ ...GRID, link: LINK }));
      assert.deepEqual(await phoneList(workspace), { type: "needsYou", waiting: [] });
      const added = await answer(true);
      assert.ok("added" in added);
      const { company, role } = GRID;
      const listed = { application: added.added, company, role };
      assert.deepEqual(await phoneList(workspace), {
        type: "needsYou",
        waiting: [],
        atWork: [listed],
      });
      assert.equal(await workspace(waitsOrNext(Number(added.added))), undefined);
    }),
);
