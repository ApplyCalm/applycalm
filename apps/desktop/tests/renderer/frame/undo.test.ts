// What the sidebar offers to undo and for how long, by T3 Code's rules (T3_FEATURES §2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { undoStore } from "../../../src/renderer/frame/undo.ts";

const change = (application: string, kind: "archived" | "settled" = "archived") => ({
  application,
  kind,
  role: `Role ${application}`,
  undo: async () => undefined,
});
const taken = (store: ReturnType<typeof undoStore>) =>
  store.take().map(({ application }) => application);

void test("the last changes of one kind are undone together, and those before them after", () => {
  const store = undoStore();
  store.offer(change("1", "settled"));
  store.offer(change("2"));
  store.offer(change("3"));
  assert.deepEqual(store.notice(), { kind: "archived", count: 2 });
  assert.deepEqual(taken(store), ["3", "2"]);
  assert.deepEqual(store.notice(), { kind: "settled", count: 1 });
  assert.deepEqual(taken(store), ["1"]);
  assert.equal(store.notice(), undefined);
  assert.deepEqual(taken(store), []);
});

void test("the offer lasts five seconds, counted again from each new change", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = undoStore();
  store.offer(change("1"));
  t.mock.timers.tick(4000);
  store.offer(change("2"));
  t.mock.timers.tick(4999);
  assert.deepEqual(store.notice(), { kind: "archived", count: 2 });
  t.mock.timers.tick(1);
  assert.equal(store.notice(), undefined);
  assert.deepEqual(taken(store), []);
});

void test("a later change of an application takes the place of its earlier one", () => {
  const store = undoStore();
  const later = change("1");
  store.offer(change("1", "settled"));
  store.offer(later);
  assert.deepEqual(store.take(), [later]);
  assert.equal(store.notice(), undefined);
  store.offer(change("2"));
  store.forget("2");
  assert.equal(store.notice(), undefined);
});

void test("an offer has the field's own undo key until the person types", () => {
  const store = undoStore();
  assert.equal(store.claims(), false);
  store.offer(change("1"));
  assert.equal(store.claims(), true);
  store.release();
  assert.equal(store.claims(), false);
  store.offer(change("2"));
  assert.equal(store.claims(), true);
  store.take();
  assert.equal(store.claims(), false);
});

void test("an undo that worked is told until the next change", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = undoStore();
  store.offer(change("1"));
  store.take();
  assert.equal(store.undone(), false);
  store.worked();
  assert.equal(store.undone(), true);
  store.offer(change("2"));
  assert.equal(store.undone(), false);
  store.take();
  store.worked();
  t.mock.timers.tick(5000);
  assert.equal(store.undone(), false);
});

void test("those who watch hear each change of the notice, which stays the same between", () => {
  const store = undoStore();
  let heard = 0;
  const stop = store.watch(() => {
    heard += 1;
  });
  store.offer(change("1"));
  assert.equal(store.notice(), store.notice());
  store.take();
  stop();
  store.offer(change("2"));
  assert.equal(heard, 2);
  store.take();
});
