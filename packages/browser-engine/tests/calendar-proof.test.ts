import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowIn, type Piece } from "../src/calendar-proof.ts";

interface Part extends Partial<Omit<Piece, "around">> {
  readonly id?: string;
  readonly holds?: readonly Part[];
}

const PLAIN = {
  text: "",
  names: "",
  marks: "",
  presses: false,
  shows: true,
  stood: false,
  inDays: false,
  titled: false,
  holder: false,
  beside: false,
};

/** The parts as the page gives them, in its order, and the id of each. */
function listed(root: Part) {
  const [pieces, ids]: [Piece[], string[]] = [[], []];
  const add = ({ id = "", holds = [], ...part }: Part, around: number, beside: boolean) => {
    const place = pieces.length;
    pieces.push({ ...PLAIN, beside, ...part, around });
    ids.push(id);
    for (const inner of holds) add(inner, place, part.beside ?? beside);
  };
  add(root, -1, false);
  return { pieces, ids };
}
/** The id of the arrow in the calendar `root`, or nothing. */
function arrowOf(root: Part, way: "next" | "previous" = "next"): string | undefined {
  const { pieces, ids } = listed(root);
  const at = arrowIn(pieces, way);
  return at === undefined ? undefined : ids[at];
}
/** A calendar that holds `holds`, and what else its page wrote on it. */
const calendar = (holds: readonly Part[], more: Part = {}): Part => ({
  holder: true,
  titled: true,
  holds,
  ...more,
});
const arrow = (holds: readonly Part[], way: "next" | "previous" = "next") =>
  arrowOf(calendar(holds), way);

const title: Part = { text: "December 2026", titled: true };
/** A part that holds the title, and says `text` itself. */
const head = (holds: readonly Part[], text = ""): Part => ({ titled: true, text, holds });
const button = (id: string, more: Part = {}): Part => ({ id, presses: true, ...more });

void test("an arrow is found by its marks or its words, each way", () => {
  const spans = [
    { marks: "flatpickr-prev-month", id: "prev", holds: [{ id: "drawing" }] },
    title,
    { marks: "flatpickr-next-month", id: "next", holds: [{ id: "drawing" }] },
  ];
  assert.equal(arrow(spans), "next");
  assert.equal(arrow(spans, "previous"), "prev");
  const words = [
    button("prev", { names: "Previous month" }),
    title,
    button("next", { text: "Next" }),
  ];
  assert.equal(arrow(words), "next");
  assert.equal(arrow(words, "previous"), "prev");
  // A sign that points somewhere is no proof, and neither is its place.
  assert.equal(arrow([title, { text: "›", marks: "arrow-right" }]), undefined);
});

void test("marks inside each other are one arrow, and a drawing beside hidden words is its button", () => {
  const nested = button("out", {
    names: "Next Month",
    holds: [{ id: "in", marks: "icon--next", text: "Next Month" }],
  });
  assert.equal(arrow([title, nested]), "in");
  const beside = button("out", {
    holds: [{ marks: "icon-next" }, { marks: "sr-only", text: "Next month" }],
  });
  assert.equal(arrow([title, beside]), "out");
  // Two that stand apart prove nothing of either.
  const two = { holds: [button("a", { marks: "next" }), button("b", { marks: "next" })] };
  assert.equal(arrow([title, two]), undefined);
});

void test("every word on, in and around an arrow has to be known", () => {
  const next = { id: "next", marks: "icon-next" };
  assert.equal(arrow([title, button("out", { text: "Submit", holds: [next] })]), undefined);
  assert.equal(arrow([title, button("out", { names: "Apply to Acme", holds: [next] })]), undefined);
  assert.equal(arrow([title, { marks: "submit", holds: [next] }]), undefined);
  // The words beside it in a part that is no button, as a press goes up through that too.
  assert.equal(arrow([title, { holds: [{ text: "Submit" }, next] }]), undefined);
  assert.equal(arrow([title, { holds: [{ text: "Month" }, next] }]), "next");
  // A name that says the other way, or a year.
  assert.equal(arrow([title, { names: "Previous", holds: [next] }]), undefined);
  assert.equal(arrow([title, { marks: "next-year", holds: [next] }]), undefined);
  assert.equal(arrow([title, button("next", { names: "Next year" })]), undefined);
  // A part around it that is named as the title is says nothing against it.
  assert.equal(arrow([title, { names: "December 2026", holds: [next] }]), "next");
});

void test("the title, the other arrow and the arrows of a year may stand around it", () => {
  const [prev, next] = [button("prev", { text: "Prev" }), button("next", { text: "Next" })];
  assert.equal(arrow([head([{ holds: [prev, next] }, title])]), "next");
  assert.equal(arrow([head([prev, next], "December 2026")]), "next");
  assert.equal(arrow([head([prev, next], "Submit")]), undefined);
  const year = button("year", { names: "Next year", marks: "super-next" });
  assert.equal(arrow([head([next, year, title])]), "next");
  const arabic = button("year", { names: "السنة التالية" });
  assert.equal(arrow([head([next, arabic, title])]), "next");
  // What else stands in a part around both has to be known too, but for the names of a week's days.
  assert.equal(arrow([head([{ text: "Submit" }, title, next])]), undefined);
  const week = "lun mar mié jue vie sáb dom".split(" ");
  const days = { holds: week.map((text) => ({ text })) };
  assert.equal(arrow([head([title, next, days])]), "next");
  const long = { holds: week.map((text) => ({ holds: [{ text, names: "día" }] })) };
  assert.equal(arrow([head([title, next, long])]), "next");
  assert.equal(arrow([head([title, next, days, { text: "Submit" }])]), undefined);
  // The title's own parts may be named for what they do.
  const box = {
    text: "December 2026",
    titled: true,
    holds: [{ text: "December", names: "Scroll to change" }],
  };
  assert.equal(arrow([head([box, next])]), "next");
});

