import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { form, heldNote, interruptedPress, lines } from "./held-setup.ts";

for (const fails of [true, false]) {
  void test(`a browser cancellation during the final save is recorded once if that save ${fails ? "fails" : "succeeds"}`, async () => {
    const { held, first, during, refusing, retries, notes } = await interruptedPress("scheduled");
    const quitting = held.quit();
    await setImmediate();
    const retry = retries.shift();
    assert.ok(retry);
    refusing.writes = fails ? 2 : 1;
    during.write = () => {
      queueMicrotask(() => {
        during.write = () => held.watch.ended(first, "unsent");
      });
    };
    retry();
    await quitting;
    assert.deepEqual(
      (await notes()).filter((event) => event.kind === "heldEnded"),
      [{ kind: "heldEnded", form: first.id, sent: false }],
    );
    assert.deepEqual(retries, []);
  });
}

void test("a read that saves a replacement also saves its waiting end", async () => {
  const { held, using, first, untilTold, refusing, notes } = await interruptedPress("none");
  delete using.by;
  const next = form("9a1b");
  held.watch.held(next, first.id);
  held.watch.ended(next, "unsent");
  await untilTold(4);
  await setImmediate();
  refusing.writes = 1;
  assert.deepEqual(await held.betweenNotes(notes), [
    heldNote(next.id),
    { kind: "heldEnded", form: next.id, sent: false },
  ]);
});

void test("a replacement reports a different storage error once", async () => {
  const { held, using, first, during, failures, untilTold, refusing, notes } =
    await interruptedPress("none");
  delete using.by;
  held.watch.held(form("9a1b"), first.id);
  await untilTold(3);
  await setImmediate();
  for (const attempt of [1, 2]) {
    during.write = () => {
      queueMicrotask(() => {
        during.write = () => {
          throw new Error("History is locked");
        };
      });
    };
    await held.betweenNotes(notes);
    assert.deepEqual(failures, ["Error: History is locked"], String(attempt));
  }
  refusing.writes = 0;
  await held.quit();
});

for (const replaced of [true, false]) {
  void test(`Quit corrects a form ${replaced ? "replaced" : "cancelled"} during its release write`, async () => {
    const { held, application, during, untilTold, refusing, notes, retries } = await lines(
      (id) => id,
    );
    const first = form("4f0c");
    held.watch.held(first, undefined);
    await untilTold(1);
    during.write = () => {
      if (replaced) held.watch.held(form("9a1b"), first.id);
      else held.watch.ended(first, "unsent");
      queueMicrotask(() => {
        refusing.writes = Infinity;
      });
    };
    await assert.rejects(held.send(application, first.id), /The disk is full/);
    const quitting = held.quit();
    await setImmediate();
    const retry = retries.shift();
    assert.ok(retry);
    refusing.writes = 1;
    retry();
    await quitting;
    const saved = await notes();
    if (replaced) assert.deepEqual(saved, [heldNote("9a1b")]);
    else assert.deepEqual(saved.at(-1), { kind: "heldEnded", form: first.id, sent: false });
    assert.deepEqual(retries, []);
  });
}
