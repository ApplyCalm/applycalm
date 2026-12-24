// "Ask before each step" (ARCHITECTURE §4.4): which acts wait for a yes, what one card holds, and
// what the agent hears after a yes, a no, no answer and a page that changed meanwhile.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import {
  all,
  CITY,
  DOWN,
  EMAIL,
  LIMIT,
  NEXT,
  NO,
  PHONE,
  PRIVATE,
  SUBMIT,
  turn,
} from "./step-turn.ts";

void test(
  "while the person wants no card, acts run at once and none is asked about",
  LIMIT,
  async () => {
    const { steps, seen, did, after, cards } = turn();
    seen.asks = false;
    assert.deepEqual(await all([steps.act(EMAIL), steps.act(NEXT)]), [
      { acted: true },
      { acted: true },
    ]);
    assert.deepEqual(did, ["Email", "Next"]);
    assert.deepEqual(after, ["Email acted", "Next acted"]);
    assert.deepEqual(cards, []);
  },
);

void test("a step runs only after the person's yes, and a scroll needs none", LIMIT, async () => {
  const { steps, did, after, nextCard, cards } = turn();
  assert.deepEqual(await steps.act(DOWN), { acted: true });
  const typed = steps.act(EMAIL);
  const card = await nextCard();
  assert.deepEqual(card.steps, ["Email"]);
  assert.deepEqual(did, ["page"]);
  await card.answer("allowed");
  assert.deepEqual(await typed, { acted: true });
  assert.deepEqual(did, ["page", "Email"]);
  assert.deepEqual(after, ["page acted", "Email acted"]);
  assert.equal(cards.length, 1);
});

void test("steps sent at the same time share one card and run in their order", LIMIT, async () => {
  const { steps, did, nextCard, cards } = turn();
  const acts = [steps.act(EMAIL), steps.act(PHONE), steps.act(NEXT)];
  const card = await nextCard();
  assert.deepEqual(card.steps, ["Email", "Phone", "Next"]);
  await card.answer("allowed");
  assert.deepEqual(await all(acts), [{ acted: true }, { acted: true }, { acted: true }]);
  assert.deepEqual(did, ["Email", "Phone", "Next"]);
  assert.equal(cards.length, 1);
});

void test(
  "a no does nothing, and the same step sent again is refused with no card",
  LIMIT,
  async () => {
    const { steps, seen, did, nextCard, cards } = turn();
    const first = steps.act(EMAIL);
    await (await nextCard()).answer("refused");
    assert.deepEqual(await first, NO);
    assert.deepEqual(await steps.act(EMAIL), NO);
    seen.asks = false;
    assert.deepEqual(await steps.act(EMAIL), NO);
    assert.equal(cards.length, 1);
    assert.deepEqual(did, []);
    // Another value is another step, and new words of the person's can change their mind.
    assert.deepEqual(await steps.act({ ...EMAIL, text: "other@example.com" }), { acted: true });
    seen.words = 1;
    assert.deepEqual(await steps.act(EMAIL), { acted: true });
  },
);

void test("a no to several steps lets each be asked about once more by itself", LIMIT, async () => {
  const { steps, did, nextCard, cards } = turn();
  const acts = [steps.act(EMAIL), steps.act(PHONE)];
  await (await nextCard()).answer("refused");
  assert.deepEqual(await all(acts), [NO, NO]);
  const again = steps.act(EMAIL);
  await (await nextCard()).answer("refused");
  assert.deepEqual(await again, NO);
  assert.deepEqual(await steps.act(EMAIL), NO);
  assert.equal(cards.length, 2);
  assert.deepEqual(did, []);
});

void test("what the guard refuses gets no card", LIMIT, async () => {
  const { steps, cards, after } = turn();
  assert.deepEqual(await steps.act(PRIVATE), { refused: "sensitive_field" });
  assert.deepEqual(await steps.act(SUBMIT), { handoff: "button_needs_human" });
  assert.deepEqual(after, ["e8 refused", "e9 handoff"]);
  assert.deepEqual(cards, []);
});

void test(
  "a refused button sent with other steps gives the tab away only after them",
  LIMIT,
  async () => {
    const { steps, after, nextCard } = turn();
    const acts = [steps.act(EMAIL), steps.act(SUBMIT)];
    const card = await nextCard();
    assert.deepEqual(card.steps, ["Email"]);
    assert.deepEqual(after, []);
    await card.answer("allowed");
    assert.deepEqual(await all(acts), [{ acted: true }, { handoff: "button_needs_human" }]);
    assert.deepEqual(after, ["Email acted", "e9 handoff"]);
  },
);

