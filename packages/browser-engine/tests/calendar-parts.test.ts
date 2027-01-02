import assert from "node:assert/strict";
import { test } from "node:test";
import { pressPart, type Reader, readerOnPage } from "../src/calendar-parts.ts";

/** A part of a made-up page: what it says, what it holds as a value, and the events it heard. */
interface Part {
  readonly kind: string;
  text: string;
  value: string;
  /** What a list shows for its value. */
  words: string;
  shows: boolean;
  html: string;
  marks: string;
  display: string;
  visibility: string;
  around: Part | null;
  holds: readonly Part[];
  hears: (type: string) => void;
  readonly heard: string[];
}
const part = (kind: string, more: Partial<Part> = {}): Part => ({
  kind,
  text: "",
  value: "",
  words: "",
  shows: true,
  html: "",
  marks: "",
  display: "block",
  visibility: "visible",
  around: null,
  holds: [],
  hears: () => undefined,
  ...more,
  heard: [],
});
const isPart = (one: unknown): one is Part =>
  typeof one === "object" && one !== null && "heard" in one;
const read = <A>(one: unknown, of: (part: Part) => A): A => {
  if (!isPart(one)) throw new Error("no part of the made-up page");
  return of(one);
};

const PAGE = part("HTMLDocument");

/** Hears an event, and gives whether it was one. */
const hear = (on: Part, event: unknown) => {
  if (!(event instanceof Event)) return false;
  on.heard.push(event.type);
  on.hears(event.type);
  return true;
};

/** Answers what the functions ask of a page. A walk over a part's texts gives its one text. */
function call(kind: string, name: string, on: unknown, ...args: unknown[]): unknown {
  if (on === null || on === undefined) return undefined;
  if (name === "closest") return null;
  if (name === "isConnected") return read(on, ({ shows }) => shows);
  if (name === "ownerDocument") return PAGE;
  if (name === "parentElement") return read(on, ({ around }) => around);
  if (name === "children") return read(on, ({ holds }) => holds);
  if (name === "childNodes")
    return read(on, ({ text }) => (text === "" ? [] : [part("#text", { text })]));
  if (name === "nodeType") return read(on, ({ kind: own }) => (own === "#text" ? 3 : 1));
  if (name === "getPropertyValue")
    return read(on, ({ display, visibility }) => (args[0] === "display" ? display : visibility));
  if (name === "checkVisibility")
    return read(
      on,
      ({ shows, display, visibility }) =>
        shows && display === "block" && (args.length === 0 || visibility === "visible"),
    );
  if (name === "createTreeWalker") return [args[0]];
  if (name === "nextNode") return Array.isArray(on) ? (on.pop() ?? null) : null;
  if (name === "innerHTML") return read(on, ({ html }) => html);
  if (name === "outerHTML") return read(on, ({ html, marks }) => `<div ${marks}>${html}</div>`);
  if (name === "nodeValue") return read(on, ({ text }) => text);
  if (name === "value")
    return read(on, ({ value, kind: own }) => (kind === own ? value : undefined));
  if (name === "dispatchEvent") return read(on, (own) => hear(own, args[0]));
  return undefined;
}
const reader: Reader = {
  kit: {
    call,
    charge: () => undefined,
    listOf: (list) => (Array.isArray(list) ? list : []),
    keep: () => undefined,
    idRefs: () => [],
    labelledBy: () => [],
    state: { unread: false, budget: 1, texts: [] },
  },
  holds: (outer, inner) => read(outer, ({ holds }) => holds.some((one) => one === inner)),
  around: () => null,
  is: (one, what) => what === "select" && read(one, ({ kind }) => kind === "HTMLSelectElement"),
  sees: (one) => read(one, ({ shows }) => shows),
  styleOf: () => "",
  textIn: (one) => read(one, ({ text }) => text),
  valueIn: (one) => read(one, ({ value, words }) => (words === "" ? value : words)),
  stateOf: (one) => read(one, ({ html }) => html),
};

void test("a day is pressed only while the lists beside it show its year and its month", () => {
  const year = part("HTMLInputElement", { value: "2027" });
  const month = part("HTMLSelectElement", { value: "1", words: "February" });
  const day = part("HTMLElement", { text: "9" });
  const proof = {
    day: "9",
    lists: [
      { on: year, value: "2027", words: "2027" },
      { on: month, value: "1", words: "February" },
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
  // The same option may say another month by then.
  month.words = "April";
  assert.equal(press(), false);
  month.words = "February";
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
  const arrow = part("HTMLElement", { text: "›" });
  const scope = part("HTMLElement", { html: "<b>December 2026</b>", holds: [arrow] });
  const near = { parts: [], read: [], scope, state: scope.html };
  const press = () => pressPart(arrow, { reader, button: false, proof: { near } });
  assert.equal(press(), true);
  scope.html = "<b>January 2027</b>";
  assert.equal(press(), false);
  assert.deepEqual(arrow.heard, ["click"]);
});

/** Runs `use` on a page that has the browser's own `value` for `name`. */
function withOwn(name: string, value: unknown, use: () => void): void {
  Object.defineProperty(globalThis, name, { value, configurable: true });
  try {
    use();
  } finally {
    Reflect.deleteProperty(globalThis, name);
  }
}

void test("no part is pressed that the page took out of its calendar", () => {
  const arrow = part("HTMLElement", { text: "›" });
  const scope = part("HTMLElement", { html: "<b>December 2026</b>", holds: [arrow] });
  const near = { parts: [], read: [], scope, state: scope.html };
  const press = (button: boolean) => pressPart(arrow, { reader, button, proof: { near } });
  class MouseEvent extends Event {}
  withOwn("MouseEvent", MouseEvent, () => {
    assert.equal(press(true), true);
    assert.deepEqual(arrow.heard.splice(0), ["mousedown", "mouseup"]);
    // The page puts a copy in its place as the button goes down, and keeps the part elsewhere.
    arrow.hears = () => (scope.holds = []);
    assert.equal(press(true), true);
    assert.deepEqual(arrow.heard.splice(0), ["mousedown"]);
    assert.deepEqual(PAGE.heard, ["mouseup"]);
    // The copy says the same, so the calendar reads as it did.
    assert.equal(press(true), false);
    assert.equal(press(false), false);
    assert.deepEqual(arrow.heard, []);
  });
});

void test("a part with no box of its own shows by its words or by what shows in it", () => {
  const room = part("DIV");
  const boxless = part("DIV", { display: "contents", around: room });
  const { sees } = readerOnPage(null, reader.kit);
  withOwn(
    "getComputedStyle",
    (one: unknown) => one,
    () => {
      assert.equal(sees(room), true);
      // A name for a screen reader alone is nothing a person sees.
      assert.equal(sees(boxless), false);
      boxless.text = "  ";
      assert.equal(sees(boxless), false);
      boxless.text = "Next month";
      assert.equal(sees(boxless), true);
      room.display = "none";
      assert.equal(sees(boxless), false);
      room.display = "block";
      boxless.text = "";
      const inside = part("SPAN", { around: boxless });
      boxless.holds = [inside];
      room.holds = [boxless];
      assert.equal(sees(boxless), true);
      inside.display = "none";
      assert.equal(sees(boxless), false);
      // One that is hidden in its own box does not show, whatever does in it.
      inside.display = "block";
      room.visibility = "hidden";
      assert.equal(sees(room), false);
    },
  );
});
