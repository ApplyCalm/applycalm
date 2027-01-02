import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowIn, type Piece } from "../src/calendar-proof.ts";

interface Part extends Partial<Omit<Piece, "around">> {
  readonly id?: string;
  readonly holds?: readonly Part[];
}

/** The parts as the page gives them, in its order, and the id of each. */
function listed(parts: readonly Part[]) {
  const [pieces, ids]: [Piece[], string[]] = [[], []];
  const add = ({ id = "", holds = [], ...part }: Part, around: number, beside: boolean) => {
    const own = { text: "", names: "", marks: "", presses: false, shows: true, titled: false };
    const place = pieces.length;
    pieces.push({ ...own, beside, ...part, around });
    ids.push(id);
    for (const inner of holds) add(inner, place, part.beside ?? beside);
  };
  for (const part of parts) add(part, -1, false);
  return { pieces, ids };
}
/** The id of the arrow of a calendar made of `parts`, or nothing. */
function arrow(parts: readonly Part[], way: "next" | "previous" = "next"): string | undefined {
  const { pieces, ids } = listed(parts);
  const at = arrowIn(pieces, way);
  return at === undefined ? undefined : ids[at];
}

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
});

void test("the title, the other arrow and the arrows of a year may stand around it", () => {
  const [prev, next] = [button("prev", { text: "Prev" }), button("next", { text: "Next" })];
  assert.equal(arrow([head([{ holds: [prev, next] }, title])]), "next");
  assert.equal(arrow([head([prev, next], "December 2026")]), "next");
  assert.equal(arrow([head([prev, next], "Submit")]), undefined);
  const year = button("year", { names: "Next year", marks: "super-next" });
  assert.equal(arrow([head([next, year, title])]), "next");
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
  const aside = [button("a", { text: "Today" }), button("b", { text: "Done", marks: "close" })];
  assert.equal(arrow([title, next, ...aside]), "next");
  const months = [button("m", { text: "December" }), button("y", { text: "2026" })];
  assert.equal(arrow([title, next, ...months]), "next");
  assert.equal(arrow([title, next, button("x", { text: "Save" })]), undefined);
  assert.equal(arrow([title, next, button("x", { text: "Upload CV" })]), undefined);
  // One that a person can't see is none of it, and no arrow either.
  assert.equal(arrow([title, next, button("x", { text: "Save", shows: false })]), "next");
  assert.equal(arrow([title, { ...next, shows: false }]), undefined);
});

void test("an arrow beside the calendar says that it turns a month, and nothing else stands there", () => {
  const beside = { beside: true };
  const next = button("next", { ...beside, names: "Next Month" });
  const live = { ...beside, text: "December 2026" };
  assert.equal(arrow([title, { ...beside, holds: [next] }, live]), "next");
  // A form's own step may stand below a calendar.
  assert.equal(
    arrow([title, button("next", { ...beside, text: "Next", marks: "next" })]),
    undefined,
  );
  assert.equal(arrow([title, next, { ...beside, text: "Your start date" }]), undefined);
  assert.equal(arrow([title, next, button("x", { ...beside, text: "Today" })]), undefined);
});
