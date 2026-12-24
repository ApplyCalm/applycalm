// Calls that leave their card before the person answers, as their harness allows no longer wait
// (ARCHITECTURE §4.4): each step still runs once, and what came of it reaches the agent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { stepCall } from "../../src/main/step-round.ts";
import { all, EMAIL, LIMIT, NEXT, NO, PHONE, SUBMIT, turn, WAITS } from "./step-turn.ts";

/** Waits as long as a call that began to wait on the person just now, so past the one before. */
const longerThan = (holdMs: number) => async () => {
  const call = stepCall(holdMs);
  call.waits();
  await call.answer;
};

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
  "a step sent again with other words for what its field asks is the same step",
  LIMIT,
  async () => {
    const { steps, did, nextCard, cards } = turn({ holdMs: 60 });
    const first = steps.act({ ...EMAIL, means: "email" });
    const card = await nextCard();
    assert.deepEqual(await first, WAITS);
    assert.deepEqual(await steps.act({ ...EMAIL, means: "email address" }), WAITS);
    await card.answer("allowed");
    assert.deepEqual(await steps.act(EMAIL), { acted: true });
    assert.deepEqual([did, cards.length], [["Email"], 1]);
    // A turn whose calls wait long, so a slow computer ends none before the no.
    const patient = turn();
    const typed = patient.steps.act({ ...PHONE, means: "phone number" });
    await (await patient.nextCard()).answer("refused");
    assert.deepEqual(await typed, NO);
    assert.deepEqual(await patient.steps.act({ ...PHONE, means: "mobile number" }), NO);
    assert.equal(patient.cards.length, 1);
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
  "a step that runs with no card of its own is heard by its call, however long it takes",
  LIMIT,
  async () => {
    // Long enough that a slow computer ends no call before the yes.
    const holdMs = 1000;
    const { steps, seen, did, during, nextCard } = turn({ holdMs });
    const first = steps.act(EMAIL);
    const card = await nextCard();
    const second = steps.act(PHONE);
    during.set("Phone", longerThan(holdMs));
    seen.asks = false;
    await card.answer("allowed");
    assert.deepEqual(await all([first, second]), [{ acted: true }, { acted: true }]);
    assert.deepEqual(did, ["Email", "Phone"]);
  },
);

void test(
  "a step whose call left as it waited for the tab runs once, for the call that comes after",
  LIMIT,
  async () => {
    const { steps, seen, did, during, nextCard } = turn({ holdMs: 200 });
    const first = steps.act(EMAIL);
    const card = await nextCard();
    seen.asks = false;
    const second = steps.act(PHONE);
    const third = steps.act(NEXT);
    during.set("Phone", () => third);
    await card.answer("allowed");
    assert.deepEqual(await third, WAITS);
    await all([first, second]);
    assert.deepEqual(await steps.act(NEXT), { acted: true });
    assert.deepEqual(did, ["Email", "Phone", "Next"]);
  },
);

void test(
  "a step taken after its call left is told to the run once, as it runs",
  LIMIT,
  async () => {
    const { steps, did, during, unheard, nextCard } = turn({ holdMs: 60 });
    const ran = Promise.withResolvers<void>();
    during.set("Next", async () => ran.resolve());
    const pressed = steps.act(NEXT);
    const card = await nextCard();
    assert.deepEqual(await pressed, WAITS);
    await card.answer("allowed");
    await ran.promise;
    assert.deepEqual(await steps.read(async () => [...did]), ["Next"]);
    assert.deepEqual(unheard, ["Next acted"]);
    const typed = steps.act(EMAIL);
    await (await nextCard()).answer("allowed");
    await typed;
    assert.deepEqual(unheard, ["Next acted"]);
  },
);

void test(
  "a button given to the person after its call left is told to the run once",
  LIMIT,
  async () => {
    const { steps, after, unheard, nextCard } = turn({ holdMs: 60 });
    const acts = [steps.act(EMAIL), steps.act(SUBMIT)];
    const card = await nextCard();
    assert.deepEqual(await all(acts), [WAITS, WAITS]);
    await card.answer("allowed");
    // A move waits until every step of the card is over.
    await steps.move(async () => undefined);
    assert.deepEqual(after, ["Email acted", "e9 handoff"]);
    assert.deepEqual(unheard, ["Email acted", "e9 handoff"]);
  },
);
