// Dates typed in boxes whose calendar opens with the focus and hears of a date only as a key goes up,
// on a real Chromium tab: the date has to stand once the box is left, and what the page sends for it
// waits for the person (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost, typedSendsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());
const page = forms.pageUrl("typed-dates");

const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
});
const press = (name: string, key: string) => ({
  kind: "press" as const,
  role: "textbox",
  name,
  key,
});
const ACTED = { acted: true };
const RANGE = "01/05/2027 - 01/20/2027";

void test(
  "a date typed stays once its box is left by Tab or for the next answer",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("typed-dates"), page, [
      type("Start date", "02/09/2027"),
      press("Start date", "Tab"),
      // The Tab went to this one, so its calendar was open before the typing.
      type("Available from", "02/09/2027"),
      // The page has a press elsewhere with each of these.
      type("City", "Riga"),
      type("Time off", RANGE),
      press("Time off", "Tab"),
    ]);
    assert.deepEqual(answers, [ACTED, ACTED, ACTED, ACTED, ACTED, ACTED]);
    assert.partialDeepStrictEqual(kept, {
      starts: "02/09/2027",
      from: "02/09/2027",
      city: "Riga",
      // Neither end moved.
      range: RANGE,
      // No key goes down but the agent's own.
      heard: {
        starts: { down: "Tab", ups: 1 },
        from: { down: "", ups: 1 },
        range: { down: "Tab", ups: 1 },
      },
    });
  },
);

void test(
  "a date typed again stays too, and no key goes to a box while no calendar shows",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("typed-dates-again"), page, [
      type("Available from", "02/09/2027"),
      press("Available from", "Escape"),
      // The box has the focus still, so its calendar doesn't open again.
      type("Available from", "02/16/2027"),
      type("Phone", "0100 555 0100"),
      // The person looks at the box once more.
      press("Available from", "Tab"),
      // This calendar writes the day its own way, and the agent hears that.
      type("First day", "02/09/2027"),
    ]);
    const rewritten = { acted: true, rewritten: true };
    assert.deepEqual(answers, [ACTED, ACTED, ACTED, ACTED, ACTED, rewritten]);
    assert.partialDeepStrictEqual(kept, {
      from: "02/16/2027",
      words: "9 February 2027",
      phone: "0100 555 0100",
      heard: { from: { down: "EscapeTab", ups: 2 }, phone: { down: "", ups: 0 } },
    });
  },
);

void test("two boxes with one calendar each keep the date typed there", LIMIT, async () => {
  const { answers, kept } = await actsInHost(freshFolder("typed-dates-shared"), page, [
    type("Leave from", "02/09/2027"),
    type("Back on", "02/16/2027"),
    type("City", "Riga"),
  ]);
  assert.deepEqual(answers, [ACTED, ACTED, ACTED]);
  assert.partialDeepStrictEqual(kept, {
    leave: "02/09/2027",
    back: "02/16/2027",
    heard: { leave: { down: "", ups: 1 }, back: { down: "", ups: 1 } },
  });
});

void test("a form its page sends as the key goes up waits for the person", LIMIT, async () => {
  const { answers, kept } = await actsInHost(freshFolder("typed-dates-sends"), page, [
    type("Joining date", "02/09/2027"),
  ]);
  assert.deepEqual(answers, [{ handoff: "button_needs_human", pagePosted: true }]);
  assert.partialDeepStrictEqual(kept, {
    sent: "02/09/2027",
    heard: { sent: { down: "", ups: 1 } },
  });
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );
});

void test(
  "a tab holds what its page sends for a date, and no key follows that",
  LIMIT,
  async (t) => {
    const own = await startFormServer();
    t.after(() => own.close());
    const folder = freshFolder("typed-dates-held");
    const saw = await typedSendsInHost(folder, own.pageUrl("typed-dates"), "typed-dates");
    const held = { answer: { handoff: "button_needs_human", pagePosted: true }, held: 1 };
    assert.deepEqual(saw, {
      filled: held,
      // What the person does there next is not taken for the agent's.
      sent: { ...held, acting: false },
      loads: held,
      posts: held,
      // The page sends this form, whole from here on, only as the date beside it is typed.
      first: { answer: ACTED, held: 0 },
      beside: held,
      // The page checks the date for longer than the typing waits, and sends the form after the key.
      late: held,
      // It asked as the form still missed an answer, which the page then gave itself.
      later: { answer: ACTED, held: 1 },
      ups: { trial: 1, sent: 1, proof: 0, taste: 0, roast: 1, stall: 1, move: 1 },
    });
    assert.deepEqual(
      own.requests.filter(({ method }) => method !== "GET").map(({ path }) => path),
      [],
    );
  },
);
