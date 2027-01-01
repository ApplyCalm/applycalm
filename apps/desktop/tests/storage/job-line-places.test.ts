// The line with places for several applications at work, one on each website (T3_FEATURES §2).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, keepFoundLink } from "@applycalm/core/applications";
import { startRun } from "@applycalm/core/runs";
import { setSettled } from "@applycalm/core/settle";
import { waitingLine } from "@applycalm/core/waiting-line";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { phoneAsker } from "../../src/main/asker.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { confirm } from "./approved-fill.ts";
import { job, LIMIT, lineOf, order, pressing, type Then, three } from "./job-line-setup.ts";
import { inWorkspace } from "./job-run-setup.ts";

/** An application for a job at `sourceUrl`, or one whose page is searched for. */
const jobAt = (workspace: Workspace, sourceUrl: string | null) =>
  workspace(
    addApplication({
      company: "Kestrel",
      roleTitle: "Map designer",
      location: null,
      sourceUrl,
      status: "in_progress",
    }),
  );

const ids = (...applications: number[]) => applications.map(String);

void test("as many work at once as there are places, and the next fills a free one", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const last = await job(workspace, "Lantern");
    const { line, started, ask, nth } = lineOf(workspace, { places: () => 2 });
    void ask(first);
    void ask(second);
    await nth(2, t.signal);
    await ask(third);
    await ask(last);
    assert.deepEqual((await line.view()).running, ids(first, second));
    assert.deepEqual(await order(line), [third, last]);
    started[1]?.end();
    assert.equal((await nth(3, t.signal)).application, third);
    assert.deepEqual((await line.view()).running, ids(first, third));
    for (const turn of started) turn.end();
    (await nth(4, t.signal)).end();
  }),
);

void test("Continue after a restart starts one for each place", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const before = lineOf(workspace, { places: () => 0 });
    const all = await three(workspace);
    for (const one of all) await before.ask(one);
    const { line, started, nth } = lineOf(workspace, { places: () => 2 });
    assert.deepEqual(await order(line), all);
    await line.goOn();
    await nth(2, t.signal);
    assert.deepEqual((await line.view()).running, ids(all[0], all[1]));
    assert.deepEqual(await order(line), [all[2]]);
    for (const turn of started) turn.end();
    (await nth(3, t.signal)).end();
  }),
);

void test("fewer places stop nobody, and count from the next start", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    let places = 2;
    const { line, started, ask, nth } = lineOf(workspace, { places: () => places });
    const working = [ask(first), ask(second)];
    await nth(2, t.signal);
    await ask(third);
    places = 1;
    started[0]?.end();
    await working[0];
    await line.next();
    assert.equal(started.length, 2);
    assert.deepEqual((await line.view()).running, ids(second));
    started[1]?.end();
    (await nth(3, t.signal)).end();
  }),
);

void test("one agent at a time works on a website, and another site goes first", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const first = await jobAt(workspace, "https://jobs.kestrel.example/map-designer");
    const same = await jobAt(workspace, "https://www.kestrel.example:8443/map-reader");
    const other = await jobAt(workspace, "https://jobs.orchard.example/map-designer");
    const { line, started, ask, nth } = lineOf(workspace, { places: () => 2 });
    void ask(first);
    await nth(1, t.signal);
    await ask(same);
    const waits = {
      application: String(same),
      why: "site",
      beside: String(first),
      room: true,
      first: true,
    };
    // The page reads the line again and again, which starts nothing on that site.
    for (const _ of [1, 2, 3]) {
      const { running, entries } = await line.view();
      assert.deepEqual([running, entries], [ids(first), [waits]]);
    }
    assert.equal(started.length, 1);
    void ask(other);
    assert.equal((await nth(2, t.signal)).application, other);
    assert.deepEqual(await order(line), [same]);
    started[0]?.end();
    assert.equal((await nth(3, t.signal)).application, same);
    for (const turn of started) turn.end();
  }),
);

