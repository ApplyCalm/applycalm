// Read-only date boxes whose calendar turns its month by arrows alone, on a real Chromium tab: each
// drawn as its library draws it, and then those that must not be turned, or whose page does something
// for a press.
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
const left = (shownYear: number) => ({ refused: "read_only", shownYear });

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

void test("a calendar that may not or can't be turned goes to the person", LIMIT, async () => {
  const day = "2027-01-09";
  const from = forms.requests.length;
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-stands"),
    forms.pageUrl("calendar-arrows"),
    [
      type("Date of birth", day),
      type("End date", day),
      type("Third day", day),
      type("Leaving date", day),
      type("Last date", day),
      type("Entry date", day),
    ],
  );
  assert.deepEqual(answers, [
    { refused: "sensitive_field" },
    left(2026),
    left(2026),
    left(2026),
    left(2026),
    left(1448),
  ]);
  assert.partialDeepStrictEqual(kept, {
    born: "",
    stays: "4 May 2026",
    submits: "",
    links: "",
    foot: "",
    far: "",
    presses: { born: 0, stays: 1, submits: 0, links: 0, foot: 0, far: 0 },
  });
  const sent = forms.requests.slice(from).filter(({ submit }) => submit);
  assert.deepEqual(sent, []);
});

void test("a day counts in its own month alone, and a send ends the act", LIMIT, async () => {
  const from = forms.typed.length;
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-right"),
    forms.pageUrl("calendar-arrows"),
    [
      type("Free day", "2026-12-09"),
      type("Second day", "2027-02-09"),
      type("Visit date", "2027-02-09"),
      type("Trip date", "2027-02-09"),
      type("Final day", "2027-03-09"),
    ],
  );
  assert.deepEqual(answers, [
    ACTED,
    ACTED,
    ACTED,
    // The box says the ninth of January.
    { refused: "answer_not_kept" },
    { handoff: "button_needs_human", pagePosted: true, kept: false },
  ]);
  assert.partialDeepStrictEqual(kept, {
    shown: "2026-12-09",
    late: "2027-02-09",
    slow: "2027-02-09",
    writes: "9 يناير 2027",
    asks: "",
    presses: { late: 2, slow: 2, writes: 2, asks: 1 },
    // The box is not even left once its page sent something.
    focus: "asks",
  });
  // Only what the page saved by itself as it opened went out.
  assert.deepEqual(
    forms.typed.slice(from).map(({ words }) => words),
    ["opened"],
  );
});

void test("nothing is pressed on a page that talks over a socket", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-socket"),
    `${forms.pageUrl("calendar-arrows")}?live`,
    [type("First day", "2027-01-09"), type("Free day", "2026-12-09")],
  );
  assert.deepEqual(answers, [left(2026), left(2026)]);
  assert.partialDeepStrictEqual(kept, { react: "", shown: "", presses: { react: 0, ups: 0 } });
});
