// Read-only date boxes whose calendar turns its month by arrows alone, on a real Chromium tab: each
// drawn as its library draws it, and then those whose page draws or writes something of its own. The
// ones that may not be turned are in calendar-proof.e2e.ts.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
});
const ACTED = { acted: true };

void test(
  "a day is picked in the calendars of each library, over a year's end",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(
      freshFolder("calendar-arrows"),
      forms.pageUrl("calendar-arrows"),
      [
        type("Start date", "2027-02-09"),
        type("Available from", "2027-01-15"),
        type("Notice ends", "2026-11-30"),
        type("Graduation date", "2026-06-14"),
        type("تاريخ البدء", "2027-02-28"),
        type("First day", "2027-03-01"),
        type("Joining date", "2027-01-04"),
        type("تاريخ المباشرة", "1448-09-15"),
      ],
    );
    assert.deepEqual(answers, [ACTED, ACTED, ACTED, ACTED, ACTED, ACTED, ACTED, ACTED]);
    assert.partialDeepStrictEqual(kept, {
      flatpickr: "2027-02-09",
      slides: "2027-01-15",
      bootstrap: "2026-11-30",
      jquery: "14.06.2026",
      arabic: "٢٠٢٧/٠٢/٢٨",
      react: "03/01/2027",
      air: "4 كانون الثاني 2027",
      hijri: "١٤٤٨/٠٩/١٥",
      // No month is turned past the one asked for. Only flatpickr takes the mouse's button, and its page
      // hears the end of each press, though its part went with the start.
      presses: {
        flatpickr: 3,
        slides: 2,
        bootstrap: 3,
        jquery: 7,
        arabic: 2,
        react: 3,
        air: 3,
        hijri: 2,
        ups: 7,
      },
    });
  },
);

void test("a day counts in its own month alone, however its page draws it", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-right"),
    forms.pageUrl("calendar-arrows"),
    [
      type("Free day", "2026-12-09"),
      type("Second day", "2027-02-09"),
      type("Notice date", "1448-08-15"),
      type("Visit date", "2027-02-09"),
      type("Trip date", "2027-02-09"),
      type("Second date", "2027-02-09"),
      type("Other date", "2027-01-09"),
    ],
  );
  assert.deepEqual(answers, [
    ACTED,
    ACTED,
    ACTED,
    ACTED,
    // The box says the ninth of January.
    { refused: "answer_not_kept" },
    ACTED,
    ACTED,
  ]);
  assert.partialDeepStrictEqual(kept, {
    shown: "2026-12-09",
    late: "2027-02-09",
    lags: "١٤٤٨/٠٨/١٥",
    slow: "2027-02-09",
    writes: "9 يناير 2027",
    follows: "2027-02-09",
    // Nothing is pressed again once the page marked the day.
    marks: "2027-01-09",
    presses: { late: 2, lags: 1, slow: 2, writes: 2, follows: 2, marks: 1 },
  });
});
