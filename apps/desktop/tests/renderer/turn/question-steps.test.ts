// The steps of Your turn's questions: what several forms ask comes once, and nothing the person
// reads or writes is taken from them as another form comes or goes. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askKey,
  choiceIn,
  draftsFor,
  type Hand,
  handOf,
  type PersonSet,
  staleOf,
  stepFor,
  stepsOf,
  togetherId,
  withoutStale,
} from "../../../src/renderer/turn/question-steps.ts";
import type { AskedQuestion } from "../../../src/shared/asked-questions.ts";

const ask = (application: string, number = 1, more: Partial<AskedQuestion> = {}) => ({
  application,
  number,
  at: `2026-12-28T10:0${application}:00.000Z`,
  question: "What is your notice period?",
  draft: "",
  same: "notice",
  ...more,
});
const own = (application: string, number = 1): AskedQuestion => {
  const { same: _, ...alone } = ask(application, number, { question: "Why here?" });
  return alone;
};
const NONE: PersonSet = {
  ticks: new Map(),
  begunFor: new Map(),
  begun: () => false,
};

/** The steps by their names, and the one in hand, once the page has settled. */
function page(
  applications: readonly string[],
  asked: readonly AskedQuestion[],
  { set = NONE, hand }: { readonly set?: PersonSet; readonly hand?: Hand | undefined } = {},
) {
  let now = hand;
  let steps = stepsOf(applications, asked, set, now);
  // The page draws again as the step in hand changes.
  for (let draws = 0; draws < 3; draws += 1) {
    now = handOf(steps, set, now)?.hand;
    steps = stepsOf(applications, asked, set, now);
  }
  const names = steps.map((step) =>
    step.kind === "own" ? step.id : step.to.map((one) => one.application).join("+"),
  );
  return { names, steps, hand: now };
}

void test("what several forms ask comes once, before what one form asks", () => {
  const { names, steps } = page(["1", "2", "3"], [ask("1"), ask("2"), own("2", 2), own("3")]);
  assert.deepEqual(names, ["1+2", "2", "3"]);
  const second = steps[1];
  assert.ok(second?.kind === "own");
  assert.deepEqual([...second.hides], [1]);
  assert.equal(stepFor(steps, "2")?.kind, "together");
  assert.equal(stepFor(steps, "3")?.id, "3");
});

void test("the choice that is marked is the one in the same words, before one in another case", () => {
  const options = ["1 mW", "1 MW"];
  for (const option of options) assert.equal(choiceIn(options, option), option);
  assert.equal(choiceIn(["Yes", "No"], "yes"), "Yes");
  // The card sends the words without the spaces around them.
  assert.equal(choiceIn(options, " 1 MW "), "1 MW");
  assert.equal(choiceIn(options, "2 MW"), undefined);
});

void test("a question of one form reads as it did", () => {
  assert.deepEqual(page(["1", "3"], [ask("1"), own("3")]).names, ["1", "3"]);
  // One with no question waits with a card of the agent's own setup.
  assert.deepEqual(page(["1", "4"], [ask("1")]).names, ["1", "4"]);
});

void test("a form taken out keeps a question of its own, and the others go together", () => {
  const asked = [ask("1"), ask("2"), ask("3")];
  const before = page(["1", "2", "3"], asked);
  const set = { ...NONE, ticks: new Map([[askKey(ask("3")), false]]) };
  const out = page(["1", "2", "3"], asked, { set, hand: before.hand });
  assert.deepEqual(out.names, ["1+2", "3"]);
  const last = out.steps[1];
  assert.ok(last?.kind === "own");
  assert.deepEqual(
    last.alsoAsked.get(1)?.map(({ application }) => application),
    ["1", "2"],
  );
  // The card in hand stays with one tick or none, so a tick can come back.
  const two = { ...NONE, ticks: new Map(["2/1", "3/1"].map((key) => [key, false] as const)) };
  const one = page(["1", "2", "3"], asked, { set: two, hand: before.hand });
  assert.deepEqual([one.names, one.hand?.id], [["1", "2", "3"], before.hand?.id]);
});

void test("a form that asks later comes with no tick, and takes nothing away", () => {
  const before = page(["1", "2"], [ask("1"), ask("2")]);
  const later = page(["1", "2", "3"], [ask("1"), ask("2"), ask("3")], { hand: before.hand });
  assert.deepEqual(later.names, ["1+2", "3"]);
  assert.equal(later.hand?.id, before.hand?.id);
  // It joins as the person comes back, where they had begun no answer.
  assert.deepEqual(page(["1", "2", "3"], [ask("1"), ask("2"), ask("3")]).names, ["1+2+3"]);
  const begunFor = new Map([["notice", new Set(["1/1", "2/1"])]]);
  const begun = page(["1", "2", "3"], [ask("1"), ask("2"), ask("3")], {
    set: { ...NONE, begunFor },
  });
  assert.deepEqual(begun.names, ["1+2", "3"]);
});

void test("an own card in hand keeps its question as another form comes to ask it", () => {
  const before = page(["1"], [ask("1")]);
  const later = page(["1", "2"], [ask("1"), ask("2")], { hand: before.hand });
  assert.deepEqual(later.names, ["1", "2"]);
  const shown = later.steps[0];
  assert.ok(shown?.kind === "own");
  assert.equal(shown.alsoAsked.get(1)?.length, 1);
  // So does one whose own answer the person began before.
  const begun = { ...NONE, begun: (one: AskedQuestion) => one.application === "1" };
  assert.deepEqual(page(["1", "2", "3"], [ask("1"), ask("2"), ask("3")], { set: begun }).names, [
    "2+3",
    "1",
  ]);
});

