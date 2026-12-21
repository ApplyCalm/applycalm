import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { atWork, form, heldNote, interruptedPress, lines } from "./held-setup.ts";

async function twoTabs() {
  const setup = await lines((id) => id);
  const { held, application, untilTold, workspace } = setup;
  const first = form("4f0c");
  const second = { ...form("f9c2"), tab: 4 };
  const other = await atWork(workspace, "Orchard Lane");
  held.watch.held(first, undefined);
  held.watch.held(second, undefined);
  await untilTold(2);
  await held.send(application, second.id);
  return { ...setup, first, second, other };
}

void test("a read retries a correction before a later answer gets its turn", async () => {
  const { held, application, using, during, refusing, notes, first, second, other, retries } =
    await twoTabs();
  const read = Promise.withResolvers<Awaited<ReturnType<typeof notes>>>();
  during.write = () => {
    using.by = other;
    queueMicrotask(() => {
      during.write = () => {
        read.resolve(held.betweenNotes(notes));
        held.watch.ended(second, "sent");
        delete using.by;
        refusing.writes = 1;
      };
    });
  };
  await assert.rejects(held.send(application, first.id), /The disk is full/);
  assert.deepEqual(await read.promise, [
    heldNote(first.id),
    heldNote(second.id),
    { kind: "heldLetGo", form: second.id },
  ]);
  assert.deepEqual((await held.betweenNotes(notes)).at(-1), {
    kind: "heldEnded",
    form: second.id,
    sent: true,
  });
  assert.deepEqual(retries, []);
});

async function answerBeforeCorrection() {
  const setup = await twoTabs();
  const { held, application, using, during, refusing, first, second, other, untilTold } = setup;
  refusing.writes = 1;
  held.watch.ended(second, "sent");
  await untilTold(4);
  during.write = () => {
    using.by = other;
    queueMicrotask(() => {
      refusing.writes = Infinity;
    });
  };
  await assert.rejects(held.send(application, first.id), /The disk is full/);
  await untilTold(5);
  delete using.by;
  return setup;
}

void test("Quit can still save a replacement after another tab blocks the first flush", async () => {
  const { held, refusing, notes, first, second, untilTold, retries } =
    await answerBeforeCorrection();
  const next = form("9a1b");
  held.watch.held(next, first.id);
  await untilTold(6);
  await setImmediate();
  refusing.writes = 1;
  const quitting = held.quit();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 1;
  retry();
  await quitting;
  assert.deepEqual(await notes(), [
    heldNote(second.id),
    { kind: "heldLetGo", form: second.id },
    heldNote(next.id),
  ]);
  assert.deepEqual(retries, []);
});

void test("a failed answer on another tab cannot keep Send it disabled", async () => {
  const { held, application, refusing, notes, first, second, sentBy } =
    await answerBeforeCorrection();
  refusing.writes = 1;
  const saved = await held.betweenNotes(notes);
  assert.deepEqual(held.open(application), [first.id]);
  assert.deepEqual(saved, [
    heldNote(first.id),
    heldNote(second.id),
    { kind: "heldLetGo", form: second.id },
  ]);
  assert.deepEqual((await held.betweenNotes(notes)).at(-1), {
    kind: "heldEnded",
    form: second.id,
    sent: true,
  });
  assert.deepEqual(sentBy, [application, application]);
});

void test("a correction and its confirmed end both save despite another tab's failed answer", async () => {
  const { held, refusing, notes, first, second, untilTold } = await answerBeforeCorrection();
  held.watch.ended(first, "unsent");
  await untilTold(6);
  await setImmediate();
  refusing.writes = 1;
  assert.deepEqual(await held.betweenNotes(notes), [
    heldNote(first.id),
    heldNote(second.id),
    { kind: "heldLetGo", form: second.id },
    { kind: "heldEnded", form: first.id, sent: false },
  ]);
  await held.quit();
  assert.deepEqual((await notes()).at(-1), { kind: "heldEnded", form: second.id, sent: true });
});

for (const replaced of [false, true]) {
  void test(`Quit skips the retry after a ${replaced ? "replacement" : "cancellation"} already saved during Send it`, async () => {
    const { held, application, during, refusing, retries, notes, untilTold, sentBy } = await lines(
      (id) => id,
    );
    const first = form("4f0c");
    held.watch.held(first, undefined);
    await untilTold(1);
    during.write = () => {
      if (replaced) held.watch.held(form("9a1b"), first.id);
      else held.watch.ended(first, "unsent");
    };
    during.change = () => {
      refusing.writes = Infinity;
    };
    await held.send(application, first.id);
    await setImmediate();
    assert.deepEqual(retries, []);
    await held.quit();
    if (replaced) assert.deepEqual(await notes(), [heldNote("9a1b")]);
    else
      assert.deepEqual((await notes()).at(-1), { kind: "heldEnded", form: first.id, sent: false });
    assert.deepEqual(sentBy, [application]);
    assert.deepEqual(retries, []);
  });
}