void test("a yes to an element the page changed meanwhile does nothing", LIMIT, async () => {
  const { steps, names, did, nextCard } = turn();
  const typed = steps.act(EMAIL);
  const card = await nextCard();
  names.set("e1", "Email of your manager");
  await card.answer("allowed");
  assert.deepEqual(await typed, { refused: "changed_since_yes" });
  assert.deepEqual(did, []);
});

void test("of several steps, a yes takes the ones that still stand", LIMIT, async () => {
  const { steps, names, did, nextCard } = turn();
  const acts = [steps.act(EMAIL), steps.act(PHONE)];
  const card = await nextCard();
  names.set("e1", "Email of your manager");
  await card.answer("allowed");
  assert.deepEqual(await all(acts), [{ refused: "changed_since_yes" }, { acted: true }]);
  assert.deepEqual(did, ["Phone"]);
});

void test("a yes to an element the agent's read no longer names does nothing", LIMIT, async () => {
  const { steps, did, nextCard, gone } = turn();
  const acts = [steps.act(EMAIL), steps.act(PHONE)];
  const card = await nextCard();
  gone.add("Email");
  await card.answer("allowed");
  assert.deepEqual(await all(acts), [{ refused: "changed_since_yes" }, { acted: true }]);
  assert.deepEqual(did, ["Phone"]);
  // Before any yes, the agent hears that it has to read the page again.
  assert.deepEqual(await steps.act(EMAIL), { refused: "unknown_element" });
});

void test(
  "a step sent while a card waits gets a card of its own once that one is answered",
  LIMIT,
  async () => {
    const { steps, did, nextCard, cards } = turn();
    const first = steps.act(EMAIL);
    const card = await nextCard();
    const second = steps.act(PHONE);
    const then = nextCard();
    assert.equal(cards.length, 1);
    await card.answer("allowed");
    assert.deepEqual(await first, { acted: true });
    await (await then).answer("refused");
    assert.deepEqual(await second, NO);
    assert.deepEqual(did, ["Email"]);
  },
);

void test(
  "a change of mode leaves the card that waits, and holds from the next step",
  LIMIT,
  async () => {
    const { steps, seen, did, nextCard, cards } = turn();
    const first = steps.act(EMAIL);
    const card = await nextCard();
    seen.asks = false;
    const second = steps.act(PHONE);
    assert.deepEqual(did, []);
    await card.answer("allowed");
    assert.deepEqual(await all([first, second]), [{ acted: true }, { acted: true }]);
    assert.deepEqual(did, ["Email", "Phone"]);
    seen.asks = true;
    const third = steps.act(NEXT);
    await (await nextCard()).answer("allowed");
    assert.deepEqual(await third, { acted: true });
    assert.equal(cards.length, 2);
  },
);

void test(
  "a card nobody answers for long, or that is taken back, tells the agent to stop",
  LIMIT,
  async () => {
    const away = turn({ awayMs: 60 });
    assert.deepEqual(await away.steps.act(EMAIL), { refused: "no_yes_came" });
    const { steps, nextCard, did } = turn();
    const acts = [steps.act(EMAIL), steps.act(SUBMIT)];
    await nextCard();
    steps.withdraw();
    assert.deepEqual(await all(acts), [{ refused: "no_yes_came" }, { refused: "no_yes_came" }]);
    assert.deepEqual([...away.did, ...did], []);
  },
);

void test(
  "a step that breaks fails its own call, and the next card still opens",
  LIMIT,
  async () => {
    const { steps, nextCard } = turn({
      words: () => Promise.reject(new Error("The workspace is closed")),
    });
    const typed = steps.act(EMAIL);
    const refused = assert.rejects(typed, /The workspace is closed/);
    await (await nextCard()).answer("refused");
    await refused;
    const second = steps.act(PHONE);
    await (await nextCard()).answer("allowed");
    assert.deepEqual(await second, { acted: true });
  },
);

void test(
  "steps refused together get no card together again, and a new one beside them does",
  LIMIT,
  async () => {
    const { steps, did, nextCard, cards } = turn();
    const acts = [steps.act(EMAIL), steps.act(PHONE)];
    await (await nextCard()).answer("refused");
    await all(acts);
    assert.deepEqual(await all([steps.act(EMAIL), steps.act(PHONE)]), [NO, NO]);
    assert.equal(cards.length, 1);
    const mixed = [steps.act(EMAIL), steps.act(NEXT)];
    const card = await nextCard();
    assert.deepEqual(card.steps, ["Next"]);
    await card.answer("allowed");
    assert.deepEqual(await all(mixed), [NO, { acted: true }]);
    const alone = steps.act(EMAIL);
    await (await nextCard()).answer("allowed");
    assert.deepEqual(await alone, { acted: true });
    assert.deepEqual(did, ["Next", "Email"]);
  },
);