void test("a shared card in hand stays as forms go, down to the last one", () => {
  const before = page(["1", "2", "3"], [ask("1"), ask("2"), ask("3"), own("3", 2)]);
  const last = page(["3"], [ask("3"), own("3", 2)], { hand: before.hand });
  assert.deepEqual(last.names, ["3", "3"]);
  assert.equal(last.hand?.id, before.hand?.id);
  assert.equal(page(["3"], [own("3", 2)], { hand: before.hand }).hand?.id, "3");
});

void test("a question that left the own card in hand is followed to the shared one", () => {
  const asked = [own("0"), ask("1"), own("3")];
  const before = page(["0", "1", "3"], asked, { hand: { id: "1", at: 1 } });
  assert.equal(before.hand?.id, "1");
  // Its form was ticked before, so another that asks the same makes them one.
  const set = { ...NONE, ticks: new Map([["1/1", true]]) };
  const later = page(["0", "1", "2", "3"], [...asked, ask("2")], { set, hand: before.hand });
  assert.deepEqual(later.names, ["1+2", "0", "3"]);
  assert.equal(later.hand?.id, togetherId("notice"));
});

void test("a shared answer that was begun keeps its card, down to its last form and with no tick", () => {
  const begunFor = new Map([["notice", new Set(["1/1", "2/1"])]]);
  const set = { ...NONE, begunFor };
  assert.deepEqual(
    page(["1"], [ask("1")], { set }).steps.map(({ kind }) => kind),
    ["together"],
  );
  const ticks = new Map([["1/1", false]]);
  assert.deepEqual(
    page(["1"], [ask("1")], { set: { ...set, ticks } }).steps.map(({ kind }) => kind),
    ["together", "own"],
  );
});

const words = (one: AskedQuestion) => ({ text: one.draft, own: false });
const all = (...asks: readonly AskedQuestion[]) => ({ asks, to: asks });

void test("a draft all forms share is there at once, and others are picked by their employer", () => {
  const month = ask("1", 1, { draft: "One month" });
  assert.deepEqual(draftsFor(all(month, ask("2", 1, { draft: "One month " })), words), {
    agreed: "One month",
    differ: [],
  });
  assert.deepEqual(draftsFor(all(month, ask("2")), words), {
    agreed: "",
    differ: [{ text: "One month", own: false, asks: [month] }],
  });
  assert.deepEqual(draftsFor(all(ask("1"), ask("2")), words), { agreed: "", differ: [] });
});

void test("a tick takes no draft from the list", () => {
  const [month, weeks] = [ask("1", 1, { draft: "One month" }), ask("2", 1, { draft: "4 weeks" })];
  const { agreed, differ } = draftsFor({ asks: [month, weeks], to: [month] }, words);
  assert.equal(agreed, "One month");
  assert.deepEqual(
    differ.map(({ text }) => text),
    ["One month", "4 weeks"],
  );
  assert.equal(draftsFor({ asks: [month, weeks], to: [] }, words).agreed, "");
});

void test("a choice is one draft in each form's own case, and free text is not", () => {
  const yes = ask("1", 1, { draft: "Yes", options: ["Yes", "No"] });
  const loud = ask("2", 1, { draft: "YES", options: ["YES", "NO"] });
  assert.deepEqual(draftsFor(all(yes, loud), words), { agreed: "Yes", differ: [] });
  const free = all(ask("1", 1, { draft: "Yes" }), ask("2", 1, { draft: "YES" }));
  assert.equal(draftsFor(free, words).differ.length, 2);
});

void test("the agent's words and the person's own stand apart, also where they are the same", () => {
  const forms = all(...["1", "2", "3"].map((id) => ask(id, 1, { draft: "One month" })));
  const { differ } = draftsFor(forms, ({ application }) => ({
    text: application === "3" ? "4 weeks" : "One month",
    own: application !== "1",
  }));
  assert.deepEqual(
    differ.map(({ text, own: theirs }) => [text, theirs]),
    [
      ["One month", false],
      ["One month", true],
      ["4 weeks", true],
    ],
  );
});

void test("an answer whose forms all have theirs as the page opens makes no step of new ones", () => {
  const set = { ...NONE, begunFor: new Map([["notice", new Set(["1/1", "2/1"])]]) };
  const stale = staleOf(set, (key) => key === "1/1" || key === "2/1");
  const later = [ask("3"), ask("4")];
  assert.deepEqual(page(["3"], [ask("3")], { set: withoutStale(set, stale) }).names, ["3"]);
  assert.deepEqual(page(["3", "4"], later, { set: withoutStale(set, stale) }).names, ["3+4"]);
  // One that waits for a form still is as it was, and so is one begun since.
  const waits = staleOf(set, (key) => key === "1/1");
  assert.deepEqual(withoutStale(set, waits).begunFor, set.begunFor);
  const since = { ...NONE, begunFor: new Map([["notice", new Set(["3/1"])]]) };
  assert.deepEqual(withoutStale(since, stale).begunFor, since.begunFor);
});
