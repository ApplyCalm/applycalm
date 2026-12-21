import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { form, heldNote, lines } from "./held-setup.ts";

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
