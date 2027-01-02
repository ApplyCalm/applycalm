import assert from "node:assert/strict";
import { test } from "node:test";
import type { Reader } from "../src/calendar-parts.ts";
import { standsOver } from "../src/typed-date.ts";

/** A part of a made-up page, in the part around it, in the slot it shows in or in a shadow root. */
interface Part {
  readonly marks?: string;
  readonly position?: string;
  readonly around?: Part;
  readonly slot?: Part;
  readonly host?: Part;
}
const isPart = (one: unknown): one is Part => typeof one === "object" && one !== null;
const read = <A>(one: unknown, of: (part: Part) => A): A => {
  if (!isPart(one)) throw new Error("no part of the made-up page");
  return of(one);
};

/** Answers what `standsOver` asks of a page, where a part is its own shadow root. */
function call(_: string, name: string, on: unknown): unknown {
  if (name === "assignedSlot") return read(on, ({ slot }) => slot ?? null);
  if (name === "parentElement") return read(on, ({ around }) => around ?? null);
  if (name === "getRootNode") return on;
  if (name === "nodeType") return read(on, ({ host }) => (host === undefined ? 9 : 11));
  if (name === "host") return read(on, ({ host }) => host);
  return undefined;
}
const readerOf = (unread: boolean): Reader => ({
  kit: {
    call,
    charge: () => undefined,
    listOf: () => [],
    keep: () => undefined,
    idRefs: () => [],
    labelledBy: () => [],
    state: { unread, budget: 1, texts: [] },
  },
  holds: () => false,
  around: () => null,
  is: (one, what) => read(one, ({ marks }) => marks !== undefined && what.includes(marks)),
  sees: () => true,
  styleOf: (one, name) => read(one, ({ position }) => name === "position" && position),
  textIn: () => "",
  valueIn: () => undefined,
  stateOf: () => "",
});
const over = (box: Part, unread = false) => standsOver(box, readerOf(unread));

void test("a box on its page stands over nothing, so Escape may close its calendar", () => {
  assert.equal(over({ around: { position: "relative", around: { position: "sticky" } } }), false);
});

void test("a box in a dialog or in a part that stays in place stands over its page", () => {
  for (const marks of ["dialog", '[role~="alertdialog" i]', '[aria-modal="true" i]', "[popover]"])
    assert.equal(over({ around: { around: { marks } } }), true, marks);
  assert.equal(over({ around: { around: { position: "fixed" } } }), true);
  // The dialog of a page's own element stands in its shadow root, around the slot of the box.
  assert.equal(over({ around: {}, slot: { around: { marks: "dialog" } } }), true);
  assert.equal(over({ around: { host: { marks: "dialog" } } }), true);
});

void test("a box with more around it than is read may stand over its page", () => {
  const deep = Array.from({ length: 1002 }).reduce<Part>((around) => ({ around }), {});
  assert.equal(over(deep), true);
  assert.equal(over({}, true), true);
});
