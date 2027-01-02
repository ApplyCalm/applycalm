import assert from "node:assert/strict";
import { test } from "node:test";
import { pressPart, type Reader, readerOnPage } from "../src/calendar-parts.ts";

/** A part of a made-up page: what it says, what it holds as a value, and the events it heard. */
interface Part {
  readonly kind: string;
  text: string;
  value: string;
  shows: boolean;
  html: string;
  marks: string;
  readonly heard: string[];
}
const part = (kind: string, more: Partial<Part> = {}): Part => ({
  kind,
  text: "",
  value: "",
  shows: true,
  html: "",
  marks: "",
  ...more,
  heard: [],
});
const isPart = (one: unknown): one is Part =>
  typeof one === "object" && one !== null && "heard" in one;
const read = <A>(one: unknown, of: (part: Part) => A): A => {
  if (!isPart(one)) throw new Error("no part of the made-up page");
  return of(one);
};

/** Answers what `pressPart` asks of a page. A walk over a part's texts gives its one text. */
function call(kind: string, name: string, on: unknown, ...args: unknown[]): unknown {
  if (name === "closest") return null;
  if (name === "createTreeWalker") return [args[0]];
  if (name === "nextNode") return Array.isArray(on) ? (on.pop() ?? null) : null;
  if (name === "innerHTML") return read(on, ({ html }) => html);
  if (name === "outerHTML") return read(on, ({ html, marks }) => `<div ${marks}>${html}</div>`);
  if (name === "nodeValue") return read(on, ({ text }) => text);
  if (name === "value")
    return read(on, ({ value, kind: own }) => (kind === own ? value : undefined));
  if (name === "dispatchEvent")
    return read(on, ({ heard }) => heard.push(args[0] instanceof Event ? args[0].type : ""));
  return undefined;
}
const reader: Reader = {
  kit: {
    call,
    charge: () => undefined,
    listOf: () => [],
    keep: () => undefined,
    idRefs: () => [],
    labelledBy: () => [],
    state: { unread: false, budget: 1, texts: [] },
  },
  holds: () => false,
  around: () => null,
  is: (one, what) => what === "select" && read(one, ({ kind }) => kind === "HTMLSelectElement"),
  sees: (one) => read(one, ({ shows }) => shows),
  textIn: (one) => read(one, ({ text }) => text),
  valueIn: () => undefined,
  stateOf: (one) => read(one, ({ html }) => html),
};

void test("a day is pressed only while the lists beside it show its year and its month", () => {
  const year = part("HTMLInputElement", { value: "2027" });
  const month = part("HTMLSelectElement", { value: "1" });
  const day = part("HTMLElement", { text: "9" });
  const proof = {
    day: "9",
    lists: [
      { on: year, value: "2027" },
      { on: month, value: "1" },
    ],
  };
  const press = () => pressPart(day, { reader, button: false, proof });
  assert.equal(press(), true);
  assert.deepEqual(day.heard, ["click"]);
  // The page went on to March after the last read, and the ninth stands there as well.
  month.value = "2";
  assert.equal(press(), false);
  month.value = "1";
  year.value = "2028";
  assert.equal(press(), false);
  year.value = "2027";
  // Drawn anew, the lists that were read are gone with their month.
  month.shows = false;
  assert.equal(press(), false);
  assert.deepEqual(day.heard, ["click"]);
});

void test("what changes on a calendar itself is a change as well as what changes in it", () => {
  const scope = part("HTMLElement", { html: "<b>December 2026</b>" });
  const { stateOf } = readerOnPage(null, reader.kit);
  const before = stateOf(scope);
  assert.equal(stateOf(scope), before);
  // A click may only mark the calendar, as one that has its day now.
  scope.marks = 'class="has-day"';
  assert.notEqual(stateOf(scope), before);
});

void test("an arrow is pressed only while its calendar is as it was read", () => {
  const scope = part("HTMLElement", { html: "<b>December 2026</b>" });
  const arrow = part("HTMLElement", { text: "›" });
  const near = { parts: [], read: [], scope, state: scope.html };
  const press = () => pressPart(arrow, { reader, button: false, proof: { near } });
  assert.equal(press(), true);
  scope.html = "<b>January 2027</b>";
  assert.equal(press(), false);
  assert.deepEqual(arrow.heard, ["click"]);
});
