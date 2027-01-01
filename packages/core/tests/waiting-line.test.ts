// The line of applications that wait for the one the agent works on (T3_FEATURES §2). Made-up data.
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication, type ApplicationStatus, statusOf } from "../src/applications.ts";
import { deleteApplication } from "../src/delete.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { leaveLine } from "../src/leave-line.ts";
import { endRun, startRun } from "../src/runs.ts";
import { readWorkspace } from "../src/read-only.ts";
import { setSettled } from "../src/settle.ts";
import { DATABASE_FILE, storageLayer } from "../src/storage.ts";
import { listThreadStates, setSnoozed } from "../src/threads.ts";
import { moveApplication, placeOf, undoArchive } from "../src/tracking.ts";
import {
  askedNow,
  joinLine,
  moveInLine,
  startWaiting,
  waitingLine,
  waitsInLine,
} from "../src/waiting-line.ts";
import { inFolder, run } from "./folder.ts";

const job = (company: string, status: ApplicationStatus = "in_progress") =>
  addApplication({
    company,
    roleTitle: "Map designer",
    location: null,
    sourceUrl: `https://${company.toLowerCase()}.example/jobs/1`,
    status,
  });

const order = Effect.map(waitingLine, (line) => line.map((one) => one.application));

/** Three applications, each of which joined the end of the line in turn. */
const three = Effect.gen(function* () {
  const ids = [yield* job("Kestrel"), yield* job("Orchard"), yield* job("Tidewater")] as const;
  for (const id of ids) yield* joinLine(id, {});
  return ids;
});

void test("a new application joins the end, and one the person answered joins the front", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [first, second, third] = yield* three;
        assert.deepEqual(yield* order, [first, second, third]);
        const answered = yield* job("Lantern");
        yield* joinLine(answered, { front: true });
        assert.deepEqual(yield* order, [answered, first, second, third]);
        // One already in the line keeps its place.
        yield* joinLine(third, { front: true });
        assert.deepEqual(yield* order, [answered, first, second, third]);
      }),
    );
  }));

void test("the line is read while another connection holds a write", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const ids = yield* three;
        const other = new DatabaseSync(join(folder, DATABASE_FILE));
        other.exec("BEGIN IMMEDIATE");
        const done = Effect.sync(() => {
          other.exec("ROLLBACK");
          other.close();
        });
        assert.deepEqual(yield* order.pipe(Effect.ensuring(done)), ids);
      }),
    );
  }));

void test("a workspace opened to be read alone says who waits, past an entry that is over", () =>
  inFolder(async (folder) => {
    const [begun, waits] = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const ids = yield* three;
        yield* startRun(ids[0], "codex");
        return ids;
      }),
    );
    const asked = Effect.all([waitsInLine(begun), waitsInLine(waits)]);
    assert.deepEqual(await Effect.runPromise(readWorkspace(folder, asked)), [false, true]);
  }));

void test("an application that joins is awake, and waits on the person no more", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const answered = yield* job("Kestrel", "needs_you");
        const ready = yield* job("Orchard", "ready");
        yield* setSettled(answered, true);
        yield* joinLine(answered, { front: true });
        yield* joinLine(ready, {});
        assert.deepEqual(yield* order, [answered, ready]);
        assert.equal(yield* statusOf(answered), "in_progress");
        // A form ready to submit stays ready until its turn works.
        assert.equal(yield* statusOf(ready), "ready");
      }),
    );
  }));

void test("an entry moves before another one or to the end, and leaves alone", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [first, second, third] = yield* three;
        assert.equal(yield* moveInLine(third, first), true);
        assert.deepEqual(yield* order, [third, first, second]);
        yield* moveInLine(third, null);
        assert.deepEqual(yield* order, [first, second, third]);
        // A place that left the line meanwhile, and an entry that is not in it, change nothing.
        assert.equal(yield* moveInLine(second, 999), false);
        assert.equal(yield* moveInLine(999, first), false);
        assert.deepEqual(yield* order, [first, second, third]);
        yield* leaveLine(second);
        assert.deepEqual(yield* order, [first, third]);
      }),
    );
  }));

void test("the line and what the person agreed to stay across a restart", () =>
  inFolder(async (folder) => {
    const chosen = { account: null, model: "made-up-model", effort: "low", serviceTier: null };
    const ids = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [first, second] = [yield* job("Kestrel"), yield* job("Orchard")];
        yield* joinLine(first, { chosen, searchModel: null, searchAccount: "made-up-account" });
        yield* joinLine(second, {});
        // A Hand back while it waits is told to its turn.
        yield* joinLine(second, { handedBack: true });
        return [first, second];
      }),
    );
    const line = await run(storageLayer(folder), waitingLine);
    assert.deepEqual(line, [
      {
        application: ids[0],
        handedBack: false,
        chosen,
        searchModel: null,
        searchAccount: "made-up-account",
      },
      { application: ids[1], handedBack: true },
    ]);
  }));