void test("a read queued during a failed correction sees the other tab's waiting answer", async () => {
  const { held, application, untilTold, during, refusing, notes } = await lines((id) => id, "none");
  const first = form("4f0c");
  const other = { ...form("f9c2"), tab: 4 };
  held.watch.held(first, undefined);
  held.watch.held(other, undefined);
  await untilTold(2);
  await held.send(application, other.id);
  const read = Promise.withResolvers<Awaited<ReturnType<typeof notes>>>();
  during.write = () => {
    held.watch.ended(first, "unsent");
    held.watch.ended(other, "sent");
    queueMicrotask(() => {
      refusing.writes = 3;
    });
  };
  during.change = () => {
    during.change = () => {
      during.write = () => read.resolve(held.betweenNotes(notes));
    };
  };
  await assert.rejects(held.send(application, first.id), /The disk is full/);
  assert.deepEqual((await read.promise).at(-1), { kind: "heldEnded", form: other.id, sent: true });
});

void test("an open job saves a confirmed cancellation even while the release correction fails", async () => {
  const { held, application, first, refusing, notes, untilTold, sentBy } =
    await interruptedPress("none");
  refusing.writes = 1;
  held.watch.ended(first, "unsent");
  await untilTold(3);
  await setImmediate();
  assert.deepEqual((await notes()).at(-1), { kind: "heldEnded", form: first.id, sent: false });
  assert.deepEqual(held.waiting(application), []);
  assert.deepEqual(sentBy, [application]);
});

for (const state of ["confirmed", "stopped", "replaced", "unavailable"]) {
  void test(`Quit bounds the retry of a first fallback write when the form is ${state}`, async () => {
    const { held, application, using, first, refusing, retries, notes, sentBy } =
      await interruptedPress("scheduled");
    const stop = Promise.withResolvers<void>();
    if (state === "replaced") {
      delete using.by;
      held.watch.held(form("9a1b"), first.id);
    }
    const quitting = held.quit(stop.promise);
    if (state === "confirmed") held.watch.ended(first, "unsent");
    stop.resolve();
    await setImmediate();
    const retry = retries.shift();
    assert.ok(retry);
    refusing.writes = state === "unavailable" ? 5 : 2;
    retry();
    await quitting;
    const saved = await notes();
    if (state === "unavailable") {
      assert.equal(refusing.writes, 2, "one correction and at most two cancellation writes");
      assert.deepEqual(saved.at(-1), { kind: "heldLetGo", form: first.id });
    } else if (state === "replaced") assert.deepEqual(saved, [heldNote("9a1b")]);
    else assert.deepEqual(saved.at(-1), { kind: "heldEnded", form: first.id, sent: false });
    assert.deepEqual(retries, []);
    assert.deepEqual(sentBy, [application]);
  });
}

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

void test("Quit never records an end for a replacement whose hold failed to save", async () => {
  const { notes, refusing } = await replaceTwice(2);
  assert.deepEqual(await notes(), [heldNote("9a1b")]);
  assert.equal(refusing.writes, 0);
});

void test("Quit saves the latest replacement and its end if the second hold recovers", async () => {
  const { notes } = await replaceTwice(1);
  assert.deepEqual(await notes(), [
    heldNote("c3d4"),
    { kind: "heldEnded", form: "c3d4", sent: false },
  ]);
});

async function replaceTwice(failedWrites: number) {
  const { held, first, using, untilTold, refusing, retries, during, notes, sentBy, application } =
    await interruptedPress("scheduled");
  delete using.by;
  held.watch.held(form("9a1b"), first.id);
  held.watch.held(form("c3d4"), "9a1b");
  held.watch.ended(form("c3d4"), "unsent");
  await untilTold(5);
  const quitting = held.quit();
  await setImmediate();
  const retry = retries.shift();
  assert.ok(retry);
  refusing.writes = 1;
  during.change = () => {
    refusing.writes = failedWrites;
  };
  retry();
  await quitting;
  assert.deepEqual(sentBy, [application]);
  assert.deepEqual(retries, []);
  return { notes, refusing };
}
