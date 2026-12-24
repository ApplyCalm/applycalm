import assert from "node:assert/strict";
import { test } from "node:test";
import { stayOpen } from "../../src/main/stay-open.ts";

/** An app with one window, whose answers the test sets, and what was done to it, in order. */
function appWith(answers: { iconShows?: boolean; agreed?: boolean } = {}) {
  const did: string[] = [];
  const box = Promise.resolve(answers.agreed ?? true);
  const state = { phones: true, held: Promise.withResolvers<void>(), shown: 0, box };
  state.held.resolve();
  const stays = stayOpen({
    needed: () => state.phones,
    iconShows: async () => {
      await state.held.promise;
      return answers.iconShows ?? true;
    },
    agreed: () => {
      did.push("ask");
      return state.box;
    },
    showIcon: () => {
      state.shown += 1;
      return { remove: () => (state.shown -= 1) };
    },
    hide: () => {
      did.push("hide");
      return () => did.push("hide no more");
    },
    quit: () => did.push("quit"),
    failed: (error) => did.push(String(error)),
  });
  /** Presses the window's close button, and gives whether the window was kept. */
  const close = async () => {
    let kept = false;
    stays.closing({ preventDefault: () => (kept = true) });
    await new Promise((resolve) => setImmediate(resolve));
    return kept;
  };
  return { stays, state, did, close };
}

void test("with Phone access on, closing hides the window behind an icon", async () => {
  const { stays, state, did, close } = appWith();
  assert.equal(stays.closed(), false);
  assert.equal(await close(), true);
  assert.deepEqual([did, state.shown, stays.closed()], [["ask", "hide"], 1, true]);
  // Opened again, the icon goes, and the next close puts the window away again.
  stays.opened();
  assert.deepEqual([state.shown, stays.closed()], [0, false]);
  // A window that still leaves the full screen is not hidden after that.
  assert.deepEqual(did.splice(0), ["ask", "hide", "hide no more"]);
  assert.equal(await close(), true);
  assert.deepEqual([did, state.shown], [["ask", "hide"], 1]);
});

void test("without Phone access, closing closes", async () => {
  const { state, did, close } = appWith();
  state.phones = false;
  assert.equal(await close(), false);
  assert.deepEqual([did, state.shown], [[], 0]);
});

void test("closing quits where no icon can show, and when the person chooses Quit", async () => {
  for (const [answers, does] of [
    [{ iconShows: false }, ["quit"]],
    [{ agreed: false }, ["ask", "quit"]],
  ] as const) {
    const { state, did, close } = appWith(answers);
    assert.equal(await close(), true);
    assert.deepEqual([did, state.shown], [does, 0]);
  }
});

void test("a quit closes the window for good, also one that began as the window closed", async () => {
  const { stays, did, close, state } = appWith();
  state.held = Promise.withResolvers();
  await close();
  stays.quitting();
  state.held.resolve();
  assert.equal(await close(), false);
  assert.deepEqual([did, state.shown], [[], 0]);
});

void test("Phone access turned off with the window closed quits, and with it open does not", async () => {
  const { stays, state, did, close } = appWith();
  state.phones = false;
  stays.turned();
  assert.deepEqual(did, []);
  state.phones = true;
  await close();
  stays.turned();
  assert.deepEqual(did, ["ask", "hide"]);
  state.phones = false;
  stays.turned();
  assert.deepEqual(did, ["ask", "hide", "quit"]);
});

void test("Phone access that goes off as the window closes quits", async () => {
  const { state, did, close } = appWith();
  state.held = Promise.withResolvers();
  await close();
  state.phones = false;
  state.held.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([did, state.shown], [["quit"], 0]);
});

void test("a second press waits, and a window asked for meanwhile stays", async () => {
  for (const iconShows of [true, false]) {
    const { stays, state, did, close } = appWith({ iconShows });
    state.held = Promise.withResolvers();
    await close();
    assert.equal(await close(), true);
    // As when a second start of the app, or a link, asks for the window.
    stays.opened();
    state.held.resolve();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual([did, state.shown, stays.closed()], [[], 0, false]);
  }
});

void test("the answer in the box counts, also when something brought the window forward", async () => {
  for (const [agreed, does, icons] of [
    [true, "hide", 1],
    [false, "quit", 0],
  ] as const) {
    const { stays, state, did, close } = appWith();
    const box = Promise.withResolvers<boolean>();
    state.box = box.promise;
    await close();
    // As when the person presses a notification while the box is open.
    stays.opened();
    // The box is still open, so another press on the close button asks nothing new.
    assert.equal(await close(), true);
    assert.deepEqual([did, stays.closed()], [["ask"], false]);
    box.resolve(agreed);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual([did, state.shown, stays.closed()], [["ask", does], icons, agreed]);
  }
});

void test("a quit while the box is open does nothing more once it is answered", async () => {
  const { stays, state, did, close } = appWith();
  const box = Promise.withResolvers<boolean>();
  state.box = box.promise;
  await close();
  stays.quitting();
  box.resolve(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([did, state.shown], [["ask"], 0]);
});

void test("an icon that fails is told of, and the app quits", async () => {
  const did: string[] = [];
  const stays = stayOpen({
    needed: () => true,
    iconShows: async () => true,
    agreed: async () => true,
    showIcon: () => {
      throw new Error("No icon");
    },
    hide: () => () => undefined,
    quit: () => did.push("quit"),
    failed: (error) => did.push(String(error)),
  });
  stays.closing({ preventDefault: () => undefined });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(did, ["Error: No icon", "quit"]);
});