void test("a calendar with another button is none, but for its title, today, clear and close", () => {
  const next = button("next", { marks: "next" });
  assert.equal(arrow([title, next, button("a", { text: "Today" })]), "next");
  const months = [button("m", { text: "December" }), button("y", { text: "2026" })];
  assert.equal(arrow([title, next, ...months]), "next");
  assert.equal(arrow([title, next, button("x", { text: "Save" })]), undefined);
  assert.equal(arrow([title, next, button("x", { text: "Upload CV" })]), undefined);
  assert.equal(arrow([title, next, button("x", { text: "Submit", marks: "close" })]), undefined);
  // One that a person can't see is none of it, and no arrow either.
  assert.equal(arrow([title, next, button("x", { text: "Save", shows: false })]), "next");
  assert.equal(arrow([title, { ...next, shows: false }]), undefined);
});

void test("nothing that stood there before is an arrow, and no calendar holds such a button", () => {
  const next = button("next", { text: "Next month" });
  assert.equal(arrow([title, next]), "next");
  assert.equal(arrow([title, { ...next, stood: true }]), undefined);
  assert.equal(arrow([title, next, button("a", { text: "Today", stood: true })]), undefined);
});

void test("nothing among the days is an arrow, and no other button may stand there", () => {
  const next = button("next", { text: "Next month" });
  const cell = { marks: "day next-month", inDays: true };
  assert.equal(arrow([title, next, { inDays: true, holds: [cell, cell] }]), "next");
  assert.equal(arrow([title, { inDays: true, holds: [cell] }]), undefined);
  assert.equal(arrow([title, { ...next, inDays: true }]), undefined);
  const sends = button("x", { text: "Submit", inDays: true });
  assert.equal(arrow([title, next, { inDays: true, holds: [sends] }]), undefined);
});

void test("the calendar itself may not press, send or say more", () => {
  const holds = [title, button("next", { text: "Next month" })];
  const named = { names: "Choose Date", marks: "datepicker dropdown-menu" };
  assert.equal(arrowOf(calendar(holds, named)), "next");
  assert.equal(arrowOf(calendar(holds, { presses: true })), undefined);
  assert.equal(arrowOf(calendar(holds, { names: "Submit application" })), undefined);
  assert.equal(arrowOf(calendar(holds, { marks: "btn-submit" })), undefined);
  assert.equal(arrowOf(calendar(holds, { text: "Submit" })), undefined);
});

/** The arrow beside a calendar with a title alone. */
const around = (holds: readonly Part[]) =>
  arrowOf({
    holder: true,
    titled: true,
    holds: [calendar([title]), ...holds.map((one) => ({ beside: true, ...one }))],
  });

void test("an arrow beside the calendar says that it turns a month, and nothing else stands there", () => {
  const next = button("next", { names: "Next Month" });
  assert.equal(around([{ holds: [next] }, { text: "December 2026" }]), "next");
  // A form's own step may stand below a calendar.
  assert.equal(around([button("next", { text: "Next", marks: "next" })]), undefined);
  assert.equal(around([next, { text: "Your start date" }]), undefined);
  assert.equal(around([next, button("x", { text: "Today" })]), undefined);
});

void test("a name longer than any arrow's is not even read", () => {
  // Each of its words is an arrow's.
  const long = "next month ".repeat(20);
  assert.equal(arrow([title, button("next", { names: "next month ".repeat(5) })]), "next");
  assert.equal(arrow([title, button("next", { names: long })]), undefined);
  assert.equal(arrow([title, button("next", { text: long })]), undefined);
  const next = button("next", { text: "Next month" });
  assert.equal(arrow([title, next, { names: "date ".repeat(50) }]), undefined);
  assert.equal(arrowOf(calendar([title, next], { names: "date ".repeat(50) })), undefined);
  assert.equal(arrowOf(calendar([title, next], { marks: "w ".repeat(1500) })), undefined);
});

void test("a button around an arrow that stood there before makes it none", () => {
  const inside = { id: "next", text: "Next month" };
  assert.equal(arrow([title, button("out", { holds: [inside] })]), "next");
  const stood = button("out", { stood: true, shows: false, holds: [inside] });
  assert.equal(arrow([title, stood]), undefined);
});

void test("a calendar that is too much to read has no arrow", () => {
  const next = button("next", { text: "Next month" });
  const many = Array.from({ length: 20 }, () => ({ marks: "prev" }));
  assert.equal(arrow([title, next, ...many]), undefined);
  // Each part around the words reads them once more.
  let deep: Part = { marks: "w ".repeat(900) };
  for (let level = 0; level < 200; level += 1) deep = { holds: [deep] };
  assert.equal(arrow([title, next, deep]), undefined);
});