void test("one waits for its website while no place is free either", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const first = await jobAt(workspace, "https://jobs.kestrel.example/map-designer");
    const same = await jobAt(workspace, "https://www.kestrel.example/map-reader");
    const other = await jobAt(workspace, "https://jobs.orchard.example/map-designer");
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(same);
    await ask(other);
    assert.deepEqual(
      (await line.view()).entries.map(({ why, beside }) => [why, beside]),
      [
        ["site", String(first)],
        ["turn", undefined],
      ],
    );
    for (const count of [1, 2, 3]) {
      (await nth(count, t.signal)).end();
    }
    assert.equal(started.length, 3);
  }),
);

void test("an application still searched for by its words is on no website", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = [await jobAt(workspace, null), await jobAt(workspace, null)];
    const { started, ask, nth } = lineOf(workspace, { places: () => 2 });
    void ask(first);
    void ask(second);
    await nth(2, t.signal);
    for (const turn of started) turn.end();
  }),
);

void test("one that comes to a website in use waits at the front for it", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const first = await jobAt(workspace, "https://jobs.kestrel.example/map-designer");
    const [, , waits] = await three(workspace);
    const searched = await jobAt(workspace, null);
    const { line, started, ask, nth } = lineOf(workspace, { places: () => 2 });
    void ask(first);
    await nth(1, t.signal);
    const ran: string[] = [];
    await line.up(searched, {}, async () => {
      ran.push("search");
      await ask(waits);
      await workspace(keepFoundLink(searched, "https://kestrel.example/map-reader"));
      await line.up(searched, {}, async () => void ran.push("job"));
      // Its own turn is not over, so nothing of it starts beside that.
      assert.deepEqual([started.length, line.waits(searched)], [1, true]);
    });
    assert.deepEqual(ran, ["search"]);
    // Its place goes to one that can start.
    assert.equal((await nth(2, t.signal)).application, waits);
    assert.deepEqual(await order(line), [searched]);
    started[0]?.end();
    assert.equal((await nth(3, t.signal)).application, searched);
    for (const turn of started) turn.end();
  }),
);

void test("the website an application moved on from is free for the next", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const first = await jobAt(workspace, "https://board.example/jobs/1");
    const second = await jobAt(workspace, "https://board.example/jobs/2");
    const { line, started, ask, nth } = lineOf(workspace, { places: () => 2 });
    const over = Promise.withResolvers<void>();
    await line.up(first, {}, async () => {
      await ask(second);
      assert.deepEqual(await order(line), [second]);
      // Its first turn found the employer's own form, and the person confirmed that site.
      await confirm(workspace, first, "https://apply.kestrel.example/map-designer");
      const filling = line.up(first, {}, () => over.promise);
      assert.equal((await nth(1, t.signal)).application, second);
      assert.deepEqual((await line.view()).running, ids(first, second));
      over.resolve();
      await filling;
    });
    started[0]?.end();
  }),
);

void test("Start now with no place free goes first and stops nobody", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third);
    assert.equal(await line.startNow(third), "first");
    assert.deepEqual(await order(line), [third, second]);
    assert.equal(await line.startNow(third), "first");
    assert.deepEqual((await line.view()).running, ids(first));
    started[0]?.end();
    assert.equal((await nth(2, t.signal)).application, third);
    started[1]?.end();
    (await nth(3, t.signal)).end();
  }),
);

void test(
  "Start now on a website in use goes first, and starts what waits for Continue",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const first = await jobAt(workspace, "https://jobs.kestrel.example/map-designer");
      const same = await jobAt(workspace, "https://kestrel.example/map-reader");
      const other = await job(workspace, "Orchard");
      const before = lineOf(workspace, { places: () => 0 });
      await before.ask(other);
      await before.ask(same);
      const { line, started, ask, nth } = lineOf(workspace, { places: () => 2 });
      void ask(first);
      await nth(1, t.signal);
      assert.equal(await line.startNow(same), "first");
      assert.deepEqual(await order(line), [same, other]);
      assert.equal(line.waits(same), true);
      assert.equal(await line.startNow(other), "started");
      assert.equal((await nth(2, t.signal)).application, other);
      started[0]?.end();
      assert.equal((await nth(3, t.signal)).application, same);
      for (const turn of started) turn.end();
    }),
);

