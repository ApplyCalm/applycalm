// The notes of the forms the guard held, when one is not kept and while a job is read between
// them (Next 347), on a real workspace file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { statusOf } from "@applycalm/core/applications";
import { askQuestion } from "@applycalm/core/questions";
import { changeStatus, runsOf, startRun } from "@applycalm/core/runs";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { atWork, form, heldNote, lines, readOf, SITE } from "./held-setup.ts";

void test("Quit cancels a queued press before it can write a release that needs taking back", async () => {
  const { application, held, untilTold, during, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const reading = Promise.withResolvers<void>();
  const read = held.betweenNotes(() => reading.promise);
  const sending = held.send(application, "4f0c");
  const quitting = held.quit();
  let wrote = false;
  during.write = () => {
    wrote = true;
  };
  reading.resolve();
  await Promise.all([read, sending, quitting]);
  assert.equal(wrote, false);
  assert.deepEqual(await notes(), [heldNote("4f0c")]);
});

void test("a form replaced during Send it leaves no release note even if its replacement cannot be saved", async () => {
  const lined = await lines((id) => id);
  const { application, held, during, refusing, untilTold, notes } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  during.write = () => {
    held.watch.held(form("9a1b"), "4f0c");
    // The release is already being saved. Refuse the replacement queued behind it.
    queueMicrotask(() => {
      refusing.writes = 1;
    });
  };
  await held.send(application, "4f0c");
  await untilTold(3);
  assert.deepEqual(await notes(), [heldNote("4f0c")]);
  assert.deepEqual(await readOf(lined), [["9a1b"], [], [heldNote("9a1b")]]);
});

void test("a failed correction after another job takes the tab is retried before a new Send it", async () => {
  const lined = await pendingCorrection(1);
  const { application, held, notes } = lined;
  assert.deepEqual(await readOf(lined), [["4f0c"], [], [heldNote("4f0c")]]);
  await held.send(application, "4f0c");
  await readOf(lined);
  assert.deepEqual(await notes(), [heldNote("4f0c"), { kind: "heldLetGo", form: "4f0c" }]);
});

async function pendingCorrection(failedWrites: number) {
  const lined = await lines((id) => id);
  const { application, held, workspace, during, using, refusing, untilTold } = lined;
  const other = await atWork(workspace, "Orchard Lane");
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  during.write = () => {
    using.by = other;
    queueMicrotask(() => {
      refusing.writes = failedWrites;
    });
  };
  await assert.rejects(held.send(application, "4f0c"), /The disk is full/);
  delete using.by;
  return lined;
}

void test("Send it stays disabled while the correction waits even after the other job returns the tab", async () => {
  const lined = await pendingCorrection(3);
  const { application, held, sentBy } = lined;
  const events = [heldNote("4f0c"), { kind: "heldLetGo", form: "4f0c" }];
  assert.deepEqual(await readOf(lined), [[], ["4f0c"], events]);
  assert.deepEqual(await readOf(lined), [["4f0c"], [], [heldNote("4f0c")]]);
  assert.deepEqual(sentBy, [application]);
  await held.send(application, "4f0c");
  assert.deepEqual(sentBy, [application, application]);
});

void test("a correction already reported to the caller gives no second notice on retry", async () => {
  const lined = await pendingCorrection(3);
  await readOf(lined);
  assert.deepEqual(lined.failures, []);
  await readOf(lined);
  assert.deepEqual(await lined.notes(), [heldNote("4f0c")]);
});

void test("Quit saves a pending correction before the timer fires and accepts no more presses", async () => {
  const { application, held, untilTold, notes, sentBy } = await pendingCorrection(2);
  await untilTold(2);
  assert.equal((await notes()).at(-1)?.kind, "heldLetGo");
  await held.quit();
  assert.equal(held.watch.takes(3), false);
  await held.send(application, "4f0c");
  assert.deepEqual(sentBy, [application]);
  assert.deepEqual(await notes(), [heldNote("4f0c")]);
});

void test("Quit waits for the end queued behind a failed correction", async () => {
  const { held, retries, untilTold, told } = await pendingCorrection(4);
  await untilTold(2);
  held.watch.ended(form("4f0c"), "unsent");
  await untilTold(3);
  const quitting = held.quit();
  await setImmediate();
  retries.shift()?.();
  await quitting;
  assert.equal(told.length, 5, "the correction and the end both finished");
});

void test("Quit tries a blocked cancellation once after the final correction fails", async () => {
  const { held, retries, untilTold, refusing, failures, sentBy, application } =
    await pendingCorrection(Infinity);
  await untilTold(2);
  held.watch.ended(form("4f0c"), "unsent");
  await untilTold(3);
  const quitting = held.quit();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 3;
  retry();
  await quitting;
  assert.equal(refusing.writes, 1, "one correction and one cancellation attempt");
  assert.deepEqual(failures, ["Error: The disk is full"]);
  assert.deepEqual(sentBy, [application]);
  assert.deepEqual(retries, []);
});

void test("Quit waits for the scheduled retry if the disk still refuses the correction", async () => {
  const { held, untilTold, notes, retries } = await pendingCorrection(3);
  await untilTold(2);
  let finished = false;
  const quitting = held.quit().finally(() => {
    finished = true;
  });
  await setImmediate();
  assert.equal((await notes()).at(-1)?.kind, "heldLetGo");
  assert.equal(finished, false);
  const retry = retries.shift();
  assert.ok(retry);
  retry();
  await quitting;
  assert.deepEqual(await notes(), [heldNote("4f0c")]);
});

void test("one scheduled retry lets Quit finish even if storage stays unavailable", async () => {
  const { held, untilTold, retries, failures } = await pendingCorrection(5);
  await untilTold(2);
  let finished = false;
  const quitting = held.quit().finally(() => {
    finished = true;
  });
  await setImmediate();
  assert.equal(finished, false);
  const retry = retries.shift();
  assert.ok(retry);
  retry();
  await setImmediate();
  assert.equal(finished, true);
  await quitting;
  assert.deepEqual(retries, []);
  assert.deepEqual(failures, []);
});

void test("Quit gives a failed site response the scheduled retry too", async () => {
  const { held, untilTold, notes, refusing, retries } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 2;
  held.watch.ended(form("4f0c"), "sent");
  await untilTold(2);
  let finished = false;
  const quitting = held.quit().finally(() => {
    finished = true;
  });
  await setImmediate();
  assert.equal(finished, false);
  const retry = retries.shift();
  assert.ok(retry);
  retry();
  await quitting;
  assert.deepEqual(await notes(), [
    heldNote("4f0c"),
    { kind: "heldEnded", form: "4f0c", sent: true },
  ]);
});

void test("Quit saves a site answer that arrives while the other stops are running", async () => {
  const { held, untilTold, notes, refusing } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const stopping = Promise.withResolvers<void>();
  let finished = false;
  const quitting = held.quit(stopping.promise).finally(() => {
    finished = true;
  });
  await setImmediate();
  assert.equal(finished, false);
  refusing.writes = 1;
  held.watch.ended(form("4f0c"), "sent");
  await untilTold(2);
  stopping.resolve();
  await quitting;
  assert.deepEqual(await notes(), [
    heldNote("4f0c"),
    { kind: "heldEnded", form: "4f0c", sent: true },
  ]);
});

void test("Quit waits for a Send it still saving its choice and cancels that release", async () => {
  const { application, held, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const sending = held.send(application, "4f0c");
  await held.quit();
  assert.deepEqual(await notes(), [heldNote("4f0c")]);
  await sending;
});

void test("a failed hold stays on the run that received it when a new run starts before the retry", async () => {
  const lined = await lines((id) => id);
  const { application, held, workspace, refusing, untilTold } = lined;
  refusing.writes = 1;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  await workspace(
    TestClock.setTime(Date.now() + 60_000).pipe(
      Effect.andThen(startRun(application, "codex")),
      Effect.provide(TestClock.layer()),
    ),
  );
  await readOf(lined);
  const [first, second] = await workspace(runsOf(application));
  assert.equal(first?.events[0]?.kind, "held");
  assert.deepEqual(second?.events, []);
});

/** Tells a page that is gone, which throws. */
const gone = () => {
  throw new Error("The page is gone");
};

void test("an end whose note is not kept is reported once, and its form waits to end until a read keeps the note", async () => {
  const lined = await lines((id) => id);
  const { application, held, told, refusing, failures, untilTold } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 2;
  held.watch.ended(form("4f0c"), "sent");
  // The page is told once, so its card offers no Send it, and each read tries the end again first.
  assert.deepEqual(await readOf(lined), [[], ["4f0c"], [heldNote("4f0c")]]);
  assert.deepEqual([failures, told], [["Error: The disk is full"], [application, application]]);
  const ended4f0c = { kind: "heldEnded", form: "4f0c", sent: true };
  assert.deepEqual(await readOf(lined), [[], [], [heldNote("4f0c"), ended4f0c]]);
  assert.equal(told.length, 3);
});

void test("a newer form whose note is not kept shows no card, and the next form on its tab replaces it once both are kept", async () => {
  const lined = await lines((id) => id);
  const { application, held, refusing, failures, untilTold } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 2;
  held.watch.held(form("9a1b"), "4f0c");
  // The tab holds the newer form while the one it replaced waits to end, as the notes say.
  assert.deepEqual(await readOf(lined), [[], ["4f0c"], [heldNote("4f0c")]]);
  assert.deepEqual(failures, ["Error: The disk is full"]);
  assert.deepEqual(held.formsOf(application), new Set(["9a1b"]));
  held.watch.held(form("c3d4"), "9a1b");
  assert.deepEqual(await readOf(lined), [["c3d4"], [], [heldNote("c3d4")]]);
});

void test("a note that is never kept holds up the later notes of its own application only", async () => {
  const shows: { on?: number } = {};
  const lined = await lines((id) => shows.on ?? id);
  const { workspace, held, failures } = lined;
  // An application with no run has none to note a form on, so its note fails each time.
  shows.on = await atWork(workspace, "Orchard Lane", false);
  held.watch.held(form("4f0c"), undefined);
  delete shows.on;
  held.watch.held({ id: "9a1b", tab: 4, site: SITE }, undefined);
  assert.deepEqual(await readOf(lined), [["9a1b"], [], [heldNote("9a1b")]]);
  assert.equal(failures.length, 1);
});

void test("a note not kept holds up its application's later notes, so they are kept in the order told", async () => {
  const lined = await lines((id) => id);
  lined.held.watch.held(form("4f0c"), undefined);
  await lined.untilTold(1);
  lined.refusing.writes = 2;
  lined.held.watch.held(form("9a1b"), "4f0c");
  lined.held.watch.held(form("c3d4"), "9a1b");
  assert.deepEqual(await readOf(lined), [["c3d4"], [], [heldNote("c3d4")]]);
});

void test("a newer form's note waits for a Send it pressed before it, so no let-go note outlives its form", async () => {
  const lined = await lines((id) => id);
  const { application, held, during, untilTold } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const pressed: { send?: Promise<boolean> } = {};
  // As another form's note is written, the person presses Send it, and a newer form replaces it.
  during.write = () => {
    pressed.send = held.send(application, "4f0c");
    held.watch.held(form("9a1b"), "4f0c");
  };
  held.watch.held({ id: "c3d4", tab: 4, site: SITE }, undefined);
  await untilTold(2);
  await pressed.send;
  const both = [heldNote("c3d4"), heldNote("9a1b")];
  assert.deepEqual(await readOf(lined), [["c3d4", "9a1b"], [], both]);
});

void test("a note held up by one not kept tells its page once, so its card offers no Send it", async () => {
  const lined = await lines((id) => id);
  const { held, told, refusing, untilTold } = lined;
  const onTab4 = { id: "9a1b", tab: 4, site: SITE };
  held.watch.held(form("4f0c"), undefined);
  held.watch.held(onTab4, undefined);
  await untilTold(2);
  refusing.writes = 3;
  held.watch.ended(form("4f0c"), "sent");
  held.watch.ended(onTab4, "sent");
  const notes = [heldNote("4f0c"), heldNote("9a1b")];
  assert.deepEqual(await readOf(lined), [[], ["4f0c", "9a1b"], notes]);
  assert.equal(told.length, 4);
});

void test("a newer form on another application's line leaves the end of the one before it waiting", async () => {
  const shows: { on?: number } = {};
  const lined = await lines((id) => shows.on ?? id);
  const { workspace, application, held, refusing, untilTold, untilToldOf } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 2;
  held.watch.ended(form("4f0c"), "unsent");
  shows.on = await atWork(workspace, "Orchard Lane");
  // The tab names the form it last let lapse, though another application's line showed it.
  held.watch.held(form("9a1b"), "4f0c");
  await untilToldOf(shows.on);
  assert.deepEqual(held.waiting(application), ["4f0c"]);
});

void test("a note not kept is tried again a while later until it is kept, though nothing else happens", async () => {
  const lined = await lines((id) => id);
  const { held, refusing, retries, untilTold, notes } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 3;
  held.watch.ended(form("4f0c"), "sent");
  await untilTold(2);
  retries.shift()?.();
  // The read waits for the retry, which fails and sets the next, and tries once more itself.
  await readOf(lined);
  assert.equal(retries.length, 1);
  retries.shift()?.();
  await untilTold(3);
  const ended4f0c = { kind: "heldEnded", form: "4f0c", sent: true };
  assert.deepEqual([await notes(), retries], [[heldNote("4f0c"), ended4f0c], []]);
});

void test("an error while a note is kept is reported, not lost", async () => {
  const lined = await lines((id) => id);
  const { held, during, failures } = lined;
  during.change = () => {
    throw new Error("The page is gone");
  };
  held.watch.held(form("4f0c"), undefined);
  assert.deepEqual(await readOf(lined), [["4f0c"], [], [heldNote("4f0c")]]);
  assert.deepEqual(failures, ["Error: The page is gone"]);
});

void test("a page that cannot be told of a note leaves a retry set, and a read of the job still reads", async () => {
  const lined = await lines((id) => id);
  const { held, during, refusing, retries, failures, untilTold } = lined;
  refusing.writes = 1;
  during.change = gone;
  held.watch.held(form("4f0c"), undefined);
  // The next read keeps the note, so a retry left set comes of the pass the page broke.
  await held.betweenNotes(async () => undefined);
  assert.equal(retries.length, 1);
  refusing.writes = 1;
  held.watch.held(form("9a1b"), "4f0c");
  await untilTold(2);
  // The read keeps the newer form's note, and the page it tells is gone again.
  during.change = gone;
  assert.deepEqual(await readOf(lined), [["9a1b"], [], [heldNote("9a1b")]]);
  const [disk, page] = ["Error: The disk is full", "Error: The page is gone"];
  assert.deepEqual(failures, [disk, page, disk, page]);
});

void test("a held note kept after its form went leaves its job at work, though its run asked a question", async () => {
  const lined = await lines((id) => id);
  const { workspace, application, held, refusing, untilTold } = lined;
  const run = (await workspace(runsOf(application))).at(-1);
  assert.ok(run);
  await workspace(askQuestion(run.id, { question: "Do you need a visa to work in Lisbon?" }));
  // The person answered, so the job is at work again.
  await workspace(changeStatus(application, "in_progress"));
  refusing.writes = 1;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  // The person hands back, so the form goes before its note is kept.
  held.watch.ended(form("4f0c"), "unsent");
  await readOf(lined);
  assert.equal(await workspace(statusOf(application)), "in_progress");
});

void test("a read between the notes finds no note written while it reads", async () => {
  const { held, during, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const reading = { now: false, duringWrite: [] as boolean[] };
  during.write = () => reading.duringWrite.push(reading.now);
  const read = held.betweenNotes(async () => {
    reading.now = true;
    const first = await notes();
    // The form ends as the job is read, so its note waits for the read.
    held.watch.ended(form("4f0c"), "sent");
    const seen = [first, await notes()];
    reading.now = false;
    return seen;
  });
  const held4f0c = [heldNote("4f0c")];
  assert.deepEqual(await read, [held4f0c, held4f0c]);
  await untilTold(2);
  assert.deepEqual(reading.duringWrite, [false]);
});
