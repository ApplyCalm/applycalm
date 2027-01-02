// Dates typed in boxes whose calendar opens with the focus and hears of a date only as a key goes up,
// on a real Chromium tab: the date has to stand once the box is left, and no calendar may lie over what
// comes next (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());
const page = forms.pageUrl("typed-dates");

const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
});
const tab = (name: string) => ({ kind: "press" as const, role: "textbox", name, key: "Tab" });
const ACTED = { acted: true };
const RANGE = "01/05/2027 - 01/20/2027";

void test(
  "a date typed stays once its box is left by Tab or for the next answer",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("typed-dates"), page, [
      type("Start date", "02/09/2027"),
      tab("Start date"),
      // The Tab went to this one, so its calendar was open before the typing.
      type("Available from", "02/09/2027"),
      // The page has a press elsewhere with each of these.
      type("City", "Riga"),
      type("Time off", RANGE),
      tab("Time off"),
    ]);
    assert.deepEqual(answers, [ACTED, ACTED, ACTED, ACTED, ACTED, ACTED]);
    assert.partialDeepStrictEqual(kept, {
      starts: "02/09/2027",
      from: "02/09/2027",
      city: "Riga",
      // Neither end moved.
      range: RANGE,
      open: [],
      heard: {
        starts: { down: "EscapeTab", ups: 1 },
        from: { down: "", ups: 1 },
        range: { down: "EscapeTab", ups: 1 },
      },
    });
  },
);

void test(
  "a date typed again stays too, and no key goes to a box with no calendar",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("typed-dates-again"), page, [
      type("Available from", "02/09/2027"),
      // The box has the focus still, so its calendar doesn't open again.
      type("Available from", "02/16/2027"),
      type("Phone", "0100 555 0100"),
      // The person looks at the box once more.
      tab("Available from"),
      // This calendar writes the day its own way as it closes, and the agent hears that.
      type("First day", "02/09/2027"),
    ]);
    assert.deepEqual(answers, [ACTED, ACTED, ACTED, ACTED, { acted: true, rewritten: true }]);
    assert.partialDeepStrictEqual(kept, {
      from: "02/16/2027",
      words: "9 February 2027",
      phone: "0100 555 0100",
      open: [],
      heard: { from: { down: "EscapeTab", ups: 2 }, phone: { down: "", ups: 0 } },
    });
  },
);

void test(
  "no Escape goes to a box whose form stands over its page, where it could close the form",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("typed-dates-over"), page, [
      type("Shift date", "02/09/2027"),
      type("City", "Riga"),
      type("Night date", "02/09/2027"),
      tab("Night date"),
    ]);
    assert.deepEqual(answers, [ACTED, ACTED, ACTED, ACTED]);
    assert.partialDeepStrictEqual(kept, {
      shift: "02/09/2027",
      night: "02/09/2027",
      heard: { shift: { down: "", ups: 1 }, night: { down: "Tab", ups: 1 } },
    });
  },
);

void test("a form its page sends as the key goes up waits for the person", LIMIT, async () => {
  const { answers, kept } = await actsInHost(freshFolder("typed-dates-sends"), page, [
    type("Joining date", "02/09/2027"),
  ]);
  assert.deepEqual(answers, [{ handoff: "button_needs_human", pagePosted: true }]);
  // Nothing more is pressed once the form waits.
  assert.partialDeepStrictEqual(kept, { sent: "02/09/2027", open: ["sent"] });
  assert.partialDeepStrictEqual(kept, { heard: { sent: { down: "", ups: 1 } } });
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );
});
