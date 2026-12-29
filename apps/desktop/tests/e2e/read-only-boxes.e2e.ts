// Boxes a page keeps read-only, on a real Chromium tab: one that only its calendar fills is named so
// at once, and one that opens as a person goes there takes the text.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost, typedSendsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
});

void test("a read-only box is refused as one, unless it opens with the focus", LIMIT, async () => {
  const page = forms.pageUrl("read-only-boxes");
  const { answers, kept } = await actsInHost(freshFolder("read-only-boxes"), page, [
    type("Email", "rana.haddad@example.com"),
    type("First name", "Rana"),
    type("Town", "Cork"),
    type("Old notes", "None"),
    type("Start date", "2027-02-01"),
  ]);
  assert.deepEqual(answers, [
    { acted: true },
    { acted: true },
    { acted: true },
    // One that is switched off is no read-only box, and may still be switched on.
    { failed: "Timeout 5000ms exceeded." },
    { refused: "read_only" },
  ]);
  assert.deepEqual(kept, {
    email: "rana.haddad@example.com",
    start: "",
    first: "Rana",
    town: "Cork",
    opened: 1,
    // It is left again, so its calendar lies over nothing.
    calendar: false,
  });
});

// A form that waits for the person, so that the act that made its page send it ends there.
const WAITS = {
  answer: { handoff: "button_needs_human", pagePosted: true, kept: false },
  held: 1,
  // It waits still once the act is over.
  ended: 0,
};

void test("what a page sends as a read-only box is reached or left waits", LIMIT, async (t) => {
  const own = await startFormServer();
  t.after(() => own.close());
  const address = own.pageUrl("read-only-sends");
  const saw = await typedSendsInHost(freshFolder("read-only-sends"), address, "typed-shut");
  assert.deepEqual(saw, {
    // The list asks for its options, which makes no address one the page saves to.
    kinds: { answer: { refused: "read_only" }, held: 0, ended: 0 },
    // A box that holds an answer until it is cleared leaves its form whole.
    cleared: WAITS,
    // The box opens as its page sends the form, and nothing is typed then.
    opened: WAITS,
    jam: "",
    leaves: WAITS,
    // The tick stays on, so its answer is kept.
    shared: { ...WAITS, answer: { handoff: "button_needs_human", pagePosted: true } },
    // A page may ask its site for days as the box opens, while its form still misses an answer.
    asks: { answer: { acted: true }, held: 0, ended: 0 },
    itself: WAITS,
    reached: WAITS,
    gone: WAITS,
    beside: WAITS,
    // The box would have opened, but nothing is typed once a form waits.
    opens: WAITS,
    first: "",
    // Its page makes it a password as it opens.
    theirs: { answer: { refused: "sensitive_field" }, held: 0, ended: 0 },
    nickname: "",
    // The day stands in the box as the person gets the tab, so its answer is kept.
    party: { ...WAITS, answer: { handoff: "button_needs_human", pagePosted: true } },
    partyDay: "2027-3-9",
    moves: WAITS,
  });
  assert.deepEqual(
    own.typed.map(({ path, words }) => [path, words]),
    [
      ["/typed/shared", '{"asks":"loaf_kind"}'],
      ["/typed/days", '{"asks":"roll_day"}'],
    ],
  );
});
