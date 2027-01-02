// Calendars that may not be turned, whose arrows are not proven or whose page does something for a
// press, on a real Chromium tab: no press on a part that is no arrow, and nothing more after a send.
// The ones that are turned are in calendar-arrows.e2e.ts.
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
const left = (shownYear: number) => ({ refused: "read_only", shownYear });
const day = "2027-01-09";

void test("a calendar that may not or can't be turned goes to the person", LIMIT, async () => {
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

void test(
  "no part is pressed that did not come with its calendar or stands in a button",
  LIMIT,
  async () => {
    const from = forms.requests.length;
    const { answers, kept } = await actsInHost(
      freshFolder("calendar-came"),
      forms.pageUrl("calendar-arrows"),
      [
        type("Shift date", day),
        type("Final date", day),
        type("Closing date", day),
        type("Next date", day),
        type("Other day", day),
        type("Good day", "2026-12-09"),
      ],
    );
    assert.deepEqual(
      answers,
      Array.from({ length: 6 }, () => left(2026)),
    );
    assert.partialDeepStrictEqual(kept, {
      stood: "",
      unboxed: "",
      hollow: "",
      wrapped: "",
      among: "",
      inner: "",
      presses: { before: 0, boxless: 0, hollow: 0, wrapped: 0, among: 0 },
    });
    const sent = forms.requests.slice(from).filter(({ submit }) => submit);
    assert.deepEqual(sent, []);
  },
);

void test("the second press is on what stands in the calendar then", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-swaps"),
    forms.pageUrl("calendar-arrows"),
    [type("Last day", day), type("Last day", "2026-12-09")],
  );
  assert.deepEqual(answers, [left(2026), left(2026)]);
  // One click on the arrow and one on the day. What stood there then saves by now.
  assert.partialDeepStrictEqual(kept, { swaps: "", presses: { swaps: 2, saved: 0 } });
});

void test("the guard is asked again once the calendar turned", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-asked"),
    forms.pageUrl("calendar-arrows"),
    [type("Interview date", "2027-02-09")],
  );
  assert.deepEqual(answers, [{ refused: "sensitive_field" }]);
  assert.partialDeepStrictEqual(kept, { asked: "", presses: { asked: 1 } });
});

void test("what a page sends for a turn waits, also half a second later", LIMIT, async () => {
  const from = forms.typed.length;
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-sends"),
    forms.pageUrl("calendar-arrows"),
    [type("Final day", "2027-03-09")],
  );
  assert.deepEqual(answers, [{ handoff: "button_needs_human", pagePosted: true, kept: false }]);
  // The box is not even left once its page sent something.
  assert.partialDeepStrictEqual(kept, { asks: "", presses: { asks: 1 }, focus: "asks" });
  const later = await actsInHost(freshFolder("calendar-tells"), forms.pageUrl("calendar-arrows"), [
    type("Return date", day),
  ]);
  // The day may stand in its box by then.
  assert.partialDeepStrictEqual(later.answers, [
    { handoff: "button_needs_human", pagePosted: true },
  ]);
  assert.partialDeepStrictEqual(later.kept, { presses: { tells: 1 } });
  // Only what each page saved by itself as it opened went out.
  assert.deepEqual(
    forms.typed.slice(from).map(({ words }) => words),
    ["opened", "opened"],
  );
});

for (const [what, name] of [
  ["an arrow", "First date"],
  ["a day", "Good date"],
] as const)
  void test(
    `what a page sends once slow answers to ${what} came waits for the person`,
    LIMIT,
    async () => {
      const from = forms.typed.length;
      const { answers } = await actsInHost(
        freshFolder("calendar-slow"),
        forms.pageUrl("calendar-arrows"),
        [type(name, what === "a day" ? "2026-12-09" : day)],
      );
      // The day stands in its box, and the form that would have gone out behind it waits.
      assert.deepEqual(answers, [{ handoff: "button_needs_human", pagePosted: true }]);
      assert.deepEqual(
        forms.typed.slice(from).map(({ words }) => words),
        ["opened"],
      );
    },
  );

void test("nothing is pressed on a page that talks over a socket", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("calendar-socket"),
    `${forms.pageUrl("calendar-arrows")}?live`,
    [type("First day", "2027-01-09"), type("Free day", "2026-12-09")],
  );
  assert.deepEqual(answers, [left(2026), left(2026)]);
  assert.partialDeepStrictEqual(kept, { react: "", shown: "", presses: { react: 0, ups: 0 } });
});
