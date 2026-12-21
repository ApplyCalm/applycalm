import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { atWork, form, heldNote, lines } from "./held-setup.ts";

async function cancelledForm(timer: "scheduled" | "none") {
  const setup = await lines((id) => id, timer);
  const { application, workspace, held, untilTold, using, during, refusing } = setup;
  const other = await atWork(workspace, "Orchard Lane");
  const first = form("4f0c");
  held.watch.held(first, undefined);
  await untilTold(1);
  during.write = () => {
    using.by = other;
    queueMicrotask(() => {
      refusing.writes = Infinity;
    });
  };
  await assert.rejects(held.send(application, first.id), /The disk is full/);
  await untilTold(2);
  held.watch.ended(first, "unsent");
  await untilTold(3);
  return { ...setup, first };
}

void test("a read while Quit waits cannot use up the last save of a cancellation", async () => {
  const { held, refusing, retries, notes, first, failures } = await cancelledForm("scheduled");
  const quitting = held.quit();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  const before = await held.betweenNotes(notes);
  assert.deepEqual(before.at(-1), { kind: "heldLetGo", form: first.id });
  refusing.writes = 1;
  retry();
  await quitting;
  assert.deepEqual((await notes()).at(-1), { kind: "heldEnded", form: first.id, sent: false });
  assert.deepEqual(failures, []);
  assert.deepEqual(retries, []);
});

void test("without a retry timer Quit still saves a confirmed cancellation after a failed correction", async () => {
  const { held, refusing, retries, notes, first } = await cancelledForm("none");
  refusing.writes = 1;
  await held.quit();
  assert.deepEqual((await notes()).at(-1), { kind: "heldEnded", form: first.id, sent: false });
  assert.deepEqual(retries, []);
});

void test("Quit saves a new job's hold and end when the previous job's correction fails on the same tab", async () => {
  const shows: { on?: number } = {};
  const setup = await lines((id) => shows.on ?? id);
  const { application, workspace, held, untilTold, using, during, refusing, retries, notes } =
    setup;
  const other = await atWork(workspace, "Orchard Lane");
  const first = form("4f0c");
  const next = form("9a1b");
  held.watch.held(first, undefined);
  await untilTold(1);
  during.write = () => {
    using.by = other;
    queueMicrotask(() => {
      refusing.writes = Infinity;
    });
  };
  await assert.rejects(held.send(application, first.id), /The disk is full/);
  await untilTold(2);
  held.watch.ended(first, "unsent");
  shows.on = other;
  // The tab still identifies the lapsed form when the next job takes it.
  held.watch.held(next, first.id);
  held.watch.ended(next, "unsent");
  await untilTold(5);
  const quitting = held.quit();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 1;
  retry();
  await quitting;
  assert.deepEqual(await notes(other), [
    heldNote(next.id),
    { kind: "heldEnded", form: next.id, sent: false },
  ]);
  assert.deepEqual(await notes(), [
    heldNote(first.id),
    { kind: "heldLetGo", form: first.id },
    { kind: "heldEnded", form: first.id, sent: false },
  ]);
  assert.deepEqual(setup.sentBy, [application]);
  assert.deepEqual(retries, []);
});

void test("a failed feed notification cannot interrupt the last save of three answers", async () => {
  const { held, untilTold, refusing, retries, during, notes, failures } = await lines((id) => id);
  const forms = [form("4f0c"), { ...form("f9c2"), tab: 4 }, { ...form("9a1b"), tab: 5 }];
  for (const item of forms) held.watch.held(item, undefined);
  await untilTold(3);
  refusing.writes = Infinity;
  for (const item of forms) held.watch.ended(item, "sent");
  await untilTold(6);
  const quitting = held.quit();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 0;
  during.change = () => {
    throw new Error("The page is gone");
  };
  retry();
  await quitting;
  assert.deepEqual(
    (await notes()).slice(3),
    forms.map(({ id }) => ({
      kind: "heldEnded",
      form: id,
      sent: true,
    })),
  );
  assert.deepEqual(failures, ["Error: The disk is full", "Error: The page is gone"]);
  assert.deepEqual(retries, []);
});

void test("a failed notification after a successful save schedules no storage retry", async () => {
  const { held, during, retries, failures, notes } = await lines((id) => id);
  during.change = () => {
    throw new Error("The page is gone");
  };
  held.watch.held(form("4f0c"), undefined);
  assert.deepEqual(await held.betweenNotes(notes), [heldNote("4f0c")]);
  assert.deepEqual(failures, ["Error: The page is gone"]);
  assert.deepEqual(retries, []);
});

