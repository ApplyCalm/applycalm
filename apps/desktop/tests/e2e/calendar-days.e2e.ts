// Read-only date boxes whose calendar the page draws, on a real Chromium tab: the agent types the day
// as year, month and day, and ApplyCalm picks it in that calendar as a person would.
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
// The year its calendar shows tells how the page counts the years.
const left = (shownYear: number) => ({ refused: "read_only", shownYear });

void test("a day is picked in the calendar a read-only box opens", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-days"),
    forms.pageUrl("calendar-days"),
    [
      type("Start date", "1402-05-12"),
      // Only the person gives this one, so nothing opens.
      type("Date of birth", "1370-05-12"),
      type("Notice date", "12 February"),
      type("End date", "2027-02-01"),
      type("Free day", "2027-02-12"),
      type("Second date", "2027-07-31"),
      type("Leaving date", "2025-06-30"),
      // June has 30 days.
      type("Free day", "2027-06-31"),
      // Its title says that it shows this month already.
      type("Visit date", "2026-12-04"),
      // Its calendar still stands open as the agent types the day once more.
      type("Last date", "5 March 2027"),
      type("Last date", "2027-03-05"),
      type("Interview date", "2027-02-01"),
    ],
  );
  assert.deepEqual(answers, [
    ACTED,
    { refused: "sensitive_field" },
    left(1405),
    ACTED,
    left(2027),
    ACTED,
    ACTED,
    left(2027),
    ACTED,
    left(2026),
    ACTED,
    { handoff: "button_needs_human", pagePosted: true },
  ]);
  assert.partialDeepStrictEqual(kept, {
    start: "1402/05/12",
    born: "",
    typed: "",
    end: "2027-02-01",
    free: "",
    trial: "2027-07-31",
    leave: "30 Jun 2025",
    visit: "2026-12-04",
    last: "2027-03-05",
    sends: "2027-02-01",
  });
});

void test(
  "what a page sends once slow answers to a day came waits for the person",
  LIMIT,
  async () => {
    const from = forms.requests.length;
    const { answers, kept } = await actsInHost(
      freshFolder("calendar-slow-day"),
      forms.pageUrl("calendar-days"),
      [type("Return date", "2027-02-01")],
    );
    assert.deepEqual(answers, [{ handoff: "button_needs_human", pagePosted: true }]);
    assert.partialDeepStrictEqual(kept, { slowly: "2027-02-01" });
    assert.deepEqual(
      forms.requests.slice(from).filter(({ submit }) => submit),
      [],
    );
  },
);

void test("no other answer, day or month is taken for the one asked for", LIMIT, async () => {
  const day = "2027-03-09";
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-cases"),
    forms.pageUrl("calendar-days"),
    [
      type("Entry date", day),
      type("Other date", day),
      type("Joining date", day),
      type("Trip date", day),
      type("First day", day),
      type("Final day", day),
      type("Shift date", day),
      type("Next date", day),
      type("Good day", day),
      type("Other day", "9 March 2027"),
    ],
  );
  assert.deepEqual(answers, [
    ACTED,
    // A list of the form stands beside it.
    { refused: "read_only" },
    ACTED,
    left(2026),
    left(2027),
    ACTED,
    left(2027),
    { refused: "answer_not_kept" },
    // It asks for a date of birth once it has the focus, so it is no longer the field that was read.
    { refused: "read_only" },
    // Its list of years shows none.
    { refused: "read_only" },
  ]);
  assert.partialDeepStrictEqual(kept, {
    // It held the ninth of April.
    held: "9 Mar 2027",
    beside: "",
    taught: "2012 5",
    headed: "2027/03/09",
    inner: "",
    starts: "",
    redraws: day,
    deaf: "09/03/2027",
    clears: "",
    turns: "",
    unset: "",
    downs: 0,
    open: [],
  });
});