void test(
  "steps refused together that come back with a refused button leave the tab to the person",
  LIMIT,
  async () => {
    const { steps, nextCard, cards } = turn();
    const acts = [steps.act(EMAIL), steps.act(PHONE)];
    await (await nextCard()).answer("refused");
    await all(acts);
    assert.deepEqual(await all([steps.act(EMAIL), steps.act(PHONE), steps.act(SUBMIT)]), [
      NO,
      NO,
      { handoff: "button_needs_human" },
    ]);
    assert.equal(cards.length, 1);
  },
);

void test(
  "once the person is no longer asked, their one no to several steps holds each",
  LIMIT,
  async () => {
    const { steps, seen, did, nextCard } = turn();
    const acts = [steps.act(EMAIL), steps.act(PHONE)];
    const card = await nextCard();
    seen.asks = false;
    await card.answer("refused");
    assert.deepEqual(await all(acts), [NO, NO]);
    assert.deepEqual(await steps.act(EMAIL), NO);
    assert.deepEqual(did, []);
  },
);

void test("a no to a file holds however its path is written", LIMIT, async () => {
  const { steps, nextCard, cards } = turn();
  const file = steps.act({ kind: "upload", ref: "e1", path: "resume.pdf" });
  await (await nextCard()).answer("refused");
  assert.deepEqual(await file, NO);
  for (const path of ["./resume.pdf", "old/../resume.pdf"])
    assert.deepEqual(await steps.act({ kind: "upload", ref: "e1", path }), NO, path);
  assert.equal(cards.length, 1);
});

void test("no step joins a card after a button that gives the tab away", LIMIT, async () => {
  const { steps, did, nextCard, cards } = turn();
  const acts = [steps.act(EMAIL), steps.act(SUBMIT), steps.act(PHONE)];
  const card = await nextCard();
  assert.deepEqual(card.steps, ["Email"]);
  await card.answer("allowed");
  assert.deepEqual(await all(acts), [
    { acted: true },
    { handoff: "button_needs_human" },
    { refused: "persons_tab" },
  ]);
  assert.deepEqual(did, ["Email"]);
  assert.equal(cards.length, 1);
});

void test("the agent hears of a box the page opened as its card was checked", LIMIT, async () => {
  const { steps, opens, nextCard } = turn();
  const typed = steps.act(EMAIL);
  const card = await nextCard();
  opens.add("Email");
  await card.answer("allowed");
  assert.deepEqual(await typed, { acted: true, openedBox: true });
  const second = steps.act(PHONE);
  await (await nextCard()).answer("refused");
  assert.deepEqual(await second, NO);
  opens.add("Phone");
  assert.deepEqual(await steps.act(PHONE), { ...NO, openedBox: true });
  assert.deepEqual(await steps.act(PHONE), NO);
});

void test(
  "a step whose look ends once its card shows waits for a card of its own",
  LIMIT,
  async () => {
    const { steps, did, looking, nextCard } = turn({ fills: false });
    const slow = Promise.withResolvers<void>();
    looking.set("Phone", () => slow.promise);
    const first = steps.act(EMAIL);
    // Whatever a look settles has gone on by the next turn of the event loop.
    await nextTurn();
    const acts = [first, steps.act(SUBMIT), steps.act(PHONE)];
    const card = await nextCard();
    assert.deepEqual(card.steps, ["Email"]);
    slow.resolve();
    await nextTurn();
    const then = nextCard();
    await card.answer("allowed");
    await all(acts.slice(0, 2));
    await nextTurn();
    assert.deepEqual(did, ["Email"]);
    const own = await then;
    assert.deepEqual(own.steps, ["Phone"]);
    await own.answer("refused");
    assert.deepEqual(await all(acts), [{ acted: true }, { handoff: "button_needs_human" }, NO]);
    assert.deepEqual(did, ["Email"]);
  },
);

void test(
  "after a no, a list is chosen in by the page's own value again, but for the one refused",
  LIMIT,
  async () => {
    const { steps, seen, did, nextCard } = turn();
    const first = steps.act({ ...CITY, option: "Berlin" });
    await (await nextCard()).answer("refused");
    assert.deepEqual(await first, NO);
    seen.asks = false;
    assert.deepEqual(await steps.act({ ...CITY, ref: "e5" }), { acted: true });
    // The value could stand for the very option the person refused.
    assert.deepEqual(await steps.act(CITY), { refused: "no_such_option" });
    assert.deepEqual(did, ["Office"]);
  },
);
