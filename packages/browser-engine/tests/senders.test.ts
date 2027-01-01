// Whose press a form leaves on when a page of another tab may have sent it (ARCHITECTURE §4.4).
// Electron leaves the frame out of a navigation or a request once that frame is gone. A real tab
// names it each time here, so made-up navigations stand in. The rest is in held.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { sendersOf } from "../src/senders.ts";

const HERE = { name: "the form's own tab" };
const OTHER = { name: "another tab" };
const FORM = "https://jobs.example/apply";
const frame = { frameTreeNodeId: 7 };

/** Collects what nothing leads to, on Bun, which runs these tests and whose types the engine lacks. */
function collect(): void {
  const bun: unknown = Reflect.get(globalThis, "Bun");
  const gc: unknown = typeof bun === "object" && bun !== null ? Reflect.get(bun, "gc") : undefined;
  if (typeof gc !== "function") throw new Error("Only Bun collects at a test's word");
  Reflect.apply(gc, bun, [true]);
}

void test("a page's own form is its own", () => {
  const senders = sendersOf<object>();
  senders.note(HERE, { url: FORM, frame }, OTHER);
  senders.note(HERE, { url: FORM, frame }, HERE);
  assert.equal(senders.of(HERE, { url: FORM, frame }), HERE);
});

void test("a form another tab sends into a frame is that tab's", () => {
  const senders = sendersOf<object>();
  senders.note(HERE, { url: `${FORM}#top`, frame }, OTHER);
  assert.equal(senders.of(HERE, { url: FORM, frame }), OTHER);
});

void test("a request that names no frame is nobody's, so no press sends it", () => {
  for (const from of [HERE, OTHER, undefined]) {
    const senders = sendersOf<object>();
    senders.note(HERE, { url: FORM, frame }, from);
    assert.equal(senders.of(HERE, { url: FORM }), undefined);
    assert.equal(senders.of(HERE, { url: FORM, frame: null }), undefined);
  }
});

void test("a navigation that names no frame makes its form nobody's, unless the page began it", () => {
  for (const from of [OTHER, undefined]) {
    const senders = sendersOf<object>();
    senders.note(HERE, { url: `${FORM}#top`, frame: null }, from);
    assert.equal(senders.of(HERE, { url: FORM, frame }), undefined);
    // The note is for that one form.
    assert.equal(senders.of(HERE, { url: FORM, frame }), HERE);
  }
  const senders = sendersOf<object>();
  senders.note(HERE, { url: FORM, frame: null }, HERE);
  assert.equal(senders.of(HERE, { url: FORM, frame }), HERE);
});

void test("the note of a navigation that names no frame ends with its request, and none counts twice", () => {
  const senders = sendersOf<object>();
  const sends = () => senders.note(HERE, { url: FORM, frame: null }, OTHER);
  sends();
  // The request names no frame either, so the page's own next form there is its own.
  assert.equal(senders.of(HERE, { url: FORM }), undefined);
  assert.equal(senders.of(HERE, { url: FORM, frame }), HERE);
  // Two forms sent before either request comes are two.
  sends();
  sends();
  assert.equal(senders.of(HERE, { url: FORM }), undefined);
  assert.equal(senders.of(HERE, { url: FORM, frame }), undefined);
  assert.equal(senders.of(HERE, { url: FORM, frame }), HERE);
});

void test("the note of a form sent into a tab goes with that tab, and holds its sender no longer", async () => {
  const senders = sendersOf<object>();
  // Its request is one no page's form is asked of, as a form that asks for a page by GET.
  const sent = (() => {
    const from = { name: "a tab that closed" };
    senders.note({ name: "a tab that closed too" }, { url: FORM, frame }, from);
    return new WeakRef(from);
  })();
  for (let round = 0; round < 50 && sent.deref() !== undefined; round += 1) {
    // What the last look gave is held until its turn is over.
    // oxlint-disable-next-line eslint/no-await-in-loop -- one collection after another
    await setImmediate();
    collect();
    // oxlint-disable-next-line eslint/no-await-in-loop -- one collection after another
    await setImmediate();
  }
  assert.equal(sent.deref(), undefined);
  assert.equal(senders.of(HERE, { url: FORM, frame }), HERE);
});