void test("Quit finishes when a read saves the last answer before the timer fires", async () => {
  const { held, untilTold, refusing, retries, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = Infinity;
  held.watch.ended(form("4f0c"), "sent");
  await untilTold(2);
  let finished = false;
  const quitting = held.quit().finally(() => {
    finished = true;
  });
  await setImmediate();
  assert.equal(finished, false);
  refusing.writes = 0;
  const saved = await held.betweenNotes(notes);
  await setImmediate();
  assert.deepEqual(saved.at(-1), { kind: "heldEnded", form: "4f0c", sent: true });
  assert.equal(finished, true);
  await quitting;
  retries.shift()?.();
  assert.deepEqual(await held.betweenNotes(notes), saved);
});

void test("Quit saves another tab's answer even when the last correction fails", () =>
  answerBehindCorrection("held"));

void test("Quit saves both the other tab's answer and the closed tab's cancellation", () =>
  answerBehindCorrection("closed"));

void test("replacements wait for the correction while another tab's answer is saved", () =>
  answerBehindCorrection("replaced"));

async function answerBehindCorrection(state: "held" | "closed" | "replaced") {
  const {
    application,
    workspace,
    held,
    untilTold,
    using,
    during,
    refusing,
    retries,
    notes,
    failures,
  } = await lines((id) => id);
  const other = await atWork(workspace, "Orchard Lane");
  const cancelled = form("4f0c");
  const released = { ...form("f9c2"), tab: 4 };
  held.watch.held(cancelled, undefined);
  held.watch.held(released, undefined);
  await untilTold(2);
  await held.send(application, released.id);
  during.write = () => {
    using.by = other;
    queueMicrotask(() => {
      refusing.writes = Infinity;
    });
  };
  await assert.rejects(held.send(application, cancelled.id), /The disk is full/);
  await untilTold(4);
  if (state === "closed") held.watch.ended(cancelled, "unsent");
  if (state === "replaced") {
    held.watch.held(form("9a1b"), cancelled.id);
    held.watch.held(form("c3d4"), "9a1b");
    held.watch.ended(form("c3d4"), "unsent");
  }
  held.watch.ended(released, "sent");
  const changes = { held: 5, closed: 6, replaced: 8 };
  await untilTold(changes[state]);
  const quitting = held.quit();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 1;
  retry();
  await quitting;
  assert.deepEqual(await notes(), [
    heldNote(cancelled.id),
    heldNote(released.id),
    { kind: "heldLetGo", form: released.id },
    { kind: "heldLetGo", form: cancelled.id },
    { kind: "heldEnded", form: released.id, sent: true },
    ...(state === "closed" ? [{ kind: "heldEnded", form: cancelled.id, sent: false }] : []),
  ]);
  assert.equal(failures.length, 1);
  assert.deepEqual(retries, []);
}

void test("Quit tells the feed to disable Send it while a turn is stopping", async () => {
  const { application, held, untilTold, told, sentBy, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const stop = Promise.withResolvers<void>();
  const quitting = held.quit(stop.promise);
  try {
    assert.deepEqual(told, [application, application]);
    assert.deepEqual(held.open(application), []);
    assert.deepEqual(held.waiting(application), ["4f0c"]);
    await held.send(application, "4f0c");
    assert.deepEqual(sentBy, []);
  } finally {
    stop.resolve();
    await quitting;
  }
  assert.deepEqual(await notes(), [heldNote("4f0c")]);
});

async function pendingAnswer() {
  const setup = await lines((id) => id);
  const { held, untilTold, refusing, retries } = setup;
  const first = form("4f0c");
  const second = { ...form("f9c2"), tab: 4 };
  held.watch.held(first, undefined);
  held.watch.held(second, undefined);
  await untilTold(2);
  refusing.writes = 1;
  held.watch.ended(first, "sent");
  await untilTold(3);
  const early = retries.shift();
  assert.ok(early);
  return { ...setup, first, second, early };
}

void test("a timer that saves an earlier answer while turns stop leaves a retry for a later answer", async () => {
  const { held, nextChange, refusing, notes, retries, failures, first, second, early } =
    await pendingAnswer();
  const stopping = Promise.withResolvers<void>();
  const quitting = held.quit(stopping.promise);
  early();
  await nextChange();
  refusing.writes = Infinity;
  held.watch.ended(second, "sent");
  await nextChange();
  stopping.resolve();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 0;
  retry();
  await quitting;
  assert.deepEqual((await notes()).slice(-2), [
    { kind: "heldEnded", form: first.id, sent: true },
    { kind: "heldEnded", form: second.id, sent: true },
  ]);
  assert.equal(failures.length, 2);
  assert.deepEqual(retries, []);
});

void test("a timer firing inside a successful save cannot take the next answer's retry", async () => {
  const { held, during, nextChange, second, early, refusing, retries, notes } =
    await pendingAnswer();
  during.write = () => {
    early();
    held.watch.ended(second, "sent");
    queueMicrotask(() => {
      refusing.writes = Infinity;
    });
  };
  const quitting = held.quit();
  await nextChange();
  await nextChange();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 0;
  retry();
  await quitting;
  assert.deepEqual((await notes()).at(-1), { kind: "heldEnded", form: second.id, sent: true });
  assert.deepEqual(retries, []);
});

void test("after a read saves an answer, its timer cannot take a correction's retry", async () => {
  const { held, application, during, second, early, refusing, retries, notes } =
    await pendingAnswer();
  await held.betweenNotes(notes);
  const closing = Promise.withResolvers<void>();
  during.write = () => {
    closing.resolve(held.quit());
    queueMicrotask(() => {
      refusing.writes = Infinity;
    });
  };
  await assert.rejects(held.send(application, second.id), /The disk is full/);
  await setImmediate();
  early();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 0;
  retry();
  await closing.promise;
  assert.deepEqual(
    (await notes()).filter((event) => "form" in event && event.form === second.id),
    [heldNote(second.id)],
  );
  assert.deepEqual(retries, []);
});
