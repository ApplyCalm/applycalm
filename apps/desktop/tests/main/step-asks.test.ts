// "Ask before each step" (ARCHITECTURE §4.4): which acts wait for a yes, what one card holds, and
// what the agent hears after a yes, a no, no answer and a page that changed meanwhile.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ActResult } from "@applycalm/browser-engine/act";
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { ApprovalAnswer } from "@applycalm/core/run-events";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { askedSteps, type StepAsking, type StepWork } from "../../src/main/step-asks.ts";
import type { RoundStep } from "../../src/main/step-round.ts";

const LIMIT = { timeout: 20_000 };
const LONG = 5_000;
const NO = { refused: "not_allowed" };
const WAITS = { refused: "waits_for_yes" };

// Made-up data only (AGENTS.md, rule 8).
const EMAIL: Act = { kind: "type", ref: "e1", text: "mira@example.com" };
const PHONE: Act = { kind: "type", ref: "e2", text: "020 7946 0000" };
const NEXT: Act = { kind: "click", ref: "e3" };
const SUBMIT: Act = { kind: "click", ref: "e9" };
const PRIVATE: Act = { kind: "type", ref: "e8", text: "1990-01-01" };
const DOWN: Act = { kind: "scroll", direction: "down" };

interface Card {
  readonly steps: readonly string[];
  readonly gone: AbortSignal;
  readonly answer: (given: ApprovalAnswer) => Promise<void>;
}

/** A tab whose elements are named by their refs, and a person who answers each card by hand. */
function turn(over: Partial<StepAsking> = {}) {
  const names = new Map([
    ["e1", "Email"],
    ["e2", "Phone"],
    ["e3", "Next"],
  ]);
  const did: string[] = [];
  const after: string[] = [];
  const cards: Card[] = [];
  const seen = { asks: true, words: 0 };
  let shown = Promise.withResolvers<Card>();
  const nameOf = (action: Act) =>
    "ref" in action ? (names.get(action.ref) ?? action.ref) : "page";
  const act: StepWork["act"] = async (action, before) => {
    if (action === SUBMIT) return { handoff: "button_needs_human" };
    if (action === PRIVATE) return { refused: "sensitive_field" };
    const name = nameOf(action);
    if (action.kind !== "scroll") {
      const control = { role: "textbox", name, tag: "input", inForm: true };
      const stopped = before?.({ address: "https://jobs.example.com/apply", control });
      if (stopped !== undefined) return { refused: stopped };
    }
    did.push(name);
    return { acted: true };
  };
  const ask = async (
    steps: readonly RoundStep[],
    gone: AbortSignal,
    stands: () => Promise<boolean>,
  ) => {
    const { promise, resolve } = Promise.withResolvers<ApprovalAnswer>();
    gone.addEventListener("abort", () => resolve("unanswered"), { once: true });
    const answer = async (given: ApprovalAnswer) =>
      resolve(given === "allowed" && !(await stands()) ? "overtaken" : given);
    const card = { steps: steps.map(({ step }) => nameOf(step)), gone, answer };
    cards.push(card);
    shown.resolve(card);
    shown = Promise.withResolvers<Card>();
    return promise;
  };
  const work: StepWork = {
    act,
    after: async (action, result) => {
      after.push(`${nameOf(action)} ${Object.keys(result).join()}`);
      return result;
    },
    inTurn: oneAtATime().inTurn,
  };
  const steps = askedSteps(work, {
    asks: async () => seen.asks,
    ask,
    words: async () => seen.words,
    gatherMs: 20,
    holdMs: LONG,
    awayMs: LONG,
    ...over,
  });
  const nextCard = () => shown.promise;
  return { steps, names, did, after, cards, seen, nextCard };
}

const all = (acts: readonly Promise<ActResult>[]) => Promise.all(acts);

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

void test(
  "a call that waited long leaves its card, and the next call of the step hears how it ended",
  LIMIT,
  async () => {
    const { steps, did, nextCard, cards } = turn({ holdMs: 60 });
    const first = steps.act(EMAIL);
    const card = await nextCard();
    assert.deepEqual(await first, WAITS);
    // The agent asks after the same step, and no second card opens for it.
    assert.deepEqual(await steps.act(EMAIL), WAITS);
    await card.answer("allowed");
    assert.deepEqual(await steps.act(EMAIL), { acted: true });
    assert.deepEqual(did, ["Email"]);
    assert.equal(cards.length, 1);
  },
);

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
  "a read waits for the steps sent before it, and one that no call waits for holds none up",
  LIMIT,
  async () => {
    const { steps, did, nextCard } = turn({ holdMs: 60 });
    const typed = steps.act(EMAIL);
    const read = steps.read(async () => [...did]);
    const card = await nextCard();
    assert.deepEqual(await typed, WAITS);
    assert.deepEqual(await read, []);
    assert.equal(card.gone.aborted, false);
    await card.answer("allowed");
    assert.deepEqual(await steps.act(EMAIL), { acted: true });
  },
);

void test("a move to another page takes back the card no call waits for", LIMIT, async () => {
  const { steps, did, nextCard } = turn({ holdMs: 60 });
  const typed = steps.act(EMAIL);
  const card = await nextCard();
  assert.deepEqual(await typed, WAITS);
  assert.equal(await steps.move(async () => "opened"), "opened");
  assert.equal(card.gone.aborted, true);
  assert.deepEqual(did, []);
});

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