void test("an entry is the last one's to ask, and a phone's leaves with what it agreed to", () =>
  inFolder(async (folder) => {
    const chosen = { account: null, model: "made-up-model", effort: "low", serviceTier: null };
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [first] = yield* three;
        const kept = Effect.map(waitingLine, ([one]) => one);
        const entry = { application: first, handedBack: false };
        yield* joinLine(first, { chosen });
        yield* joinLine(first, { phone: { id: 7, again: true } });
        assert.deepEqual(yield* kept, { ...entry, chosen, phone: { id: 7, again: true } });
        yield* joinLine(first, { phone: { id: 8 }, searchModel: "made-up-model" });
        // The person asks at the computer now, where the phone's yes to a model does not count.
        yield* joinLine(first, {});
        assert.deepEqual(yield* kept, entry);
      }),
    );
  }));

void test("a press on an entry changes that entry alone, and nothing once it left the line", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [asleep, settled, waits] = yield* three;
        yield* joinLine(waits, { handedBack: true, phone: { id: 7 } });
        assert.equal(yield* askedNow(waits, { phone: { id: 8 } }), true);
        const entry = { application: waits, handedBack: true };
        const kept = Effect.map(waitingLine, (line) => line.at(-1));
        assert.deepEqual(yield* kept, { ...entry, phone: { id: 8 } });
        assert.equal(yield* askedNow(waits, {}), true);
        assert.deepEqual(yield* kept, entry);
        yield* setSnoozed(asleep, "2999-01-01T00:00:00.000Z");
        yield* setSettled(settled, true);
        const before = yield* listThreadStates;
        assert.equal(yield* askedNow(asleep, { phone: { id: 7 } }), false);
        assert.equal(yield* askedNow(settled, {}), false);
        assert.deepEqual(yield* listThreadStates, before);
        assert.deepEqual(yield* order, [waits]);
      }),
    );
  }));

void test("an application that cannot join the line stays as it was", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const answered = yield* job("Kestrel", "needs_you");
        yield* setSettled(answered, true);
        const before = yield* listThreadStates;
        const sql = yield* SqlClient.SqlClient;
        yield* sql`
          CREATE TRIGGER no_room BEFORE INSERT ON waiting_line
          BEGIN SELECT RAISE(ABORT, 'no room'); END
        `;
        const error = yield* Effect.flip(joinLine(answered, { front: true, phone: { id: 7 } }));
        assert.match(inspect(error, { depth: 9 }), /no room/);
        assert.equal(yield* statusOf(answered), "needs_you");
        assert.deepEqual(yield* listThreadStates, before);
        assert.deepEqual(yield* order, []);
      }),
    );
  }));

void test("one that rests or leaves work, and comes back at once, is out of the line", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [settled, asleep, archived] = yield* three;
        yield* setSettled(settled, true);
        yield* setSettled(settled, false);
        yield* setSnoozed(asleep, "2999-01-01T00:00:00.000Z");
        yield* setSnoozed(asleep, null);
        const place = yield* placeOf(archived);
        yield* moveApplication(archived, "archived");
        yield* undoArchive(archived, place);
        assert.deepEqual(yield* order, []);
      }),
    );
  }));

void test("a turn the line picked starts no run once its application rests", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [settled, asleep, waits] = yield* three;
        yield* setSettled(settled, true);
        yield* setSnoozed(asleep, "2999-01-01T00:00:00.000Z");
        assert.equal(yield* startWaiting(settled, "codex"), undefined);
        assert.equal(yield* startWaiting(asleep, "codex"), undefined);
        assert.equal(typeof (yield* startWaiting(waits, "codex")), "number");
        const rests = (yield* listThreadStates).flatMap(({ applicationId, settledAt }) =>
          settledAt === null ? [] : [applicationId],
        );
        assert.deepEqual(rests, [settled]);
      }),
    );
  }));

void test("an application that no longer waits for a turn is not in the line", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const names = ["Kestrel", "Orchard", "Tidewater", "Lantern", "Marble", "Quill"];
        const ids: number[] = [];
        for (const name of names) ids.push(yield* job(name));
        const [started = 0, settled = 0, asleep = 0, closed = 0, deleted = 0, stays = 0] = ids;
        // A run before it joined says nothing of the turn it waits for.
        const earlier = yield* startRun(stays, "codex");
        yield* endRun(earlier, "ended");
        for (const id of ids) yield* joinLine(id, {});
        const sent = yield* job("Harbour", "applied");
        yield* joinLine(sent, {});
        assert.deepEqual(yield* order, ids);
        yield* startRun(started, "codex");
        yield* setSettled(settled, true);
        yield* setSnoozed(asleep, "2999-01-01T00:00:00.000Z");
        yield* keepPostingAnswer(closed, "closed");
        yield* deleteApplication(folder, deleted, `${folder}/aside`);
        assert.deepEqual(yield* order, [stays]);
        // One that comes back to work later does not start by itself.
        yield* setSettled(settled, false);
        yield* setSnoozed(asleep, null);
        assert.deepEqual(yield* order, [stays]);
      }),
    );
  }));