void test("a place taken as the next is picked stays taken", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const then: Then = {};
    const { line, started, ask, nth } = lineOf(workspace, {
      workspace: pressing(workspace, then),
      places: () => 2,
    });
    const working = [ask(first), ask(second)];
    await nth(2, t.signal);
    await ask(third);
    // The person gives a page back while the line is read, and that is being saved.
    const over = Promise.withResolvers<() => void>();
    const back = await job(workspace, "Lantern");
    then.press = () => over.resolve(line.holds(back));
    started[0]?.end();
    await working[0];
    const release = await over.promise;
    await line.next();
    assert.equal(started.length, 2);
    release();
    assert.equal((await nth(3, t.signal)).application, third);
    for (const turn of started) turn.end();
  }),
);

/** One set of tabs is free, and no more may open. */
const roomForOne = (application: number, starting: readonly number[] = []) =>
  starting.every((one) => one === application);

void test("those that start together share the room there is", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const kept = { room: roomForOne, waiting: () => 0, holders: () => [] };
    const { line, places, started, ask, nth } = lineOf(workspace, { kept });
    places.now = 0;
    for (const one of [first, second, third]) await ask(one);
    places.now = 3;
    await line.next();
    assert.equal((await nth(1, t.signal)).application, first);
    assert.equal(started.length, 1);
    assert.deepEqual(
      (await line.view()).entries.map(({ why }) => why),
      ["forms", "forms"],
    );
    for (const count of [1, 2, 3]) (await nth(count, t.signal)).end();
  }),
);

void test("a Hand back on a website in use has to wait, though a place is free", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const first = await jobAt(workspace, "https://jobs.kestrel.example/map-designer");
    const [, second] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace, { places: () => 2 });
    void ask(first);
    await nth(1, t.signal);
    assert.equal(line.full(second, "kestrel.example"), true);
    assert.equal(line.full(second, "orchard.example"), false);
    assert.equal(line.full(first, "kestrel.example"), false);
    const over = line.holds(second, "orchard.example");
    const third = await jobAt(workspace, "https://orchard.example/map-reader");
    assert.equal(line.full(third, "orchard.example"), true);
    over();
    started[0]?.end();
  }),
);

void test("what the app closed on goes on before what is asked for meanwhile", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const asked = await job(workspace, "Lantern");
    for (const one of [first, second, third]) await workspace(startRun(one, "codex"));
    const { line, started, ask, nth } = lineOf(workspace, { places: () => 2 });
    await workspace(setSettled(second, true));
    const going = line.goOnWith([first, second, third], async (one) => one !== second);
    void ask(asked);
    await going;
    await nth(2, t.signal);
    assert.deepEqual((await line.view()).running, ids(first, third));
    assert.deepEqual(await order(line), [asked]);
    // One the person put aside since is left as it is.
    assert.equal(
      (await workspace(waitingLine)).some((one) => one.application === second),
      false,
    );
    started[0]?.end();
    assert.equal((await nth(3, t.signal)).application, asked);
    for (const turn of started) turn.end();
  }),
);

void test(
  "what the person asked for goes on though the phone that put it first is removed",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second] = await three(workspace);
      const { line, started, ask, nth } = lineOf(workspace);
      void ask(first);
      await nth(1, t.signal);
      await ask(second);
      let paired = true;
      const asker = phoneAsker(() => paired, 9);
      assert.equal(await line.startNow(second, asker), "first");
      paired = false;
      assert.deepEqual(
        (await line.view()).entries.map(({ why }) => why),
        ["turn"],
      );
      started[0]?.end();
      (await nth(2, t.signal)).end();
    }),
);

void test("an entry whose removal fails half-way stays in the line as it was", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    await workspace(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`
          CREATE TRIGGER full BEFORE UPDATE ON applications
          BEGIN SELECT RAISE(ABORT, 'the disk is full'); END
        `;
      }),
    );
    await assert.rejects(line.remove(second));
    assert.deepEqual(await order(line), [second]);
    started[0]?.end();
  }),
);
