// Read-only date boxes whose calendar turns its month by arrows alone, on a real Chromium tab: each
// drawn as a library's documentation shows it, and then those whose arrows prove nothing.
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
      // No month is turned past the one asked for.
      presses: {
        flatpickr: 3,
        slides: 2,
        bootstrap: 3,
        jquery: 7,
        arabic: 2,
        react: 3,
        air: 3,
        hijri: 2,
      },
    });
  },
);

void test("a calendar that does not turn to the month goes to the person", LIMIT, async () => {
  const day = "2027-03-09";
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-stands"),
    forms.pageUrl("calendar-arrows"),
    [
      type("Date of birth", day),
      type("End date", day),
      type("Visit date", day),
      type("Interview date", day),
      type("Shift date", day),
      type("Free day", "2026-12-09"),
    ],
  );
  assert.deepEqual(answers, [
    { refused: "sensitive_field" },
    left(2026),
    left(2026),
    left(2026),
    { refused: "read_only" },
    ACTED,
  ]);
  assert.partialDeepStrictEqual(kept, {
    born: "",
    stays: "4 May 2026",
    jumps: "",
    backward: "",
    unnamed: "",
    shown: "2026-12-09",
    // The one that stands still hears a click, and then the mouse's button, which it has no ear for.
    presses: { born: 0, stays: 1, jumps: 1, backward: 1, unnamed: 0 },
  });
});

void test("nothing is pressed that the page does not prove to be an arrow", LIMIT, async () => {
  const day = "2027-01-09";
  const from = forms.requests.length;
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-proof"),
    forms.pageUrl("calendar-arrows"),
    [
      type("Return date", day),
      type("Second day", day),
      type("Third day", day),
      type("Leaving date", day),
      type("Last date", day),
      type("Trip date", day),
      type("Entry date", day),
      type("Final day", "2027-02-09"),
    ],
  );
  assert.deepEqual(answers, [
    left(2026),
    left(2026),
    left(2026),
    left(2026),
    left(2026),
    left(2026),
    left(2026),
    // What its page sends for the turn of the month waits for the person, and no day is picked.
    { handoff: "button_needs_human", pagePosted: true, kept: false },
  ]);
  assert.partialDeepStrictEqual(kept, {
    doubled: "",
    pointing: "",
    submits: "",
    links: "",
    saves: "",
    yearly: "",
    beside: "",
    asks: "",
    presses: {
      doubled: 0,
      pointing: 0,
      submits: 0,
      links: 0,
      saves: 0,
      yearly: 0,
      beside: 0,
      step: 0,
      asks: 1,
    },
  });
  const sent = forms.requests.slice(from).filter(({ method }) => method === "POST");
  assert.deepEqual(sent, []);
});
